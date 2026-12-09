import { useEffect, useState } from 'react';
import { X, Sparkles, Copy, Check } from 'lucide-react';
import MarkdownRenderer from '../../../components/MarkdownRenderer/MarkdownRenderer';
import GeneratingState from '../../../components/GeneratingState/GeneratingState';
import GenerationError from '../../../components/GenerationError/GenerationError';
import remarkGfm from 'remark-gfm';

export default function AITutorDrawer({ isOpen, onClose, streamContent, isAnalyzing, mode, error, onRetry }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    if (!streamContent) return;
    try {
      await navigator.clipboard.writeText(streamContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="ai-drawer-backdrop" onClick={onClose} role="presentation">
      <aside
        className="ai-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="AI Tutor"
        onClick={e => e.stopPropagation()}
      >
        <div className="ai-drawer-head">
          <div className="ai-drawer-title-wrap">
            <span className="ai-drawer-icon" aria-hidden="true">
              <Sparkles size={15} />
            </span>
            <div>
              <h2>AI Tutor</h2>
              <span className="ai-drawer-badge">
                {mode === 'explain-error' ? 'Failure Debugger' : 'Code Review'}
              </span>
            </div>
          </div>

          <div className="ai-drawer-actions">
            {streamContent && !isAnalyzing && (
              <button
                type="button"
                className="practice-icon-btn"
                onClick={handleCopy}
                title="Copy feedback"
                aria-label="Copy feedback"
              >
                {copied ? <Check size={15} /> : <Copy size={15} />}
              </button>
            )}
            <button
              type="button"
              className="practice-icon-btn"
              onClick={onClose}
              aria-label="Close AI Tutor"
              title="Close"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        <div className="ai-drawer-body">
          <div className="ai-drawer-card">
            {isAnalyzing && !streamContent && (
              <GeneratingState inline label="Thinking" hint="Reading your code and the problem." />
            )}

            {error && !isAnalyzing && (
              <GenerationError
                compact
                title={mode === 'explain-error' ? "Couldn't explain the failure" : "Couldn't review your code"}
                message={error}
                onRetry={onRetry}
              />
            )}

            <div className="markdown-body ai-drawer-prose">
              <MarkdownRenderer remarkPlugins={[remarkGfm]}>
                {streamContent || (isAnalyzing || error ? '' : 'No analysis available yet.')}
              </MarkdownRenderer>
              {isAnalyzing && streamContent && <span className="cursor-blink">|</span>}
            </div>
          </div>
        </div>

        <div className="ai-drawer-foot">
          <span>Use local tests first for fast iteration, then run AI review for complexity &amp; edge-case feedback.</span>
        </div>
      </aside>
    </div>
  );
}
