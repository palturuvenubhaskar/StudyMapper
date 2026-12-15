import Editor from '@monaco-editor/react';
import { Play, RefreshCw, Sparkles, CheckCircle2, Send, ChevronDown } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';

/* Map display language names -> Monaco editor language IDs */
const LANGUAGE_MAP = {
  'HTML': 'html',
  'CSS': 'css',
  'C': 'c',
  'C++': 'cpp',
  'C#': 'csharp',
  'Java': 'java',
  'Python': 'python',
  'JavaScript': 'javascript',
  'TypeScript': 'typescript',
  'Go': 'go',
  'Rust': 'rust',
  'Ruby': 'ruby',
  'PHP': 'php',
  'Swift': 'swift',
  'Kotlin': 'kotlin',
  'R': 'r',
  'Dart': 'dart',
  'Scala': 'scala',
};

const ALL_LANGUAGES = Object.keys(LANGUAGE_MAP);

const handleBeforeMount = (monaco) => {
  monaco.editor.defineTheme('studymapper-charcoal', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '64748b', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'a5b4fc' },
      { token: 'string', foreground: '6ee7b7' },
      { token: 'number', foreground: 'fca58a' },
      { token: 'type', foreground: '93c5fd' },
      { token: 'identifier', foreground: 'f1f5f9' },
    ],
    colors: {
      'editor.background': '#0f172a',
      'editor.foreground': '#f1f5f9',
      'editor.lineHighlightBackground': '#1e293b',
      'editorLineNumber.foreground': '#64748b',
      'editorLineNumber.activeForeground': '#cbd5e1',
      'editorCursor.foreground': '#f7d060',
      'editor.selectionBackground': '#334155',
      'editorIndentGuide.background1': '#1e293b',
      'editorIndentGuide.activeBackground1': '#475569',
    },
  });
};

export default function CodeEditorPanel({
  code,
  setCode,
  language,
  setLanguage,
  onRun,
  isRunning,
  onReset,
  onSubmit,
  isSubmitting,
  onAskAI,
  mode = 'practice',
  lockLanguage = false,
}) {
  const [showLangDropdown, setShowLangDropdown] = useState(false);
  const dropdownRef = useRef(null);

  const handleEditorChange = (value) => {
    setCode(value || '');
  };

  const monacoLang = LANGUAGE_MAP[language] || language?.toLowerCase() || 'plaintext';

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setShowLangDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (e.shiftKey || mode === 'learn') {
          if (onSubmit && !isSubmitting) onSubmit();
        } else if (onRun && !isRunning) {
          onRun();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onRun, onSubmit, isRunning, isSubmitting, mode]);

  return (
    <div className="code-panel">
      <div className="code-toolbar">
        <div className="code-toolbar-left">
          {lockLanguage ? (
            <span className="lang-chip">
              <span className="lang-chip-dot" aria-hidden="true" />
              {language}
            </span>
          ) : (
            <div className="lang-selector" ref={dropdownRef}>
              <button
                type="button"
                className="lang-btn"
                aria-expanded={showLangDropdown}
                aria-haspopup="listbox"
                onClick={() => setShowLangDropdown(open => !open)}
              >
                <span className="lang-chip-dot" aria-hidden="true" />
                {language || 'Select Language'}
                <ChevronDown size={13} />
              </button>
              {showLangDropdown && (
                <div className="lang-dropdown" role="listbox" aria-label="Programming language">
                  {ALL_LANGUAGES.map(lang => (
                    <button
                      key={lang}
                      type="button"
                      role="option"
                      aria-selected={language === lang}
                      className={`lang-option ${language === lang ? 'active' : ''}`}
                      onClick={() => {
                        setLanguage(lang);
                        setShowLangDropdown(false);
                      }}
                    >
                      {lang}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="code-toolbar-right">
          <button
            type="button"
            className="toolbar-btn"
            onClick={onReset}
            title={mode === 'learn' ? 'Clear your code and review' : 'Reset to starter template'}
            aria-label="Reset code"
          >
            <RefreshCw size={14} />
            <span className="toolbar-btn-text">Reset</span>
          </button>

          <button
            type="button"
            className="toolbar-btn toolbar-btn-ai"
            onClick={() => onAskAI && onAskAI()}
            title="Ask the AI tutor for a code review"
            aria-label="Ask AI tutor"
          >
            <Sparkles size={14} />
            <span className="toolbar-btn-text">AI Review</span>
          </button>

          <div className="toolbar-divider" aria-hidden="true" />

          {mode !== 'learn' && (
            <button
              type="button"
              className="toolbar-action-btn toolbar-run-btn"
              onClick={onRun}
              disabled={isRunning || isSubmitting}
              title="Run visible test cases (Ctrl+Enter)"
            >
              {isRunning ? (
                <><RefreshCw size={14} className="spin-icon" /> Running</>
              ) : (
                <><Play size={13} className="toolbar-run-icon" /> Run</>
              )}
            </button>
          )}

          <button
            type="button"
            className={`toolbar-action-btn toolbar-submit-btn${mode === 'learn' ? ' is-learn-cta' : ''}`}
            onClick={onSubmit}
            disabled={isRunning || isSubmitting}
            title={mode === 'learn' ? 'Get AI feedback on your code (Ctrl+Enter)' : 'Submit all test cases (Ctrl+Shift+Enter)'}
          >
            {isSubmitting ? (
              <><RefreshCw size={14} className="spin-icon" /> {mode === 'learn' ? 'Reviewing…' : 'Submitting…'}</>
            ) : mode === 'learn' ? (
              <><CheckCircle2 size={14} /> Check my code</>
            ) : (
              <><Send size={13} /> Submit</>
            )}
          </button>
        </div>
      </div>

      <div className="editor-container" id="monaco-editor-wrapper">
        <Editor
          height="100%"
          language={monacoLang}
          theme="studymapper-charcoal"
          beforeMount={handleBeforeMount}
          value={code}
          onChange={handleEditorChange}
          options={{
            minimap: { enabled: false },
            fontSize: 14,
            lineHeight: 22,
            fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, monospace",
            lineNumbers: 'on',
            roundedSelection: false,
            scrollBeyondLastLine: false,
            readOnly: false,
            automaticLayout: true,
            wordWrap: 'on',
            tabSize: 4,
            insertSpaces: true,
            padding: { top: 16, bottom: 16 },
            scrollbar: { alwaysConsumeMouseWheel: false },
          }}
          loading={<div className="editor-loading-fallback">Loading editor…</div>}
        />
      </div>
    </div>
  );
}
