import { useState, useEffect, useCallback } from 'react';
import { v4 as uuidv4 } from 'uuid';
import {
  FileText,
  Sparkles,
  Upload,
  History,
  CheckCircle2,
  ArrowUpRight,
  Trash2,
  Plus,
  Loader,
} from 'lucide-react';
import {
  MARK_ALLOCATIONS,
  evaluateAndSaveEssayDraft,
  getSavedEssayDrafts,
  deleteEssayDraft,
} from '../../core/quiz/essayGraderEngine';
import { extractTextFromFile } from '../../core/ocr/fileParserService';
import { useToast } from '../../components/ToastProvider/ToastProvider';
import './EssayGrader.css';

export default function EssayGrader() {
  const toast = useToast();

  const [promptId, setPromptId] = useState(() => uuidv4());
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [rubric, setRubric] = useState('');
  const [maxMarks, setMaxMarks] = useState(20);
  const [draftText, setDraftText] = useState('');

  const [isEvaluating, setIsEvaluating] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [activeEval, setActiveEval] = useState(null);
  const [scoreDelta, setScoreDelta] = useState(null);
  const [history, setHistory] = useState([]);

  const loadHistory = useCallback(async () => {
    const drafts = await getSavedEssayDrafts();
    setHistory(drafts);
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const wordCount = draftText.trim() ? draftText.trim().split(/\s+/).length : 0;

  const handleEvaluate = async (e) => {
    e?.preventDefault();
    if (!prompt.trim()) {
      toast('Enter the essay prompt or question first.', 'error');
      return;
    }
    if (!draftText.trim()) {
      toast('Write or upload your draft answer to evaluate.', 'error');
      return;
    }

    setIsEvaluating(true);
    try {
      const result = await evaluateAndSaveEssayDraft({
        promptId,
        title,
        prompt,
        rubric,
        maxMarks,
        draftText,
        useAi: true,
      });
      setActiveEval(result.record);
      setScoreDelta(result.scoreDelta);
      await loadHistory();
      toast(
        `Evaluated Revision ${result.record.revision_number}: ${result.record.totalScore}/${result.record.maxScore}`,
        'success'
      );
    } catch (err) {
      toast(err.message || 'Could not evaluate draft.', 'error');
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsImporting(true);
    try {
      const text = await extractTextFromFile(file);
      if (text && text.trim()) {
        setDraftText(text.trim());
        if (!title.trim()) {
          setTitle(file.name.replace(/\.[^.]+$/, ''));
        }
        toast(`Imported ${file.name} into draft editor.`, 'success');
      } else {
        toast('Could not extract readable text from that file.', 'warning');
      }
    } catch (err) {
      console.error(err);
      toast('Failed to read uploaded file.', 'error');
    } finally {
      setIsImporting(false);
      e.target.value = '';
    }
  };

  const handleLoadRevision = (item) => {
    setPromptId(item.prompt_id || uuidv4());
    setTitle(item.title || '');
    setPrompt(item.prompt || '');
    setRubric(item.rubric || '');
    setMaxMarks(item.max_marks || 20);
    setDraftText(item.draft_text || '');
    setActiveEval(item);
    setScoreDelta(null);
  };

  const handleNewEssay = () => {
    setPromptId(uuidv4());
    setTitle('');
    setPrompt('');
    setRubric('');
    setDraftText('');
    setActiveEval(null);
    setScoreDelta(null);
  };

  const handleDeleteDraft = async (id) => {
    await deleteEssayDraft(id);
    if (activeEval?.id === id) {
      setActiveEval(null);
      setScoreDelta(null);
    }
    await loadHistory();
  };

  return (
    <div className="eg-page">
      <header className="eg-head">
        <div>
          <span className="eg-eyebrow">Practice · Writing Coach</span>
          <h1 className="eg-title">Rubric Essay &amp; Long-Answer Grader</h1>
          <p className="eg-subtitle">
            Score exam answers and essays across Clarity, Structure, Technical Accuracy, and Completeness
            with targeted coaching edits—never auto-rewriting your voice.
          </p>
        </div>

        <button type="button" className="btn btn-secondary" onClick={handleNewEssay}>
          <Plus size={15} aria-hidden="true" />
          New essay
        </button>
      </header>

      <div className="eg-grid">
        <form className="eg-editor card" onSubmit={handleEvaluate}>
          <div className="eg-field-row">
            <div className="eg-field eg-field--grow">
              <label htmlFor="eg-title">Assignment title (optional)</label>
              <input
                id="eg-title"
                type="text"
                className="input"
                placeholder="e.g. CAP Theorem Essay"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="eg-field">
              <span className="eg-label-static">Mark allocation</span>
              <div className="eg-marks-pills" role="group" aria-label="Mark allocation">
                {MARK_ALLOCATIONS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`eg-mark-pill ${maxMarks === m ? 'is-active' : ''}`}
                    onClick={() => setMaxMarks(m)}
                    aria-pressed={maxMarks === m}
                  >
                    {m === 100 ? '100 pts' : `${m}m`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="eg-field">
            <label htmlFor="eg-prompt">Prompt or exam question</label>
            <textarea
              id="eg-prompt"
              className="textarea"
              rows={2}
              placeholder="Paste the essay prompt or 10-mark exam question..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
          </div>

          <div className="eg-field">
            <label htmlFor="eg-rubric">Optional rubric / grading criteria</label>
            <textarea
              id="eg-rubric"
              className="textarea"
              rows={2}
              placeholder="e.g. Must compare CP vs AP trade-offs and cite real systems like Dynamo or Spanner"
              value={rubric}
              onChange={(e) => setRubric(e.target.value)}
            />
          </div>

          <div className="eg-field">
            <div className="eg-draft-head">
              <label htmlFor="eg-draft">Your draft answer</label>
              <div className="eg-draft-tools">
                <span className="eg-word-count tabular-nums">{wordCount} words</span>
                <label className="btn btn-secondary btn-sm eg-upload-btn">
                  {isImporting ? (
                    <Loader size={13} className="spin-icon" aria-hidden="true" />
                  ) : (
                    <Upload size={13} aria-hidden="true" />
                  )}
                  <span>Upload PDF / DOCX / TXT</span>
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt,.md,application/pdf"
                    onChange={handleFileUpload}
                    style={{ display: 'none' }}
                  />
                </label>
              </div>
            </div>
            <textarea
              id="eg-draft"
              className="textarea eg-draft-area"
              rows={11}
              placeholder="Write or paste your draft response here..."
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary eg-submit-btn"
            disabled={isEvaluating}
          >
            {isEvaluating ? (
              <Loader size={16} className="spin-icon" aria-hidden="true" />
            ) : (
              <Sparkles size={16} aria-hidden="true" />
            )}
            {isEvaluating ? 'Evaluating draft…' : 'Evaluate draft'}
          </button>
        </form>

        <aside className="eg-side">
          {activeEval ? (
            <section
              className="eg-report card"
              aria-label="Coaching report"
              data-testid="essay-evaluation-report"
            >
              <div className="eg-score-banner">
                <div>
                  <span className="eg-score-caption">
                    Revision {activeEval.revision_number || 1} · Coaching Score
                  </span>
                  <strong className="eg-score-total tabular-nums">
                    {activeEval.totalScore} / {activeEval.maxScore}{' '}
                    <small>({activeEval.overallPct}%)</small>
                  </strong>
                </div>

                {scoreDelta !== null && (
                  <span
                    className={`eg-delta-pill tabular-nums ${
                      scoreDelta >= 0 ? 'is-up' : 'is-down'
                    }`}
                  >
                    <ArrowUpRight size={13} aria-hidden="true" />
                    {scoreDelta >= 0 ? `+${scoreDelta}` : scoreDelta} vs prev
                  </span>
                )}
              </div>

              <p className="eg-summary-copy">{activeEval.overallSummary}</p>

              <div className="eg-criteria">
                {(activeEval.criteria || []).map((c) => {
                  const pct = c.maxScore > 0 ? Math.round((c.score / c.maxScore) * 100) : 0;
                  return (
                    <div key={c.id} className="eg-criterion">
                      <div className="eg-criterion-top">
                        <strong>{c.label}</strong>
                        <span className="tabular-nums">
                          {c.score} / {c.maxScore}
                        </span>
                      </div>
                      <div className="eg-bar">
                        <div className="eg-bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <p>{c.feedback}</p>
                    </div>
                  );
                })}
              </div>

              {activeEval.inlineSuggestions?.length > 0 && (
                <div className="eg-inline-box">
                  <h3>Inline improvement suggestions</h3>
                  {activeEval.inlineSuggestions.map((sug, i) => (
                    <div key={sug.id || i} className="eg-inline-card">
                      <span className="eg-issue-tag">{sug.issue}</span>
                      {sug.quote && <blockquote className="eg-quote">“{sug.quote}”</blockquote>}
                      <p>{sug.suggestion}</p>
                    </div>
                  ))}
                </div>
              )}

              {activeEval.nextSteps?.length > 0 && (
                <div className="eg-next-box">
                  <h3>Next-step edits</h3>
                  <ul>
                    {activeEval.nextSteps.map((step, i) => (
                      <li key={i}>
                        <CheckCircle2 size={14} aria-hidden="true" />
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          ) : (
            <section className="eg-empty card">
              <FileText size={24} aria-hidden="true" />
              <h2>Ready to review your draft</h2>
              <p>
                Paste a question and your answer, then click <strong>Evaluate draft</strong> for a
                criterion-by-criterion coaching breakdown and revision tracking.
              </p>
            </section>
          )}

          <section className="eg-history card" aria-label="Revision history">
            <div className="eg-history-head">
              <h2>
                <History size={16} aria-hidden="true" />
                Revision history
              </h2>
              <span className="eg-count-pill tabular-nums">{history.length}</span>
            </div>

            {history.length === 0 ? (
              <p className="eg-history-empty">Graded drafts save here automatically for score comparison.</p>
            ) : (
              <ul className="eg-history-list">
                {history.map((item) => (
                  <li key={item.id} className="eg-history-item">
                    <button
                      type="button"
                      className="eg-history-load"
                      onClick={() => handleLoadRevision(item)}
                    >
                      <strong>
                        {item.title} · Rev {item.revision_number || 1}
                      </strong>
                      <small className="tabular-nums">
                        {item.total_score}/{item.max_score} ({item.overall_pct}%)
                      </small>
                    </button>
                    <button
                      type="button"
                      className="eg-history-del"
                      onClick={() => handleDeleteDraft(item.id)}
                      aria-label={`Delete ${item.title}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
