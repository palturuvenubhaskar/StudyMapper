import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  CircleDot,
  Clock,
  Compass,
  Lock,
  Play,
  Target,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { usePlacementState } from '../../context/navigationState';
import { db } from '../../data/db';
import {
  PLACEMENT_TRACKS,
  TRACKS_BY_ID,
  TOPICS_BY_FULL_ID,
  TOTAL_TOPIC_COUNT,
  topicFullId,
} from './placementCatalog';
import './Placement.css';

const TOPIC_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'remaining', label: 'Remaining' },
  { id: 'learned', label: 'Learned' },
];

const EMPTY_DATA = {
  tracks: {},
  progressByTopicId: {},
  bookmarkedIds: new Set(),
  bookmarkItems: [],
  learned: 0,
  tests: 0,
  avgScore: null,
  bookmarks: 0,
  recentTests: [],
  careerGoal: '',
  nextStep: { to: '/placement/aptitude/learn', label: 'Start with Aptitude' },
};

function percentOf(part, total) {
  if (!total) return 0;
  return Math.round((part / total) * 100);
}

function scoreOf(result) {
  if (!result?.total_questions) return 0;
  return Math.round((result.score / result.total_questions) * 100);
}

function timestampOf(value) {
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatDifficulty(difficulty) {
  if (!difficulty) return '';
  return difficulty.charAt(0).toUpperCase() + difficulty.slice(1);
}

function formatDuration(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest}m`;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

function plural(count, singular, pluralForm = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function buildNextStep(progress) {
  if (!progress?.length) {
    return { to: '/placement/aptitude/learn', label: 'Start with Aptitude', trackId: 'aptitude' };
  }

  const latest = [...progress].sort(
    (a, b) => timestampOf(b.last_studied_at) - timestampOf(a.last_studied_at)
  )[0];
  const match = TOPICS_BY_FULL_ID[latest.topic_id];
  if (!match) {
    return { to: '/placement/aptitude/learn', label: 'Start with Aptitude', trackId: 'aptitude' };
  }

  // A finished topic hands off to the next unfinished one in its track
  // instead of reopening the guide the learner just completed.
  if (latest.status !== 'completed') {
    return {
      to: `/placement/${match.trackId}/learn/${match.topic.id}`,
      label: `Continue: ${match.topic.title}`,
      trackId: match.trackId,
    };
  }

  const completed = new Set(
    progress.filter((p) => p.status === 'completed').map((p) => p.topic_id)
  );
  const track = TRACKS_BY_ID[match.trackId];
  const next = track?.topics.find(
    (topic) => !completed.has(topicFullId(track.id, topic.id))
  );

  if (next) {
    return {
      to: `/placement/${match.trackId}/learn/${next.id}`,
      label: `Next: ${next.title}`,
      trackId: match.trackId,
    };
  }

  return {
    to: `/placement/${match.trackId}/learn/${match.topic.id}`,
    label: `Review: ${match.topic.title}`,
    trackId: match.trackId,
  };
}

export default function Placement() {
  useDocumentTitle('Placement Prep');
  const { saveState, loadState } = usePlacementState('placement-hub');
  const saved = loadState();

  const [activeTrackId, setActiveTrackId] = useState(
    () => (saved?.activeTrackId && TRACKS_BY_ID[saved.activeTrackId] ? saved.activeTrackId : 'aptitude')
  );
  const [topicFilter, setTopicFilter] = useState(() => saved?.topicFilter || 'all');

  useEffect(() => {
    saveState({ activeTrackId, topicFilter });
  }, [activeTrackId, topicFilter, saveState]);

  const data = useLiveQuery(async () => {
    const [progress, results, bookmarks, profiles] = await Promise.all([
      db.placement_learning_progress.toArray(),
      db.placement_test_results.toArray(),
      db.placement_bookmarks.toArray(),
      db.student_profiles.toArray(),
    ]);

    const progressByTopicId = {};
    const completedIds = new Set();
    progress.forEach((p) => {
      progressByTopicId[p.topic_id] = p;
      if (p.status === 'completed') completedIds.add(p.topic_id);
    });

    const bookmarkedIds = new Set(bookmarks.map((b) => b.topic_id));
    const bookmarkItems = [...bookmarks]
      .sort((a, b) => timestampOf(b.created_at) - timestampOf(a.created_at))
      .map((b) => {
        const resolved = TOPICS_BY_FULL_ID[b.topic_id];
        if (!resolved) return null;
        const track = TRACKS_BY_ID[resolved.trackId];
        return {
          id: b.id,
          topicId: resolved.topic.id,
          title: resolved.topic.title,
          estimated: resolved.topic.estimated,
          trackId: resolved.trackId,
          trackName: track?.shortName || resolved.trackId,
          tone: track?.tone || 'assess',
          to: `/placement/${resolved.trackId}/learn/${resolved.topic.id}`,
        };
      })
      .filter(Boolean);

    const tracks = {};
    PLACEMENT_TRACKS.forEach((track) => {
      const learned = track.topics.filter((topic) =>
        completedIds.has(topicFullId(track.id, topic.id))
      ).length;
      const trackResults = results.filter((r) => r.category === track.id);
      const scores = trackResults.map(scoreOf);

      tracks[track.id] = {
        learned,
        total: track.topics.length,
        percent: percentOf(learned, track.topics.length),
        tests: trackResults.length,
        avgScore: scores.length
          ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length)
          : null,
      };
    });

    const allScores = results.map(scoreOf);
    const activeProfile = profiles?.[0] || null;

    return {
      tracks,
      progressByTopicId,
      bookmarkedIds,
      bookmarkItems,
      learned: Object.values(tracks).reduce((sum, track) => sum + track.learned, 0),
      tests: results.length,
      avgScore: allScores.length
        ? Math.round(allScores.reduce((sum, score) => sum + score, 0) / allScores.length)
        : null,
      bookmarks: bookmarkItems.length,
      recentTests: [...results]
        .sort((a, b) => timestampOf(b.created_at) - timestampOf(a.created_at))
        .slice(0, 4),
      careerGoal: activeProfile?.career_goal || '',
      nextStep: buildNextStep(progress),
    };
  }, []);

  const isLoading = data === undefined;
  const view = data || EMPTY_DATA;
  const nextStep = view.nextStep;
  const activeTrack = TRACKS_BY_ID[activeTrackId] || PLACEMENT_TRACKS[0];
  const activeStats = view.tracks[activeTrack.id] || {
    learned: 0,
    total: activeTrack.topics.length,
    percent: 0,
    tests: 0,
    avgScore: null,
  };

  const trackTopicStates = useMemo(() => {
    return activeTrack.topics.map((topic, index) => {
      const fullId = topicFullId(activeTrack.id, topic.id);
      const status = view.progressByTopicId[fullId]?.status || 'not_started';
      const prerequisite = index > 0 ? activeTrack.topics[index - 1] : null;
      const prereqStatus = prerequisite
        ? view.progressByTopicId[topicFullId(activeTrack.id, prerequisite.id)]?.status
        : 'completed';
      const isLocked = Boolean(prerequisite) && prereqStatus !== 'completed';
      const isBookmarked = view.bookmarkedIds.has(fullId);
      return { topic, index, status, prerequisite, isLocked, isBookmarked };
    });
  }, [activeTrack, view.progressByTopicId, view.bookmarkedIds]);

  const spotlight = useMemo(() => {
    const firstPending = trackTopicStates.find((item) => item.status !== 'completed');
    if (firstPending) {
      return {
        ...firstPending,
        modeLabel: firstPending.status === 'in_progress' ? 'Continue topic' : 'Up next in sequence',
        actionLabel: firstPending.status === 'in_progress' ? 'Resume guide' : 'Open guide',
      };
    }
    const firstTopic = trackTopicStates[0];
    return firstTopic
      ? {
          ...firstTopic,
          modeLabel: 'Round complete',
          actionLabel: 'Review guide',
        }
      : null;
  }, [trackTopicStates]);

  const filteredTopicStates = useMemo(() => {
    if (topicFilter === 'learned') {
      return trackTopicStates.filter((item) => item.status === 'completed');
    }
    if (topicFilter === 'remaining') {
      return trackTopicStates.filter((item) => item.status !== 'completed');
    }
    return trackTopicStates;
  }, [trackTopicStates, topicFilter]);

  const totalTrackMinutes = activeTrack.topics.reduce((sum, t) => sum + t.estimated, 0);

  return (
    <div className="placement-hub" aria-busy={isLoading || undefined}>
      <header className="placement-head">
        <div className="placement-head-copy">
          <h1>Placement Prep</h1>
          <p className="placement-subtitle">
            Three interview rounds from screening to offer. Learn concepts in sequence, then test
            under timed pressure.
          </p>
          {view.careerGoal && (
            <Link to="/roadmap" className="placement-goal-chip">
              <Compass size={13} aria-hidden="true" />
              <span>Target role: {view.careerGoal}</span>
            </Link>
          )}
        </div>

        <Link className="placement-cta" to={nextStep.to} title={nextStep.label}>
          <Play size={14} fill="currentColor" aria-hidden="true" />
          <span className="placement-cta-label">{nextStep.label}</span>
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </header>

      <section className="placement-readiness" aria-label="Overall preparation readiness">
        <div className="readiness-metrics">
          <div className="readiness-stat">
            <span className="readiness-value">
              {view.learned}
              <span className="readiness-total">/{TOTAL_TOPIC_COUNT}</span>
            </span>
            <span className="readiness-label">Topics learned</span>
          </div>

          <span className="readiness-divider" aria-hidden="true" />

          <div className="readiness-stat">
            <span className="readiness-value">{view.tests}</span>
            <span className="readiness-label">Tests taken</span>
          </div>

          <span className="readiness-divider" aria-hidden="true" />

          <div className="readiness-stat">
            <span className="readiness-value">
              {view.avgScore === null ? '—' : `${view.avgScore}%`}
            </span>
            <span className="readiness-label">Average score</span>
          </div>

          <span className="readiness-divider" aria-hidden="true" />

          <div className="readiness-stat">
            <span className="readiness-value">{view.bookmarks}</span>
            <span className="readiness-label">Saved guides</span>
          </div>
        </div>

        <div
          className="readiness-pipeline-bar"
          role="img"
          aria-label={`Pipeline progress: ${view.learned} of ${TOTAL_TOPIC_COUNT} topics learned across three rounds`}
        >
          {PLACEMENT_TRACKS.map((track) => {
            const pct = view.tracks[track.id]?.percent ?? 0;
            return (
              <div
                key={track.id}
                className="readiness-segment"
                data-tone={track.tone}
                style={{ flexGrow: track.topics.length }}
                title={`${track.shortName}: ${pct}%`}
              >
                <span className="readiness-segment-fill" style={{ width: `${pct}%` }} />
              </div>
            );
          })}
        </div>
      </section>

      <section className="placement-workspace" aria-label="Interview rounds">
        <div className="placement-rounds-rail" role="tablist" aria-label="Select interview round">
          {PLACEMENT_TRACKS.map((track) => {
            const Icon = track.icon;
            const stats = view.tracks[track.id] || {
              learned: 0,
              total: track.topics.length,
              percent: 0,
              tests: 0,
              avgScore: null,
            };
            const minutes = track.topics.reduce((sum, topic) => sum + topic.estimated, 0);
            const isSelected = activeTrack.id === track.id;

            return (
              <button
                key={track.id}
                type="button"
                role="tab"
                id={`round-tab-${track.id}`}
                aria-selected={isSelected}
                aria-controls={`round-panel-${track.id}`}
                data-tone={track.tone}
                className={`round-tab ${isSelected ? 'is-active' : ''}`}
                onClick={() => {
                  setActiveTrackId(track.id);
                  setTopicFilter('all');
                }}
              >
                <div className="round-tab-top">
                  <span className="round-num">{track.roundNumber}</span>
                  <span className="round-icon" aria-hidden="true">
                    <Icon size={17} strokeWidth={1.9} />
                  </span>
                  <div className="round-title-group">
                    <span className="round-name">{track.name}</span>
                    <span className="round-sub">
                      {plural(track.topics.length, 'topic')} · {formatDuration(minutes)}
                    </span>
                  </div>
                  <span className="round-pct">{stats.percent}%</span>
                </div>

                <div className="round-progress-track" aria-hidden="true">
                  <span
                    className="round-progress-fill"
                    style={{ width: `${stats.percent}%` }}
                  />
                </div>

                <div className="round-tab-foot">
                  <span>
                    {stats.learned}/{stats.total} learned
                  </span>
                  <span>
                    {stats.tests > 0
                      ? `${plural(stats.tests, 'test')} · ${stats.avgScore}% avg`
                      : 'No tests yet'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <div
          className="placement-workbench"
          role="tabpanel"
          id={`round-panel-${activeTrack.id}`}
          aria-labelledby={`round-tab-${activeTrack.id}`}
          data-tone={activeTrack.tone}
        >
          <div className="workbench-head">
            <div className="workbench-top-row">
              <div className="workbench-round-pill">
                <span>{activeTrack.roundLabel}</span>
              </div>

              <div className="workbench-actions">
                <Link
                  to={activeTrack.learnPath}
                  state={{ showSyllabus: true }}
                  className="workbench-btn workbench-btn-secondary"
                >
                  <BookOpen size={15} aria-hidden="true" />
                  <span>Open syllabus</span>
                </Link>
                <Link to={activeTrack.testPath} className="workbench-btn workbench-btn-primary">
                  <Target size={15} aria-hidden="true" />
                  <span>Practice test</span>
                </Link>
              </div>
            </div>

            <div className="workbench-head-copy">
              <h2>{activeTrack.name}</h2>
              <p className="workbench-desc">{activeTrack.description}</p>
            </div>
          </div>

          <div className="workbench-summary">
            <div className="workbench-summary-stats">
              <span>
                <strong>
                  {activeStats.learned}/{activeStats.total}
                </strong>{' '}
                learned
              </span>
              <span className="dot-sep" aria-hidden="true" />
              <span>
                <strong>{formatDuration(totalTrackMinutes)}</strong> total study
              </span>
              <span className="dot-sep" aria-hidden="true" />
              <span>
                <strong>{activeStats.tests}</strong> {activeStats.tests === 1 ? 'test' : 'tests'}
              </span>
              {activeStats.avgScore !== null && (
                <>
                  <span className="dot-sep" aria-hidden="true" />
                  <span>
                    <strong>{activeStats.avgScore}%</strong> avg score
                  </span>
                </>
              )}
            </div>

            <div className="workbench-focus-tags" aria-label="Areas covered">
              {activeTrack.subcategories.map((sub) => (
                <span key={sub} className="workbench-focus-tag">
                  {sub}
                </span>
              ))}
            </div>
          </div>

          {spotlight && (
            <div className="workbench-spotlight">
              <div className="spotlight-copy">
                <span className="spotlight-status">{spotlight.modeLabel}</span>
                <strong className="spotlight-title">
                  {String(spotlight.index + 1).padStart(2, '0')} · {spotlight.topic.title}
                </strong>
                <span className="spotlight-meta">
                  {formatDifficulty(spotlight.topic.difficulty)} · {spotlight.topic.estimated} min
                </span>
              </div>
              <Link
                to={`/placement/${activeTrack.id}/learn/${spotlight.topic.id}`}
                className="spotlight-action"
              >
                <span>{spotlight.actionLabel}</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          )}

          <div className="workbench-topics-bar">
            <h3>Topic sequence</h3>
            <div className="workbench-filter-group" role="group" aria-label="Filter round topics">
              {TOPIC_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`workbench-filter-btn ${topicFilter === f.id ? 'is-active' : ''}`}
                  aria-pressed={topicFilter === f.id}
                  onClick={() => setTopicFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredTopicStates.length === 0 ? (
            <div className="workbench-topics-empty">
              <p>
                {topicFilter === 'learned'
                  ? 'No topics completed in this round yet.'
                  : 'Every topic in this round is learned.'}
              </p>
              <button
                type="button"
                className="workbench-reset-btn"
                onClick={() => setTopicFilter('all')}
              >
                Show all {activeTrack.topics.length} topics
              </button>
            </div>
          ) : (
            <ol className="workbench-topic-grid">
              {filteredTopicStates.map(
                ({ topic, index, status, prerequisite, isLocked, isBookmarked }) => {
                  const isNext = spotlight?.topic.id === topic.id && status !== 'completed';
                  const topicUrl = `/placement/${activeTrack.id}/learn/${topic.id}`;

                  const cardBody = (
                    <>
                      <div className="wb-topic-top">
                        <span className="wb-topic-index">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span className={`wb-topic-diff is-${topic.difficulty}`}>
                          {topic.difficulty}
                        </span>
                        <span className="wb-topic-right">
                          {isBookmarked && (
                            <Bookmark
                              size={13}
                              fill="currentColor"
                              className="wb-topic-bookmark"
                              aria-label="Saved"
                            />
                          )}
                          {status === 'completed' && (
                            <span className="wb-topic-state is-learned">
                              <CheckCircle2 size={13} aria-hidden="true" />
                              Learned
                            </span>
                          )}
                          {status === 'in_progress' && (
                            <span className="wb-topic-state is-progress">
                              <CircleDot size={13} aria-hidden="true" />
                              In progress
                            </span>
                          )}
                          {isNext && status === 'not_started' && (
                            <span className="wb-topic-state is-next">Up next</span>
                          )}
                          {isLocked && (
                            <span className="wb-topic-state is-locked" aria-hidden="true">
                              <Lock size={12} />
                            </span>
                          )}
                        </span>
                      </div>

                      <div className="wb-topic-title">{topic.title}</div>

                      <div className="wb-topic-foot">
                        <span className="wb-topic-time">
                          <Clock size={12} aria-hidden="true" />
                          {topic.estimated} min
                        </span>
                        <span className="wb-topic-action">
                          {isLocked ? (
                            <span className="wb-topic-prereq">After {prerequisite.title}</span>
                          ) : (
                            <>
                              {status === 'completed' ? 'Review' : 'Study'}
                              <ChevronRight size={13} aria-hidden="true" />
                            </>
                          )}
                        </span>
                      </div>
                    </>
                  );

                  return (
                    <li key={topic.id} className="wb-topic-item">
                      {isLocked ? (
                        <div
                          className="wb-topic-card is-locked"
                          aria-disabled="true"
                          title={`Complete ${prerequisite.title} first`}
                        >
                          {cardBody}
                        </div>
                      ) : (
                        <Link
                          to={topicUrl}
                          className={[
                            'wb-topic-card',
                            status === 'completed' ? 'is-learned' : '',
                            isNext ? 'is-next' : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                        >
                          {cardBody}
                        </Link>
                      )}
                    </li>
                  );
                }
              )}
            </ol>
          )}
        </div>
      </section>

      <section className="placement-activity" aria-label="Tests and saved guides">
        <div className="activity-panel">
          <div className="activity-panel-head">
            <h2>Recent tests</h2>
            <span className="activity-panel-meta">
              {view.recentTests.length > 0
                ? `Last ${view.recentTests.length} attempts`
                : 'Timed & AI-evaluated'}
            </span>
          </div>

          {view.recentTests.length > 0 ? (
            <ul className="activity-test-list">
              {view.recentTests.map((result) => {
                const track = TRACKS_BY_ID[result.category];
                return (
                  <li
                    key={result.id}
                    className="activity-test-row"
                    data-tone={track?.tone || 'assess'}
                  >
                    <span className="activity-tone-dot" aria-hidden="true" />
                    <div className="activity-test-info">
                      <span className="activity-test-name">
                        {track?.shortName || result.category}
                        {result.subcategory && result.subcategory !== track?.shortName
                          ? ` · ${result.subcategory}`
                          : ''}
                      </span>
                      <span className="activity-test-meta">
                        {plural(result.total_questions, 'question')}
                        {result.created_at ? ` · ${formatDate(result.created_at)}` : ''}
                      </span>
                    </div>
                    <span className="activity-test-score">{scoreOf(result)}%</span>
                    <Link
                      className="activity-test-retake"
                      to={track?.testPath || '/placement/aptitude/test'}
                    >
                      Retake
                      <ChevronRight size={14} aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="activity-empty">
              <p>No tests taken yet. Pick a round to benchmark your speed and accuracy:</p>
              <div className="activity-quick-tests">
                {PLACEMENT_TRACKS.map((track) => (
                  <Link
                    key={track.id}
                    to={track.testPath}
                    className="activity-quick-pill"
                    data-tone={track.tone}
                  >
                    <Target size={13} aria-hidden="true" />
                    <span>{track.shortName} test</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="activity-panel">
          <div className="activity-panel-head">
            <h2>Saved guides</h2>
            <span className="activity-panel-meta">{view.bookmarkItems.length} pinned</span>
          </div>

          {view.bookmarkItems.length > 0 ? (
            <ul className="activity-bookmark-list">
              {view.bookmarkItems.slice(0, 5).map((item) => (
                <li key={item.id} className="activity-bookmark-row">
                  <Link to={item.to} className="activity-bookmark-link" data-tone={item.tone}>
                    <span className="activity-tone-dot" aria-hidden="true" />
                    <span className="activity-bookmark-title">{item.title}</span>
                    <span className="activity-bookmark-track">{item.trackName}</span>
                    <ChevronRight size={14} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="activity-empty">
              <p>
                Bookmark any concept guide while studying to pin formulas and notes here for quick
                pre-interview review.
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
