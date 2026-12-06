import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

class MockWorker {
  static instances = [];

  constructor() {
    this.onmessage = null;
    this.onerror = null;
    this.onmessageerror = null;
    this.postMessage = vi.fn();
    this.terminate = vi.fn();
    MockWorker.instances.push(this);
  }
}

describe('AISettingsTab and localModelService', () => {
  beforeEach(() => {
    MockWorker.instances = [];
    vi.resetModules();
    vi.stubGlobal('Worker', MockWorker);
    Object.defineProperty(globalThis.navigator, 'gpu', {
      configurable: true,
      value: { requestAdapter: vi.fn() },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete globalThis.navigator.gpu;
  });

  it('displays whole-model progress % and data size, and supports pause and resume', async () => {
    const { AISettingsTab } = await import('./AISettingsTab');
    render(<AISettingsTab />);

    fireEvent.click(screen.getByRole('button', { name: /Download model/i }));
    const worker = MockWorker.instances[0];
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'load' });

    act(() => {
      worker.onmessage({
        data: {
          type: 'progress',
          progress: 60,
          loadedBytes: 485.7 * 1024 * 1024,
          totalBytes: 814.6 * 1024 * 1024,
          phase: 'downloading',
          file: 'onnx/vision_encoder_fp16.onnx_data',
        },
      });
    });

    const statusBox = screen.getByRole('status');
    expect(statusBox).toHaveTextContent('Downloading model…');
    expect(statusBox).toHaveTextContent('485.7 MB / 814.6 MB · 60%');
    expect(statusBox).not.toHaveTextContent('vision_encoder_fp16.onnx_data');

    // Pause the download
    fireEvent.click(screen.getByRole('button', { name: /Pause/i }));
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'pause' });
    expect(screen.getByRole('status')).toHaveTextContent('Download paused');
    expect(screen.getByRole('status')).toHaveTextContent('485.7 MB / 814.6 MB · 60%');

    // Resume the download
    fireEvent.click(screen.getByRole('button', { name: /Resume download/i }));
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'resume' });
    expect(screen.getByRole('status')).toHaveTextContent('Downloading model…');

    act(() => {
      worker.onmessage({ data: { type: 'ready' } });
    });

    expect(screen.getByRole('button', { name: /Model ready/i })).toBeDisabled();
  });

  it('shows why the download failed, terminates the failed worker, and allows clean retry', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { AISettingsTab } = await import('./AISettingsTab');
    render(<AISettingsTab />);

    fireEvent.click(screen.getByRole('button', { name: /Download model/i }));
    const firstWorker = MockWorker.instances[0];

    act(() => {
      firstWorker.onmessage({
        data: {
          type: 'progress',
          progress: 12,
          loadedBytes: 96 * 1024 * 1024,
          totalBytes: 800 * 1024 * 1024,
          phase: 'downloading',
          file: 'onnx/vision_encoder_fp16.onnx_data',
        },
      });
      firstWorker.onerror(new ErrorEvent('error'));
    });

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(/vision_encoder_fp16\.onnx_data/);
    expect(alert).toHaveTextContent(/96\.0 MB \/ 800\.0 MB/);
    expect(alert).toHaveTextContent(/worker terminated without returning an error message/i);
    expect(firstWorker.terminate).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Retry download/i }));
    expect(MockWorker.instances).toHaveLength(2);
    expect(MockWorker.instances[1].postMessage).toHaveBeenCalledWith({ type: 'load' });
    consoleSpy.mockRestore();
  });
});
