import { describe, it, expect } from 'vitest';
import {
  createWholeProgressTracker,
  extractErrorReason,
  formatBytes,
  formatLocalModelError,
  formatWholeModelStatus,
} from './localModelProgress';

describe('localModelProgress', () => {
  it('formats byte sizes across units', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-5)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(184.2 * 1024 * 1024)).toBe('184.2 MB');
    expect(formatBytes(1.25 * 1024 * 1024 * 1024)).toBe('1.25 GB');
  });

  it('does not latch to 100% when pre-manifest config.json completes before model files', () => {
    const tracker = createWholeProgressTracker();

    // AutoConfig loads config.json (2 KB) BEFORE DefaultProgressCallback builds the model manifest
    let snap = tracker.handleEvent({
      status: 'progress',
      file: 'config.json',
      progress: 100,
      loaded: 2150,
      total: 2150,
    });
    expect(snap.progress).toBe(0);

    // Full manifest arrives (814.6 MB total, 485.7 MB loaded)
    const total = Math.round(814.6 * 1024 * 1024);
    const loaded = Math.round(485.7 * 1024 * 1024);
    snap = tracker.handleEvent({
      status: 'progress_total',
      loaded,
      total,
      files: {
        'config.json': { loaded: 2150, total: 2150 },
        'onnx/decoder_model_merged_q4.onnx_data': { loaded, total: total - 2150 },
      },
    });
    expect(snap.progress).toBe(60);
    expect(snap.phase).toBe('downloading');
  });

  it('tracks whole-model progress across multiple files without jumping to individual file %', () => {
    const tracker = createWholeProgressTracker();

    let snap = tracker.handleEvent({
      status: 'progress_total',
      loaded: 23 * 1024 * 1024,
      total: 1000 * 1024 * 1024,
      files: {
        'onnx/vision_encoder_fp16.onnx_data': { loaded: 23 * 1024 * 1024, total: 100 * 1024 * 1024 },
        'onnx/decoder_model_merged_q4.onnx_data': { loaded: 0, total: 700 * 1024 * 1024 },
        'onnx/embed_tokens_q4.onnx_data': { loaded: 0, total: 200 * 1024 * 1024 },
      },
    });
    expect(snap.progress).toBe(2);
    expect(snap.loadedBytes).toBe(23 * 1024 * 1024);
    expect(snap.totalBytes).toBe(1000 * 1024 * 1024);

    snap = tracker.handleEvent({
      status: 'progress',
      file: 'onnx/vision_encoder_fp16.onnx_data',
      progress: 23,
      loaded: 23 * 1024 * 1024,
      total: 100 * 1024 * 1024,
    });
    expect(snap.progress).toBe(2);
    expect(snap.currentFile).toBe('onnx/vision_encoder_fp16.onnx_data');

    snap = tracker.handleEvent({ status: 'initiate', file: 'onnx/decoder_model_merged_q4.onnx_data' });
    expect(snap.progress).toBe(2);

    snap = tracker.handleEvent({
      status: 'progress_total',
      loaded: 1000 * 1024 * 1024,
      total: 1000 * 1024 * 1024,
      files: {
        'onnx/vision_encoder_fp16.onnx_data': { loaded: 100 * 1024 * 1024, total: 100 * 1024 * 1024 },
        'onnx/decoder_model_merged_q4.onnx_data': { loaded: 700 * 1024 * 1024, total: 700 * 1024 * 1024 },
        'onnx/embed_tokens_q4.onnx_data': { loaded: 200 * 1024 * 1024, total: 200 * 1024 * 1024 },
      },
    });
    expect(snap.progress).toBe(100);
    expect(snap.phase).toBe('initializing');

    snap = tracker.handleEvent({
      status: 'progress',
      file: 'tokenizer.json',
      progress: 50,
      loaded: 5 * 1024 * 1024,
      total: 10 * 1024 * 1024,
    });
    expect(snap.progress).toBe(100);
    expect(snap.totalBytes).toBe(1010 * 1024 * 1024);
  });

  it('formats whole-model status strings cleanly including paused state', () => {
    expect(formatWholeModelStatus({
      progress: 60,
      loadedBytes: 485.7 * 1024 * 1024,
      totalBytes: 814.6 * 1024 * 1024,
      phase: 'downloading',
    })).toBe('Downloading model… 60% (485.7 MB / 814.6 MB)');

    expect(formatWholeModelStatus({
      progress: 60,
      loadedBytes: 485.7 * 1024 * 1024,
      totalBytes: 814.6 * 1024 * 1024,
      phase: 'paused',
    })).toBe('Download paused · 60% (485.7 MB / 814.6 MB)');

    expect(formatWholeModelStatus({
      progress: 100,
      loadedBytes: 800 * 1024 * 1024,
      totalBytes: 800 * 1024 * 1024,
      phase: 'initializing',
    })).toBe('Initializing WebGPU model… (800.0 MB / 800.0 MB)');
  });

  it('extracts and formats clear failure reasons for diverse error types without double wrapping', () => {
    expect(extractErrorReason(472928)).toBe('472928');
    expect(extractErrorReason({ filename: 'localModel.worker.js', lineno: 42 })).toBe('Worker error at localModel.worker.js:42');
    expect(extractErrorReason(new ErrorEvent('error'))).toBe('');

    const fetchErr = formatLocalModelError(new TypeError('Failed to fetch'), {
      file: 'onnx/vision_encoder_fp16.onnx_data',
      loadedBytes: 100 * 1024 * 1024,
      totalBytes: 800 * 1024 * 1024,
      online: true,
    });
    expect(fetchErr).toMatch(/vision_encoder_fp16\.onnx_data.*100\.0 MB \/ 800\.0 MB.*network connection/i);
    // Calling formatLocalModelError again does not double-wrap
    expect(formatLocalModelError(new Error(fetchErr))).toBe(fetchErr);

    expect(formatLocalModelError(new DOMException('Storage quota exceeded', 'QuotaExceededError'), {
      file: 'onnx/decoder_model_merged_q4.onnx_data',
    })).toMatch(/browser storage is full/i);

    expect(formatLocalModelError(new Error('The device (webgpu) does not support fp16.'))).toMatch(
      /WebGPU fp16 shader support is required/i,
    );

    expect(formatLocalModelError(123456, {
      phase: 'initializing',
      hint: 'WebGPU shader compilation failed',
    })).toMatch(/ONNX Runtime failed with internal error code 123456.*WebGPU shader compilation failed/i);

    expect(formatLocalModelError(new ErrorEvent('error'), {
      file: 'onnx/decoder_model_merged_q4.onnx_data',
      loadedBytes: 485.7 * 1024 * 1024,
      totalBytes: 814.6 * 1024 * 1024,
    })).toMatch(/worker terminated without returning an error message/i);

    expect(formatLocalModelError(new Error('Network down'), { online: false })).toMatch(/offline/i);
  });
});
