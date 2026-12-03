import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  getSubjectById,
  getUnitsForSubject,
  getTopicsForUnits,
  updateSubject,
  getQuestionBanksForSubject,
  deleteSubject,
  deleteQuestionBank,
  getSubjectReadinessStats,
  getSourcesForSubject,
  saveSubjectSource,
  deleteSubjectSource,
} from '../../data/repository';
import { extractSourceFromFile } from '../../core/ocr/fileParserService';
import {
  BookOpen,
  Calendar,
  Check,
  ChevronRight,
  FileText,
  Gamepad2,
  Headphones,
  Layers,
  Loader,
  Mic,
  Plus,
  MessageSquare,
  Timer,
  Trash2,
} from 'lucide-react';
import { openAICoach } from '../../components/AIAssistant/coachBridge';
import { useToast } from '../../components/ToastProvider/toastContext';
import './SubjectView.css';
import './SubjectViewNew.css';

export default function SubjectView() {
  const { subjectId } = useParams();
  const navigate = useNavigate();
  const [subject, setSubject] = useState(null);
  const [unitsWithTopics, setUnitsWithTopics] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleInput, setTitleInput] = useState('');
  const [expandedUnits, setExpandedUnits] = useState(new Set());
  const [questionBanks, setQuestionBanks] = useState([]);
  const [sources, setSources] = useState([]);
  const [isUploadingSource, setIsUploadingSource] = useState(false);
  const materialInputRef = useRef(null);
  const [readiness, setReadiness] = useState({
    deckCount: 0,
    totalCards: 0,
    dueCards: 0,
    masteredCards: 0,
    examCount: 0,
    mockAvg: null,
  });
  const [confirmDelete, setConfirmDelete] = useState(null); // 'subject' | bankId | { type: 'source', id } | null

  const toast = useToast();

  const loadData = useCallback(async () => {
    setLoading(true);
    const sub = await getSubjectById(subjectId);
    if (!sub) {
      navigate('/dashboard');
      return;
    }
    setSubject(sub);
    setTitleInput(sub.title);

    const units = await getUnitsForSubject(subjectId);
    const topics = await getTopicsForUnits(units.map(u => u.id));
    const topicsByUnit = new Map(units.map(u => [u.id, []]));
    for (const t of topics) topicsByUnit.get(t.unit_id)?.push(t);
    const result = units.map(u => ({
      ...u,
      topics: topicsByUnit.get(u.id).sort((a, b) => a.order_index - b.order_index),
    }));
    setUnitsWithTopics(result);
    // Expand all by default
    setExpandedUnits(new Set(units.map(u => u.id)));

    const [banks, subjectSources, readinessStats] = await Promise.all([
      getQuestionBanksForSubject(subjectId),
      getSourcesForSubject(subjectId),
      getSubjectReadinessStats(
        topics.map((t) => t.id),
        [],
      ),
    ]);
    const finalReadiness =
      banks.length > 0
        ? await getSubjectReadinessStats(
            topics.map((t) => t.id),
            banks.map((b) => b.id),
          )
        : readinessStats;

    setQuestionBanks(banks);
    setSources(subjectSources);
    setReadiness(finalReadiness);

    setLoading(false);
  }, [subjectId, navigate]);

  useEffect(() => { loadData(); }, [loadData, subjectId]);

  const handleSaveTitle = async () => {
    if (titleInput.trim() && titleInput.trim() !== subject.title) {
      await updateSubject(subject.id, { title: titleInput.trim() });
      setSubject({ ...subject, title: titleInput.trim() });
    }
    setEditingTitle(false);
  };

  const toggleUnit = (unitId) => {
    setExpandedUnits(prev => {
      const next = new Set(prev);
      if (next.has(unitId)) next.delete(unitId);
      else next.add(unitId);
      return next;
    });
  };

  const handleDeleteSubject = async () => {
    try {
      await deleteSubject(subjectId);
      toast('Subject deleted successfully', 'success');
      navigate('/dashboard');
    } catch {
      toast('Failed to delete subject', 'error');
    }
    setConfirmDelete(null);
  };

  const handleDeleteQB = async (bankId) => {
    try {
      await deleteQuestionBank(bankId);
      setQuestionBanks(prev => prev.filter(b => b.id !== bankId));
      toast('Question bank deleted', 'success');
    } catch {
      toast('Failed to delete question bank', 'error');
    }
    setConfirmDelete(null);
  };

  const handleAddMaterial = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingSource(true);
    try {
      const { pages } = await extractSourceFromFile(file);
      const saved = await saveSubjectSource(subjectId, { file, pages });
      setSources((prev) => [saved, ...prev]);
      toast(`Saved "${file.name}" (${saved.page_count} page${saved.page_count !== 1 ? 's' : ''})`, 'success');
    } catch (err) {
      console.error(err);
      toast(err?.message || 'Could not process material file.', 'error');
    } finally {
      setIsUploadingSource(false);
    }
  };

  const handleDeleteSource = async (sourceId) => {
    try {
      await deleteSubjectSource(sourceId);
      setSources((prev) => prev.filter((s) => s.id !== sourceId));
      toast('Source removed', 'success');
    } catch {
      toast('Failed to remove source', 'error');
    }
    setConfirmDelete(null);
  };

  if (loading) {
    return (
      <div className="loading-container">
        <Loader size={28} className="spin-icon" />
        <p>Loading subject…</p>
      </div>
    );
  }

  const allTopics = unitsWithTopics.flatMap((u) => u.topics);
  const totalTopics = allTopics.length;
  const studiedTopics = allTopics.filter((t) => t.has_content === 1).length;
  const coveragePct = totalTopics > 0 ? Math.round((studiedTopics / totalTopics) * 100) : 0;
  const nextStudyTopic = allTopics.find((t) => t.has_content !== 1) || allTopics[0] || null;
  const cardMasteryPct =
    readiness.totalCards > 0
      ? Math.round((readiness.masteredCards / readiness.totalCards) * 100)
      : 0;

  const handleOpenSubjectNotes = () => {
    if (nextStudyTopic) {
      navigate(`/topic/${nextStudyTopic.id}`);
      return;
    }
    document.getElementById('sv-units-section')?.scrollIntoView({ behavior: 'smooth' });
    toast('Add topics to generate subject notes.', 'info');
  };

  const handleOpenMockExam = () => {
    if (questionBanks.length > 0) {
      navigate(`/mock-exam/setup/${questionBanks[0].id}`);
    } else {
      navigate(`/subject/${subjectId}/qb/create`);
    }
  };

  const handleOpenQuestionBank = () => {
    if (questionBanks.length > 0) {
      navigate(`/qb/${questionBanks[0].id}`);
    } else {
      navigate(`/subject/${subjectId}/qb/create`);
    }
  };

  const handleOpenSubjectCoach = () => {
    openAICoach(`Help me study "${subject.title}". Quiz me or summarize the most important concepts.`);
  };

  const handleUpcomingTool = (toolName) => {
    toast(`${toolName} is scheduled in Phase 3 of upgrading.md.`, 'info');
  };

  return (
    <div className="sv-page">

      {/* Confirmation Modal */}
      {confirmDelete && (
        <div className="sv-modal-overlay" onClick={() => setConfirmDelete(null)}>
          <div className="sv-modal" onClick={e => e.stopPropagation()}>
            <Trash2 size={28} className="sv-modal-icon" />
            <h3>
              {confirmDelete === 'subject'
                ? 'Delete Subject?'
                : confirmDelete?.type === 'source'
                  ? 'Remove Source Material?'
                  : 'Delete Question Bank?'}
            </h3>
            <p>
              {confirmDelete === 'subject'
                ? 'This will permanently delete this subject, all its units, topics, notes, and generated content. This action cannot be undone.'
                : confirmDelete?.type === 'source'
                  ? 'This will remove the uploaded source file and its extracted pages from this subject.'
                  : 'This will permanently delete this question bank and all its questions. This action cannot be undone.'}
            </p>
            <div className="sv-modal-actions">
              <button className="btn btn-secondary" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button
                className="btn btn-danger"
                onClick={() => {
                  if (confirmDelete === 'subject') handleDeleteSubject();
                  else if (confirmDelete?.type === 'source') handleDeleteSource(confirmDelete.id);
                  else handleDeleteQB(confirmDelete);
                }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      <header className="sv-head">
        <div className="sv-head-copy">
          {editingTitle ? (
            <div className="title-edit">
              <input
                className="input subject-name-input"
                value={titleInput}
                onChange={e => setTitleInput(e.target.value)}
                autoFocus
                onKeyDown={e => e.key === 'Enter' && handleSaveTitle()}
              />
              <button className="btn btn-primary btn-sm" onClick={handleSaveTitle}><Check size={14} /> Save</button>
            </div>
          ) : (
            <>
              <span className="sv-eyebrow">Subject Workspace</span>
              <h1 className="sv-title" onClick={() => setEditingTitle(true)}>
                {subject.title}
                <span className="sv-title-accent"> </span>
              </h1>
            </>
          )}
          <p className="sv-subtitle">
            {unitsWithTopics.length} unit{unitsWithTopics.length !== 1 ? 's' : ''} · {totalTopics} topic{totalTopics !== 1 ? 's' : ''} · {studiedTopics} studied
          </p>
        </div>

        <div className="sv-metrics" aria-label="Subject metrics">
          <div className="sv-metric">
            <span className="sv-metric-label"><BookOpen size={11} /> Units</span>
            <span className="sv-metric-value">{unitsWithTopics.length}</span>
          </div>
          <div className="sv-metric">
            <span className="sv-metric-label"><Check size={11} /> Topics</span>
            <span className="sv-metric-value">{totalTopics}</span>
          </div>
          <div className="sv-metric">
            <span className="sv-metric-label"><BookOpen size={11} /> Studied</span>
            <span className="sv-metric-value">{studiedTopics}</span>
          </div>
        </div>

        <div className="sv-head-actions">
          <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete('subject')} title="Delete Subject">
            <Trash2 size={14} /> Delete
          </button>
        </div>
      </header>

      {/* Modality-Coded Course Tool Hub */}
      <nav className="sv-tool-hub" aria-label="Course study tools">
        <button
          type="button"
          className="sv-tool-pill"
          data-modality="notes"
          onClick={handleOpenSubjectNotes}
        >
          <span className="sv-tool-icon" aria-hidden="true"><BookOpen size={15} /></span>
          <span className="sv-tool-text">
            <strong>{nextStudyTopic?.has_content === 1 ? 'Notes' : 'Continue Notes'}</strong>
            <small>{nextStudyTopic ? nextStudyTopic.title : 'Browse syllabus'}</small>
          </span>
        </button>

        <button
          type="button"
          className="sv-tool-pill"
          data-modality="warm"
          onClick={() => navigate(`/flashcards?subject=${subjectId}`)}
        >
          <span className="sv-tool-icon" aria-hidden="true"><Layers size={15} /></span>
          <span className="sv-tool-text">
            <strong>Flashcards</strong>
            <small className="tabular-nums">
              {readiness.dueCards > 0
                ? `${readiness.dueCards} due today`
                : readiness.deckCount > 0
                  ? `${readiness.totalCards} cards`
                  : 'Open spaced hub'}
            </small>
          </span>
        </button>

        <button
          type="button"
          className="sv-tool-pill"
          data-modality="assess"
          onClick={handleOpenQuestionBank}
        >
          <span className="sv-tool-icon" aria-hidden="true"><FileText size={15} /></span>
          <span className="sv-tool-text">
            <strong>Question Bank</strong>
            <small className="tabular-nums">
              {questionBanks.length > 0
                ? `${questionBanks.length} bank${questionBanks.length !== 1 ? 's' : ''}`
                : 'Upload paper'}
            </small>
          </span>
        </button>

        <button
          type="button"
          className="sv-tool-pill"
          data-modality="assess"
          onClick={handleOpenMockExam}
        >
          <span className="sv-tool-icon" aria-hidden="true"><Timer size={15} /></span>
          <span className="sv-tool-text">
            <strong>Mock Exam</strong>
            <small>
              {questionBanks.length > 0 ? 'Timed test setup' : 'Create bank first'}
            </small>
          </span>
        </button>

        <button
          type="button"
          className="sv-tool-pill"
          data-modality="tutor"
          onClick={() => navigate('/planner')}
        >
          <span className="sv-tool-icon" aria-hidden="true"><Calendar size={15} /></span>
          <span className="sv-tool-text">
            <strong>Study Plan</strong>
            <small>Schedule sessions</small>
          </span>
        </button>

        <button
          type="button"
          className="sv-tool-pill"
          data-modality="tutor"
          onClick={handleOpenSubjectCoach}
        >
          <span className="sv-tool-icon" aria-hidden="true"><MessageSquare size={15} /></span>
          <span className="sv-tool-text">
            <strong>AI Coach</strong>
            <small>Scoped to subject</small>
          </span>
        </button>

        <button
          type="button"
          className="sv-tool-pill is-upcoming"
          data-modality="notes"
          aria-disabled="true"
          onClick={() => handleUpcomingTool('Live Lecture Capture')}
        >
          <span className="sv-tool-icon" aria-hidden="true"><Mic size={15} /></span>
          <span className="sv-tool-text">
            <strong>Live Capture</strong>
            <small>Soon</small>
          </span>
        </button>

        <button
          type="button"
          className="sv-tool-pill is-upcoming"
          data-modality="tutor"
          aria-disabled="true"
          onClick={() => handleUpcomingTool('Audio Recap')}
        >
          <span className="sv-tool-icon" aria-hidden="true"><Headphones size={15} /></span>
          <span className="sv-tool-text">
            <strong>Audio Recap</strong>
            <small>Soon</small>
          </span>
        </button>

        <button
          type="button"
          className="sv-tool-pill is-upcoming"
          data-modality="practice"
          aria-disabled="true"
          onClick={() => handleUpcomingTool('Study Arcade')}
        >
          <span className="sv-tool-icon" aria-hidden="true"><Gamepad2 size={15} /></span>
          <span className="sv-tool-text">
            <strong>Arcade</strong>
            <small>Soon</small>
          </span>
        </button>
      </nav>

      {/* Subject-Level Readiness Stats Strip */}
      <section className="sv-readiness" aria-label="Subject readiness">
        <div className="sv-readiness-card">
          <div className="sv-readiness-head">
            <span>Topics Studied</span>
            <strong className="tabular-nums">{coveragePct}%</strong>
          </div>
          <div className="sv-readiness-value tabular-nums">
            {studiedTopics} / {totalTopics}
          </div>
          <div className="sv-readiness-bar" aria-hidden="true">
            <div className="sv-readiness-fill is-notes" style={{ width: `${coveragePct}%` }} />
          </div>
        </div>

        <div className="sv-readiness-card">
          <div className="sv-readiness-head">
            <span>Due Flashcards</span>
            <strong className="tabular-nums">
              {readiness.deckCount} deck{readiness.deckCount !== 1 ? 's' : ''}
            </strong>
          </div>
          <div className="sv-readiness-value tabular-nums">{readiness.dueCards}</div>
          <div className="sv-readiness-sub tabular-nums">
            {readiness.totalCards > 0
              ? `${cardMasteryPct}% mastered (${readiness.masteredCards}/${readiness.totalCards})`
              : 'No cards generated yet'}
          </div>
        </div>

        <div className="sv-readiness-card">
          <div className="sv-readiness-head">
            <span>Mock Exam Avg</span>
            <strong className="tabular-nums">
              {questionBanks.length} bank{questionBanks.length !== 1 ? 's' : ''}
            </strong>
          </div>
          <div className="sv-readiness-value tabular-nums">
            {readiness.mockAvg !== null ? `${readiness.mockAvg}%` : '--'}
          </div>
          <div className="sv-readiness-sub tabular-nums">
            {readiness.examCount > 0
              ? `${readiness.examCount} exam${readiness.examCount !== 1 ? 's' : ''} completed`
              : 'No mock exams taken yet'}
          </div>
        </div>
      </section>

      <section id="sv-units-section" className="sv-card">
        <div className="sv-card-head">
          <span className="sv-icon"><BookOpen size={15} /></span>
          <div className="sv-card-copy">
            <h2>Units & Topics</h2>
            <p>Click a unit to expand. Studied topics show a green dot and badge.</p>
          </div>
        </div>

        <div className="sv-units">
          {unitsWithTopics.map((unit) => (
            <div key={unit.id} className={`sv-unit ${expandedUnits.has(unit.id) ? 'is-open' : ''}`}>
              <div className="sv-unit-head" onClick={() => toggleUnit(unit.id)}>
                <ChevronRight size={16} className="sv-unit-chev" />
                <span className="sv-unit-title">{unit.title}</span>
                <span className="sv-unit-count">{unit.topics.length} topic{unit.topics.length !== 1 ? 's' : ''}</span>
              </div>

              {expandedUnits.has(unit.id) && (
                <div className="sv-unit-body">
                  {unit.topics.length > 0 ? (
                    <div className="sv-topics">
                      {unit.topics.map((topic) => (
                        <div
                          key={topic.id}
                          className={`sv-topic ${topic.has_content === 1 ? 'is-studied' : ''}`}
                          onClick={() => navigate(`/topic/${topic.id}`)}
                        >
                          <span className="sv-topic-dot" aria-hidden="true" />
                          <span className="sv-topic-name">{topic.title}</span>
                          {topic.has_content === 1 && <span className="sv-topic-badge">Studied</span>}
                          <ChevronRight size={13} className="sv-topic-chev" />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="sv-unit-empty">No topics in this unit</p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="sv-card">
        <div className="sv-card-head">
          <span className="sv-icon is-amber"><FileText size={15} /></span>
          <div className="sv-card-copy">
            <h2>Course Materials</h2>
            <p>Uploaded PDFs, PPTX slides, and images are stored locally for side-by-side viewing inside topic notes.</p>
          </div>
          <input
            ref={materialInputRef}
            type="file"
            accept=".pdf,.pptx,.docx,.doc,.txt,.md,image/*"
            hidden
            onChange={handleAddMaterial}
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => materialInputRef.current?.click()}
            disabled={isUploadingSource}
          >
            {isUploadingSource ? <Loader size={13} className="spin-icon" /> : <Plus size={13} />}
            <span>{isUploadingSource ? 'Saving…' : 'Add Material'}</span>
          </button>
        </div>

        {sources.length === 0 ? (
          <div className="sv-empty">
            <FileText size={28} />
            <p><strong>No course materials attached yet.</strong> Add a PDF, DOCX, or image to inspect it side-by-side while studying topics.</p>
          </div>
        ) : (
          <div className="sv-qb-grid">
            {sources.map((src) => (
              <div
                key={src.id}
                className="sv-qb-card"
                onClick={() => {
                  if (nextStudyTopic) {
                    navigate(`/topic/${nextStudyTopic.id}?sourceId=${src.id}`);
                  } else {
                    toast('Add a topic unit first to open the split-screen reader.', 'info');
                  }
                }}
              >
                <span className="sv-qb-icon sv-src-icon"><FileText size={16} /></span>
                <h4>{src.file_name}</h4>
                <p className="tabular-nums">
                  {src.page_count} page{src.page_count !== 1 ? 's' : ''} · Added {new Date(src.created_at).toLocaleDateString()}
                </p>
                <button
                  type="button"
                  className="sv-qb-delete"
                  onClick={(e) => {
                    e.stopPropagation();
                    setConfirmDelete({ type: 'source', id: src.id });
                  }}
                  title="Remove Source"
                  aria-label={`Remove source ${src.file_name}`}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="sv-card">
        <div className="sv-card-head">
          <span className="sv-icon is-emerald"><FileText size={15} /></span>
          <div className="sv-card-copy">
            <h2>Question Banks</h2>
            <p>Upload past papers to generate AI answers and practice questions.</p>
          </div>
          <button className="btn btn-primary btn-sm" onClick={() => navigate(`/subject/${subjectId}/qb/create`)}>
            <Plus size={13} /> Add Question Bank
          </button>
        </div>

        {questionBanks.length === 0 ? (
          <div className="sv-empty">
            <FileText size={28} />
            <p><strong>No question banks yet.</strong> Upload past papers to generate AI answers and practice questions.</p>
          </div>
        ) : (
          <div className="sv-qb-grid">
            {questionBanks.map(bank => (
              <div key={bank.id} className="sv-qb-card" onClick={() => navigate(`/qb/${bank.id}`)}>
                <span className="sv-qb-icon"><FileText size={16} /></span>
                <h4>{bank.title}</h4>
                <p>Uploaded {new Date(bank.created_at).toLocaleDateString()}</p>
                <button
                  className="sv-qb-delete"
                  onClick={(e) => { e.stopPropagation(); setConfirmDelete(bank.id); }}
                  title="Delete Question Bank"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

    </div>
  );
}