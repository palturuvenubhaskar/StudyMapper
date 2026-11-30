// Server-side ingestion proxy for YouTube transcripts and web articles.
// Deployed as a Vercel Node function and mounted under /api/ingest in vite.config.js.

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const sendJson = (res, status, payload) => {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    res.status(status).json(payload);
    return;
  }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
};

const readRequestBody = (req) =>
  new Promise((resolve, reject) => {
    if (req.body !== undefined && req.body !== null) {
      resolve(req.body);
      return;
    }
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });

export const isSafePublicHttpUrl = (rawUrl) => {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    return { ok: false, error: 'Please enter a valid http(s) URL.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http:// and https:// URLs are supported.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host === '0.0.0.0' ||
    host === '[::1]' ||
    host === '::1' ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    /^\[fe80:/i.test(host)
  ) {
    return { ok: false, error: 'Private or local network URLs cannot be fetched.' };
  }

  return { ok: true, url: parsed.toString(), parsed };
};

export const extractYouTubeVideoId = (rawUrl) => {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^www\.|^m\./i, '').toLowerCase();
  let candidate = null;

  if (host === 'youtu.be') {
    candidate = parsed.pathname.split('/').filter(Boolean)[0] || null;
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (parsed.pathname === '/watch') {
      candidate = parsed.searchParams.get('v');
    } else {
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (['shorts', 'embed', 'live', 'v'].includes(parts[0]) && parts[1]) {
        candidate = parts[1];
      }
    }
  }

  return candidate && /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
};

const decodeEntities = (text) =>
  String(text || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)));

const formatTimestamp = (seconds) => {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

export const paginateTextChunks = (text, maxCharsPerPage = 1600) => {
  const clean = String(text || '').trim();
  if (!clean) return [];
  const paragraphs = clean.split(/\n{2,}/);
  const pages = [];
  let buffer = '';

  for (const para of paragraphs) {
    if (buffer && buffer.length + para.length + 2 > maxCharsPerPage) {
      pages.push({ page: pages.length + 1, text: buffer.trim() });
      buffer = para;
    } else {
      buffer = buffer ? `${buffer}\n\n${para}` : para;
    }
  }
  if (buffer.trim()) {
    pages.push({ page: pages.length + 1, text: buffer.trim() });
  }
  return pages;
};

const extractBalancedJsonAfter = (source, marker) => {
  const idx = source.indexOf(marker);
  if (idx === -1) return null;
  const start = source.indexOf('{', idx);
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(source.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
};

export const parseYouTubeCaptions = (rawPayload) => {
  if (!rawPayload) return [];

  // JSON3 transcript payload
  if (typeof rawPayload === 'object' && Array.isArray(rawPayload.events)) {
    return rawPayload.events
      .filter((ev) => Array.isArray(ev.segs) && ev.segs.some((s) => s.utf8?.trim()))
      .map((ev) => ({
        startSec: Math.floor((ev.tStartMs || 0) / 1000),
        text: ev.segs.map((s) => s.utf8 || '').join('').replace(/\s+/g, ' ').trim(),
      }))
      .filter((seg) => seg.text);
  }

  // XML timedtext fallback
  const xmlText = String(rawPayload || '');
  const matches = [...xmlText.matchAll(/<text\b[^>]*start="([^"]+)"[^>]*>([\s\S]*?)<\/text>/g)];
  return matches
    .map((m) => ({
      startSec: Math.floor(parseFloat(m[1]) || 0),
      text: decodeEntities(m[2].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim(),
    }))
    .filter((seg) => seg.text);
};

export const extractReadableArticleFromHtml = (html, sourceUrl = '') => {
  const raw = String(html || '');
  const ogTitle =
    raw.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
    raw.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)?.[1];
  const docTitle = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const h1Title = raw.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]?.replace(/<[^>]+>/g, '');

  const title = decodeEntities((ogTitle || h1Title || docTitle || sourceUrl || 'Web Article').trim())
    .replace(/\s+/g, ' ')
    .trim();

  // Strip non-content boilerplate blocks
  const cleaned = raw
    .replace(/<(script|style|noscript|iframe|svg|nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  const articleMatch = cleaned.match(/<article\b[\s\S]*?>([\s\S]*?)<\/article>/i);
  const mainMatch = cleaned.match(/<main\b[\s\S]*?>([\s\S]*?)<\/main>/i);
  const bodyMatch = cleaned.match(/<body\b[\s\S]*?>([\s\S]*?)<\/body>/i);

  let region = articleMatch?.[1] || mainMatch?.[1] || bodyMatch?.[1] || cleaned;
  if (articleMatch?.[1] && articleMatch[1].replace(/<[^>]+>/g, '').trim().length < 200 && mainMatch?.[1]) {
    region = mainMatch[1];
  }

  const withBreaks = region
    .replace(/<\/(p|div|section|li|tr|h[1-6]|blockquote|pre)>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const decoded = decodeEntities(withBreaks)
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    title,
    fullText: decoded,
    pages: paginateTextChunks(decoded, 1600),
  };
};

async function ingestYouTube(videoId, sourceUrl) {
  const watchRes = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=en`, {
    headers: {
      'User-Agent': USER_AGENT,
      'Accept-Language': 'en-US,en;q=0.9',
    },
    signal: AbortSignal.timeout(12000),
  });

  if (!watchRes.ok) {
    throw Object.assign(new Error(`Unable to reach YouTube (HTTP ${watchRes.status}).`), { status: 502 });
  }

  const html = await watchRes.text();
  const player =
    extractBalancedJsonAfter(html, 'var ytInitialPlayerResponse =') ||
    extractBalancedJsonAfter(html, 'ytInitialPlayerResponse =');

  if (!player) {
    throw Object.assign(new Error('Could not read video metadata from YouTube.'), { status: 422 });
  }

  const playStatus = player.playabilityStatus?.status;
  if (playStatus && playStatus !== 'OK') {
    throw Object.assign(
      new Error(player.playabilityStatus?.reason || 'This YouTube video is unavailable or private.'),
      { status: 422 },
    );
  }

  const tracks = player.captions?.playerCaptionsTracklistRenderer?.captionTracks;
  if (!Array.isArray(tracks) || tracks.length === 0) {
    throw Object.assign(
      new Error('This YouTube video does not have captions or transcripts available.'),
      { status: 422 },
    );
  }

  const preferredTrack =
    tracks.find((t) => /^en/i.test(t.languageCode) && t.kind !== 'asr') ||
    tracks.find((t) => /^en/i.test(t.languageCode)) ||
    tracks[0];

  const captionUrl = new URL(preferredTrack.baseUrl);
  captionUrl.searchParams.set('fmt', 'json3');

  const capRes = await fetch(captionUrl.toString(), {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(12000),
  });
  if (!capRes.ok) {
    throw Object.assign(new Error('Could not download the video caption track.'), { status: 502 });
  }

  const rawCaptionText = await capRes.text();
  let segments = [];
  try {
    segments = parseYouTubeCaptions(JSON.parse(rawCaptionText));
  } catch {
    segments = parseYouTubeCaptions(rawCaptionText);
  }

  if (segments.length === 0) {
    throw Object.assign(
      new Error('No spoken transcript text was found in this video’s captions.'),
      { status: 422 },
    );
  }

  const formattedLines = segments.map((s) => `[${formatTimestamp(s.startSec)}] ${s.text}`);
  const fullText = formattedLines.join('\n');
  const pages = [];
  for (let i = 0; i < formattedLines.length; i += 14) {
    pages.push({
      page: pages.length + 1,
      text: formattedLines.slice(i, i + 14).join('\n'),
    });
  }

  const title = player.videoDetails?.title || `YouTube Video (${videoId})`;
  return {
    kind: 'youtube',
    title,
    videoId,
    sourceUrl,
    fullText,
    pages,
  };
}

async function ingestWebArticle(safeUrl) {
  const res = await fetch(safeUrl, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(12000),
  });

  if (!res.ok) {
    throw Object.assign(new Error(`URL returned HTTP ${res.status}.`), { status: 422 });
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (
    contentType &&
    !contentType.includes('text/html') &&
    !contentType.includes('application/xhtml+xml') &&
    !contentType.includes('text/plain')
  ) {
    throw Object.assign(
      new Error(`Unsupported content type (${contentType}). Try uploading the file directly instead.`),
      { status: 422 },
    );
  }

  const finalCheck = isSafePublicHttpUrl(res.url || safeUrl);
  if (!finalCheck.ok) {
    throw Object.assign(new Error(finalCheck.error), { status: 400 });
  }

  const rawBody = await res.text();
  if (contentType.includes('text/plain')) {
    const clean = rawBody.trim();
    if (clean.length < 20) {
      throw Object.assign(new Error('The URL returned too little text to study.'), { status: 422 });
    }
    return {
      kind: 'web',
      title: finalCheck.parsed.hostname,
      sourceUrl: res.url || safeUrl,
      fullText: clean,
      pages: paginateTextChunks(clean, 1600),
    };
  }

  const extracted = extractReadableArticleFromHtml(rawBody, res.url || safeUrl);
  if (!extracted.fullText || extracted.fullText.length < 40) {
    throw Object.assign(
      new Error('Could not extract readable text from this page (it may require sign-in or JavaScript rendering).'),
      { status: 422 },
    );
  }

  return {
    kind: 'web',
    title: extracted.title,
    sourceUrl: res.url || safeUrl,
    fullText: extracted.fullText,
    pages: extracted.pages,
  };
}

export default async function handler(req, res) {
  res.setHeader('x-ingest-proxy', 'studymapper');

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  let payload;
  try {
    const raw = await readRequestBody(req);
    payload = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw;
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON request body' });
    return;
  }

  const urlCheck = isSafePublicHttpUrl(payload?.url);
  if (!urlCheck.ok) {
    sendJson(res, 400, { error: urlCheck.error });
    return;
  }

  try {
    const videoId = extractYouTubeVideoId(urlCheck.url);
    const result = videoId
      ? await ingestYouTube(videoId, urlCheck.url)
      : await ingestWebArticle(urlCheck.url);

    sendJson(res, 200, result);
  } catch (err) {
    const status = err?.status || 502;
    sendJson(res, status, {
      error: err?.message || 'Could not fetch this URL. Check that it is public and reachable.',
    });
  }
}
