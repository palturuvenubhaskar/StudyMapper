import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  getStudentProfile,
  getCodingStats,
  getCodingProblems,
  saveCodingProblem,
  getLearningTrack,
  createLearningTrack,
  getLearningLesson,
  saveLearningLesson,
} from '../../data/repository';
import { useToast } from '../../components/ToastProvider/toastContext';
import {
  Code2, Loader, ChevronRight, Zap, Target, TrendingUp, BookOpen,
  CheckCircle2, Lock, Clock, History, ListOrdered, Check, ArrowRight,
  Terminal, Sparkles, Search, Play, Keyboard,
} from 'lucide-react';
import PremiumSelect from '../../components/PremiumSelect/PremiumSelect';
import { LANGUAGES, getCurriculum } from './data/curriculum';
import { problems as starterProblems } from './data/problemTestCases';
import './CodingPractice.css';
import './CodingPracticeHub.css';

const TOPIC_CATEGORIES = {
  'Fundamentals': [
    'Hello World & I/O',
    'Variables & Data Types',
    'Operators & Expressions',
    'Conditionals (If/Else/Switch)',
    'Loops (For/While)',
    'Functions & Methods',
    'Strings Basics',
    'Arrays/Lists Basics',
    'Error Handling & Exceptions',
  ],
  'Number & Math Problems': [
    'Number Operations',
    'Pattern Printing',
    'Math & Logic Puzzles',
    'Prime Numbers & Factorials',
    'Base Conversions',
  ],
  'Data Structures': [
    'Arrays',
    'Strings',
    'Linked Lists',
    'Stacks',
    'Queues',
    'Trees',
    'Graphs',
    'Hashing',
  ],
  'Algorithms': [
    'Sorting',
    'Searching',
    'Recursion',
    'Dynamic Programming',
    'Greedy',
    'Backtracking',
  ],
};

// Build flattened options array with group headers for PremiumSelect
const TOPICS_OPTIONS = [];
Object.entries(TOPIC_CATEGORIES).forEach(([category, topics]) => {
  TOPICS_OPTIONS.push({ label: category, value: '', isGroupHeader: true });
  topics.forEach(t => TOPICS_OPTIONS.push({ label: t, value: t }));
});

const QUICK_LANGUAGES = ['Python', 'JavaScript', 'Java', 'C++', 'TypeScript'];
const LEARN_QUICK_LANGUAGES = ['Python', 'JavaScript', 'Java', 'C++', 'HTML', 'CSS'];
const DIFFICULTIES = ['Easy', 'Medium', 'Hard'];

const difficultyChip = (difficulty) =>
  `hub-chip is-${typeof difficulty === 'string' ? difficulty.toLowerCase() : 'easy'}`;

const statusMeta = (status) => {
  if (status === 'solved') return { label: 'Solved', dot: 'is-solved', state: 'is-solved' };
  if (status === 'generating') return { label: 'Building', dot: 'is-building', state: 'is-building' };
  return { label: 'Unsolved', dot: '', state: '' };
};

export default function CodingPractice() {
  const navigate = useNavigate();
  const toast = useToast();
  const [searchParams] = useSearchParams();

  // Deep links from a lesson can reopen the learning track on the right language.
  const requestedTab = searchParams.get('tab');
  const requestedLanguage = searchParams.get('lang');
  const [activeTab, setActiveTab] = useState(requestedTab === 'learn' ? 'learn' : 'practice');

  const [profile, setProfile] = useState(null);
  const [stats, setStats] = useState({ total: 0, solved: 0, topics: {} });
  const [recentProblems, setRecentProblems] = useState([]);
  const [showAllProblems, setShowAllProblems] = useState(false);
  const [historyFilter, setHistoryFilter] = useState('all'); // 'all' | 'solved' | 'unsolved'
  const [historySearch, setHistorySearch] = useState('');

  // Practice generator state
  const [language, setLanguage] = useState('Python');
  const [topic, setTopic] = useState('Hello World & I/O');
  const [difficulty, setDifficulty] = useState('Easy');
  const [generating, setGenerating] = useState(false);

  // Learning track state
  const [learnLanguage, setLearnLanguage] = useState(
    () => (LANGUAGES.includes(requestedLanguage) ? requestedLanguage : 'Python')
  );
  const [learningTrack, setLearningTrack] = useState(null);
  const [completedLessons, setCompletedLessons] = useState([]);
  const [generatingLesson, setGeneratingLesson] = useState(false);
  const [activeLessonIdx, setActiveLessonIdx] = useState(0);
  const [trackLoading, setTrackLoading] = useState(false);

  const loadPracticeHistory = useCallback(async () => {
    const p = await getStudentProfile();
    setProfile(prev => (prev?.id === p?.id ? prev : p));
    const ownerId = p?.id || 'guest';
    const [s, problems] = await Promise.all([
      getCodingStats(ownerId),
      getCodingProblems(ownerId),
    ]);
    setStats(s);
    setRecentProblems(problems);
  }, []);

  useEffect(() => {
    loadPracticeHistory();
  }, [loadPracticeHistory]);

  useEffect(() => {
    const refresh = () => loadPracticeHistory();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [loadPracticeHistory]);

  useEffect(() => {
    const tab = searchParams.get('tab');
    const lang = searchParams.get('lang');
    if (tab === 'learn') setActiveTab('learn');
    if (LANGUAGES.includes(lang)) setLearnLanguage(lang);
  }, [searchParams]);

  const loadLearningTrack = useCallback(async () => {
    setTrackLoading(true);
    const profileId = profile?.id || 'guest';
    let track = await getLearningTrack(profileId, learnLanguage);
    if (!track) {
      track = await createLearningTrack(profileId, learnLanguage);
    }
    setLearningTrack(track);

    const curriculum = getCurriculum(learnLanguage);
    const completed = [];
    let lastCompletedIdx = -1;
    for (let i = 0; i < curriculum.length; i++) {
      const lesson = await getLearningLesson(track.id, curriculum[i].title);
      if (lesson && lesson.status === 'solved') {
        completed.push(curriculum[i].title);
        lastCompletedIdx = i;
      }
    }
    setCompletedLessons(completed);

    const nextIdx = lastCompletedIdx + 1 < curriculum.length ? lastCompletedIdx + 1 : lastCompletedIdx;
    setActiveLessonIdx(nextIdx);
    setTrackLoading(false);
  }, [learnLanguage, profile?.id]);

  useEffect(() => {
    if (activeTab === 'learn') {
      loadLearningTrack();
    }
  }, [activeTab, loadLearningTrack]);

  const generateProblem = async () => {
    setGenerating(true);
    try {
      const problem = await saveCodingProblem(profile?.id || 'guest', {
        title: `${topic} Problem`,
        statement: '',
        constraints: '',
        sample_input: '',
        sample_output: '',
        explanation: '',
        hints: '',
        test_cases: '',
        language,
        topic,
        difficulty,
        status: 'generating',
      });
      navigate(`/coding/workspace/${problem.id}`);
    } catch (err) {
      console.error(err);
      toast('Error: ' + err.message, 'error');
    }
    setGenerating(false);
  };

  const startLearningLesson = async (index, topicName) => {
    if (generatingLesson) return;

    if (!learningTrack) {
      toast('Please wait, loading track...', 'info');
      return;
    }

    if (index > activeLessonIdx && index !== 0) {
      toast('Complete previous lessons first to unlock this topic.', 'error');
      return;
    }

    setGeneratingLesson(true);
    toast('Preparing workspace...', 'info');
    try {
      let lesson = await getLearningLesson(learningTrack.id, topicName);

      if (!lesson) {
        lesson = await saveLearningLesson(learningTrack.id, learnLanguage, topicName, {
          title: topicName,
          theory: '',
          problem_statement: '',
          sample_input: '',
          sample_output: '',
          hints: '',
          status: 'generating',
        });
      }

      navigate(`/coding/learning/${lesson.id}`);
    } catch (err) {
      console.error(err);
      toast('Error preparing workspace: ' + err.message, 'error');
    }
    setGeneratingLesson(false);
  };

  const problemsById = useMemo(() => {
    const map = new Map();
    recentProblems.forEach(p => map.set(p.id, p));
    return map;
  }, [recentProblems]);

  const starterIdSet = useMemo(() => new Set(starterProblems.map(p => p.id)), []);

  const savedCustomProblems = useMemo(
    () => recentProblems.filter(p => !starterIdSet.has(p.id) || p.status === 'solved' || Boolean(p.user_code)),
    [recentProblems, starterIdSet]
  );

  const filteredProblems = useMemo(() => {
    const query = historySearch.trim().toLowerCase();
    return savedCustomProblems.filter(p => {
      if (historyFilter === 'solved' && p.status !== 'solved') return false;
      if (historyFilter === 'unsolved' && p.status === 'solved') return false;
      if (query) {
        const hay = `${p.title || ''} ${p.topic || ''} ${p.language || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [savedCustomProblems, historyFilter, historySearch]);

  const visibleProblems = showAllProblems ? filteredProblems : filteredProblems.slice(0, 8);
  const successRate = stats.total > 0 ? Math.round((stats.solved / stats.total) * 100) : 0;
  const topicEntries = Object.entries(stats.topics)
    .sort((a, b) => (b[1].total - a[1].total) || a[0].localeCompare(b[0]));

  const latestUnsolved = useMemo(
    () => recentProblems.find(p => p.status !== 'solved'),
    [recentProblems]
  );

  const curriculum = getCurriculum(learnLanguage);
  const completedCount = completedLessons.length;
  const trackPct = curriculum.length ? Math.round((completedCount / curriculum.length) * 100) : 0;
  const nextLesson = curriculum[activeLessonIdx];
  const nextIsReview = Boolean(nextLesson && completedLessons.includes(nextLesson.title));

  return (
    <div className="hub-page">
      <header className="hub-head">
        <div className="hub-head-copy">
          <span className="hub-eyebrow">
            <Code2 size={12} /> Coding Lab
          </span>
          <h1 className="hub-title">Coding Lab</h1>
          <p className="hub-subtitle">
            Generate targeted problems in 18 languages, practice curated challenges with instant tests,
            or follow a guided track.
          </p>
        </div>

        <div className="hub-head-right">
          <div className="hub-metrics" role="group" aria-label="Coding statistics">
            <div className="hub-metric">
              <span className="hub-metric-label">
                <Target size={12} /> Attempted
              </span>
              <span className="hub-metric-value">{stats.total}</span>
            </div>
            <div className="hub-metric">
              <span className="hub-metric-label is-success">
                <CheckCircle2 size={12} /> Solved
              </span>
              <span className="hub-metric-value">{stats.solved}</span>
            </div>
            <div className="hub-metric">
              <span className="hub-metric-label is-amber">
                <TrendingUp size={12} /> Success
              </span>
              <span className="hub-metric-value">
                {successRate}<span className="hub-metric-unit">%</span>
              </span>
            </div>
          </div>

          {latestUnsolved && (
            <button
              type="button"
              className="hub-resume-pill"
              onClick={() => navigate(`/coding/workspace/${latestUnsolved.id}`)}
              title={`Resume ${latestUnsolved.title}`}
            >
              <Play size={12} />
              <span className="hub-resume-label">Resume: {latestUnsolved.title}</span>
              <ArrowRight size={12} />
            </button>
          )}
        </div>
      </header>

      <div className="hub-toolbar">
        <div className="hub-switch" role="tablist" aria-label="Coding mode">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'practice'}
            className={`hub-switch-btn ${activeTab === 'practice' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('practice')}
          >
            <Zap size={15} /> Practice studio
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'learn'}
            className={`hub-switch-btn ${activeTab === 'learn' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('learn')}
          >
            <BookOpen size={15} /> Step-by-step learning
          </button>
        </div>
      </div>

      <div className="hub-body">
        {activeTab === 'practice' ? (
          <div className="hub-grid hub-grid--practice">
            <div className="hub-col">
              {/* 1. AI Problem Generator */}
              <section className="hub-card">
                <div className="hub-card-head">
                  <span className="hub-icon is-lime"><Sparkles size={16} /></span>
                  <div className="hub-card-copy">
                    <h2>Generate a custom problem</h2>
                    <p>Choose your language, topic, and difficulty — AI writes the prompt, hints, and test cases.</p>
                  </div>
                </div>

                <div className="hub-quick-langs" role="group" aria-label="Quick language presets">
                  {QUICK_LANGUAGES.map(lang => (
                    <button
                      key={lang}
                      type="button"
                      className={`hub-lang-pill ${language === lang ? 'is-active' : ''}`}
                      onClick={() => setLanguage(lang)}
                    >
                      {lang}
                    </button>
                  ))}
                </div>

                <div className="hub-fields">
                  <div className="hub-field">
                    <span className="hub-field-label">Language</span>
                    <PremiumSelect
                      value={language}
                      onChange={e => setLanguage(e.target.value)}
                      options={LANGUAGES}
                    />
                  </div>
                  <div className="hub-field">
                    <span className="hub-field-label">Topic</span>
                    <PremiumSelect
                      value={topic}
                      onChange={e => setTopic(e.target.value)}
                      options={TOPICS_OPTIONS}
                    />
                  </div>
                  <div className="hub-field">
                    <span className="hub-field-label">Difficulty</span>
                    <div className="hub-diff-group" role="radiogroup" aria-label="Difficulty">
                      {DIFFICULTIES.map(level => (
                        <button
                          key={level}
                          type="button"
                          role="radio"
                          aria-checked={difficulty === level}
                          className={`hub-diff-btn is-${level.toLowerCase()} ${difficulty === level ? 'is-active' : ''}`}
                          onClick={() => setDifficulty(level)}
                        >
                          <span className="hub-diff-dot" aria-hidden="true" />
                          {level}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="hub-generator-actions">
                  <button
                    type="button"
                    className="hub-cta"
                    onClick={generateProblem}
                    disabled={generating}
                  >
                    {generating
                      ? <><Loader size={16} className="spin-icon" /> Synthesizing…</>
                      : <><Code2 size={16} /> Generate problem <ArrowRight size={15} /></>}
                  </button>
                  <span className="hub-generator-note">
                    {language === 'Python'
                      ? 'Runs instantly in-browser with Python Pyodide.'
                      : 'Supports editor, compiler runner, and AI code review.'}
                  </span>
                </div>
              </section>

              {/* 2. Curated Starter Challenges */}
              <section className="hub-card">
                <div className="hub-card-head">
                  <span className="hub-icon is-teal"><Terminal size={16} /></span>
                  <div className="hub-card-copy">
                    <h2>Starter challenges</h2>
                    <p>Built-in interview &amp; DSA problems with public and hidden test cases ready right away.</p>
                  </div>
                  <span className="hub-badge-count">{starterProblems.length} ready</span>
                </div>

                <ul className="hub-starter-grid">
                  {starterProblems.map(item => {
                    const saved = problemsById.get(item.id);
                    const isSolved = saved?.status === 'solved';
                    const hasDraft = Boolean(saved?.user_code);
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          className={`hub-starter-card ${isSolved ? 'is-solved' : ''}`}
                          onClick={() => navigate(`/coding/workspace/${item.id}`)}
                        >
                          <div className="hub-starter-top">
                            <span className={difficultyChip(item.difficulty)}>{item.difficulty}</span>
                            <span className="hub-chip hub-chip--plain">{item.topic}</span>
                            <span className={`hub-starter-status ${isSolved ? 'is-solved' : hasDraft ? 'is-draft' : ''}`}>
                              {isSolved ? (
                                <><CheckCircle2 size={12} /> Solved</>
                              ) : hasDraft ? (
                                'In progress'
                              ) : (
                                'Python'
                              )}
                            </span>
                          </div>
                          <div className="hub-starter-title">{item.title}</div>
                          <div className="hub-starter-foot">
                            <span>{item.publicTestCases.length} sample · {item.hiddenTestCases.length} hidden tests</span>
                            <span className="hub-starter-go">
                              Solve <ArrowRight size={13} />
                            </span>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>

              {/* 3. Saved / Recent Problems */}
              <section className="hub-card">
                <div className="hub-card-head">
                  <span className="hub-icon is-amber"><History size={16} /></span>
                  <div className="hub-card-copy">
                    <h2>Your problem history</h2>
                    <p>
                      {savedCustomProblems.length > 0
                        ? `${savedCustomProblems.length} saved ${savedCustomProblems.length === 1 ? 'problem' : 'problems'}. Pick up where you left off.`
                        : 'Generated problems and attempted challenges appear here.'}
                    </p>
                  </div>
                  {filteredProblems.length > 8 && (
                    <button
                      type="button"
                      className="hub-link-btn"
                      onClick={() => setShowAllProblems(value => !value)}
                    >
                      {showAllProblems ? 'Show less' : `Show all ${filteredProblems.length}`}
                    </button>
                  )}
                </div>

                {savedCustomProblems.length > 0 && (
                  <div className="hub-history-controls">
                    <div className="hub-filter-pills" role="group" aria-label="Filter saved problems">
                      {[
                        { id: 'all', label: 'All' },
                        { id: 'unsolved', label: 'Unsolved' },
                        { id: 'solved', label: 'Solved' },
                      ].map(f => (
                        <button
                          key={f.id}
                          type="button"
                          className={`hub-filter-pill ${historyFilter === f.id ? 'is-active' : ''}`}
                          onClick={() => setHistoryFilter(f.id)}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {savedCustomProblems.length > 4 && (
                      <div className="hub-search-box">
                        <Search size={13} aria-hidden="true" />
                        <input
                          type="search"
                          value={historySearch}
                          onChange={e => setHistorySearch(e.target.value)}
                          placeholder="Filter by title or topic…"
                          aria-label="Filter saved problems"
                        />
                      </div>
                    )}
                  </div>
                )}

                {visibleProblems.length > 0 ? (
                  <ul className="hub-rows">
                    {visibleProblems.map(p => {
                      const meta = statusMeta(p.status);
                      return (
                        <li key={p.id}>
                          <button
                            type="button"
                            className="hub-row"
                            onClick={() => navigate(`/coding/workspace/${p.id}`)}
                          >
                            <span className={`hub-row-dot ${meta.dot}`} aria-hidden="true" />
                            <span className="hub-row-main">
                              <span className="hub-row-title">{p.title}</span>
                              {p.topic && <span className="hub-row-topic">{p.topic}</span>}
                            </span>
                            <span className={difficultyChip(p.difficulty)}>{p.difficulty}</span>
                            <span className="hub-chip hub-chip--plain">{p.language}</span>
                            <span className={`hub-row-state ${meta.state}`}>{meta.label}</span>
                            <ChevronRight size={15} className="hub-row-chev" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : savedCustomProblems.length > 0 ? (
                  <div className="hub-empty hub-empty--compact">
                    <p>No problems match your current filter.</p>
                  </div>
                ) : (
                  <div className="hub-empty hub-empty--compact">
                    <Code2 size={18} />
                    <p>
                      Generate a problem above or try a starter challenge to begin tracking attempts.
                    </p>
                  </div>
                )}
              </section>
            </div>

            {/* Right Rail */}
            <aside className="hub-col">
              <section className="hub-card">
                <div className="hub-card-head">
                  <span className="hub-icon is-lime"><TrendingUp size={16} /></span>
                  <div className="hub-card-copy">
                    <h2>Topic progress</h2>
                    <p>{stats.total > 0 ? 'Solved problems by topic.' : 'Tracked automatically as you solve.'}</p>
                  </div>
                  <span className="hub-rate">{successRate}%</span>
                </div>

                <div className="hub-track" aria-hidden="true">
                  <div className="hub-track-fill" style={{ width: `${successRate}%` }} />
                </div>

                {topicEntries.length > 0 ? (
                  <div className="hub-topics">
                    {topicEntries.map(([name, data]) => {
                      const percent = data.total > 0 ? (data.solved / data.total) * 100 : 0;
                      return (
                        <div key={name}>
                          <div className="hub-topic-line">
                            <span className="hub-topic-name">{name}</span>
                            <span className="hub-topic-count">{data.solved}/{data.total}</span>
                          </div>
                          <div className="hub-topic-track" aria-hidden="true">
                            <div className="hub-topic-fill" style={{ width: `${percent}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="hub-note">
                    Solve any starter challenge or generated problem to build your topic breakdown.
                  </p>
                )}
              </section>

              <section className="hub-card">
                <div className="hub-card-head">
                  <span className="hub-icon is-teal"><Keyboard size={16} /></span>
                  <div className="hub-card-copy">
                    <h2>Workspace capabilities</h2>
                    <p>Built-in execution &amp; AI tutoring inside every problem.</p>
                  </div>
                </div>

                <ul className="hub-cap-list">
                  <li>
                    <span className="hub-cap-dot is-lime" aria-hidden="true" />
                    <div>
                      <strong>In-browser Python</strong>
                      <span>Pyodide executes sample and hidden test suites locally.</span>
                    </div>
                  </li>
                  <li>
                    <span className="hub-cap-dot is-teal" aria-hidden="true" />
                    <div>
                      <strong>Multi-language runner</strong>
                      <span>C, C++, Java, and JavaScript run via cloud compiler, with AI review for all 18 languages.</span>
                    </div>
                  </li>
                  <li>
                    <span className="hub-cap-dot is-pink" aria-hidden="true" />
                    <div>
                      <strong>AI Tutor &amp; debugging</strong>
                      <span>Streamed code reviews and targeted hints when a test case fails.</span>
                    </div>
                  </li>
                </ul>

                <div className="hub-shortcuts">
                  <span><kbd>Ctrl</kbd> + <kbd>Enter</kbd> Run tests</span>
                  <span><kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Enter</kbd> Submit</span>
                </div>
              </section>
            </aside>
          </div>
        ) : (
          <div className="hub-learn-stack">
            {/* Unified Track Hero Card */}
            <section className="hub-card hub-track-hero">
              <div className="hub-track-hero-main">
                <div className="hub-card-head">
                  <span className="hub-icon is-lime"><BookOpen size={16} /></span>
                  <div className="hub-card-copy">
                    <h2>Guided {learnLanguage} track</h2>
                    <p>One focused concept at a time — read the guide, study examples, and pass the coding check.</p>
                  </div>
                </div>

                <div className="hub-quick-langs" role="group" aria-label="Track language shortcuts">
                  {LEARN_QUICK_LANGUAGES.map(lang => (
                    <button
                      key={lang}
                      type="button"
                      className={`hub-lang-pill ${learnLanguage === lang ? 'is-active' : ''}`}
                      onClick={() => setLearnLanguage(lang)}
                    >
                      {lang}
                    </button>
                  ))}
                </div>

                <div className="hub-track-controls">
                  <div className="hub-field hub-field--compact">
                    <span className="hub-field-label">All languages</span>
                    <PremiumSelect
                      value={learnLanguage}
                      onChange={e => setLearnLanguage(e.target.value)}
                      options={LANGUAGES}
                    />
                  </div>

                  <div className="hub-track-cta-wrap">
                    <button
                      type="button"
                      className="hub-cta"
                      onClick={() => nextLesson && startLearningLesson(activeLessonIdx, nextLesson.title)}
                      disabled={generatingLesson || !nextLesson}
                    >
                      {generatingLesson
                        ? <><Loader size={16} className="spin-icon" /> Preparing…</>
                        : <>{nextIsReview ? <Check size={16} /> : <ArrowRight size={16} />}
                          {nextIsReview ? 'Review last step' : `Start step ${activeLessonIdx + 1}`}</>}
                    </button>
                    <span className="hub-generator-note">
                      {nextLesson ? `Next up: ${nextLesson.title}` : 'Pick a language to begin.'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="hub-track-summary">
                <div className="hub-track-summary-head">
                  <span>Track completion</span>
                  <strong>{completedCount}/{curriculum.length}</strong>
                </div>
                <div className="hub-track" aria-hidden="true">
                  <div className="hub-track-fill" style={{ width: `${trackPct}%` }} />
                </div>
                <p className="hub-note">
                  {completedCount === 0
                    ? 'Step 1 is open. Complete each exercise to unlock the next lesson.'
                    : completedCount === curriculum.length
                      ? 'Every lesson in this track is complete. Revisit any topic anytime.'
                      : `${curriculum.length - completedCount} ${curriculum.length - completedCount === 1 ? 'step' : 'steps'} remaining (${trackPct}% complete).`}
                </p>
              </div>
            </section>

            {/* Curriculum Steps */}
            <section className="hub-card">
              <div className="hub-card-head">
                <span className="hub-icon is-teal"><ListOrdered size={16} /></span>
                <div className="hub-card-copy">
                  <h2>Curriculum roadmap</h2>
                  <p>{curriculum.length} sequential lessons in {learnLanguage}.</p>
                </div>
                {trackLoading && (
                  <span className="hub-loading"><Loader size={12} className="spin-icon" /> Syncing</span>
                )}
              </div>

              <ul className="hub-steps">
                {curriculum.map((lessonData, idx) => {
                  const topicName = lessonData.title;
                  const isCompleted = completedLessons.includes(topicName);
                  const isActive = idx === activeLessonIdx && !isCompleted;
                  const isUnlocked = idx <= activeLessonIdx || isCompleted || idx === 0;
                  const isBusy = generatingLesson && isUnlocked && idx === activeLessonIdx;

                  return (
                    <li key={topicName}>
                      <button
                        type="button"
                        className={`hub-step ${isCompleted ? 'is-completed' : isActive ? 'is-active' : isUnlocked ? 'is-unlocked' : 'is-locked'}`}
                        onClick={() => startLearningLesson(idx, topicName)}
                        disabled={!isUnlocked || generatingLesson}
                      >
                        <span className="hub-step-num">
                          {isCompleted ? <Check size={13} /> : idx + 1}
                        </span>
                        <span className="hub-step-copy">
                          <span className="hub-step-title">{topicName}</span>
                          <span className="hub-step-meta">
                            <Clock size={11} /> {lessonData.time}
                          </span>
                        </span>
                        {isBusy ? (
                          <span className="hub-step-state">
                            <Loader size={11} className="spin-icon" /> Preparing
                          </span>
                        ) : !isUnlocked ? (
                          <span className="hub-step-state">
                            <Lock size={11} /> Locked
                          </span>
                        ) : isCompleted ? (
                          <span className="hub-step-state">
                            <Check size={11} /> Review
                          </span>
                        ) : isActive ? (
                          <span className="hub-step-state">
                            Start now <ArrowRight size={11} />
                          </span>
                        ) : (
                          <span className="hub-step-state">Open</span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
