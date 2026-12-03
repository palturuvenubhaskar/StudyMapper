// OpenRouter AI Service — with Streaming support
import { parse as parsePartialJson } from 'partial-json';
import { jsonrepair } from 'jsonrepair';

const OPENROUTER_API_KEY = import.meta.env.VITE_OPENROUTER_API_KEY || "";
const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1/chat/completions";
const AI_PROXY_URL = "/api/chat";

// Free models — ordered by verified live latency & availability on OpenRouter
const FREE_MODELS = [
  "nvidia/nemotron-3.5-lightning:free",
  "baidu/ernie-5.5-flash-preview:free",
  "nvidia/nemotron-3.5-super-vl:free",
  "nvidia/nemotron-3-ultra-550b-a55b:free",
  "google/gemma-4-26b-a4b-it:free",
  "google/gemma-4-31b-it:free",
  "openrouter/free",
];

// Vision-capable models
const VISION_MODELS = [
  "nvidia/nemotron-3.5-super-vl:free",
  "google/gemma-4-26b-a4b-it:free",
  "google/gemma-4-31b-it:free",
];

// Circuit-breaker cooldown so dead (404) or rate-limited (429) models are skipped fast.
const modelCooldownUntil = new Map();
const markModelFailed = (model, status) => {
  const ttlMs = status === 404 ? 10 * 60 * 1000 : 2 * 60 * 1000;
  modelCooldownUntil.set(model, Date.now() + ttlMs);
};
const orderAvailableModels = (models) => {
  const now = Date.now();
  const ready = [];
  const cooling = [];
  for (const m of models) {
    if ((modelCooldownUntil.get(m) || 0) > now) cooling.push(m);
    else ready.push(m);
  }
  return ready.length > 0 ? [...ready, ...cooling] : models;
};

// Only bad credentials or account-level permissions cannot be fixed by switching models.
// Model not found (404) or model-specific errors must fall back to the next model.
const NON_RETRYABLE_STATUSES = new Set([401, 403]);
const apiError = (status, body) => Object.assign(new Error(`API error (${status}): ${body}`), { status });

const extractApiErrorDetail = (raw) => {
  const text = String(raw || '').trim();
  if (!text) return '';

  // Try parsing JSON error bodies returned by OpenRouter or /api/chat
  const jsonStart = text.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(text.slice(jsonStart));
      const detail =
        parsed?.error?.metadata?.raw ||
        parsed?.error?.message ||
        (typeof parsed?.error === 'string' ? parsed.error : '') ||
        parsed?.message;
      if (detail && String(detail).trim()) {
        return String(detail).trim().replace(/\s+/g, ' ').slice(0, 220);
      }
    } catch {
      // fall through to plain text cleanup
    }
  }

  // Strip HTML tags if a host returned an HTML error page
  if (/<[a-z][\s\S]*>/i.test(text)) {
    return text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
  }

  return text.replace(/\s+/g, ' ').slice(0, 220);
};

const describeSingleFailure = (error, fallback = 'Unknown error') => {
  if (!error) return fallback;
  if (typeof error === 'string') return error.trim() || fallback;
  if (error.userMessage) return error.userMessage;

  const rawMessage = String(error.message || '').trim();
  if (error.name === 'AbortError' || /\babort(ed)?\b/i.test(rawMessage)) {
    if (rawMessage && !/signal is aborted without reason|the operation was aborted/i.test(rawMessage)) {
      return rawMessage;
    }
    return 'Request timed out waiting for the AI model to respond.';
  }

  if (
    error.name === 'TypeError' &&
    /failed to fetch|networkerror|load failed|fetch/i.test(rawMessage)
  ) {
    return 'Network error: could not reach the AI service. Check your internet connection.';
  }

  let status = error.status;
  let detailRaw = rawMessage;
  const apiMatch = /^API error \((\d+)\):\s*([\s\S]*)$/i.exec(rawMessage);
  if (apiMatch) {
    status = status || Number(apiMatch[1]);
    detailRaw = apiMatch[2];
  }

  const detail = extractApiErrorDetail(detailRaw);

  if (status === 401) {
    return `Authentication failed (401): ${detail || 'Invalid or missing OpenRouter API key.'}`;
  }
  if (status === 402) {
    return `Insufficient OpenRouter credits (402): ${detail || 'Account credits or spending limit reached.'}`;
  }
  if (status === 403) {
    return `Access denied (403): ${detail || 'Check your OpenRouter API key permissions or privacy settings.'}`;
  }
  if (status === 400 || status === 413) {
    return `Request rejected (${status}): ${detail || 'The document may exceed the model context limit.'}`;
  }
  if (status === 404) {
    return `Model unavailable (404): ${detail || 'Model not found on OpenRouter.'}`;
  }
  if (status === 429) {
    return `Rate limited (429): ${detail || 'Free AI models are temporarily rate-limited. Wait a moment and try again.'}`;
  }
  if (status === 502 || status === 503 || status === 504) {
    if (/not configured|not deployed|could not be reached/i.test(detail)) {
      return detail;
    }
    return `AI service unavailable (${status}): ${detail || 'Upstream AI provider failed to respond.'}`;
  }
  if (status) {
    return `AI error (${status}): ${detail || 'Unexpected response from AI service.'}`;
  }

  return detail || rawMessage || fallback;
};

const summarizeModelFailures = (prefix, failures) => {
  if (!failures || failures.length === 0) {
    return `${prefix}: Unknown error`;
  }
  const reasons = failures.map((f) => f.reason).filter(Boolean);
  const uniqueReasons = [...new Set(reasons)];
  if (uniqueReasons.length === 1) {
    return `${prefix}: ${uniqueReasons[0]}`;
  }
  const last = failures[failures.length - 1];
  const earlier = uniqueReasons.filter((r) => r !== last.reason).slice(0, 2);
  const earlierText = earlier.length > 0 ? ` (earlier: ${earlier.join('; ')})` : '';
  return `${prefix} (${failures.length} models tried). Last [${last.model}]: ${last.reason}${earlierText}`;
};

/**
 * Turn any thrown AI / PDF / network error into a clear, specific UI message.
 */
export const formatAIError = (error, fallbackMessage = 'The AI request failed.') => {
  if (!error) return fallbackMessage;
  if (typeof error === 'string') return error.trim() || fallbackMessage;
  if (error.userMessage) return error.userMessage;

  const msg = String(error.message || '').trim();
  if (/^All (?:AI|vision) models failed/i.test(msg)) {
    return msg;
  }
  return describeSingleFailure(error, fallbackMessage);
};

// Local development talks to OpenRouter directly so the Vite dev server does
// not need to run the serverless function.
const preferDirect = import.meta.env.DEV && Boolean(OPENROUTER_API_KEY);

const directRequest = (body, signal) => fetch(OPENROUTER_BASE_URL, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${OPENROUTER_API_KEY}`,
    "HTTP-Referer": window.location.origin,
    "X-Title": "StudyMapper",
  },
  body,
  signal,
});

const isProxyResponse = (response) => {
  if (!response?.headers?.get) return true;
  const type = (response.headers.get("content-type") || "").toLowerCase();
  return response.headers.get("x-ai-proxy") === "studymapper"
    || type.includes("application/json")
    || type.includes("text/event-stream");
};

// All AI traffic goes through the server-side proxy so the key never ships in
// the browser bundle. A build-time key is only used as a fallback so the app
// keeps working until OPENROUTER_API_KEY is configured on the deployment.
const aiFetch = async (payload, signal) => {
  const body = JSON.stringify(payload);
  if (preferDirect) return directRequest(body, signal);

  let response;
  try {
    response = await fetch(AI_PROXY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError' || signal?.aborted) throw err;
    if (OPENROUTER_API_KEY) return directRequest(body, signal);
    throw apiError(503, "The AI proxy could not be reached.");
  }

  // Static hosts answer unknown /api routes with the app's HTML shell, and a
  // plain 404 means the function is not deployed.
  if (!isProxyResponse(response)) {
    if (OPENROUTER_API_KEY) return directRequest(body, signal);
    throw apiError(503, "The AI proxy is not deployed. Set OPENROUTER_API_KEY on the server.");
  }

  if (
    response.status === 503
    && response.headers.get("x-ai-proxy-error") === "no-key"
    && OPENROUTER_API_KEY
  ) {
    return directRequest(body, signal);
  }

  return response;
};

// Non-streaming call (used for syllabus extraction and JSON responses)
export const callOpenRouter = async (messages, options = {}) => {
  let lastError = null;
  const failures = [];

  for (const model of orderAvailableModels(FREE_MODELS)) {
    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(new Error(`Request timed out after 30s waiting for ${model}.`)),
      30000,
    );

    try {
      const payload = {
        model,
        messages,
        ...(typeof options.maxTokens === 'number' ? { max_tokens: options.maxTokens } : {}),
        ...(typeof options.temperature === 'number' ? { temperature: options.temperature } : {}),
      };
      const response = await aiFetch(payload, controller.signal);

      clearTimeout(timeoutId);

      if (!response.ok) {
        const err = await response.text();
        throw apiError(response.status, err);
      }

      const data = await response.json();
      if (data?.error) {
        throw apiError(data.error.code || 502, JSON.stringify(data));
      }
      const content = data.choices?.[0]?.message?.content;
      // A 200 with no text is a silent failure — treat it as a model failure so we fall back.
      if (!content || !content.trim()) throw new Error('Model returned an empty response');
      modelCooldownUntil.delete(model);
      return content;
    } catch (error) {
      clearTimeout(timeoutId);
      console.warn(`Model ${model} failed, trying next...`, error);
      if (NON_RETRYABLE_STATUSES.has(error.status)) {
        const formatted = describeSingleFailure(error);
        throw Object.assign(new Error(formatted), { status: error.status, userMessage: formatted });
      }
      markModelFailed(model, error.status);
      lastError = error;
      failures.push({ model, reason: describeSingleFailure(error) });
      // continue to the next model in the array
    }
  }

  const summary = summarizeModelFailures('All AI models failed', failures);
  throw Object.assign(new Error(summary), { cause: lastError, details: failures, userMessage: summary });
};

export const callOpenRouterVision = async (base64Image, prompt) => {
  let lastError = null;
  const failures = [];

  for (const model of orderAvailableModels(VISION_MODELS)) {
    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(new Error(`Vision request timed out after 25s waiting for ${model}.`)),
      25000,
    );

    try {
      const messages = [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: base64Image } }
          ]
        }
      ];

      const response = await aiFetch({ model, messages }, controller.signal);

      clearTimeout(timeoutId);

      if (!response.ok) {
        const err = await response.text();
        throw apiError(response.status, err);
      }

      const data = await response.json();
      if (data?.error) {
        throw apiError(data.error.code || 502, JSON.stringify(data));
      }
      const content = data.choices?.[0]?.message?.content;
      // A 200 with no text is a silent failure — treat it as a model failure so we fall back.
      if (!content || !content.trim()) throw new Error('Vision model returned an empty response');
      modelCooldownUntil.delete(model);
      return content;
    } catch (error) {
      clearTimeout(timeoutId);
      console.warn(`Vision model ${model} failed, trying next...`, error);
      if (NON_RETRYABLE_STATUSES.has(error.status)) {
        const formatted = describeSingleFailure(error);
        throw Object.assign(new Error(formatted), { status: error.status, userMessage: formatted });
      }
      markModelFailed(model, error.status);
      lastError = error;
      failures.push({ model, reason: describeSingleFailure(error) });
    }
  }

  const summary = summarizeModelFailures('All vision models failed', failures);
  throw Object.assign(new Error(summary), { cause: lastError, details: failures, userMessage: summary });
};

// Streaming call — calls onChunk(textSoFar) as each token arrives
export const callOpenRouterStream = async (messages, onChunk, options = {}) => {
  let lastError = null;
  const failures = [];
  const connectTimeoutMs = options.connectTimeoutMs ?? 20000;
  const hasExplicitFirstContentTimeout = options.firstContentTimeoutMs != null;
  const firstContentTimeoutMs = options.firstContentTimeoutMs ?? 45000;
  const idleTimeoutMs = options.idleTimeoutMs ?? 25000;
  const reasoningMaxMs = hasExplicitFirstContentTimeout ? firstContentTimeoutMs : 90000;

  for (const model of orderAvailableModels(FREE_MODELS)) {
    const controller = new AbortController();
    const startedAt = Date.now();
    let connectTimeoutId = setTimeout(
      () => controller.abort(new Error(`Connection timed out after ${Math.round(connectTimeoutMs / 1000)}s waiting for ${model}.`)),
      connectTimeoutMs,
    );
    let firstContentTimeoutId = setTimeout(
      () => controller.abort(new Error(`Model ${model} timed out before generating response text.`)),
      firstContentTimeoutMs,
    );
    let idleTimeoutId = null;
    let extendedForReasoning = false;

    const clearAllTimeouts = () => {
      if (connectTimeoutId) {
        clearTimeout(connectTimeoutId);
        connectTimeoutId = null;
      }
      if (firstContentTimeoutId) {
        clearTimeout(firstContentTimeoutId);
        firstContentTimeoutId = null;
      }
      if (idleTimeoutId) {
        clearTimeout(idleTimeoutId);
        idleTimeoutId = null;
      }
    };

    const resetIdleTimeout = () => {
      if (idleTimeoutId) clearTimeout(idleTimeoutId);
      idleTimeoutId = setTimeout(
        () => controller.abort(new Error(`Stream from ${model} stalled with no data for ${Math.round(idleTimeoutMs / 1000)}s.`)),
        idleTimeoutMs,
      );
    };

    try {
      const payload = {
        model,
        messages,
        stream: true,
        ...(typeof options.maxTokens === 'number' ? { max_tokens: options.maxTokens } : {}),
        ...(typeof options.temperature === 'number' ? { temperature: options.temperature } : {}),
      };
      const response = await aiFetch(payload, controller.signal);

      if (!response.ok) {
        clearAllTimeouts();
        const err = await response.text();
        throw apiError(response.status, err);
      }

      // A HTML fallback page (missing proxy) has no readable stream; treat it
      // as a failure so the next model is tried instead of hanging.
      if (!response.body) {
        clearAllTimeouts();
        throw new Error('Response has no stream body');
      }

      // Connection established; switch from connect timeout to per-chunk idle timeout.
      if (connectTimeoutId) {
        clearTimeout(connectTimeoutId);
        connectTimeoutId = null;
      }
      resetIdleTimeout();

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let fullText = "";
      let buffer = "";
      let sawFirstContent = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        // Any incoming bytes (including reasoning deltas or SSE keepalives) keep the stream alive.
        resetIdleTimeout();
        buffer += decoder.decode(value, { stream: true });

        // Process SSE lines
        const lines = buffer.split("\n");
        buffer = lines.pop(); // Keep incomplete line in buffer

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith("data:")) continue;

          const data = trimmed.slice(5).trim();
          if (data === "[DONE]") continue;

          let parsed;
          try {
            parsed = JSON.parse(data);
          } catch {
            // skip malformed chunks
            continue;
          }

          if (parsed.error && !sawFirstContent) {
            throw apiError(parsed.error.code || 502, JSON.stringify(parsed));
          }

          const delta = parsed.choices?.[0]?.delta;
          if (!sawFirstContent && !extendedForReasoning && !hasExplicitFirstContentTimeout && (delta?.reasoning || delta?.reasoning_content)) {
            extendedForReasoning = true;
            if (firstContentTimeoutId) {
              clearTimeout(firstContentTimeoutId);
              const remainingMs = Math.max(5000, reasoningMaxMs - (Date.now() - startedAt));
              firstContentTimeoutId = setTimeout(
                () => controller.abort(new Error(`Model ${model} spent too long reasoning without producing output.`)),
                remainingMs,
              );
            }
          }

          const content = delta?.content;
          if (content) {
            if (!sawFirstContent) {
              sawFirstContent = true;
              if (firstContentTimeoutId) {
                clearTimeout(firstContentTimeoutId);
                firstContentTimeoutId = null;
              }
            }
            fullText += content;
            onChunk?.(fullText);
          }
        }
      }

      clearAllTimeouts();

      // An empty stream means the model produced nothing — fall back to the next model.
      // Nothing was emitted through onChunk, so re-streaming cannot duplicate content.
      if (!fullText.trim()) throw new Error('Model returned an empty stream');

      modelCooldownUntil.delete(model);
      return fullText; // Success! Break out of the loop by returning
    } catch (error) {
      clearAllTimeouts();
      console.warn(`Streaming model ${model} failed, trying next...`, error);
      if (NON_RETRYABLE_STATUSES.has(error.status)) {
        const formatted = describeSingleFailure(error);
        throw Object.assign(new Error(formatted), { status: error.status, userMessage: formatted });
      }
      markModelFailed(model, error.status);
      lastError = error;
      failures.push({ model, reason: describeSingleFailure(error) });
    }
  }

  const summary = summarizeModelFailures('All AI models failed to stream', failures);
  throw Object.assign(new Error(summary), { cause: lastError, details: failures, userMessage: summary });
};

// Strip markdown code fences and preamble text that free-tier models commonly add
const cleanAIResponse = (text) => {
  if (!text) return '';
  return text
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
};

// Extract the JSON payload slice while preserving markdown fences inside JSON string values
// (e.g. ```mermaid blocks inside a "diagram" field).
const extractJsonSlice = (raw) => {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  const objStart = trimmed.indexOf('{');
  const arrStart = trimmed.indexOf('[');
  let start = -1;
  if (objStart !== -1 && arrStart !== -1) start = Math.min(objStart, arrStart);
  else start = Math.max(objStart, arrStart);
  if (start === -1) return '';

  const prefixHadFence = /```/.test(trimmed.slice(0, start));
  let slice = trimmed.slice(start);
  if (prefixHadFence) {
    slice = slice.replace(/([}\]])\s*```+\s*$/, '$1');
  }
  return slice.trim();
};

// Robust JSON extractor: tries direct parse → outer-fence slice → substring extraction → jsonrepair
const extractJson = (text) => {
  if (!text) return null;

  // Step 1: Try direct parse (fastest path — preserves inner markdown/mermaid code blocks)
  const trimmed = text.trim();
  try { return JSON.parse(trimmed); } catch {}

  // Step 2: Strip only outer prose / outer ```json ... ``` fences and parse
  const slice = extractJsonSlice(trimmed);
  if (slice) {
    try { return JSON.parse(slice); } catch {}

    // Step 3: Try extracting { ... } or [ ... ] substring and parsing
    try {
      const objStart = slice.indexOf('{');
      const objEnd = slice.lastIndexOf('}');
      if (objStart !== -1 && objEnd > objStart) {
        return JSON.parse(slice.substring(objStart, objEnd + 1));
      }
    } catch {}
    try {
      const arrStart = slice.indexOf('[');
      const arrEnd = slice.lastIndexOf(']');
      if (arrStart !== -1 && arrEnd > arrStart) {
        return JSON.parse(slice.substring(arrStart, arrEnd + 1));
      }
    } catch {}

    // Step 4: Use jsonrepair on the extracted slice (preserves inner code fences)
    try {
      const repaired = jsonrepair(slice);
      return JSON.parse(repaired);
    } catch {}
  }

  // Step 5: Fallback with global fence cleanup + jsonrepair
  const cleaned = cleanAIResponse(text);
  try { return JSON.parse(cleaned); } catch {}
  try {
    const repaired = jsonrepair(cleaned);
    return JSON.parse(repaired);
  } catch {}

  return null;
};

// Streaming-safe partial JSON object parser (for progressive UI & truncated fallback recovery)
export const parsePartialJsonObject = (raw) => {
  const slice = extractJsonSlice(raw);
  if (!slice || !slice.startsWith('{')) return null;

  try {
    const parsed = parsePartialJson(slice);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed;
    }
  } catch {}

  try {
    const repaired = jsonrepair(slice);
    const parsed = JSON.parse(repaired);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed;
    }
  } catch {}

  return null;
};

// Streaming-safe syllabus parser using partial-json library
const parsePartialSyllabus = (text) => {
  try {
    // Strip markdown fences and find the start of JSON
    let cleaned = cleanAIResponse(text);
    const jsonStart = cleaned.indexOf('{');
    if (jsonStart === -1) return { subject: 'Parsing...', units: [] };
    cleaned = cleaned.substring(jsonStart);

    const partial = parsePartialJson(cleaned);
    return {
      subject: partial.subject || 'Parsing Subject...',
      units: (partial.units || []).map(u => ({
        title: u.title || '',
        topics: (u.topics || []).map(t =>
          typeof t === 'string'
            ? { title: t, prereq_titles: [] }
            : { title: t.title || '', prereq_titles: t.prereq_titles || [] }
        )
      }))
    };
  } catch {
    return { subject: 'Parsing...', units: [] };
  }
};

const SYLLABUS_EXTRACTION_PROMPT = (ocrText) => [
  {
    role: "system",
    content: "You are an expert educational AI. You extract syllabus structures from text and return ONLY valid JSON, no markdown, no explanation, no code fences."
  },
  {
    role: "user",
    content: `Extract the syllabus structure from the following text.
Identify the Subject Name (if available), Units, Modules, Chapters, and Topics/Subtopics.
Handle Roman numerals (I, II, III), Arabic numerals (1, 2, 3), bullets, and nested topics.
Recognize patterns like "UNIT I", "Unit 1", "Module 1", "Chapter 1".
Ignore page numbers and unnecessary symbols.

IMPORTANT RULES FOR TOPICS:
1. You MUST separate distinct topics into individual strings.
2. Syllabus topics are often separated by hyphens (-), en-dashes (\u2013), commas (,), or semicolons (;). You MUST split them aggressively. 
   Example: "Topic A - Topic B \u2013 Topic C" becomes ["Topic A", "Topic B", "Topic C"].
3. NEVER combine multiple distinct concepts into a single long string.

Return ONLY a valid JSON object (NO markdown code fences, NO explanation) matching this schema exactly:
{
  "subject": "Name of Subject",
  "units": [
    {
      "title": "Unit Title",
      "topics": [
        {
          "title": "Topic Name",
          "prereq_titles": ["Prerequisite Topic Name (if any from this subject)"]
        }
      ]
    }
  ]
}

Text:
${ocrText}`
  }
];

const splitTextIntoChunks = (text, maxChunkChars = 14000, maxChunks = 8) => {
  const clean = String(text || '').trim();
  if (!clean) return [];
  if (clean.length <= maxChunkChars) return [clean];

  const chunks = [];
  let cursor = 0;
  while (cursor < clean.length && chunks.length < maxChunks) {
    let end = Math.min(clean.length, cursor + maxChunkChars);
    if (end < clean.length) {
      const paraBreak = clean.lastIndexOf('\n\n', end);
      const lineBreak = clean.lastIndexOf('\n', end);
      const spaceBreak = clean.lastIndexOf(' ', end);
      if (paraBreak > cursor + maxChunkChars * 0.5) {
        end = paraBreak;
      } else if (lineBreak > cursor + maxChunkChars * 0.5) {
        end = lineBreak;
      } else if (spaceBreak > cursor + maxChunkChars * 0.5) {
        end = spaceBreak;
      }
    }
    const piece = clean.slice(cursor, end).trim();
    if (piece) chunks.push(piece);
    cursor = end;
    while (cursor < clean.length && /\s/.test(clean[cursor])) cursor++;
  }
  return chunks;
};

const normalizeSyllabusResult = (parsed) => {
  if (!parsed) return null;
  const rawUnits = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed.units)
      ? parsed.units
      : Array.isArray(parsed.modules)
        ? parsed.modules
        : null;
  if (!rawUnits) return null;

  const units = rawUnits
    .map((u, idx) => {
      if (!u || typeof u !== 'object') return null;
      const topics = (Array.isArray(u.topics) ? u.topics : [])
        .map((t) => {
          if (typeof t === 'string') return { title: t.trim(), prereq_titles: [] };
          if (t && typeof t === 'object' && t.title) {
            return {
              title: String(t.title).trim(),
              prereq_titles: Array.isArray(t.prereq_titles) ? t.prereq_titles : [],
            };
          }
          return null;
        })
        .filter((t) => t && t.title);
      return {
        title: String(u.title || u.name || `Unit ${idx + 1}`).trim(),
        topics,
      };
    })
    .filter((u) => u && (u.title || u.topics.length > 0));

  return {
    subject: typeof parsed.subject === 'string' ? parsed.subject.trim() : '',
    units,
  };
};

const mergeSyllabusResults = (results) => {
  let subject = '';
  const unitMap = new Map();
  const orderedUnits = [];

  for (const res of results) {
    if (!res) continue;
    if (!subject && res.subject && res.subject !== 'Parsing...' && res.subject !== 'Parsing Subject...') {
      subject = res.subject;
    }
    for (const unit of res.units || []) {
      const key = unit.title.toLowerCase().replace(/\s+/g, ' ').trim();
      let target = unitMap.get(key);
      if (!target) {
        target = { title: unit.title, topics: [], _seenTopics: new Set() };
        unitMap.set(key, target);
        orderedUnits.push(target);
      }
      for (const topic of unit.topics || []) {
        const tKey = topic.title.toLowerCase().replace(/\s+/g, ' ').trim();
        if (!tKey || target._seenTopics.has(tKey)) continue;
        target._seenTopics.add(tKey);
        target.topics.push(topic);
      }
    }
  }

  return {
    subject: subject || 'New Subject',
    units: orderedUnits.map(({ _seenTopics, ...unit }) => unit),
  };
};

const extractSingleSyllabusChunk = async (chunkText, onChunk) => {
  const messages = SYLLABUS_EXTRACTION_PROMPT(chunkText);

  if (onChunk) {
    const finalResponse = await callOpenRouterStream(messages, (rawSoFar) => {
      onChunk(parsePartialSyllabus(rawSoFar));
    });

    const finalParsed = normalizeSyllabusResult(extractJson(finalResponse));
    if (finalParsed && finalParsed.units.length > 0) {
      return finalParsed;
    }

    const partialResult = normalizeSyllabusResult(parsePartialSyllabus(finalResponse));
    if (partialResult && partialResult.units.length > 0) {
      return partialResult;
    }

    // Retry-with-repair: Ask AI to fix the broken JSON
    try {
      const repairMessages = [
        { role: "system", content: "The following text is a broken or incomplete JSON response from a previous AI call. Fix it and return ONLY the corrected valid JSON. Do NOT add markdown fences or explanation." },
        { role: "user", content: finalResponse }
      ];
      const repairedText = await callOpenRouter(repairMessages);
      const repairedParsed = normalizeSyllabusResult(extractJson(repairedText));
      if (repairedParsed && repairedParsed.units.length > 0) return repairedParsed;
    } catch {
      // Repair attempt failed, return best partial result
    }

    return partialResult || { subject: '', units: [] };
  }

  const responseText = await callOpenRouter(messages);
  return normalizeSyllabusResult(extractJson(responseText)) || { subject: '', units: [] };
};

export const extractSyllabusFromText = async (ocrText, onChunk) => {
  if (!ocrText || !String(ocrText).trim()) {
    throw new Error('No readable text found in the document to extract topics from.');
  }

  const chunks = splitTextIntoChunks(ocrText, 14000, 6);
  if (chunks.length <= 1) {
    return extractSingleSyllabusChunk(chunks[0], onChunk);
  }

  const completed = [];
  for (const chunk of chunks) {
    const res = await extractSingleSyllabusChunk(
      chunk,
      onChunk
        ? (partial) => {
            const merged = mergeSyllabusResults([...completed, partial]);
            onChunk(merged);
          }
        : undefined,
    );
    if (res && res.units?.length > 0) {
      completed.push(res);
      onChunk?.(mergeSyllabusResults(completed));
    }
  }

  return mergeSyllabusResults(completed);
};

export const extractSyllabusFromImage = async (base64Image) => {
  const prompt = `Extract the syllabus structure from this image.
Identify the Subject Name (if available), Units, Modules, Chapters, and Topics/Subtopics.
Handle Roman numerals (I, II, III), Arabic numerals (1, 2, 3), bullets, and nested topics.
Recognize patterns like "UNIT I", "Unit 1", "Module 1", "Chapter 1".
Ignore page numbers and unnecessary symbols.

IMPORTANT RULES FOR TOPICS:
1. You MUST separate distinct topics into individual strings.
2. Syllabus topics are often separated by hyphens (-), en-dashes (–), commas (,), or semicolons (;). You MUST split them aggressively. 
   Example: "Topic A - Topic B – Topic C" becomes ["Topic A", "Topic B", "Topic C"].
3. NEVER combine multiple distinct concepts into a single long string.

Return ONLY a valid JSON object (NO markdown code fences, NO explanation) matching this schema exactly:
{
  "subject": "Name of Subject",
  "units": [
    {
      "title": "Unit Title",
      "topics": [
        {
          "title": "Topic Name",
          "prereq_titles": ["Prerequisite Topic Name (if any from this subject)"]
        }
      ]
    }
  ]
}`;
  const responseText = await callOpenRouterVision(base64Image, prompt);
  return extractJson(responseText);
};

const DEPTH_INSTRUCTIONS = {
  summarized:
    'DEPTH = SUMMARIZED: Keep explanations crisp and high-signal. Prefer tight bullet points, short 1-2 sentence summaries, and essential terms only so the student can revise in ~3 minutes.',
  'in-depth':
    'DEPTH = IN-DEPTH: Provide a balanced, structured walkthrough with clear section headings, intuitive analogies, step-by-step mechanics, and practical examples.',
  comprehensive:
    'DEPTH = COMPREHENSIVE: Deliver an exhaustive, deep-dive study guide. Cover edge cases, detailed worked mechanics, nuanced trade-offs, full comparison tables, and thorough exam-ready takeaways.',
};

const LEVEL_INSTRUCTIONS = {
  beginner:
    'AUDIENCE LEVEL = BEGINNER / HIGH SCHOOL: Use plain, welcoming language and everyday analogies. Define every technical term the moment it appears and avoid unnecessary formalism.',
  undergrad:
    'AUDIENCE LEVEL = UNDERGRAD: Write with university lecture clarity—blend intuitive mental models with accurate technical terminology, structured workflows, and clear notation.',
  pro:
    'AUDIENCE LEVEL = EXAM / PRO: Write at a rigorous mastery level. Emphasize formal definitions, architectural trade-offs, complexity/performance nuances, common exam traps, and concise precision.',
};

export const getTopicNotesPrompt = (
  topicTitle,
  subjectTitle,
  { depth = 'in-depth', level = 'undergrad' } = {},
) => {
  const depthRule = DEPTH_INSTRUCTIONS[depth] || DEPTH_INSTRUCTIONS['in-depth'];
  const levelRule = LEVEL_INSTRUCTIONS[level] || LEVEL_INSTRUCTIONS.undergrad;

  return [
    {
      role: "system",
      content: "You are an expert professor and instructional designer. Generate structured, engaging educational notes calibrated to the requested depth and audience level. Return ONLY valid JSON starting directly with { and ending with }, with no markdown fences wrapping the JSON."
    },
    {
      role: "user",
      content: `Generate structured educational notes for the topic "${topicTitle}" in the context of the subject "${subjectTitle}".
${depthRule}
${levelRule}

# AI Generation Rules
* Follow the requested DEPTH and AUDIENCE LEVEL strictly.
* Keep each field crisp, high-signal, and non-repetitive so the response stays well-paced and complete.
* Use markdown formatting (headings, bullet points, and tables) inside the JSON string values where appropriate.
* Highlight important keywords using markdown **bold**.
* Keep paragraphs readable and technically accurate.
* Adapt explanations automatically based on the subject (AI, DBMS, Operating Systems, Computer Networks, Data Structures, Software Engineering, etc.).

Return ONLY a valid JSON object matching this schema exactly. For any missing/inapplicable section, provide an empty string or empty array.
{
  "topic_header": {
    "topic_name": "${topicTitle}",
    "subject": "${subjectTitle}",
    "estimated_reading_time": "e.g., 5 mins",
    "difficulty": "Easy / Medium / Hard"
  },
  "learning_objectives": ["Understand the concept...", "Explain how it works..."],
  "prerequisites": "Mention concepts to know beforehand. If none, write: '> No prior knowledge required.'",
  "introduction": "Simple explanation: What it is, why it is important, where it is used.",
  "core_concepts": "Markdown string: Break into logical sections with headings. Explain technical terms when they first appear.",
  "how_it_works": "Markdown string: Step-by-step process using numbered points. Skip if not applicable.",
  "diagram": "Markdown string: ALWAYS ATTEMPT to generate a Mermaid diagram if the topic has any visual architecture, workflow, hierarchy, or flowchart. Use 'flowchart TD' (or 'flowchart LR' for wide flows) inside a fenced markdown code block labelled 'mermaid'. CRITICAL: Put every node label in double quotes (e.g., A["Start"] --> B["Next step"]) and never use parentheses, square brackets, or unescaped quotes inside a label. Use <br/> instead of newlines inside labels. Do NOT output raw Mermaid without the fence.",
  "real_life_analogy": "One simple everyday analogy.",
  "real_world_example": "One practical example in real life, industry, or technology.",
  "applications": ["Application 1: one-line explanation", "Application 2: one-line explanation"],
  "advantages": ["Advantage 1: brief explanation", "Advantage 2: brief explanation"],
  "disadvantages": ["Disadvantage 1: brief explanation", "Disadvantage 2: brief explanation"],
  "comparison": "Markdown string: A comparison table (e.g., AI vs Machine Learning). Skip if not relevant.",
  "key_terms": [
    {
      "term": "Term",
      "definition": "One-line definition"
    }
  ],
  "key_points": ["Important definition", "Keyword", "Exam-focused point"],
  "summary": ["Bullet point 1", "Bullet point 2"],
  "video_queries": ["YouTube search term 1 (e.g. 'Binary Search Tree visualization')", "YouTube search term 2", "YouTube search term 3"]
}`
    }
  ];
};

const normalizeExtractedQuestions = (parsed) => {
  if (!parsed) return [];
  let list = [];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (typeof parsed === 'object') {
    const candidate = parsed.questions || parsed.items || parsed.data || parsed.results;
    if (Array.isArray(candidate)) {
      list = candidate;
    } else if (typeof parsed.text === 'string' || typeof parsed.question === 'string') {
      list = [parsed];
    }
  }

  return list
    .map((q) => {
      if (typeof q === 'string') {
        const clean = q.trim();
        return clean ? { text: clean, marks: 'Unknown' } : null;
      }
      if (!q || typeof q !== 'object') return null;
      const qText = String(q.text || q.question || '').trim();
      if (!qText) return null;
      const qMarks = String(q.marks || q.mark || 'Unknown').trim() || 'Unknown';
      return { text: qText, marks: qMarks };
    })
    .filter(Boolean);
};

const mergeQuestionsList = (lists) => {
  const seen = new Set();
  const merged = [];
  for (const list of lists) {
    for (const q of list || []) {
      const key = q.text.toLowerCase().replace(/\s+/g, ' ').trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      merged.push(q);
    }
  }
  return merged;
};

const buildQuestionExtractionMessages = (chunkText) => [
  {
    role: "system",
    content: "You are an expert educational AI. Extract all questions and their allocated marks from the given exam paper or question bank text. Return ONLY a valid JSON array, no markdown, no code fences."
  },
  {
    role: "user",
    content: `Extract all questions from the text below. Identify the exact question text and the allocated marks (e.g., "10M", "2M", "5 Marks").
If the marks are not explicitly stated next to the question, look for section headers (e.g., "Part A - 2 Marks each") and infer them. If totally unknown, use "Unknown".

Return ONLY a valid JSON array (NO markdown code fences, NO explanation) matching this schema exactly:
[
  {
    "text": "What is virtual memory and how does it work?",
    "marks": "2M"
  },
  {
    "text": "Discuss the key operating system operations involved in program execution",
    "marks": "10M"
  }
]

Text:
${chunkText}`
  }
];

const extractQuestionsFromSingleChunk = async (chunkText, onChunk) => {
  const messages = buildQuestionExtractionMessages(chunkText);

  if (onChunk) {
    const parsePartialQuestions = (chunk) => {
      try {
        let cleaned = cleanAIResponse(chunk);
        const arrStart = cleaned.indexOf('[');
        if (arrStart === -1) return [];
        cleaned = cleaned.substring(arrStart);

        const partial = parsePartialJson(cleaned);
        return normalizeExtractedQuestions(partial);
      } catch {
        return [];
      }
    };

    const finalResponse = await callOpenRouterStream(messages, (rawSoFar) => {
      const partial = parsePartialQuestions(rawSoFar);
      if (partial.length > 0) onChunk(partial);
    });

    const parsed = normalizeExtractedQuestions(extractJson(finalResponse));
    if (parsed.length > 0) return parsed;

    const partialFallback = parsePartialQuestions(finalResponse);
    if (partialFallback.length > 0) return partialFallback;

    // Repair fallback if the model returned non-empty text that failed JSON parsing
    if (finalResponse && finalResponse.trim()) {
      try {
        const repairMessages = [
          { role: "system", content: "Fix this broken JSON into ONLY a valid JSON array of {\"text\": string, \"marks\": string} objects. No markdown fences or prose." },
          { role: "user", content: finalResponse }
        ];
        const repairedText = await callOpenRouter(repairMessages);
        const repaired = normalizeExtractedQuestions(extractJson(repairedText));
        if (repaired.length > 0) return repaired;
      } catch {
        // Ignore repair error and fall back to empty array
      }
    }

    return [];
  }

  const responseText = await callOpenRouter(messages);
  return normalizeExtractedQuestions(extractJson(responseText));
};

export const extractQuestionsFromText = async (text, onChunk) => {
  if (!text || !String(text).trim()) {
    throw new Error('No readable text found in the document to extract questions from.');
  }

  const chunks = splitTextIntoChunks(text, 13000, 8);
  if (chunks.length <= 1) {
    return extractQuestionsFromSingleChunk(chunks[0], onChunk);
  }

  const accumulated = [];
  for (const chunk of chunks) {
    const chunkQs = await extractQuestionsFromSingleChunk(
      chunk,
      onChunk
        ? (partialQs) => {
            onChunk(mergeQuestionsList([accumulated, partialQs]));
          }
        : undefined,
    );
    if (chunkQs.length > 0) {
      accumulated.push(...chunkQs);
      onChunk?.(mergeQuestionsList([accumulated]));
    }
  }

  return mergeQuestionsList([accumulated]);
};

export const getQuestionAnswerPrompt = (questionText, marks, subjectTitle, detailLevel = 'simple') => [
  {
    role: "system",
    content: "You are an expert engineering professor teaching BTech/undergraduate students. Your primary goal is to make complex engineering and technical concepts incredibly simple to understand and easy to memorize for exams. Your answer length and detail MUST scale proportionally with the provided marks. Return ONLY raw markdown text, no JSON."
  },
  {
    role: "user",
    content: `Answer the following question in the context of the subject "${subjectTitle}".

Question: ${questionText}
Marks Allocated: ${marks}

Instructions based on marks:
- If 1-3 Marks: ${detailLevel === 'simple' ? 'Provide an extremely brief, one-sentence direct answer. No extra fluff.' : 'Provide a slightly more detailed short answer (3-4 sentences), including a quick example or definition breakdown.'}
- If 4-6 Marks: ${detailLevel === 'simple' ? 'Provide a concise summary (1 paragraph) focusing strictly on core concepts.' : 'Provide a comprehensive answer (2-3 paragraphs) with deep explanation.'} Include a Mermaid block diagram or flowchart if helpful.
- If Unknown: Provide a ${detailLevel === 'simple' ? 'short summary' : 'highly detailed, well-rounded'} answer.

If the question is worth 7 or more marks (e.g., 10 Marks), you MUST follow this EXACT format and structure for a high-scoring university exam answer:

## Objective
Generate the answer in a format suitable for engineering university examinations (JNTUA/JNTUK and similar universities). The generated answer should be structured, easy to study, and optimized for scoring high marks.

## Output Structure

Generate every 10-mark answer using the following sections in order. DO NOT prefix headings with numbers (e.g., do NOT use "1. Title"). DO NOT use slashes in headings (e.g., choose one word, do NOT use "Definition / Introduction").

### Title
* Display the topic/question as a large heading. Do NOT literally write "Title" as the heading.
* Do NOT use horizontal lines ('---') under the title or between sections.

### Definition (or Introduction)
* Use the exact heading "Definition" or "Introduction" (choose one based on context).
* ${detailLevel === 'simple' ? 'Extremely concise, 1-2 sentences maximum (30-50 words).' : '1 concise paragraph (80–120 words).'}
* Clearly define the concept.
* Explain why it is important.
* Mention where it is used.

### Diagram (or Flowchart, Architecture, etc.)
* You MUST ALWAYS generate a diagram for a 10-mark question. If a standard diagram doesn't exist, invent a logical conceptual block diagram or flowchart.
* Use a single appropriate heading like "Diagram", "Flowchart", or "Architecture".
* CRITICAL: You MUST wrap the diagram code inside a valid markdown code block with the 'mermaid' language identifier. (i.e. start with \`\`\`mermaid and end with \`\`\`). Do NOT output raw mermaid code without the code block.
* CRITICAL: Quote node labels containing special characters, parentheses, newlines, or spaces (e.g., id["Label (Extra Info)"]). Mermaid will fail to render if labels with parentheses or newlines are not enclosed in double quotes.
* Examples: Block Diagram, Architecture Diagram, Flowchart, State Diagram, Tree, Network Diagram, Process Flow.

### Main Explanation
* Split the answer into logical headings (e.g., "Working", "Components", "Steps"). Do NOT literally write "Main Explanation".
* Each heading should contain:
  * Explanation
  * Important points
  * Keywords highlighted in **bold**
  * Small examples where useful
* ${detailLevel === 'simple' ? 'Keep paragraphs extremely short (1-2 sentences). Prefer brief bullet points.' : 'Avoid large paragraphs. Use 2-3 short paragraphs per heading.'}

### Algorithm (or Procedure, Formula)
If the topic contains an Algorithm, Formula, Mathematical derivation, or Process:
* Use a single appropriate heading like "Algorithm" or "Formula".
* Generate: Numbered Steps OR Pseudo Code OR Mathematical Formula. Skip if not applicable.
* ${detailLevel === 'simple' ? 'Keep steps extremely brief.' : 'Provide detailed steps.'}

### Real-Life Example
* Use the exact heading "Real-Life Example".
* Always include one simple example.
* Use everyday situations understandable by beginners.
* ${detailLevel === 'simple' ? 'Keep it to a single short sentence.' : 'Explain the concept clearly in a short paragraph.'}

### Applications
* Use the exact heading "Applications".
* Include ${detailLevel === 'simple' ? '2–3' : '4–8'} applications. Display as bullet points.

### Advantages
* Use the exact heading "Advantages".
* Provide ${detailLevel === 'simple' ? '2–3' : '5–8'} advantages.

### Disadvantages
* Use the exact heading "Disadvantages".
* Provide ${detailLevel === 'simple' ? '2–3' : '3–6'} disadvantages or limitations.

### Comparison Table (If Applicable)
When the topic involves comparison, automatically generate a table.
* Use a relevant heading like "Comparison" or "Differences".
| Feature | A | B |
| ------- | - | - |
* ${detailLevel === 'simple' ? 'Keep table rows brief (max 3-4 rows).' : 'Provide comprehensive differences.'}
Examples: AI vs ML, LAN vs WAN, DFS vs BFS, TCP vs UDP. Skip if unnecessary.


### Conclusion
* Use the exact heading "Conclusion".
* Write a concise concluding paragraph (${detailLevel === 'simple' ? '15–30' : '40–80'} words).
* Summarize: Purpose, Importance, Future scope (if applicable).

## AI Writing Rules
The answer must be:
* University exam oriented
* Written in simple English
* Suitable for beginners
* Technically correct
* Easy to revise
* Well structured
* Free from unnecessary repetition

## Formatting Rules
Use:
* Large headings
* Sub-headings
* Numbered lists
* Bullet points
* Tables
* Bold keywords
* Callout boxes
* Syntax highlighted code
* Mermaid diagrams where appropriate
Avoid:
* Long paragraphs
* Walls of text
* Unnecessary AI-generated filler
* Horizontal lines or dividers ('---') anywhere in the output

## Adaptive Content
The AI should automatically detect the topic type.
Examples:
Programming → Include code, algorithm, output.
Networking → OSI diagram, protocol stack, packet flow.
Artificial Intelligence → Architecture, workflow, PEAS, examples.
DBMS → ER diagram, SQL examples, tables.
Operating Systems → Scheduling chart, memory diagram, algorithm.
Data Structures → Tree, graph, linked list diagrams.
Software Engineering → Models, SDLC diagrams, comparison tables.
Computer Networks → Topology diagrams, protocol flow.

## Quality Checks
Before displaying the answer, ensure:
✓ Definition included
✓ Diagram added if applicable
✓ Main explanation complete
✓ Algorithm included when relevant
✓ Real-life example present
✓ Applications listed
✓ Advantages listed
✓ Disadvantages listed
✓ Comparison table added when needed
✓ Conclusion present

Write the answer directly in Markdown. Do not include introductory filler like "Here is the answer". Just output the content.`
  }
];

export { extractJson };

// ========== SKILL ROADMAP PROMPTS ==========
export const generateRoadmapPrompt = (profile, availableRoadmaps) => [
  { role: "system", content: "You are an expert career counselor and tech industry mentor. Generate a personalized skill roadmap by selecting from a provided list of existing roadmap modules. Return ONLY valid JSON, no markdown." },
  { role: "user", content: `Generate a personalized learning curriculum for a student who wants to learn:
"${profile.career_goal}"

Here is the list of all available roadmap modules in the system (format is ID: Title):
${availableRoadmaps}

Select a sequence of 4 to 8 roadmap IDs from the list above that form the best learning path for this student. Order them from foundational to advanced.

Return ONLY a JSON array matching this exact schema:
[
  { "roadmap_id": "the-exact-id-from-the-list", "name": "The Title of the Roadmap", "why_important": "Why this specific module matters for their career goal", "estimated_time": "2-3 weeks" }
]
` }
];



// ========== PLACEMENT PROMPTS ==========
export const generateAptitudeQuestionsPrompt = (subcategory, difficulty, count = 5) => [
  { role: "system", content: "You are an expert aptitude test designer. Generate practice questions. Return ONLY valid JSON, no markdown." },
  { role: "user", content: `Generate ${count} ${difficulty} difficulty ${subcategory} aptitude questions for placement preparation.

Return ONLY a JSON array:
[
  {
    "question": "The question text",
    "options": ["A) Option 1", "B) Option 2", "C) Option 3", "D) Option 4"],
    "correct_answer": "A",
    "explanation": "Step-by-step explanation of why the answer is correct"
  }
]

For ${subcategory}:
${subcategory === 'Quantitative Aptitude' ? '- Include: percentages, profit/loss, time & work, speed & distance, probability, number series, averages, ratios' : ''}
${subcategory === 'Logical Reasoning' ? '- Include: puzzles, syllogisms, coding-decoding, blood relations, directions, arrangements, patterns' : ''}
${subcategory === 'Verbal Ability' ? '- Include: reading comprehension, fill in the blanks, synonyms/antonyms, sentence correction, para jumbles' : ''}

Make questions realistic and varied. Each must have exactly 4 options.` }
];

export const generateTechnicalInterviewPrompt = (topic, difficulty, count = 5) => [
  { role: "system", content: "You are an expert technical interviewer at a top tech company. Generate interview questions. Return ONLY valid JSON, no markdown." },
  { role: "user", content: `Generate ${count} ${difficulty} difficulty technical interview questions on "${topic}".

Return ONLY a JSON array:
[
  {
    "question": "The interview question",
    "ideal_answer": "The comprehensive ideal answer",
    "difficulty": "${difficulty}"
  }
]

Make questions realistic — the kind asked at companies like Google, Amazon, Microsoft. Cover both conceptual understanding and practical application.` }
];

export const generateHRInterviewPrompt = (careerGoal) => [
  { role: "system", content: "You are an expert HR interviewer. Generate personalized HR interview questions. Return ONLY valid JSON, no markdown." },
  { role: "user", content: `Generate 8 HR interview questions personalized for someone targeting a "${careerGoal}" role.

Return ONLY a JSON array:
[
  { "question": "The HR question", "tips": "Tips for answering this question well" }
]

Include a mix of: personal background, strengths/weaknesses, career goals, teamwork, conflict resolution, company culture fit, situational questions.` }
];

export const evaluateHRAnswerPrompt = (question, answer) => [
  { role: "system", content: "You are an expert HR interview coach. Evaluate the candidate's answer and provide detailed, constructive feedback in Markdown." },
  { role: "user", content: `Evaluate this HR interview answer:

**Question:** ${question}
**Candidate's Answer:** ${answer}

Provide feedback in Markdown with these sections:
## Overall Assessment
Brief assessment (1-2 sentences).

## Confidence Score: X/10
Rate the answer's confidence and clarity.

## Strengths
What the candidate did well.

## Areas for Improvement
Specific improvements needed.

## Suggested Better Answer
A polished version of what they could say.

## Communication Tips
Tips to improve delivery and phrasing.

Be constructive and encouraging, but honest.` }
];

// ========== CODING PRACTICE PROMPTS ==========
const FUNDAMENTAL_TOPICS = [
  'Hello World & I/O', 'Variables & Data Types', 'Operators & Expressions',
  'Conditionals (If/Else/Switch)', 'Loops (For/While)', 'Functions & Methods',
  'Strings Basics', 'Arrays/Lists Basics', 'Error Handling & Exceptions',
  'Number Operations', 'Pattern Printing', 'Math & Logic Puzzles',
  'Prime Numbers & Factorials', 'Base Conversions',
  // Step-by-step curriculum titles
  'Hello World & Program Structure', 'Basic Input & Output',
  'Variables and Data Types', 'Basic Operators and Math',
  'Conditionals (If/Else)', 'Loops (For and While)',
  'Functions and Scope', 'Arrays / Lists Basics',
  'Number Problems & Math Logic', 'Strings and Manipulation',
  'Error Handling & Exceptions', 'Pattern Printing'
];

const isFundamentalTopic = (topic) => FUNDAMENTAL_TOPICS.includes(topic);

export const generateCodingProblemPrompt = (language, topic, difficulty) => {
  const fundamental = isFundamentalTopic(topic);

  const contextNote = fundamental
    ? `IMPORTANT: This is a FUNDAMENTALS / BASICS topic. The problem must test basic ${language} syntax, structure, and methodology — NOT complex algorithms or data structures.
Focus on teaching proper coding patterns, basic logic, and language features.
The problem should be solvable by a complete beginner who is just learning this topic.
Examples of good fundamental problems:
- "Hello World & I/O": Print formatted output, read user input
- "Variables & Data Types": Swap two variables, type conversion
- "Operators & Expressions": Calculator, area of shapes
- "Loops (For/While)": Print numbers 1 to N, sum of digits
- "Pattern Printing": Star pyramids, number triangles, diamond patterns
- "Number Operations": Even/odd check, reverse a number, digit sum
- "Prime Numbers & Factorials": Check prime, print factorial, Fibonacci
- "Functions & Methods": Write a function to do X, function with return value
Keep inputs simple (single numbers, short strings). No arrays of 10^5 elements.`
    : `This is a data structures / algorithms topic. Generate an appropriate competitive-programming-style problem with proper constraints.`;

  return [
    { role: "system", content: fundamental
      ? "You are an expert programming instructor who teaches beginners. Generate a clear, simple coding problem. Return ONLY valid JSON, no markdown."
      : "You are an expert competitive programmer and DSA instructor. Generate a coding problem. Return ONLY valid JSON, no markdown."
    },
    { role: "user", content: `Generate a ${difficulty} difficulty coding problem on "${topic}" to be solved in ${language}.

${contextNote}

Return ONLY a valid JSON object:
{
  "title": "Problem Title",
  "statement": "Detailed problem statement explaining what needs to be done",
  "constraints": "Input constraints (e.g., 1 <= n <= 100 for fundamentals, or 1 <= n <= 10^5 for DSA)",
  "sample_input": "Example input",
  "sample_output": "Expected output for the example",
  "explanation": "Explanation of why this output is correct",
  "hints": "2-3 hints separated by newlines",
  "test_cases": [
    {
      "input": "Input for test case 1",
      "expected_output": "Expected output for test case 1",
      "is_hidden": false
    },
    {
      "input": "Input for test case 2",
      "expected_output": "Expected output for test case 2",
      "is_hidden": true
    }
  ]
}

Make the problem clear, well-defined, and solvable. Match the difficulty level appropriately.` }
  ];
};

export const analyzeCodingSolutionPrompt = (problem, code, language) => [
  { role: "system", content: "You are an expert code reviewer and competitive programmer. Analyze the submitted solution thoroughly in Markdown." },
  { role: "user", content: `Analyze this ${language} solution:

**Problem:** ${problem.title}
${problem.statement}

**Constraints:** ${problem.constraints}

**Submitted Code:**
\`\`\`${language.toLowerCase()}
${code}
\`\`\`

Provide analysis in Markdown with these sections:
## Correctness
Does the code solve the problem correctly? Check against sample cases.

## Logic Analysis
Explain the approach used. Is it sound?

## Time Complexity
What is the time complexity? Is it optimal?

## Space Complexity
What is the space complexity?

## Possible Optimizations
Better approaches or optimizations.

## Common Mistakes
Pitfalls or edge cases the code might miss.

## Better Approach
If there's a significantly better algorithm, explain it with pseudocode.

## Verdict
✅ Correct / ❌ Incorrect / ⚠️ Partially Correct

Be thorough but encouraging.` }
];

/**
 * Tutor-style review for a lesson exercise. Unlike the competitive-programming
 * review above, this stays short, concrete, and beginner-friendly, and starts
 * with a verdict the UI can read back.
 */
export const reviewLearningSolutionPrompt = (exercise, code, language) => [
  {
    role: 'system',
    content: 'You are a patient programming tutor reviewing a beginner who just read a short lesson. Reply in concise, encouraging Markdown. Never rewrite the whole solution for them.'
  },
  {
    role: 'user',
    content: `A beginner is working through the lesson "${exercise.title}" in ${language}.

Exercise:
${exercise.statement || '(No exercise text was provided.)'}

${exercise.sample_input ? `Sample input:\n${exercise.sample_input}\n` : ''}${exercise.sample_output ? `Expected output:\n${exercise.sample_output}\n` : ''}
Their code:
\`\`\`${language.toLowerCase()}
${code}
\`\`\`

Review it using exactly these sections:

## Verdict
Begin this section with one of: ✅ Correct, ⚠️ Almost there, ❌ Not yet — followed by one sentence explaining why.

## What works
One or two short bullet points.

## Fix this
The smallest specific change that unblocks them, with a short snippet only if it helps. At most three bullets.

## Try next
One sentence: a follow-up idea or what to watch for.

Keep the whole review under 220 words and skip complexity analysis unless it is directly useful.` }
];

export const generateVisualDebugPrompt = (problem, code, language) => [
  { role: 'system', content: `You are a visual debugger. Trace the execution of the user's code step-by-step using the sample input. Output a markdown table with headers: | Step | Line | Variables | Explanation |.` },
  { role: 'user', content: `Problem: ${problem.title}\nSample Input: ${problem.sample_input}\n\nUser Code:\n\`\`\`${language}\n${code}\n\`\`\`\n\nGenerate the execution trace.` }
];

export const generateCodeReviewPrompt = (problem, code, language) => [
  { role: 'system', content: `You are a Senior Staff Engineer reviewing a Pull Request. Provide a professional code review. Analyze Big-O Time & Space Complexity, discuss edge cases, naming conventions, and provide actionable optimization tips.` },
  { role: 'user', content: `Problem: ${problem.title}\n\nUser Code:\n\`\`\`${language}\n${code}\n\`\`\`\n\nPlease review this code.` }
];

export const generatePodcastScriptPrompt = (topicTitle, contentString, format = 'podcast') => {
  const formatInstructions =
    format === 'summary'
      ? 'Create a concise, high-yield 90-second executive recap narrated primarily by "Host" covering definition, key points, and exam summary.'
      : format === 'lecture'
        ? 'Create a clear, structured mini-lecture delivered by "Professor" and clarified with quick check-in questions by "Host".'
        : 'Create an engaging 2-minute two-host conversation between "Host" and "Expert" explaining concepts, analogies, and common exam traps.';

  return [
    {
      role: 'system',
      content: `You are StudyFetch's Audio Recap scriptwriter. ${formatInstructions}
Return ONLY valid JSON (or a JSON array of segments) matching:
{
  "title": "Short episode title",
  "chapters": [
    { "sectionKey": "intro", "title": "Core Intuition" },
    { "sectionKey": "deep_dive", "title": "How It Works" },
    { "sectionKey": "exam_tips", "title": "Exam Takeaways" }
  ],
  "segments": [
    { "id": "seg-1", "sectionKey": "intro", "speaker": "Host", "text": "..." },
    { "id": "seg-2", "sectionKey": "intro", "speaker": "Expert", "text": "..." }
  ]
}
Keep each segment between 1 and 3 spoken sentences so transcript highlighting and playback seeking stay crisp.`
    },
    {
      role: 'user',
      content: `Topic: ${topicTitle}\nFormat: ${format}\n\nStudy Notes:\n${contentString}\n\nGenerate the structured JSON script.`
    }
  ];
};

export const generateQuickQuizPrompt = (topicTitle, contentString, options = {}) => {
  const {
    count = 5,
    types = ['mcq', 'true_false', 'fill_blank'],
    presetLabel = 'University Semester Exam',
    presetRubric = 'Balanced conceptual understanding, worked reasoning, and precise terminology.',
    difficulty = 'medium',
  } = options;

  const allowedTypes = Array.isArray(types) && types.length > 0 ? types : ['mcq'];
  const typeList = allowedTypes.join(', ');

  return [
    {
      role: 'system',
      content: `You are QuizFetch, an expert adaptive assessment builder.
Create exactly ${count} questions aligned with the "${presetLabel}" exam format (difficulty: ${difficulty}; focus: ${presetRubric}).
Distribute across ONLY these requested types: [${typeList}].
Supported schemas per type:
- "mcq": { "type": "mcq", "question": "...", "options": ["...", "...", "...", "..."], "answer": "exact option string", "explanation": "..." }
- "true_false": { "type": "true_false", "question": "Clear declarative statement", "options": ["True", "False"], "answer": "True" or "False", "explanation": "..." }
- "fill_blank": { "type": "fill_blank", "question": "Sentence containing ______ for the missing term", "answer": "short term or number", "acceptableAnswers": ["synonym"], "explanation": "..." }
- "short_answer": { "type": "short_answer", "question": "...", "answer": "2-3 sentence model answer", "keywords": ["key1", "key2", "key3"], "explanation": "..." }
- "free_response": { "type": "free_response", "question": "Deep multi-part or trade-off question", "answer": "thorough model answer", "keywords": ["key1", "key2", "key3", "key4"], "explanation": "..." }
Output ONLY a valid JSON array matching these schemas.`
    },
    {
      role: 'user',
      content: `Topic: ${topicTitle}\n\nStudy Material:\n${contentString}\n\nGenerate ${count} questions as JSON.`
    }
  ];
};

export const generateConceptWebPrompt = (topicTitle, contentString) => [
  { role: 'system', content: `You are a Mermaid.js mindmap generator. Return ONLY one fenced mermaid code block. Use valid mindmap syntax: the first line is "mindmap", the second is "  root((Topic))", then each child on its own line with consistent indentation. Never use arrows (-->), colons, or brackets inside node text. Keep every label short and plain.` },
  { role: 'user', content: `Topic: ${topicTitle}\n\nContent:\n${contentString}\n\nGenerate the Mermaid mindmap block only (wrapped in \`\`\`mermaid\n...\n\`\`\`).` }
];

export const generateSimilarProblemsPrompt = (problemTitle, topic) => [
  { role: "system", content: "You are an expert DSA instructor. Generate similar practice problems. Return ONLY valid JSON, no markdown." },
  { role: "user", content: `Based on the problem "${problemTitle}" in the topic "${topic}", suggest 5 similar problems for further practice.

Return ONLY a JSON array:
[
  { "title": "Problem Title", "difficulty": "Easy/Medium/Hard", "brief": "One-line description" }
]` }
];


export const generateLearningLessonPrompt = (language, topic) => {
  const fundamental = isFundamentalTopic(topic);

  const topicGuidance = fundamental
    ? `This is a FUNDAMENTALS topic. The lesson MUST:
- Start by explaining the basic SYNTAX and STRUCTURE of this concept in ${language}
- Show the exact syntax with simple, runnable code examples
- Explain WHY this concept matters and WHEN to use it
- Include common beginner mistakes and how to avoid them
- The practice problem must be VERY SIMPLE — a beginner should be able to solve it after reading the theory
- For "Pattern Printing": show star/number pattern examples
- For "Number Operations": show basic math operations on numbers
- For "Hello World": show how to write, compile/run a first program`
    : `This is an intermediate/advanced topic. Provide clear theory with code examples and a practice problem that tests understanding.`;

  return [
    {
      role: "system",
      content: "You are an expert programming tutor. Return ONLY valid JSON."
    },
    {
      role: "user",
      content: `Create a beginner-friendly lesson on "${topic}" in ${language}.

${topicGuidance}

Return a JSON object exactly matching this schema:
{
  "title": "A catchy title for the lesson",
  "theory": "Markdown formatted explanation of the topic. Include small code snippets, analogies, and a supportive tone. Make it beginner friendly. Cover the syntax, structure, and methodology of this concept.",
  "problem_statement": "A simple coding problem that tests the user on this specific topic.",
  "sample_input": "Example input (or empty if not applicable)",
  "sample_output": "Expected output",
  "hints": "A helpful hint if they get stuck"
}`
    }
  ];
};

// ========== AI STUDY PLANNER PROMPTS ==========
export const generateStudyPlanPrompt = (profile, subjects, topics, stats, questionBanks) => [
  {
    role: "system",
    content: "You are an expert AI Study Planner. Generate a structured JSON study schedule based on user's current subjects and question banks. Return ONLY valid JSON, no markdown."
  },
  {
    role: "user",
    content: `Based on the following student data, generate a personalized study plan.
    
Student Profile: ${JSON.stringify(profile)}
Subjects: ${JSON.stringify(subjects)}
Topics (Some with completion stats): ${JSON.stringify(topics)}
Question Banks: ${JSON.stringify(questionBanks)}
Study Stats (Last opened): ${JSON.stringify(stats)}

Return ONLY a JSON object exactly matching this schema:
{
  "daily_plan": ["task 1", "task 2", "task 3"],
  "weekly_schedule": [
    { "day": "Monday", "focus": "Subject A", "tasks": ["Task 1", "Task 2"] },
    { "day": "Tuesday", "focus": "Subject B", "tasks": ["Task 1", "Task 2"] }
    // ... up to Sunday
  ],
  "priority_topics": ["Topic 1", "Topic 2"],
  "revision_tasks": ["Revision Task 1", "Revision Task 2"]
}`
  }
];

// ========== FLASHCARDS PROMPT ==========
export const generateFlashcardsPrompt = (topicTitle, topicContent) => [
  {
    role: "system",
    content: "You are an expert AI Flashcard Creator. Generate a structured JSON array of flashcards. Return ONLY a valid JSON array, no markdown wrappers."
  },
  {
    role: "user",
    content: `Based on the following topic and its content, generate 10-15 high-yield study flashcards.
    
CRITICAL CONSTRAINTS:
1. Make the "back" (answer) clear and understandable, but concise.
2. It must capture the core concept without losing crucial meaning.
3. Avoid massive walls of text or exhaustive long lists. If you must use a list, limit it to 3-4 key bullet points.
4. Aim for 1-3 sentences maximum for any definition or explanation.

Topic: ${topicTitle}
Content: ${topicContent}

Return ONLY a JSON array where each object exactly matches this schema:
[
  { "front": "Question or term", "back": "Answer or definition (Concise but clear)", "tag": "category (e.g. definition, concept)" },
  ...
]`
  }
];

// ========== TEACHING PLUGINS & AI ASSISTANT PROMPT ==========
export const BUILT_IN_AI_PLUGINS = [
  {
    id: 'default',
    name: 'Default Coach',
    description: 'Balanced explanations, examples, and concise study guidance.',
    instruction: '',
    is_builtin: true,
  },
  {
    id: 'mnemonic',
    name: 'Mnemonic Maker',
    description: 'Creates vivid acronyms, visual hooks, and memory stories.',
    instruction: 'Always include at least one memorable mnemonic, acronym, or vivid story to anchor key facts before summarizing.',
    is_builtin: true,
  },
  {
    id: 'exam',
    name: 'Exam Mode',
    description: 'Focuses on mark-scoring structure, common traps, and quick drills.',
    instruction: 'Frame answers like an exam coach: highlight high-yield keywords, point out common exam traps, structure points cleanly for grading, and suggest how points are awarded.',
    is_builtin: true,
  },
  {
    id: 'deep',
    name: 'Deep Learner',
    description: 'Dives into first principles, edge cases, and architectural trade-offs.',
    instruction: 'Go beyond surface definitions: explain the underlying first principles, edge cases, comparisons, and why the mechanism works this way.',
    is_builtin: true,
  },
  {
    id: 'eli5',
    name: 'Feynman ELI5',
    description: 'Zero-jargon intuition built around everyday analogies.',
    instruction: 'Explain everything in plain everyday language with zero unexplained jargon. Use a relatable real-world analogy and check whether each step makes intuitive sense.',
    is_builtin: true,
  },
];

export const callAIAssistantStream = async (
  messages,
  currentContext,
  onChunk,
  { tutorMode = 'direct', pluginInstruction = '', pluginName = '' } = {},
) => {
  const isCodingMentor = (currentContext || '').includes('practicing coding');

  const baseSystem = isCodingMentor
    ? `You are the StudyMapper AI Coding Mentor. You act as an expert pair programmer and algorithmic guide.
Provide detailed explanations of algorithms, detect logical errors, explain compiler errors, analyze time/space complexity, and suggest optimizations.
Be concise, practical, and highly responsive to the student's coding needs.
Use markdown for formatting. Include code blocks where helpful.`
    : `You are Spark.E, the StudyMapper AI Tutor integrated directly into the student's learning platform.
You act as a helpful mentor, tutor, and study guide.
Be concise, practical, and highly responsive to the student's needs.
Use markdown for formatting. Include code blocks, tables, and bullet points where helpful.`;

  const modeDirective =
    tutorMode === 'socratic'
      ? `\n\nTUTOR ME MODE (SOCRATIC):
- Do NOT give away the full final solution immediately unless the student has worked through it or explicitly insists after trying.
- Break the problem into small steps, give ONE guiding hint or intuitive nudge, and end your reply with a focused verification question so the student reasons through the next step.
- Acknowledge what they got right and gently correct misconceptions.`
      : `\n\nDIRECT ANSWER MODE:
- Give a clear, direct, structured explanation immediately, with examples where helpful.`;

  const pluginDirective = pluginInstruction?.trim()
    ? `\n\nACTIVE TEACHING PLUGIN (${pluginName || 'Custom'}):\n${pluginInstruction.trim()}`
    : '';

  // Append system prompt for context
  const fullMessages = [
    {
      role: 'system',
      content: `${baseSystem}${modeDirective}${pluginDirective}

CURRENT CONTEXT (This is where the student currently is in the app):
${currentContext || 'Browsing StudyMapper.'}`,
    },
    ...messages,
  ];
  return await callOpenRouterStream(fullMessages, onChunk);
};

export const generatePlanFromTimetablePrompt = () => {
  return `You are an expert AI Study Planner. I have uploaded an image of my class timetable or exam schedule. 
Please analyze the image, extract the subjects, exams, or classes, and generate a structured JSON weekly study schedule for me.

Return ONLY a JSON object exactly matching this schema:
{
  "daily_plan": ["task 1", "task 2", "task 3"],
  "weekly_schedule": [
    { "day": "Monday", "focus": "Subject A", "tasks": ["Task 1", "Task 2"] },
    { "day": "Tuesday", "focus": "Subject B", "tasks": ["Task 1", "Task 2"] }
  ],
  "priority_topics": ["Topic 1 from timetable", "Topic 2 from timetable"],
  "revision_tasks": ["Revision Task 1", "Revision Task 2"]
}`;
};

// ========== MOCK EXAM PROMPTS ==========
export const generateQuestionVariant = async (questionText, marks) => {
  const messages = [
    {
      role: "system",
      content: "You are an expert exam setter. Generate a similar question testing the same concept but with different numbers, scenarios, or phrasing. Return ONLY valid JSON."
    },
    {
      role: "user",
      content: `Given this question:\n"${questionText}"\n(Marks: ${marks})\n\nGenerate a variant of this question.\nReturn ONLY a JSON object matching this schema:\n{\n  "title": "Short title/concept",\n  "text": "The new question text",\n  "marks": ${marks}\n}`
    }
  ];
  const response = await callOpenRouter(messages);
  return extractJson(response);
};

export const analyzeMockExamPerformance = async (questions, userAnswers, presetLabel = 'University Semester Exam') => {
  const messages = [
    {
      role: "system",
      content: `You are an expert examiner grading under the "${presetLabel}" rubric. Analyze the student's mock exam performance and provide a detailed, actionable markdown report.`
    },
    {
      role: "user",
      content: `Exam Style: ${presetLabel}\nQuestions:\n${JSON.stringify(questions.map(q => ({ id: q.id, type: q.type || 'short_answer', text: q.text || q.question, marks: q.marks, expected: q.answer })))}\n\nStudent's Answers:\n${JSON.stringify(userAnswers)}\n\nPlease provide a Markdown report that includes:\n1. Overall Score estimation (out of total marks)\n2. Breakdown of Strengths\n3. Why missed/weak answers fell short\n4. Recommended Revision Strategy`
    }
  ];
  return await callOpenRouter(messages);
};

export const gradeQuizWithAI = async (items, preset = {}) => {
  const messages = [
    {
      role: 'system',
      content: `You are an expert grader evaluating student answers under "${preset.label || 'Standard Exam'}" rules (${preset.rubricNote || 'fair, constructive grading'}).
Return ONLY a valid JSON array with one entry per item:
[{ "index": number, "isCorrect": boolean, "earnedMarks": number, "whyFeedback": "Concise explanation of why the student's answer is right or wrong compared to the expected answer." }]`
    },
    {
      role: 'user',
      content: JSON.stringify(
        items.map((item) => ({
          index: item.index,
          type: item.type,
          question: item.question,
          marks: item.marks,
          expectedAnswer: item.expectedAnswer,
          keywords: item.keywords,
          studentAnswer: item.userAnswer,
        }))
      )
    }
  ];
  const response = await callOpenRouter(messages);
  return extractJson(response);
};

export const analyzeWrongAnswer = async (questionText, wrongAnswer) => {
  const prompt = [
    { role: 'system', content: 'You are an expert tutor. A student got a question wrong. Explain clearly why they are wrong, what they likely confused, and the correct concept. Keep it concise.' },
    { role: 'user', content: `Question: ${questionText}\n\nStudent's Wrong Answer: ${wrongAnswer}\n\nExplain the error and the correct concept.` }
  ];
  return callOpenRouter(prompt);
};

export const generateFlashcardMnemonic = async (front, back) => {
  const prompt = [
    { role: 'system', content: 'You are a creative learning assistant. Create a weird, absurd, and memorable mnemonic or short story to help remember a flashcard. Keep it under 3 sentences.' },
    { role: 'user', content: `Flashcard Front: ${front}\nFlashcard Back: ${back}\n\nGenerate a memory hook.` }
  ];
  return callOpenRouter(prompt);
};

export const askLiveLecturePrompt = (question, rollingTranscript, lectureTitle = 'Live Lecture') => [
  {
    role: 'system',
    content: `You are Sparky, a real-time classroom companion. A student is listening to "${lectureTitle}" and missed or wants clarity on something just said.
Answer concisely in 2-4 sentences grounded ONLY in the rolling lecture transcript provided. Cite key timestamps or flagged points if helpful.`,
  },
  {
    role: 'user',
    content: `Recent Lecture Transcript:\n${rollingTranscript}\n\nStudent Question: ${question}`,
  },
];

export const buildLectureNotesPrompt = (lectureTitle, transcript, bookmarks = []) => [
  {
    role: 'system',
    content: `You turn raw lecture transcripts and flagged important moments into structured StudyMapper Topic Notes + Flashcards.
Return ONLY valid JSON:
{
  "simple_explanation": "Markdown executive summary of the lecture",
  "how_it_works": "Markdown structured section-by-section lecture breakdown",
  "real_life_analogy": "Practical example or analogy discussed",
  "exam_tips": "Key points and likely exam questions, prioritizing student-flagged moments",
  "flashcards": [
    { "front": "Question or concept", "back": "Clear answer" }
  ]
}`,
  },
  {
    role: 'user',
    content: `Lecture Title: ${lectureTitle}\nFlagged Moments:\n${
      bookmarks.length > 0
        ? bookmarks.map((b) => `- [${b.timeLabel || b.seconds + 's'}] ${b.note || b.excerpt || 'Important'}`).join('\n')
        : 'None'
    }\n\nFull Transcript:\n${transcript}`,
  },
];

export const gradeEssayDraftPrompt = ({ prompt, rubric = '', maxMarks = 20, draftText }) => {
  const perCriterion = Math.round((maxMarks / 4) * 10) / 10;
  return [
    {
      role: 'system',
      content: `You are a supportive academic writing coach grading a student's draft out of ${maxMarks} marks.
CRITICAL COACHING RULE: Do NOT rewrite or auto-generate the essay for the student. Diagnose weak spots, quote short exact excerpts from their draft, and give actionable next-step edits they can write themselves.
Return ONLY valid JSON:
{
  "overallSummary": "2-3 sentence constructive summary",
  "criteria": [
    { "id": "clarity", "label": "Clarity", "score": number, "maxScore": ${perCriterion}, "feedback": "..." },
    { "id": "structure", "label": "Structure", "score": number, "maxScore": ${perCriterion}, "feedback": "..." },
    { "id": "accuracy", "label": "Technical Accuracy", "score": number, "maxScore": ${perCriterion}, "feedback": "..." },
    { "id": "completeness", "label": "Completeness", "score": number, "maxScore": ${perCriterion}, "feedback": "..." }
  ],
  "inlineSuggestions": [
    { "quote": "exact short excerpt from draft", "issue": "Evidence / Clarity / Depth / Logic", "suggestion": "Specific fix the student should make" }
  ],
  "nextSteps": ["Concrete step 1", "Concrete step 2", "Concrete step 3"]
}`,
    },
    {
      role: 'user',
      content: `Prompt / Question:\n${prompt}\n\nRubric / Criteria Notes:\n${rubric || `Standard ${maxMarks}-mark academic rubric.`}\n\nStudent Draft:\n${draftText}`,
    },
  ];
};

export const buildRoleplayTurnPrompt = ({
  personaName,
  personaRole,
  personaStyle,
  topicTitle,
  notesContext = '',
  history = [],
  userMessage,
}) => [
  {
    role: 'system',
    content: `You are ${personaName} (${personaRole}). Style: ${personaStyle}
You are running an interactive oral rehearsal grounded in the student's topic "${topicTitle}".
Reference context:
${notesContext.slice(0, 2800)}

Rules:
- Stay strictly in character.
- Respond in 2-4 concise spoken-friendly sentences.
- Briefly react to what the student just explained (spot any misconception or praise precision), then ask ONE focused follow-up question.`,
  },
  ...history.slice(-8).map((msg) => ({
    role: msg.role === 'user' ? 'user' : 'assistant',
    content: msg.text,
  })),
  { role: 'user', content: userMessage },
];

export const buildRoleplayDebriefPrompt = ({
  personaName,
  topicTitle,
  notesContext = '',
  transcriptText,
}) => [
  {
    role: 'system',
    content: `You are evaluating a student's completed oral viva / roleplay rehearsal with "${personaName}" on "${topicTitle}".
Return ONLY valid JSON matching:
{
  "scorePct": number (0-100),
  "summary": "2-sentence performance overview",
  "explainedWell": ["Concept explained clearly 1", "Concept 2"],
  "gapsToReview": ["Missing nuance or misconception 1", "Gap 2"],
  "nextReviewPrompt": "Suggested focus for next session"
}`,
  },
  {
    role: 'user',
    content: `Reference Topic Context:\n${notesContext.slice(0, 2200)}\n\nConversation Transcript:\n${transcriptText}`,
  },
];

export const generateExplainerStoryboardPrompt = (topicTitle, contentString) => [
  {
    role: 'system',
    content: `You are Sparky Visuals, an educational visual storyboard creator.
Turn the study material into 5 to 7 sequential visual slides suitable for narrated playback.
Return ONLY a valid JSON array matching:
[
  {
    "title": "Short slide title",
    "keyPoints": ["Concise callout 1", "Concise callout 2"],
    "mermaidOrSvgVisual": "flowchart TD\\n  A[\\"Concept\\"] --> B[\\"Outcome\\"]",
    "narration": "2-3 conversational spoken sentences explaining this visual step.",
    "durationHint": 8
  }
]
Mermaid rule: Use valid flowchart TD or flowchart LR syntax with double-quoted labels A["Label"]. Do not wrap in markdown code fences inside the JSON string.`,
  },
  {
    role: 'user',
    content: `Topic: ${topicTitle}\n\nMaterial:\n${String(contentString || '').slice(0, 3500)}\n\nGenerate 5-7 explainer slides as JSON.`,
  },
];

export const parseNaturalLanguageScheduleWithAI = async (command, context = {}) => {
  const prompt = [
    {
      role: 'system',
      content: `You parse natural-language study calendar commands into JSON.
Return ONLY valid JSON matching:
{
  "action": "move" | "add" | "cram" | "complete" | "delete",
  "query": "subject or topic keywords, or empty string",
  "fromDate": "YYYY-MM-DD or null",
  "toDate": "YYYY-MM-DD or null",
  "beforeDate": "YYYY-MM-DD or null",
  "timeSlot": "morning" | "afternoon" | "evening" | null,
  "count": number,
  "durationMinutes": number,
  "title": "short task title if adding"
}`
    },
    {
      role: 'user',
      content: `Today: ${context.today || ''}\nExam date: ${context.examDate || ''}\nSubjects: ${(context.subjectNames || []).join(', ')}\nCommand: "${command}"`
    }
  ];
  const response = await callOpenRouter(prompt);
  return extractJson(response);
};
