// Browser Web Worker client for Cactus Mirage (mirage.cact, 21.6 MB local VLM/OCR).
// Decodes image files in the page via createImageBitmap + canvas, transfers packed RGB
// to a dedicated module Web Worker, and caches the weights in IndexedDB.

const MODEL_URLS = ['/models/mirage.cact'];
const MAX_IMAGE_SIDE = 4096;
const LOAD_TIMEOUT_MS = 90000;
const INFER_TIMEOUT_MS = 45000;

let workerInstance = null;
let loadPromise = null;
let nextJobId = 1;
const pendingJobs = new Map();
const progressListeners = new Set();

export const isMirageSupported = () =>
  typeof Worker !== 'undefined' &&
  typeof createImageBitmap === 'function' &&
  (typeof OffscreenCanvas !== 'undefined' || typeof document !== 'undefined');

const notifyProgress = (pct, label) => {
  for (const listener of progressListeners) {
    try {
      listener(pct, label);
    } catch {
      // ignore listener errors
    }
  }
};

const rejectAllJobs = (err) => {
  for (const [, job] of pendingJobs) {
    clearTimeout(job.timer);
    job.reject(err);
  }
  pendingJobs.clear();
};

const resetWorker = () => {
  if (workerInstance) {
    try {
      workerInstance.terminate();
    } catch {
      // ignore
    }
  }
  workerInstance = null;
  loadPromise = null;
};

const ensureWorkerLoaded = (onProgress) => {
  if (!isMirageSupported()) {
    return Promise.reject(new Error('Mirage local vision is not supported in this environment.'));
  }

  if (loadPromise) return loadPromise;

  if (typeof onProgress === 'function') {
    progressListeners.add(onProgress);
  }

  loadPromise = new Promise((resolve, reject) => {
    let settled = false;
    const loadTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      const err = new Error('Timed out loading Mirage model weights.');
      resetWorker();
      rejectAllJobs(err);
      reject(err);
    }, LOAD_TIMEOUT_MS);

    try {
      workerInstance = new Worker(new URL('../mirage/browser-worker.js', import.meta.url), {
        type: 'module',
      });
    } catch (err) {
      clearTimeout(loadTimer);
      loadPromise = null;
      reject(err);
      return;
    }

    workerInstance.onerror = (event) => {
      const err = new Error(event?.message || 'Mirage Web Worker failed.');
      if (!settled) {
        settled = true;
        clearTimeout(loadTimer);
        resetWorker();
        reject(err);
      }
      rejectAllJobs(err);
    };

    workerInstance.onmessage = ({ data: ev }) => {
      if (!ev) return;

      if (ev.id != null) {
        const job = pendingJobs.get(ev.id);
        if (!job) return;

        if (ev.type === 'stage') {
          if (ev.stage === 'perceive') job.onProgress?.(60, 'Scanning image with Mirage...');
          else if (ev.stage === 'decode') job.onProgress?.(80, 'Reading extracted details...');
          return;
        }
        if (ev.type === 'result') {
          pendingJobs.delete(ev.id);
          clearTimeout(job.timer);
          job.onProgress?.(100, 'Done');
          job.resolve(ev.result);
          return;
        }
        if (ev.type === 'error') {
          pendingJobs.delete(ev.id);
          clearTimeout(job.timer);
          job.reject(new Error(ev.error || 'Mirage inference failed.'));
        }
        return;
      }

      if (ev.type === 'progress') {
        const pct = ev.total > 0 ? Math.min(50, Math.round((ev.loaded / ev.total) * 50)) : 25;
        notifyProgress(pct, 'Loading Mirage (21.6 MB)...');
      } else if (ev.type === 'stage' && ev.stage === 'init') {
        notifyProgress(55, 'Preparing Mirage weights...');
      } else if (ev.type === 'ready') {
        if (!settled) {
          settled = true;
          clearTimeout(loadTimer);
          notifyProgress(60, 'Mirage ready');
          resolve();
        }
      } else if (ev.type === 'fatal') {
        if (!settled) {
          settled = true;
          clearTimeout(loadTimer);
          const err = new Error(ev.error || 'Failed to initialize Mirage.');
          resetWorker();
          reject(err);
        }
      }
    };

    workerInstance.postMessage({ type: 'load', urls: MODEL_URLS });
  }).finally(() => {
    if (typeof onProgress === 'function') {
      progressListeners.delete(onProgress);
    }
  });

  return loadPromise;
};

/**
 * Decode any browser-supported image Blob/File (PNG, JPEG, WebP, etc.) into
 * EXIF-oriented packed RGB `{ data: Uint8Array, width, height }`.
 */
export const decodeImageBlobToRGB = async (blob, maxSide = MAX_IMAGE_SIDE) => {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  try {
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const width = Math.max(1, Math.round(bmp.width * scale));
    const height = Math.max(1, Math.round(bmp.height * scale));
    const canvas =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(width, height)
        : Object.assign(document.createElement('canvas'), { width, height });
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D context is unavailable.');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, width, height);

    const rgba = ctx.getImageData(0, 0, width, height).data;
    const data = new Uint8Array(width * height * 3);
    for (let i = 0, j = 0; j < data.length; i += 4, j += 3) {
      data[j] = rgba[i];
      data[j + 1] = rgba[i + 1];
      data[j + 2] = rgba[i + 2];
    }
    return { data, width, height };
  } finally {
    bmp.close?.();
  }
};

const boxIoU = (a, b) => {
  const x1 = Math.max(a[0], b[0]);
  const y1 = Math.max(a[1], b[1]);
  const x2 = Math.min(a[2], b[2]);
  const y2 = Math.min(a[3], b[3]);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (inter <= 0) return 0;
  const areaA = Math.max(1, (a[2] - a[0]) * (a[3] - a[1]));
  const areaB = Math.max(1, (b[2] - b[0]) * (b[3] - b[1]));
  return inter / (areaA + areaB - inter);
};

/**
 * Deduplicate overlapping Mirage text proposals (mirage-js runs NMS on objects
 * but not on text boxes), then sort into top-to-bottom, left-to-right reading order.
 */
export const formatMirageTextLines = (textItems = [], iouThreshold = 0.45) => {
  if (!Array.isArray(textItems) || textItems.length === 0) return '';

  const candidates = textItems
    .map((item) => ({
      text: String(item?.string || '').trim(),
      bbox: Array.isArray(item?.bbox) && item.bbox.length === 4 ? item.bbox : [0, 0, 0, 0],
      score: typeof item?.score === 'number' ? item.score : 1,
    }))
    .filter((item) => item.text.length > 0)
    .sort((a, b) => b.score - a.score);

  const kept = [];
  for (const item of candidates) {
    if (kept.some((k) => boxIoU(k.bbox, item.bbox) > iouThreshold)) continue;
    kept.push(item);
  }

  const valid = kept.map((item) => {
    const [x1, y1, _x2, y2] = item.bbox;
    return {
      text: item.text,
      x1,
      y1,
      yCenter: (y1 + y2) / 2,
      height: Math.max(8, Math.abs(y2 - y1)),
    };
  });

  if (valid.length === 0) return '';

  valid.sort((a, b) => a.yCenter - b.yCenter || a.x1 - b.x1);

  const avgHeight = valid.reduce((sum, item) => sum + item.height, 0) / valid.length;
  const rowTolerance = Math.max(10, avgHeight * 0.6);

  const rows = [];
  for (const item of valid) {
    const lastRow = rows[rows.length - 1];
    if (lastRow && Math.abs(item.yCenter - lastRow.yCenter) <= rowTolerance) {
      lastRow.items.push(item);
      lastRow.yCenter =
        lastRow.items.reduce((sum, entry) => sum + entry.yCenter, 0) / lastRow.items.length;
    } else {
      rows.push({ yCenter: item.yCenter, items: [item] });
    }
  }

  return rows
    .map((row) =>
      row.items
        .sort((a, b) => a.x1 - b.x1)
        .map((entry) => entry.text)
        .join(' '),
    )
    .join('\n')
    .trim();
};

const runMirageJob = async (imageBlob, options, onProgress) => {
  await ensureWorkerLoaded(onProgress);
  const image = await decodeImageBlobToRGB(imageBlob);
  const id = nextJobId++;

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingJobs.delete(id);
      reject(new Error('Mirage inference timed out.'));
    }, INFER_TIMEOUT_MS);

    pendingJobs.set(id, { resolve, reject, timer, onProgress });
    workerInstance.postMessage(
      { type: 'describe', id, image, options },
      [image.data.buffer],
    );
  });
};

/**
 * Fast local OCR using Mirage's vision encoder + text detector + CTC reader
 * (skips the autoregressive scene decoder).
 */
export const extractTextWithMirage = async (imageFile, onProgress) => {
  const result = await runMirageJob(
    imageFile,
    {
      sections: ['text'],
      fields: ['bbox', 'score'],
      text_conf: 0.35,
      max_text_lines: 32,
    },
    onProgress,
  );

  return formatMirageTextLines(result?.text || []);
};

/**
 * Full Mirage structured image understanding (scene, objects, OCR text, relations).
 */
export const describeImageWithMirage = async (
  imageFile,
  options = { sections: ['scene', 'objects', 'text', 'relations'], fields: ['bbox', 'score', 'position', 'description'] },
  onProgress,
) => {
  return runMirageJob(imageFile, options, onProgress);
};

export const preloadMirage = async (onProgress) => {
  await ensureWorkerLoaded(onProgress);
};
