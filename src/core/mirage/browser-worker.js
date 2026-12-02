// Browser Web Worker (type: 'module'): downloads mirage.cact once, keeps it in
// IndexedDB, and runs the whole model on the device.
//
//   const w = new Worker(new URL('./browser-worker.js', import.meta.url), { type: 'module' });
//   w.postMessage({ type: 'load', urls: ['/models/mirage.cact'] });   // -> progress..., ready
//   w.postMessage({ type: 'describe', id, image: { data, width, height }, options });
//   // -> stage, token..., result (or error), each tagged with id
//
// The image must already be decoded to packed RGB (createImageBitmap + canvas).
import { Mirage } from './mirage.js';
import { describeWithEvents } from './stream.js';
import { REVISION, SIZE, SHA256, URL_ } from './weights-info.js';

const DB = 'mirage-js', STORE = 'weights', KEY = `mirage.cact@${REVISION}`;
let model = null, loading = null;

function idb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function idbGet() {
  try {
    const db = await idb();
    return await new Promise((resolve) => {
      const q = db.transaction(STORE).objectStore(STORE).get(KEY);
      q.onsuccess = () => resolve(q.result ?? null);
      q.onerror = () => resolve(null);
    });
  } catch { return null; }
}
async function idbPut(buf) {
  try {
    const db = await idb();
    await new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).clear();
      tx.objectStore(STORE).put(buf, KEY);
      tx.oncomplete = tx.onerror = tx.onabort = resolve;
    });
  } catch { /* private mode or quota: run without the cache */ }
}

async function fetchWeights(url) {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${res.status} ${url}`);
  const total = Number(res.headers.get('content-length')) || SIZE;
  const out = new Uint8Array(SIZE);
  const reader = res.body.getReader();
  let n = 0, last = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (n + value.length > SIZE) throw new Error(`unexpected size from ${url}`);
    out.set(value, n); n += value.length;
    const now = Date.now();
    if (now - last > 100) { last = now; postMessage({ type: 'progress', loaded: n, total }); }
  }
  if (n !== SIZE) throw new Error(`incomplete download from ${url} (${n} of ${SIZE} bytes)`);
  // crypto.subtle only exists in secure contexts (https or localhost); over plain LAN http the size check stands alone
  if (self.crypto?.subtle) {
    const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', out))].map((b) => b.toString(16).padStart(2, '0')).join('');
    if (h !== SHA256) throw new Error(`checksum mismatch for ${url}`);
  }
  return out;
}

async function load(urls) {
  const t0 = Date.now();
  let bytes = null, cached = false;
  const hit = await idbGet();
  if (hit && hit.byteLength === SIZE) { bytes = new Uint8Array(hit); cached = true; }
  if (!bytes) {
    const errors = [];
    for (const u of [...(urls || []), URL_]) {
      try { bytes = await fetchWeights(u); break; } catch (e) { errors.push(e.message); }
    }
    if (!bytes) throw new Error(`could not download the weights: ${errors.join('; ')}`);
    postMessage({ type: 'progress', loaded: SIZE, total: SIZE });
    await idbPut(bytes.buffer.slice(0));
  }
  postMessage({ type: 'stage', stage: 'init' });
  const t1 = Date.now();
  model = new Mirage(bytes);
  postMessage({ type: 'ready', cached, download_ms: t1 - t0, init_ms: Date.now() - t1 });
}

self.onmessage = async ({ data: msg }) => {
  if (msg.type === 'load') {
    loading ??= load(msg.urls).catch((e) => { loading = null; postMessage({ type: 'fatal', error: e.message }); });
    return;
  }
  if (msg.type === 'clear') {
    try { const db = await idb(); db.transaction(STORE, 'readwrite').objectStore(STORE).clear(); } catch { /* ignore */ }
    postMessage({ type: 'cleared' });
    return;
  }
  if (msg.type === 'describe') {
    const { id } = msg;
    if (!model) return postMessage({ id, type: 'error', error: 'model not loaded yet' });
    const t0 = Date.now();
    try {
      describeWithEvents(model, msg.image, msg.options, (ev) => {
        if (ev.type === 'result') ev = { ...ev, meta: { ...ev.meta, total_ms: Date.now() - t0 } };
        postMessage({ id, ...ev });
      });
    } catch (e) {
      postMessage({ id, type: 'error', error: e.message });
    }
  }
};
