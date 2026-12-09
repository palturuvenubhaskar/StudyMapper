import { useEffect } from 'react';
import { Loader2, CheckCircle2, XCircle, X, Trophy } from 'lucide-react';

export default function SubmissionModal({ results, isRunning, totalTests, onClose }) {
  const passedCount = results ? results.filter(r => r.passed).length : 0;
  const completedCount = results ? results.length : 0;
  const allPassed = !isRunning && passedCount === totalTests && totalTests > 0;
  const score = totalTests > 0 ? Math.round((passedCount / totalTests) * 100) : 0;

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !isRunning) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isRunning, onClose]);

  return (
    <div
      className="submission-modal-overlay"
      onClick={() => { if (!isRunning) onClose(); }}
      role="presentation"
    >
      <div
        className="submission-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="submission-modal-title"
        onClick={e => e.stopPropagation()}
      >
        <div className="submission-header">
          <div>
            <h2 id="submission-modal-title">
              {isRunning ? (
                <><Loader2 size={20} className="spin-icon submission-running-icon" /> Evaluating submission…</>
              ) : allPassed ? (
                <><Trophy size={20} className="success-icon" /> Accepted!</>
              ) : (
                <><XCircle size={20} className="fail-icon" /> {passedCount}/{totalTests} Passed</>
              )}
            </h2>
            {!isRunning ? (
              <p>
                {allPassed
                  ? 'All visible and hidden test cases passed.'
                  : 'Some test cases failed. Review the results and try again.'}
              </p>
            ) : (
              <p>Running test case {Math.min(completedCount + 1, totalTests)} of {totalTests}…</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="modal-close-btn"
            disabled={isRunning}
            aria-label="Close submission results"
          >
            <X size={18} />
          </button>
        </div>

        <div className="submission-results">
          <table>
            <thead>
              <tr>
                <th>Test case</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: totalTests }).map((_, i) => {
                const result = results && results[i];
                const isPending = !result;
                const rowClass = isPending ? 'pending' : (result.passed ? 'passed' : 'failed');

                return (
                  <tr key={i} className={rowClass}>
                    <td>Test case #{i + 1}</td>
                    <td>
                      {result ? (
                        result.passed ? (
                          <span className="status-pass"><CheckCircle2 size={14} /> Passed</span>
                        ) : (
                          <span className="status-fail"><XCircle size={14} /> Failed</span>
                        )
                      ) : isRunning ? (
                        <span className="status-pending"><Loader2 size={14} className="spin-icon" /> Running…</span>
                      ) : (
                        <span className="status-pending">Skipped</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="submission-footer">
          {!isRunning ? (
            <div className="submission-stats">
              <span className={`score ${allPassed ? 'pass' : 'fail'}`}>
                Score: {score}/100
              </span>
            </div>
          ) : (
            <div className="submission-stats">
              <span>Evaluating your solution…</span>
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            className="submission-close-cta"
            disabled={isRunning}
          >
            {isRunning ? 'Running…' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
}
