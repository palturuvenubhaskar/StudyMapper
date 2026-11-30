import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  Check,
  Flame,
  Layers,
  Play,
  Plus,
  Search,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { getSpacedLearningHubData } from '../../data/repository';
import ReviewSession from '../../components/FlashcardsStudy/ReviewSession';
import '../TopicStudy/FlashcardsStudy.css';
import './SpacedHub.css';

const SUBJECT_ACCENTS = [
  'var(--brand-sf-peach-500)',
  'var(--brand-sf-lime-500)',
  'var(--brand-sf-blue-500)',
  'var(--brand-sf-lemon-500)',
  'var(--brand-sf-pink-500)',
];

export default function SpacedHub() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialSubject = searchParams.get('subject') || 'all';
  const [hubData, setHubData] = useState({
    decks: [],
    subjects: [],
    globalStats: {
      totalDecks: 0,
      totalCards: 0,
      dueToday: 0,
      newCards: 0,
      learningCards: 0,
      masteredCards: 0,
      masteryPercent: 0,
    },
  });
  const [loading, setLoading] = useState(true);
  const [subjectFilter, setSubjectFilter] = useState(initialSubject);
  const [dueOnly, setDueOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDeckIds, setSelectedDeckIds] = useState([]);
  const [activeSession, setActiveSession] = useState(null);

  const loadHub = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getSpacedLearningHubData();
      setHubData(data);
    } catch (err) {
      console.error('Failed to load spaced learning hub:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHub();
  }, [loadHub]);

  const subjectToneMap = useMemo(() => {
    const map = new Map();
    hubData.subjects.forEach((s, idx) => {
      map.set(s.id, SUBJECT_ACCENTS[idx % SUBJECT_ACCENTS.length]);
    });
    return map;
  }, [hubData.subjects]);

  const filteredDecks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return hubData.decks.filter((deck) => {
      if (subjectFilter !== 'all' && deck.subjectId !== subjectFilter) return false;
      if (dueOnly && deck.dueCount === 0) return false;
      if (!q) return true;
      return (
        deck.title.toLowerCase().includes(q) ||
        deck.topicTitle.toLowerCase().includes(q) ||
        deck.subjectTitle.toLowerCase().includes(q)
      );
    });
  }, [hubData.decks, subjectFilter, dueOnly, searchQuery]);

  const selectedDecks = useMemo(
    () => hubData.decks.filter((d) => selectedDeckIds.includes(d.id)),
    [hubData.decks, selectedDeckIds],
  );

  const selectedDueCount = useMemo(
    () => selectedDecks.reduce((sum, d) => sum + d.dueCount, 0),
    [selectedDecks],
  );

  const selectedTotalCount = useMemo(
    () => selectedDecks.reduce((sum, d) => sum + d.totalCount, 0),
    [selectedDecks],
  );

  const toggleDeckSelection = (deckId) => {
    setSelectedDeckIds((prev) =>
      prev.includes(deckId) ? prev.filter((id) => id !== deckId) : [...prev, deckId],
    );
  };

  const handleSelectVisible = () => {
    const visibleIds = filteredDecks.map((d) => d.id);
    const allVisibleSelected =
      visibleIds.length > 0 && visibleIds.every((id) => selectedDeckIds.includes(id));

    if (allVisibleSelected) {
      setSelectedDeckIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedDeckIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const startAllDueSession = () => {
    const dueDeckIds = hubData.decks.filter((d) => d.dueCount > 0).map((d) => d.id);
    if (dueDeckIds.length === 0) return;
    setActiveSession({
      deckIds: dueDeckIds,
      includeAll: false,
      title: `All Due Decks (${hubData.globalStats.dueToday} cards)`,
    });
  };

  const startSelectedSession = (includeAll = false) => {
    if (selectedDecks.length === 0) return;
    const ids = includeAll
      ? selectedDecks.filter((d) => d.totalCount > 0).map((d) => d.id)
      : selectedDecks.filter((d) => d.dueCount > 0).map((d) => d.id);

    if (ids.length === 0) return;
    const countLabel = includeAll ? selectedTotalCount : selectedDueCount;
    setActiveSession({
      deckIds: ids,
      includeAll,
      title: `Combined Session · ${ids.length} deck${ids.length !== 1 ? 's' : ''} (${countLabel} cards)`,
    });
  };

  const startSingleDeckSession = (deck, includeAll = false) => {
    setActiveSession({
      deckIds: [deck.id],
      includeAll,
      title: deck.title,
    });
  };

  if (activeSession) {
    return (
      <div className="spaced-hub-session-wrap">
        <ReviewSession
          deckIds={activeSession.deckIds}
          includeAll={activeSession.includeAll}
          title={activeSession.title}
          onFinish={() => {
            setActiveSession(null);
            loadHub();
          }}
        />
      </div>
    );
  }

  const { globalStats } = hubData;
  const allVisibleSelected =
    filteredDecks.length > 0 && filteredDecks.every((d) => selectedDeckIds.includes(d.id));

  return (
    <div className="spaced-hub-page">
      <div className="spaced-hub-shell">
        <header className="spaced-hub-header">
          <div className="spaced-hub-title-block">
            <div className="spaced-hub-eyebrow">
              <Layers size={14} aria-hidden="true" />
              <span>SM-2 Spaced Repetition</span>
            </div>
            <h1>Spaced Learning Hub</h1>
            <p>
              Review due flashcards across every subject or combine multiple decks into one focused active-recall session.
            </p>
          </div>

          <div className="spaced-hub-header-actions">
            <button
              type="button"
              className="btn btn-primary spaced-hub-study-all-btn"
              onClick={startAllDueSession}
              disabled={loading || globalStats.dueToday === 0}
            >
              <Play size={16} aria-hidden="true" />
              <span>
                {globalStats.dueToday > 0
                  ? `Study All Due (${globalStats.dueToday})`
                  : 'All Caught Up'}
              </span>
            </button>
          </div>
        </header>

        {/* Global Stats Strip */}
        <section className="spaced-hub-stats" aria-label="Global flashcard summary">
          <div className="spaced-stat-card spaced-stat-card--due">
            <div className="spaced-stat-top">
              <span className="spaced-stat-label">Due Today</span>
              <Flame size={16} aria-hidden="true" />
            </div>
            <div className="spaced-stat-value tabular-nums">{globalStats.dueToday}</div>
            <div className="spaced-stat-sub">
              across {globalStats.totalDecks} deck{globalStats.totalDecks !== 1 ? 's' : ''}
            </div>
          </div>

          <div className="spaced-stat-card spaced-stat-card--new">
            <div className="spaced-stat-top">
              <span className="spaced-stat-label">New</span>
              <Sparkles size={16} aria-hidden="true" />
            </div>
            <div className="spaced-stat-value tabular-nums">{globalStats.newCards}</div>
            <div className="spaced-stat-sub">unseen cards</div>
          </div>

          <div className="spaced-stat-card spaced-stat-card--learning">
            <div className="spaced-stat-top">
              <span className="spaced-stat-label">Learning</span>
              <Layers size={16} aria-hidden="true" />
            </div>
            <div className="spaced-stat-value tabular-nums">{globalStats.learningCards}</div>
            <div className="spaced-stat-sub">interval &lt; 21 days</div>
          </div>

          <div className="spaced-stat-card spaced-stat-card--mastered">
            <div className="spaced-stat-top">
              <span className="spaced-stat-label">Mastered</span>
              <Trophy size={16} aria-hidden="true" />
            </div>
            <div className="spaced-stat-value tabular-nums">{globalStats.masteredCards}</div>
            <div className="spaced-stat-sub tabular-nums">
              {globalStats.masteryPercent}% of {globalStats.totalCards} total
            </div>
          </div>
        </section>

        {loading ? (
          <div className="spaced-hub-grid" aria-busy="true">
            {[1, 2, 3].map((n) => (
              <div key={n} className="skeleton spaced-hub-skeleton" />
            ))}
          </div>
        ) : hubData.decks.length === 0 ? (
          <section className="spaced-hub-empty">
            <div className="spaced-hub-empty-icon">
              <Layers size={34} aria-hidden="true" />
            </div>
            <h2>No flashcard decks yet</h2>
            <p>
              Open any topic in your subjects and generate AI flashcards to build your spaced repetition queue.
            </p>
            <div className="spaced-hub-empty-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => navigate('/dashboard')}
              >
                Browse Subjects
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => navigate('/create')}
              >
                <Plus size={16} aria-hidden="true" />
                Create Subject
              </button>
            </div>
          </section>
        ) : (
          <>
            {/* Filter & Search Toolbar */}
            <section className="spaced-hub-controls" aria-label="Deck filters">
              <div className="spaced-hub-search-row">
                <div className="spaced-hub-search-wrap">
                  <Search size={15} className="spaced-hub-search-icon" aria-hidden="true" />
                  <input
                    type="search"
                    className="spaced-hub-search-input"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter decks by title, topic, or subject…"
                    aria-label="Filter flashcard decks"
                  />
                </div>

                <div className="spaced-hub-toggles">
                  <button
                    type="button"
                    className={`spaced-filter-chip ${dueOnly ? 'is-active' : ''}`}
                    onClick={() => setDueOnly((v) => !v)}
                    aria-pressed={dueOnly}
                  >
                    Due Today Only
                  </button>
                  {filteredDecks.length > 0 && (
                    <button
                      type="button"
                      className="spaced-filter-chip"
                      onClick={handleSelectVisible}
                    >
                      {allVisibleSelected ? 'Deselect Visible' : 'Select Visible'}
                    </button>
                  )}
                </div>
              </div>

              {hubData.subjects.length > 0 && (
                <div className="spaced-subject-pills" role="tablist" aria-label="Filter by subject">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={subjectFilter === 'all'}
                    className={`spaced-subject-pill ${subjectFilter === 'all' ? 'is-active' : ''}`}
                    onClick={() => setSubjectFilter('all')}
                  >
                    All Subjects ({hubData.decks.length})
                  </button>
                  {hubData.subjects.map((sub) => {
                    const count = hubData.decks.filter((d) => d.subjectId === sub.id).length;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        role="tab"
                        aria-selected={subjectFilter === sub.id}
                        className={`spaced-subject-pill ${subjectFilter === sub.id ? 'is-active' : ''}`}
                        onClick={() => setSubjectFilter(sub.id)}
                      >
                        <span
                          className="spaced-subject-dot"
                          style={{ background: subjectToneMap.get(sub.id) }}
                        />
                        <span>{sub.title} ({count})</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Combined Multi-Deck Selection Bar */}
            {selectedDeckIds.length > 0 && (
              <section className="spaced-combine-bar" aria-label="Combined multi-deck session">
                <div className="spaced-combine-info">
                  <strong>
                    {selectedDeckIds.length} deck{selectedDeckIds.length !== 1 ? 's' : ''} selected
                  </strong>
                  <span className="tabular-nums">
                    {selectedDueCount} due · {selectedTotalCount} total cards
                  </span>
                </div>
                <div className="spaced-combine-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={selectedDueCount === 0}
                    onClick={() => startSelectedSession(false)}
                  >
                    <Play size={14} aria-hidden="true" />
                    Study Selected Due ({selectedDueCount})
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={selectedTotalCount === 0}
                    onClick={() => startSelectedSession(true)}
                  >
                    Practice All ({selectedTotalCount})
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setSelectedDeckIds([])}
                    aria-label="Clear deck selection"
                  >
                    <X size={14} aria-hidden="true" />
                    Clear
                  </button>
                </div>
              </section>
            )}

            {/* Deck Cards Grid */}
            {filteredDecks.length === 0 ? (
              <div className="spaced-hub-no-match">
                <p>No decks match the current filters.</p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setSubjectFilter('all');
                    setDueOnly(false);
                    setSearchQuery('');
                  }}
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <section className="spaced-hub-grid" aria-label="Flashcard decks">
                {filteredDecks.map((deck) => {
                  const isSelected = selectedDeckIds.includes(deck.id);
                  const dotColor =
                    (deck.subjectId && subjectToneMap.get(deck.subjectId)) ||
                    'var(--brand-sf-peach-500)';
                  const learningPct =
                    deck.totalCount > 0 ? (deck.learningCount / deck.totalCount) * 100 : 0;

                  return (
                    <article
                      key={deck.id}
                      className={`spaced-deck-card ${isSelected ? 'is-selected' : ''}`}
                    >
                      <div className="spaced-deck-top">
                        <span className="spaced-deck-subject">
                          <span
                            className="spaced-subject-dot"
                            style={{ background: dotColor }}
                            aria-hidden="true"
                          />
                          <span>{deck.subjectTitle}</span>
                        </span>

                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={isSelected}
                          aria-label={`Select ${deck.title} for combined session`}
                          className={`spaced-deck-checkbox ${isSelected ? 'is-checked' : ''}`}
                          onClick={() => toggleDeckSelection(deck.id)}
                        >
                          {isSelected && <Check size={13} strokeWidth={2.8} aria-hidden="true" />}
                        </button>
                      </div>

                      <div className="spaced-deck-body">
                        <h2 className="spaced-deck-title">{deck.title}</h2>
                        {deck.topicTitle && (
                          <p className="spaced-deck-topic">
                            {deck.unitTitle ? `${deck.unitTitle} · ` : ''}
                            {deck.topicTitle}
                          </p>
                        )}
                      </div>

                      <div className="spaced-deck-metrics tabular-nums">
                        <div className="spaced-metric-pill is-new">
                          <span>New</span>
                          <strong>{deck.newCount}</strong>
                        </div>
                        <div className={`spaced-metric-pill ${deck.dueCount > 0 ? 'is-due' : ''}`}>
                          <span>Due</span>
                          <strong>{deck.dueCount}</strong>
                        </div>
                        <div className="spaced-metric-pill is-mastered">
                          <span>Mastered</span>
                          <strong>{deck.masteredCount}</strong>
                        </div>
                      </div>

                      <div className="spaced-deck-progress">
                        <div className="spaced-deck-progress-head tabular-nums">
                          <span>Mastery</span>
                          <span>
                            {deck.masteryPercent}% ({deck.totalCount} cards)
                          </span>
                        </div>
                        <div className="spaced-deck-progress-track" aria-hidden="true">
                          <div
                            className="spaced-deck-progress-mastered"
                            style={{ width: `${deck.masteryPercent}%` }}
                          />
                          <div
                            className="spaced-deck-progress-learning"
                            style={{ width: `${learningPct}%` }}
                          />
                        </div>
                      </div>

                      <div className="spaced-deck-actions">
                        {deck.dueCount > 0 ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm spaced-deck-primary-btn"
                            onClick={() => startSingleDeckSession(deck, false)}
                          >
                            <Play size={14} aria-hidden="true" />
                            Study Due ({deck.dueCount})
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm spaced-deck-primary-btn"
                            disabled={deck.totalCount === 0}
                            onClick={() => startSingleDeckSession(deck, true)}
                          >
                            <Play size={14} aria-hidden="true" />
                            Practice All ({deck.totalCount})
                          </button>
                        )}

                        {deck.topic_id && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => navigate(`/topic/${deck.topic_id}/flashcards`)}
                            title="Open topic flashcard manager"
                          >
                            <span>Deck</span>
                            <ArrowUpRight size={14} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
