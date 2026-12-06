import {
  formatLocalModelError,
  formatWholeModelStatus,
} from './localModelProgress.js';

const statusListeners = new Set();
const requests = new Map();

let worker = null;
let loadPromise = null;
let nextRequestId = 1;
let status = {
  state: 'idle',
  progress: 0,
  loadedBytes: 0,
  totalBytes: 0,
  phase: 'idle',
  currentFile: null,
  message: 'Model not loaded',
  error: '',
};

const publishStatus = (nextStatus) => {
  status = { ...status, ...nextStatus };
  statusListeners.forEach((listener) => listener(status));
};

const rejectRequests = (error) => {
  requests.forEach(({ reject }) => reject(error));
  requests.clear();
};

const resetWorker = () => {
  worker?.terminate();
  worker = null;
};

const failLoad = (reason) => {
  const error = new Error(reason);
  console.error('[LocalModel]', reason);
  publishStatus({
    state: 'error',
    phase: 'error',
    message: reason,
    error: reason,
  });
  loadPromise?.reject(error);
  loadPromise = null;
  rejectRequests(error);
  resetWorker();
};

const getWorker = () => {
  if (worker) return worker;
  if (typeof Worker === 'undefined') throw new Error('This browser cannot run the local model in a Web Worker.');
  if (typeof navigator === 'undefined' || !navigator.gpu) {
    throw new Error('This browser or device does not support WebGPU. Use the cloud Explain Simpler action instead.');
  }

  worker = new Worker(new URL('./localModel.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data?.type === 'progress') {
      if (status.state === 'paused' && !data.force) return;
      const progress = Number(data.progress) || 0;
      const loadedBytes = Number(data.loadedBytes) || 0;
      const totalBytes = Number(data.totalBytes) || 0;
      const phase = data.phase || 'downloading';
      const currentFile = data.file || null;
      publishStatus({
        state: 'loading',
        progress,
        loadedBytes,
        totalBytes,
        phase,
        currentFile,
        message: formatWholeModelStatus({ progress, loadedBytes, totalBytes, phase }),
        error: '',
      });
      return;
    }
    if (data?.type === 'paused') {
      const progress = Number(data.progress ?? status.progress) || 0;
      const loadedBytes = Number(data.loadedBytes ?? status.loadedBytes) || 0;
      const totalBytes = Number(data.totalBytes ?? status.totalBytes) || 0;
      const currentFile = data.file || status.currentFile;
      publishStatus({
        state: 'paused',
        progress,
        loadedBytes,
        totalBytes,
        phase: 'paused',
        currentFile,
        message: formatWholeModelStatus({ progress, loadedBytes, totalBytes, phase: 'paused' }),
        error: '',
      });
      return;
    }
    if (data?.type === 'ready') {
      const totalBytes = status.totalBytes || status.loadedBytes;
      publishStatus({
        state: 'ready',
        progress: 100,
        loadedBytes: totalBytes,
        totalBytes,
        phase: 'ready',
        currentFile: null,
        message: 'Local model ready',
        error: '',
      });
      loadPromise?.resolve();
      loadPromise = null;
      return;
    }
    if (data?.type === 'load-error') {
      const reason = data.error || formatLocalModelError(null, {
        phase: status.phase,
        file: status.currentFile,
        loadedBytes: status.loadedBytes,
        totalBytes: status.totalBytes,
        online: typeof navigator !== 'undefined' ? navigator.onLine : true,
      });
      failLoad(reason);
      return;
    }
    const request = requests.get(data?.id);
    if (!request) return;
    if (data.type === 'token') {
      request.onToken?.(data.token);
      return;
    }
    requests.delete(data.id);
    if (data.type === 'complete') request.resolve();
    else request.reject(new Error(data.error || 'Local explanation failed.'));
  };
  worker.onerror = (event) => {
    const reason = formatLocalModelError(event, {
      phase: status.phase,
      file: status.currentFile,
      loadedBytes: status.loadedBytes,
      totalBytes: status.totalBytes,
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    });
    failLoad(reason);
  };
  worker.onmessageerror = () => {
    const reason = formatLocalModelError(new Error('Failed to deserialize worker response.'), {
      phase: status.phase,
      file: status.currentFile,
      loadedBytes: status.loadedBytes,
      totalBytes: status.totalBytes,
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    });
    failLoad(reason);
  };
  return worker;
};

export const getLocalModelStatus = () => status;

export const subscribeLocalModelStatus = (listener) => {
  statusListeners.add(listener);
  return () => statusListeners.delete(listener);
};

export const pauseLocalModelDownload = () => {
  if (status.state !== 'loading' || status.phase !== 'downloading' || !worker) return;
  publishStatus({
    state: 'paused',
    phase: 'paused',
    message: formatWholeModelStatus({
      progress: status.progress,
      loadedBytes: status.loadedBytes,
      totalBytes: status.totalBytes,
      phase: 'paused',
    }),
  });
  worker.postMessage({ type: 'pause' });
};

export const resumeLocalModelDownload = () => {
  if (status.state === 'ready') return Promise.resolve();
  if (status.state === 'paused' && worker && loadPromise) {
    publishStatus({
      state: 'loading',
      phase: 'downloading',
      message: formatWholeModelStatus({
        progress: status.progress,
        loadedBytes: status.loadedBytes,
        totalBytes: status.totalBytes,
        phase: 'downloading',
      }),
    });
    worker.postMessage({ type: 'resume' });
    return loadPromise.promise;
  }
  return preloadLocalModel();
};

export const preloadLocalModel = () => {
  if (status.state === 'ready') return Promise.resolve();
  if (status.state === 'paused') return resumeLocalModelDownload();
  if (loadPromise) return loadPromise.promise;

  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  loadPromise = { promise, resolve, reject };
  publishStatus({
    state: 'loading',
    progress: 0,
    loadedBytes: 0,
    totalBytes: 0,
    phase: 'downloading',
    currentFile: null,
    message: 'Starting local model…',
    error: '',
  });
  try {
    getWorker().postMessage({ type: 'load' });
  } catch (error) {
    const reason = formatLocalModelError(error, {
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    });
    console.error('[LocalModel]', reason);
    loadPromise.reject(new Error(reason));
    loadPromise = null;
    publishStatus({ state: 'error', phase: 'error', message: reason, error: reason });
  }
  return promise;
};

export const explainWithLocalModel = async (topic, text, onToken) => {
  await preloadLocalModel();
  const id = nextRequestId++;
  return new Promise((resolve, reject) => {
    requests.set(id, { resolve, reject, onToken });
    try {
      worker.postMessage({ type: 'explain', id, topic, text });
    } catch (error) {
      requests.delete(id);
      reject(error);
    }
  });
};
