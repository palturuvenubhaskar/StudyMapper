const statusListeners = new Set();
const requests = new Map();

let worker = null;
let loadPromise = null;
let nextRequestId = 1;
let status = { state: 'idle', progress: 0, message: 'Model not loaded' };

const publishStatus = (nextStatus) => {
  status = { ...status, ...nextStatus };
  statusListeners.forEach((listener) => listener(status));
};

const rejectRequests = (error) => {
  requests.forEach(({ reject }) => reject(error));
  requests.clear();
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
      publishStatus({ state: 'loading', progress: data.progress, message: data.message });
      return;
    }
    if (data?.type === 'ready') {
      publishStatus({ state: 'ready', progress: 100, message: 'Local model ready' });
      loadPromise?.resolve();
      loadPromise = null;
      return;
    }
    if (data?.type === 'load-error') {
      const error = new Error(data.error);
      publishStatus({ state: 'error', message: data.error });
      loadPromise?.reject(error);
      loadPromise = null;
      rejectRequests(error);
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
    const error = new Error(event.message || 'The local model worker stopped unexpectedly.');
    publishStatus({ state: 'error', message: error.message });
    loadPromise?.reject(error);
    loadPromise = null;
    rejectRequests(error);
    worker?.terminate();
    worker = null;
  };
  return worker;
};

export const getLocalModelStatus = () => status;

export const subscribeLocalModelStatus = (listener) => {
  statusListeners.add(listener);
  return () => statusListeners.delete(listener);
};

export const preloadLocalModel = () => {
  if (status.state === 'ready') return Promise.resolve();
  if (loadPromise) return loadPromise.promise;

  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  loadPromise = { promise, resolve, reject };
  publishStatus({ state: 'loading', progress: 0, message: 'Starting local model…' });
  try {
    getWorker().postMessage({ type: 'load' });
  } catch (error) {
    loadPromise.reject(error);
    loadPromise = null;
    publishStatus({ state: 'error', message: error.message });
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
