import { useEffect, useState } from 'react';
import { AlertCircle, Check, Cpu, Download, Loader, Pause, Play, RotateCcw } from 'lucide-react';
import {
  getLocalModelStatus,
  pauseLocalModelDownload,
  preloadLocalModel,
  resumeLocalModelDownload,
  subscribeLocalModelStatus,
} from '../../../core/api/localModelService';
import { formatBytes } from '../../../core/api/localModelProgress';

export function AISettingsTab() {
  const [status, setStatus] = useState(getLocalModelStatus);
  const supported = typeof navigator !== 'undefined' && Boolean(navigator.gpu);

  useEffect(() => subscribeLocalModelStatus(setStatus), []);

  const loadModel = () => preloadLocalModel().catch(() => {});
  const resumeModel = () => resumeLocalModelDownload().catch(() => {});

  const isDownloadingOrPaused = status.state === 'loading' || status.state === 'paused';

  const phaseLabel = status.state === 'paused'
    ? 'Download paused'
    : status.phase === 'initializing'
      ? 'Initializing WebGPU model…'
      : status.totalBytes > 0
        ? 'Downloading model…'
        : 'Preparing model files…';

  const progressSummary = status.totalBytes > 0
    ? `${formatBytes(status.loadedBytes)} / ${formatBytes(status.totalBytes)} · ${status.progress}%`
    : status.loadedBytes > 0
      ? `${formatBytes(status.loadedBytes)} downloaded`
      : `${status.progress}%`;

  const errorMessage = status.error || status.message;

  return (
    <div className="settings-tab">
      <header className="set-head">
        <div className="set-head-copy">
          <h2>AI &amp; models</h2>
          <p>Manage the model used for on-device study help.</p>
        </div>
        <span className={`set-status ${status.state === 'error' ? 'error' : ''}`}>
          {status.state === 'ready'
            ? <><Check size={13} /> Ready</>
            : status.state === 'loading'
              ? 'Loading'
              : status.state === 'paused'
                ? 'Paused'
                : status.state === 'error'
                  ? 'Failed'
                  : 'Not loaded'}
        </span>
      </header>

      <section className="set-panel">
        <div className="set-panel-head">
          <h3><Cpu size={16} /> Browser model</h3>
          <p>Qwen3.5 0.8B runs in your browser for the Topic Study “Explain on this device” action.</p>
        </div>
        <div className="set-panel-body">
          <p className="set-description">
            The first load downloads model files from Hugging Face and the browser caches them. Your selected text stays in this browser during local inference. Other AI actions still use the cloud service.
          </p>
          {isDownloadingOrPaused && (
            <div className="set-ai-progress" role="status" aria-live="polite">
              <progress max="100" value={status.progress} />
              <div className="set-ai-progress-meta">
                <span>{phaseLabel}</span>
                <span className="set-ai-progress-stats">{progressSummary}</span>
              </div>
            </div>
          )}
          {status.state === 'error' && (
            <div className="set-ai-error-box" role="alert">
              <AlertCircle size={15} aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}
          {!supported && <p className="set-ai-error">This browser does not expose WebGPU, which this model currently requires.</p>}
          <div className="set-ai-actions">
            {status.state === 'paused' ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={resumeModel}
                disabled={!supported}
              >
                <Play size={15} />
                Resume download
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={loadModel}
                disabled={!supported || status.state === 'loading' || status.state === 'ready'}
              >
                {status.state === 'loading'
                  ? <Loader size={15} className="spin-icon" />
                  : status.state === 'ready'
                    ? <Check size={15} />
                    : status.state === 'error'
                      ? <RotateCcw size={15} />
                      : <Download size={15} />}
                {status.state === 'loading'
                  ? 'Preparing model…'
                  : status.state === 'ready'
                    ? 'Model ready'
                    : status.state === 'error'
                      ? 'Retry download'
                      : 'Download model'}
              </button>
            )}
            {status.state === 'loading' && status.phase === 'downloading' && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={pauseLocalModelDownload}
              >
                <Pause size={15} />
                Pause
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
