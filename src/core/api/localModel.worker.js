import {
  AutoProcessor,
  Qwen3_5ForConditionalGeneration,
  TextStreamer,
  env,
} from '@huggingface/transformers';
import {
  createWholeProgressTracker,
  formatLocalModelError,
} from './localModelProgress.js';

const MODEL_ID = 'onnx-community/Qwen3.5-0.8B-ONNX';
const MODEL_REVISION = 'c0d619322dad7c4441a8841a53fc59772ddddcc0';
const STALL_TIMEOUT_MS = 45000;
const MAX_RANGE_RETRIES = 3;

let processor;
let model;
let loading;
let activeTracker = null;
let loadErrorReported = false;
let isPaused = false;
let lastConsoleHint = '';

const pauseWaiters = new Set();
const onPauseListeners = new Set();
const baseFetch = (env.fetch || globalThis.fetch).bind(globalThis);

const waitIfPaused = () => {
  if (!isPaused) return Promise.resolve();
  return new Promise((resolve) => {
    pauseWaiters.add(resolve);
  });
};

const setPausedState = (paused) => {
  if (isPaused === paused) return;
  isPaused = paused;
  if (paused) {
    onPauseListeners.forEach((cb) => cb());
  } else {
    pauseWaiters.forEach((resolve) => resolve());
    pauseWaiters.clear();
  }
};

const pausableFetch = async (input, init = {}) => {
  await waitIfPaused();

  const url = typeof input === 'string' ? input : input?.url || String(input);
  const method = (init?.method || (typeof input === 'object' && input?.method) || 'GET').toUpperCase();
  const baseHeaders = new Headers(init?.headers || (typeof input === 'object' ? input?.headers : undefined));
  const hasRange = baseHeaders.has('Range');

  const response = await baseFetch(input, init);
  if (method !== 'GET' || hasRange || response.status !== 200 || !response.body) {
    return response;
  }

  const totalLength = Number(response.headers.get('content-length')) || 0;
  if (totalLength > 0 && totalLength < 256 * 1024) {
    return response;
  }

  let reader = response.body.getReader();
  let pendingRead = null;
  let bytesReceived = 0;
  let rangeRetries = 0;

  const nextChunk = () => {
    if (!pendingRead) {
      pendingRead = reader.read().finally(() => {
        pendingRead = null;
      });
    }
    return pendingRead;
  };

  const readWithPauseAndTimeout = async () => {
    await waitIfPaused();

    let timerId;
    let timedOut = false;
    let onPause;
    try {
      const timeoutPromise = new Promise((_, reject) => {
        timerId = setTimeout(() => {
          timedOut = true;
          reject(new Error(`Download stalled (no data received for ${STALL_TIMEOUT_MS / 1000}s)`));
        }, STALL_TIMEOUT_MS);
      });
      const pausePromise = new Promise((resolve) => {
        onPause = () => resolve({ pausedInterrupt: true });
        onPauseListeners.add(onPause);
      });

      const result = await Promise.race([nextChunk(), timeoutPromise, pausePromise]);
      if (result?.pausedInterrupt) {
        clearTimeout(timerId);
        onPauseListeners.delete(onPause);
        await waitIfPaused();
        return readWithPauseAndTimeout();
      }
      return result;
    } catch (error) {
      if (timedOut) {
        pendingRead = null;
        try { await reader.cancel(); } catch { /* ignore */ }
      }
      throw error;
    } finally {
      clearTimeout(timerId);
      if (onPause) onPauseListeners.delete(onPause);
    }
  };

  const resumeFromOffset = async () => {
    await waitIfPaused();
    const retryHeaders = new Headers(baseHeaders);
    retryHeaders.set('Range', `bytes=${bytesReceived}-`);
    const retryResponse = await baseFetch(url, {
      ...init,
      headers: retryHeaders,
    });
    if (retryResponse.status === 206 && retryResponse.body) {
      reader = retryResponse.body.getReader();
      pendingRead = null;
      return true;
    }
    try { await retryResponse.body?.cancel(); } catch { /* ignore */ }
    if (!retryResponse.ok) {
      throw new Error(`HTTP ${retryResponse.status} while resuming download`);
    }
    return false;
  };

  const wrappedStream = new ReadableStream({
    async pull(controller) {
      while (true) {
        try {
          const { done, value } = await readWithPauseAndTimeout();
          if (done) {
            if (totalLength > 0 && bytesReceived < totalLength) {
              if (rangeRetries < MAX_RANGE_RETRIES) {
                rangeRetries += 1;
                if (await resumeFromOffset()) continue;
              }
              controller.error(
                new Error(`Incomplete transfer (${bytesReceived} of ${totalLength} bytes received)`),
              );
              return;
            }
            controller.close();
            return;
          }

          rangeRetries = 0;
          bytesReceived += value.byteLength;
          controller.enqueue(value);
          return;
        } catch (error) {
          if (bytesReceived > 0 && rangeRetries < MAX_RANGE_RETRIES) {
            rangeRetries += 1;
            try {
              if (await resumeFromOffset()) continue;
            } catch {
              // fall through to report error
            }
          }
          controller.error(error);
          return;
        }
      }
    },
    cancel(reason) {
      pendingRead = null;
      return reader.cancel(reason).catch(() => {});
    },
  });

  return new Response(wrappedStream, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
};

env.fetch = pausableFetch;

const getFailureContext = () => {
  const snapshot = activeTracker?.getSnapshot();
  return {
    phase: snapshot?.phase || 'downloading',
    file: snapshot?.currentFile || null,
    loadedBytes: snapshot?.loadedBytes || 0,
    totalBytes: snapshot?.totalBytes || 0,
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    hint: lastConsoleHint,
  };
};

const emitLoadError = (error) => {
  if (loadErrorReported) return;
  loadErrorReported = true;
  setPausedState(false);
  const reason = formatLocalModelError(error, getFailureContext());
  self.postMessage({ type: 'load-error', error: reason });
};

self.addEventListener('unhandledrejection', (event) => {
  if (!loading) return;
  event.preventDefault?.();
  emitLoadError(event.reason || event);
});

self.addEventListener('error', (event) => {
  if (!loading) return;
  event.preventDefault?.();
  emitLoadError(event.error || event);
});

const postProgressSnapshot = (snapshot, force = false, type = 'progress') => {
  self.postMessage({
    type,
    progress: snapshot.progress,
    loadedBytes: snapshot.loadedBytes,
    totalBytes: snapshot.totalBytes,
    phase: snapshot.phase,
    file: snapshot.currentFile,
    force,
  });
};

const loadModel = () => {
  if (model && processor) return Promise.resolve();
  if (loading) return loading;

  const tracker = createWholeProgressTracker();
  activeTracker = tracker;
  loadErrorReported = false;
  lastConsoleHint = '';
  setPausedState(false);
  let lastPostedKey = '';

  const postSnapshot = (snapshot, force = false) => {
    const key = `${snapshot.progress}|${snapshot.loadedBytes}|${snapshot.totalBytes}|${snapshot.phase}`;
    if (!force && key === lastPostedKey) return;
    lastPostedKey = key;
    postProgressSnapshot(snapshot, force);
  };

  const reportProgress = (event) => {
    const snapshot = tracker.handleEvent(event);
    postSnapshot(snapshot);
  };

  const originalConsoleError = console.error;
  console.error = (...args) => {
    const msg = args
      .map((a) => (typeof a === 'string' ? a : a?.message || ''))
      .filter(Boolean)
      .join(' ')
      .trim();
    if (msg) lastConsoleHint = msg;
    originalConsoleError.apply(console, args);
  };

  loading = (async () => {
    if (typeof navigator === 'undefined' || !navigator.gpu) {
      throw new Error('WebGPU is not available in this Web Worker.');
    }
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
      throw new Error('No compatible WebGPU graphics adapter was found on this device.');
    }

    postSnapshot(tracker.getSnapshot(), true);

    model = await Qwen3_5ForConditionalGeneration.from_pretrained(MODEL_ID, {
      revision: MODEL_REVISION,
      dtype: {
        embed_tokens: 'q4',
        vision_encoder: 'fp16',
        decoder_model_merged: 'q4',
      },
      device: 'webgpu',
      progress_callback: reportProgress,
    });

    processor = await AutoProcessor.from_pretrained(MODEL_ID, {
      revision: MODEL_REVISION,
      progress_callback: reportProgress,
    });

    tracker.setPhase('initializing');
    postSnapshot(tracker.getSnapshot(), true);
  })().catch((error) => {
    loading = null;
    processor = null;
    model = null;
    throw error;
  }).finally(() => {
    console.error = originalConsoleError;
  });

  return loading;
};

self.onmessage = async ({ data }) => {
  if (data?.type === 'pause') {
    if (!loading || !activeTracker) return;
    const current = activeTracker.getSnapshot();
    if (current.phase !== 'downloading') return;
    setPausedState(true);
    activeTracker.setPhase('paused');
    postProgressSnapshot(activeTracker.getSnapshot(), true, 'paused');
    return;
  }

  if (data?.type === 'resume') {
    if (!loading || !activeTracker) return;
    activeTracker.setPhase('downloading');
    setPausedState(false);
    postProgressSnapshot(activeTracker.getSnapshot(), true, 'progress');
    return;
  }

  if (data?.type === 'load') {
    try {
      await loadModel();
      self.postMessage({ type: 'ready' });
    } catch (error) {
      emitLoadError(error);
    }
    return;
  }

  if (data?.type !== 'explain') return;

  try {
    await loadModel();
    const conversation = [{
      role: 'user',
      content: [{
        type: 'text',
        text: `Explain this study excerpt in simpler language. Use one short analogy if it helps. Stick to the excerpt and say when it does not contain enough information.\n\nTopic: ${data.topic}\nExcerpt:\n${data.text}`,
      }],
    }];
    const prompt = processor.apply_chat_template(conversation, { add_generation_prompt: true });
    const inputs = await processor(prompt);
    const streamer = new TextStreamer(processor.tokenizer, {
      skip_prompt: true,
      skip_special_tokens: true,
      callback_function: (token) => self.postMessage({ type: 'token', id: data.id, token }),
    });

    await model.generate({ ...inputs, max_new_tokens: 220, do_sample: false, streamer });
    self.postMessage({ type: 'complete', id: data.id });
  } catch (error) {
    const reason = formatLocalModelError(error, getFailureContext());
    self.postMessage({ type: 'request-error', id: data.id, error: reason });
  }
};
