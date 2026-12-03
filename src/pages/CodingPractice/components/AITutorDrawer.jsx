import { X, MessageSquare } from 'lucide-react';
import MarkdownRenderer from '../../../components/MarkdownRenderer/MarkdownRenderer';
import GeneratingState from '../../../components/GeneratingState/GeneratingState';
import GenerationError from '../../../components/GenerationError/GenerationError';
import remarkGfm from 'remark-gfm';

export default function AITutorDrawer({ isOpen, onClose, streamContent, isAnalyzing, mode, error, onRetry }) {
  if (!isOpen) return null;

  return (
    <div 
      style={{ 
        position: 'fixed', top: 0, right: 0, bottom: 0, width: 'min(450px, 100vw)', maxWidth: '100%',
        background: 'var(--bg-surface)', borderLeft: '1px solid var(--border-strong)', 
        boxShadow: '-4px 0 24px rgba(0,0,0,0.5)', zIndex: 1000, 
        display: 'flex', flexDirection: 'column' 
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid var(--border-light)' }}>
        <h2 style={{ margin: 0, fontSize: '16px', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--accent-brand)' }}>
          <MessageSquare size={18} />
          AI Tutor 
          <span style={{ fontSize: '12px', fontWeight: 'normal', color: 'var(--text-muted)', background: 'var(--bg-panel)', padding: '2px 6px', borderRadius: '4px' }}>
            {mode === 'explain-error' ? 'Debugging' : 'Code Review'}
          </span>
        </h2>
        <button className="btn btn-ghost btn-icon" onClick={onClose}><X size={18} /></button>
      </div>

      {/* Body */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '24px', background: 'var(--bg-root)' }}>
        <div style={{ background: 'var(--bg-surface)', padding: '16px', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-light)', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}>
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
          
          <div className="markdown-body" style={{ fontSize: '14px' }}>
            <MarkdownRenderer remarkPlugins={[remarkGfm]}>
              {streamContent || (isAnalyzing || error ? '' : 'No analysis available.')}
            </MarkdownRenderer>
            {isAnalyzing && streamContent && <span className="cursor-blink">|</span>}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div style={{ padding: '16px', borderTop: '1px solid var(--border-light)', background: 'var(--bg-surface)', textAlign: 'center' }}>
        <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>
          AI analysis uses API tokens. Use local tests first when possible.
        </p>
      </div>
    </div>
  );
}
