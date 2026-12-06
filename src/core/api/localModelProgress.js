const FORMATTED_ERROR_PREFIXES = [
  'Model download failed',
  'Local model unavailable',
  'WebGPU initialization failed',
  'Could not load the local model',
  'ONNX Runtime failed',
  'Could not load the ONNX WebAssembly runtime',
  'Model initialization failed',
  'Download/initialization stopped unexpectedly',
];

/**
 * Formats a byte count into a human-readable size string.
 * @param {number} bytes
 * @returns {string}
 */
export const formatBytes = (bytes) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / (1024 ** index);
  const decimals = index === 0 ? 0 : index >= 3 ? 2 : 1;
  return `${value.toFixed(decimals)} ${units[index]}`;
};

/**
 * Extracts a readable message from any thrown error, event, number, or string.
 * @param {unknown} error
 * @returns {string}
 */
export const extractErrorReason = (error) => {
  if (error == null) return '';
  if (typeof error === 'string') return error.trim();
  if (typeof error === 'number' || typeof error === 'bigint') return String(error);

  if (typeof error === 'object') {
    if (Array.isArray(error.errors) && error.errors.length > 0) {
      const inner = error.errors.map(extractErrorReason).filter(Boolean);
      if (inner.length > 0) return inner.join('; ');
    }
    if ('reason' in error && error.reason !== undefined) {
      return extractErrorReason(error.reason);
    }
    if ('error' in error && error.error && error.error !== error) {
      const nested = extractErrorReason(error.error);
      if (nested) return nested;
    }

    const name = typeof error.name === 'string' && error.name !== 'Error' ? error.name : '';
    const message = typeof error.message === 'string' ? error.message.trim() : '';
    const status = typeof error.status === 'number' ? `HTTP ${error.status}` : '';
    const cause = error.cause ? extractErrorReason(error.cause) : '';
    const location = typeof error.filename === 'string' && error.filename
      ? `${error.filename}${error.lineno ? `:${error.lineno}` : ''}`
      : '';

    const parts = [];
    if (name && message && !message.startsWith(name)) parts.push(`${name}: ${message}`);
    else if (message) parts.push(message);
    else if (name) parts.push(name);
    if (status && !parts.some((p) => p.includes(status))) parts.push(status);
    if (cause && !parts.some((p) => p.includes(cause))) parts.push(`cause: ${cause}`);
    if (!parts.length && location) parts.push(`Worker error at ${location}`);

    if (parts.length) return parts.join(' — ');

    if (typeof Event !== 'undefined' && error instanceof Event) {
      return '';
    }
    if (Object.keys(error).length === 1 && 'isTrusted' in error) {
      return '';
    }

    try {
      const json = JSON.stringify(error);
      if (json && json !== '{}') return json;
    } catch {
      // ignore circular structures
    }

    const str = String(error).trim();
    return /^\[object\s+[^\]]+\]$/.test(str) ? '' : str;
  }

  return String(error).trim();
};

/**
 * Builds an actionable user-facing explanation for a local model download or load failure.
 * @param {unknown} error
 * @param {{ phase?: string, file?: string | null, loadedBytes?: number, totalBytes?: number, online?: boolean, hint?: string }} [context]
 * @returns {string}
 */
export const formatLocalModelError = (error, context = {}) => {
  const extracted = extractErrorReason(error);
  if (FORMATTED_ERROR_PREFIXES.some((prefix) => extracted.startsWith(prefix))) {
    return extracted;
  }

  const hint = typeof context.hint === 'string' ? context.hint.trim() : '';
  const raw = extracted || hint;
  const { phase, file, loadedBytes = 0, totalBytes = 0, online } = context;
  const fileNote = file ? ` while loading ${file}` : '';
  const progressNote = totalBytes > 0 && loadedBytes > 0 && loadedBytes < totalBytes
    ? ` (${formatBytes(loadedBytes)} / ${formatBytes(totalBytes)} downloaded)`
    : '';
  const lower = raw.toLowerCase();

  if (online === false) {
    return `Model download failed${fileNote}${progressNote}: your device appears to be offline.${raw ? ` (${raw})` : ''} Reconnect to the internet and retry.`;
  }

  if (/quotaexceedederror|ns_error_dom_quota_reached|quota/i.test(raw)) {
    return `Model download failed${fileNote}${progressNote}: browser storage is full (${raw}). Free up disk space or clear cached site data and retry.`;
  }

  if (/fp16|does not support fp16/i.test(raw)) {
    return `Local model unavailable on this GPU: WebGPU fp16 shader support is required (${raw}).`;
  }

  if (/webgpu|requestadapter|gpuoutofmemory|device lost|vk_error_out_of_device_memory|no available backend/i.test(lower)) {
    return `WebGPU initialization failed${progressNote}: ${raw}. Try closing other GPU-intensive tabs or check WebGPU support in your browser.`;
  }

  if (/out of memory|array buffer allocation failed|oom|memory access out of bounds/i.test(lower)) {
    return `Could not load the local model${fileNote}${progressNote}: browser ran out of memory (${raw}). Close other tabs to free RAM and retry.`;
  }

  if (/^\d+$/.test(raw)) {
    const detail = hint ? ` (${hint})` : '';
    return `ONNX Runtime failed with internal error code ${raw}${fileNote}${progressNote}${detail} — often caused by insufficient RAM/VRAM or WebGPU initialization failure.`;
  }

  if (/429|too many requests/i.test(lower)) {
    return `Model download failed${fileNote}${progressNote}: Hugging Face rate-limited the request (${raw}). Wait a moment and retry.`;
  }

  if (/401|403|404|modelfilenotfounderror/i.test(lower)) {
    return `Model download failed${fileNote}${progressNote}: required model file could not be accessed (${raw}).`;
  }

  if (/500|502|503|504/.test(lower) && /http|error \(5\d\d\)|huggingface/i.test(lower)) {
    return `Model download failed${fileNote}${progressNote}: Hugging Face returned a server error (${raw}). Please retry in a moment.`;
  }

  if (/jsdelivr|onnxruntime-web|\.wasm/i.test(lower) && /fetch|network|load|import/i.test(lower)) {
    return `Could not load the ONNX WebAssembly runtime (${raw}). Check if a firewall, ad-blocker, or proxy is blocking cdn.jsdelivr.net.`;
  }

  if (/stalled|timed out|timeout/i.test(lower)) {
    return `Model download failed${fileNote}${progressNote}: ${raw}. Check your internet connection and retry.`;
  }

  if (/failed to fetch|networkerror|load failed|err_internet|err_connection|err_content_length|err_network|network error|aborted/i.test(lower)) {
    return `Model download failed${fileNote}${progressNote}: network connection to Hugging Face was interrupted (${raw}). Check your connection and retry.`;
  }

  if (!raw) {
    return `Download/initialization stopped unexpectedly${fileNote}${progressNote}: the browser worker terminated without returning an error message (commonly caused by low RAM/VRAM or an interrupted connection).`;
  }

  const stage = phase === 'initializing' ? 'Model initialization failed' : 'Could not load the local model';
  const extraHint = hint && hint !== raw ? ` (${hint})` : '';
  return `${stage}${fileNote}${progressNote}: ${raw}${extraHint}`;
};

/**
 * Formats a concise whole-model loading status line.
 * @param {{ progress?: number, loadedBytes?: number, totalBytes?: number, phase?: string }} status
 * @returns {string}
 */
export const formatWholeModelStatus = ({ progress = 0, loadedBytes = 0, totalBytes = 0, phase = 'downloading' }) => {
  const sizeText = totalBytes > 0
    ? `${formatBytes(loadedBytes)} / ${formatBytes(totalBytes)}`
    : loadedBytes > 0
      ? formatBytes(loadedBytes)
      : '';

  if (phase === 'paused') {
    if (totalBytes > 0) return `Download paused · ${progress}% (${sizeText})`;
    if (sizeText) return `Download paused (${sizeText})`;
    return 'Download paused';
  }
  if (phase === 'initializing') {
    return sizeText ? `Initializing WebGPU model… (${sizeText})` : 'Initializing WebGPU model…';
  }
  if (totalBytes > 0) {
    return `Downloading model… ${progress}% (${sizeText})`;
  }
  if (loadedBytes > 0) {
    return `Downloading model… ${sizeText}`;
  }
  return 'Preparing model files…';
};

/**
 * Tracks whole-model download progress across all Transformers.js progress events.
 * @returns {{
 *   handleEvent: (event: Record<string, any>) => {
 *     progress: number,
 *     loadedBytes: number,
 *     totalBytes: number,
 *     phase: string,
 *     currentFile: string | null,
 *   },
 *   getSnapshot: () => {
 *     progress: number,
 *     loadedBytes: number,
 *     totalBytes: number,
 *     phase: string,
 *     currentFile: string | null,
 *   },
 *   setPhase: (phase: string) => void,
 * }}
 */
export const createWholeProgressTracker = () => {
  const files = new Map();
  let currentFile = null;
  let maxProgress = 0;
  let phase = 'downloading';
  let hasManifest = false;

  const ensureFile = (file) => {
    if (!file) return null;
    if (!files.has(file)) {
      files.set(file, { loaded: 0, total: 0, done: false });
    }
    return files.get(file);
  };

  const getSnapshot = () => {
    let loadedBytes = 0;
    let totalBytes = 0;

    for (const entry of files.values()) {
      const total = entry.total > 0 ? entry.total : 0;
      const loaded = total > 0 ? Math.min(entry.loaded, total) : entry.loaded;
      totalBytes += total;
      loadedBytes += loaded;
    }

    // Small pre-manifest files like config.json must not latch the whole bar to 100%.
    const readyForPercent = hasManifest || totalBytes >= 1024 * 1024;
    if (readyForPercent && totalBytes > 0) {
      const rawProgress = loadedBytes >= totalBytes
        ? 100
        : Math.min(99, Math.round((loadedBytes / totalBytes) * 100));
      if (rawProgress > maxProgress) {
        maxProgress = rawProgress;
      }
    }

    const effectivePhase = phase === 'paused'
      ? 'paused'
      : (hasManifest && totalBytes > 0 && loadedBytes >= totalBytes) || phase === 'initializing'
        ? 'initializing'
        : 'downloading';

    return {
      progress: readyForPercent ? maxProgress : 0,
      loadedBytes,
      totalBytes,
      phase: effectivePhase,
      currentFile,
    };
  };

  const handleEvent = (event) => {
    if (!event || typeof event !== 'object') return getSnapshot();

    if (event.status === 'progress_total') {
      if (!hasManifest) {
        hasManifest = true;
        maxProgress = 0;
      }
      if (event.files && typeof event.files === 'object') {
        for (const [file, info] of Object.entries(event.files)) {
          const entry = ensureFile(file);
          if (!entry || !info) continue;
          const total = Number(info.total) || 0;
          const loaded = Number(info.loaded) || 0;
          if (total > entry.total) entry.total = total;
          if (loaded > entry.loaded) entry.loaded = loaded;
          if (entry.total > 0 && entry.loaded >= entry.total) entry.done = true;
        }
      } else if (Number(event.total) > 0) {
        const entry = ensureFile('__total__');
        entry.total = Math.max(entry.total, Number(event.total) || 0);
        entry.loaded = Math.max(entry.loaded, Number(event.loaded) || 0);
      }
      return getSnapshot();
    }

    const file = typeof event.file === 'string' && event.file ? event.file : null;
    if (file) {
      currentFile = file;
      const entry = ensureFile(file);

      if (event.status === 'progress') {
        const total = Number(event.total) || 0;
        const loaded = Number(event.loaded) || 0;
        if (total > entry.total) entry.total = total;
        if (loaded > entry.loaded) entry.loaded = loaded;
        if (entry.total > 0 && entry.loaded >= entry.total) entry.done = true;
      } else if (event.status === 'done') {
        entry.done = true;
        if (entry.total > 0) {
          entry.loaded = entry.total;
        }
      }
    }

    return getSnapshot();
  };

  return {
    handleEvent,
    getSnapshot,
    setPhase: (nextPhase) => {
      phase = nextPhase;
    },
  };
};
