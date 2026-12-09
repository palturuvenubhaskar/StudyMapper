import MarkdownRenderer from '../../../components/MarkdownRenderer/MarkdownRenderer';
import { GeneratingDots } from '../../../components/GeneratingState/GeneratingState';
import GenerationError from '../../../components/GenerationError/GenerationError';
import remarkGfm from 'remark-gfm';
import { ChevronDown, ChevronRight, Zap, Clock, Database, FileText, Terminal, Copy, Check } from 'lucide-react';
import { useState, useMemo } from 'react';
import { HintsSection } from './HintsSection';

function SkeletonLine({ width = '100%', height = '14px', style }) {
  return (
    <div
      className="skeleton-shimmer"
      style={{
        height,
        borderRadius: '6px',
        marginBottom: '10px',
        width,
        ...style,
      }}
    />
  );
}

function SkeletonBlock({ lines = 3 }) {
  const widths = ['92%', '100%', '88%', '95%', '60%'];
  return (
    <div>
      {Array.from({ length: lines }).map((_, i) => (
        <SkeletonLine key={i} width={widths[i % widths.length]} />
      ))}
    </div>
  );
}

function Section({ title, hasContent, isGenerating, children, skeletonLines = 3 }) {
  return (
    <div className="practice-section">
      <div className="practice-section-head">
        <h3 className="practice-section-title">{title}</h3>
      </div>

      {hasContent ? (
        <div className="practice-section-content">{children}</div>
      ) : isGenerating ? (
        <SkeletonBlock lines={skeletonLines} />
      ) : null}
    </div>
  );
}

export default function ProblemPanel({ problem, isGenerating = false, generationError = null, onRetry }) {
  const [expandedExamples, setExpandedExamples] = useState(() => new Set([0]));
  const [paneTab, setPaneTab] = useState('description'); // 'description' | 'cases'
  const [copiedKey, setCopiedKey] = useState(null);

  const toggleExample = (idx) => {
    setExpandedExamples(prev => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const handleCopy = async (key, text) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(String(text));
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(prev => (prev === key ? null : prev)), 1500);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  const has = (field) => {
    const val = problem[field];
    if (Array.isArray(val)) return val.length > 0;
    return val && String(val).trim().length > 0;
  };

  const sections = ['statement', 'constraints', 'examples', 'hints'];
  const sectionLabels = {
    statement: 'problem statement',
    constraints: 'constraints',
    examples: 'examples',
    hints: 'hints',
  };
  const isSectionDone = (s) =>
    has(s) ||
    (s === 'examples' && (has('examples_json') || has('sample_input'))) ||
    (s === 'hints' && has('hints_json'));

  const completedCount = sections.filter(isSectionDone).length;
  const pendingSection = sections.find(s => !isSectionDone(s));
  const progress = isGenerating ? (completedCount / sections.length) * 100 : 100;

  let constraints = [];
  if (Array.isArray(problem.constraints)) {
    constraints = problem.constraints;
  } else if (typeof problem.constraints === 'string' && problem.constraints.trim().length > 0) {
    constraints = problem.constraints.split('\n').filter(s => s.trim().length > 0);
  }

  const examples = useMemo(() => {
    if (problem.examples) return problem.examples;
    if (problem.examples_json) {
      try {
        return typeof problem.examples_json === 'string' ? JSON.parse(problem.examples_json) : problem.examples_json;
      } catch (e) {
        console.error(e);
        return [];
      }
    }
    if (problem.sample_input && String(problem.sample_input).trim().length > 0) {
      return [{
        input: problem.sample_input,
        output: problem.sample_output,
        explanation: problem.explanation,
      }];
    }
    return [];
  }, [problem]);

  const hints = useMemo(() => {
    if (problem.hints_json) {
      try {
        return typeof problem.hints_json === 'string' ? JSON.parse(problem.hints_json) : problem.hints_json;
      } catch (e) {
        console.error(e);
      }
    }
    return problem.hints || [];
  }, [problem]);

  const testCases = useMemo(() => {
    let raw = [];
    if (problem.testCases) raw = problem.testCases;
    else if (problem.test_cases_json) {
      try {
        raw = typeof problem.test_cases_json === 'string' ? JSON.parse(problem.test_cases_json) : problem.test_cases_json;
      } catch (e) {
        console.error(e);
      }
    } else {
      raw = problem.publicTestCases || [];
    }
    return Array.isArray(raw) ? raw.filter(t => !t.isHidden && !t.is_hidden) : [];
  }, [problem]);

  const activeTab = paneTab === 'cases' && testCases.length === 0 ? 'description' : paneTab;

  return (
    <section className="practice-pane practice-problem" aria-label="Problem details">
      <div className="practice-pane-head">
        <div className="practice-pane-tabs" role="tablist" aria-label="Problem sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'description'}
            className="practice-pane-tab"
            onClick={() => setPaneTab('description')}
          >
            <FileText size={14} /> Description
          </button>
          {testCases.length > 0 && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'cases'}
              className="practice-pane-tab"
              onClick={() => setPaneTab('cases')}
            >
              <Terminal size={14} /> Cases
              <span className="practice-pane-count">{testCases.length}</span>
            </button>
          )}
        </div>

        <div className="practice-pane-limits-inline" aria-label="Execution limits">
          <span><Clock size={12} /> {problem.time_limit_ms || 2000} ms</span>
          <span><Database size={12} /> {problem.memory_limit_mb || 256} MB</span>
        </div>
      </div>

      <div className="practice-problem-body" role="tabpanel">
        {isGenerating && (
          <div className="generating-banner" role="status" aria-live="polite">
            <div className="generating-banner-icon" aria-hidden="true">
              <Zap size={17} strokeWidth={2.2} />
            </div>

            <div className="generating-banner-content">
              <div className="generating-banner-head">
                <span className="generating-banner-title">Generating problem</span>
                <GeneratingDots size="sm" />
                <span className="generating-banner-count">
                  {completedCount}<span className="generating-banner-count-total">/{sections.length}</span>
                </span>
              </div>

              <div
                className="generating-progress-track"
                role="progressbar"
                aria-label="Problem generation progress"
                aria-valuemin={0}
                aria-valuemax={sections.length}
                aria-valuenow={completedCount}
              >
                <div className="generating-progress-fill" style={{ width: `${progress}%` }} />
              </div>

              <div className="generating-banner-status">
                {pendingSection ? `Writing ${sectionLabels[pendingSection]}…` : 'Finishing up…'}
              </div>
            </div>
          </div>
        )}

        {generationError && !isGenerating && (
          <GenerationError
            title="Couldn't generate this problem"
            message={generationError}
            onRetry={onRetry}
            className="problem-generation-error"
          />
        )}

        {activeTab === 'cases' ? (
          <div className="practice-section">
            <div className="practice-section-head">
              <Terminal size={14} />
              <h3 className="practice-section-title">Visible test cases</h3>
            </div>
            <div className="test-cases-wrap">
              <table className="test-cases-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Input</th>
                    <th>Expected output</th>
                  </tr>
                </thead>
                <tbody>
                  {testCases.map((tc, i) => (
                    <tr key={tc.id || i}>
                      <td>{i + 1}</td>
                      <td><code>{JSON.stringify(tc.input)}</code></td>
                      <td><code className="expected">{JSON.stringify(tc.expectedOutput || tc.expected_output || tc.expected)}</code></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <>
            <Section title="Problem statement" hasContent={has('statement') || has('description')} isGenerating={isGenerating} skeletonLines={5}>
              <div className="problem-description markdown-body">
                <MarkdownRenderer remarkPlugins={[remarkGfm]}>{problem.statement || problem.description}</MarkdownRenderer>
              </div>
            </Section>

            <Section title="Examples" hasContent={examples.length > 0} isGenerating={isGenerating} skeletonLines={4}>
              {examples.map((ex, idx) => {
                const outputVal = ex.output ?? ex.expected_output;
                return (
                  <div key={idx} className="example-card">
                    <button
                      type="button"
                      className="example-toggle"
                      onClick={() => toggleExample(idx)}
                      aria-expanded={expandedExamples.has(idx)}
                    >
                      {expandedExamples.has(idx) ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                      <span>Example {idx + 1}</span>
                    </button>

                    {expandedExamples.has(idx) && (
                      <div className="example-content">
                        <div className="example-io-grid">
                          <div className="io-box">
                            <div className="io-box-head">
                              <label>Input</label>
                              <button
                                type="button"
                                className="io-copy-btn"
                                onClick={() => handleCopy(`in-${idx}`, ex.input)}
                                title="Copy input"
                                aria-label={`Copy Example ${idx + 1} input`}
                              >
                                {copiedKey === `in-${idx}` ? <Check size={12} /> : <Copy size={12} />}
                              </button>
                            </div>
                            <pre>{ex.input}</pre>
                          </div>
                          <div className="io-box">
                            <div className="io-box-head">
                              <label>Output</label>
                              <button
                                type="button"
                                className="io-copy-btn"
                                onClick={() => handleCopy(`out-${idx}`, outputVal)}
                                title="Copy output"
                                aria-label={`Copy Example ${idx + 1} output`}
                              >
                                {copiedKey === `out-${idx}` ? <Check size={12} /> : <Copy size={12} />}
                              </button>
                            </div>
                            <pre>{outputVal}</pre>
                          </div>
                        </div>
                        {ex.explanation && (
                          <div className="example-explanation">
                            <strong>Explanation:</strong> {ex.explanation}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </Section>

            <Section title="Constraints" hasContent={constraints.length > 0} isGenerating={isGenerating} skeletonLines={2}>
              {constraints.length > 0 && Array.isArray(constraints) && constraints[0].trim().startsWith('-') ? (
                <div className="problem-description markdown-body">
                  <MarkdownRenderer remarkPlugins={[remarkGfm]}>
                    {typeof problem.constraints === 'string' ? problem.constraints : constraints.join('\n')}
                  </MarkdownRenderer>
                </div>
              ) : (
                <ul className="constraints-list">
                  {constraints.map((c, i) => (
                    <li key={i}>{c.replace(/^[-*•]\s*/, '')}</li>
                  ))}
                </ul>
              )}
            </Section>

            {(hints.length > 0 || isGenerating) && (
              <div className="practice-hints">
                <HintsSection hints={hints} problemId={problem.id} />
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
