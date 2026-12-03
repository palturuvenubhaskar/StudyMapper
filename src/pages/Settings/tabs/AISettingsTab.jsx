import { useEffect, useState } from 'react';
import { Check, Cpu, Download, Loader } from 'lucide-react';
import {
  getLocalModelStatus,
  preloadLocalModel,
  subscribeLocalModelStatus,
} from '../../../core/api/localModelService';

export function AISettingsTab() {
  const [status, setStatus] = useState(getLocalModelStatus);
  const supported = typeof navigator !== 'undefined' && Boolean(navigator.gpu);

  useEffect(() => subscribeLocalModelStatus(setStatus), []);

  const loadModel = () => preloadLocalModel().catch(() => {});

  return (
    <div className="settings-tab">
      <header className="set-head">
        <div className="set-head-copy">
          <h2>AI &amp; models</h2>
          <p>Manage the model used for on-device study help.</p>
        </div>
        <span className={`set-status ${status.state === 'error' ? 'error' : ''}`}>
          {status.state === 'ready' ? <><Check size={13} /> Ready</> : status.state === 'loading' ? 'Loading' : status.state === 'error' ? 'Unavailable' : 'Not loaded'}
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
          {status.state === 'loading' && (
            <div className="set-ai-progress" role="status" aria-live="polite">
              <progress max="100" value={status.progress} />
              <span>{status.message} {status.progress > 0 ? `${status.progress}%` : ''}</span>
            </div>
          )}
          {status.state === 'error' && <p className="set-ai-error" role="alert">{status.message}</p>}
          {!supported && <p className="set-ai-error">This browser does not expose WebGPU, which this model currently requires.</p>}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={loadModel}
            disabled={!supported || status.state === 'loading' || status.state === 'ready'}
          >
            {status.state === 'loading' ? <Loader size={15} className="spin-icon" /> : status.state === 'ready' ? <Check size={15} /> : <Download size={15} />}
            {status.state === 'loading' ? 'Preparing model…' : status.state === 'ready' ? 'Model ready' : 'Download model'}
          </button>
        </div>
      </section>
    </div>
  );
}
