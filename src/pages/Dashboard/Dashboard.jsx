import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowUp,
  Award,
  BookOpen,
  ChevronDown,
  FileText,
  Play,
  Plus,
  Sparkles,
  Timer,
  Upload,
} from 'lucide-react';
import { db } from '../../data/db';
import { getAllQuestionBanks, getAllSubjects, getSubjectsProgress } from '../../data/repository';
import { openAICoach } from '../../components/AIAssistant/coachBridge';
import GamificationDashboard from '../../components/GamificationDashboard/GamificationDashboard';
import PomodoroTimer from '../../components/PomodoroTimer/PomodoroTimer';
import {
  FolderShapeSvg,
  ModalityTileIcon,
  StudyMapperAvatarSvg,
} from '../../components/StudyMapperArt/StudyMapperArt';
import './Dashboard.css';

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'morning';
  if (hour < 18) return 'afternoon';
  return 'evening';
}

const FOLDER_TONES = ['lemon', 'pink', 'teal', 'lime', 'peach'];

const CYCLING_PROMPTS = [
  'Ask anything about your courses, weak topics, or exams…',
  'Summarize key definitions into flashcards with SM-2…',
  'Quiz me on deadlocks, memory management, or algorithms…',
  'Rebalance my study schedule before Friday’s mock exam…',
];

const QUICK_ACTIONS = [
  { id: 'notes', kind: 'notes', title: 'Notes', hover: 'Create study map', path: '/create' },
  { id: 'flashcards', kind: 'flashcards', title: 'Flashcards', hover: 'Spaced learning hub', path: '/flashcards' },
  { id: 'banks', kind: 'banks', title: 'Question Bank', hover: 'Build mark sets', path: '/qb/create' },
  { id: 'exams', kind: 'exams', title: 'Mock Exam', hover: 'Sit timed paper', action: 'mock' },
  { id: 'planner', kind: 'planner', title: 'Study Plan', hover: 'Map exam dates', path: '/planner' },
  { id: 'coach', kind: 'coach', title: 'AI Coach', hover: 'Ask tutor live', action: 'coach' },
  { id: 'roadmap', kind: 'roadmap', title: 'Roadmaps', hover: 'Explore skill path', path: '/roadmap' },
  { id: 'coding', kind: 'coding', title: 'Coding Lab', hover: 'Run Python code', path: '/coding' },
];

export default function Dashboard() {
  const navigate = useNavigate();
  const [subjects, setSubjects] = useState([]);
  const [subjectProgress, setSubjectProgress] = useState({});
  const [qbanks, setQbanks] = useState([]);
  const [stats, setStats] = useState({ totalUnits: 0, avgProgress: 0, resumeProgress: 0 });
  const [analytics, setAnalytics] = useState({ weekData: [], mockAvg: 0, mockCount: 0 });
  const [loading, setLoading] = useState(true);
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);

  // StudyMapper Hero Composer state
  const [selectedSubjectIdx, setSelectedSubjectIdx] = useState(-1); // -1 = All courses
  const [trayFlash, setTrayFlash] = useState(false);
  const [promptValue, setPromptValue] = useState('');
  const [guided, setGuided] = useState(false);
  const [placeholderIdx, setPlaceholderIdx] = useState(0);

  const greeting = getGreeting();

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const t = window.setInterval(() => {
      setPlaceholderIdx((i) => (i + 1) % CYCLING_PROMPTS.length);
    }, 3600);
    return () => window.clearInterval(t);
  }, []);

  const loadAnalytics = async () => {
    try {
      const exams = await db.mock_exams.toArray();
      const avgScore =
        exams.length > 0
          ? Math.round(exams.reduce((sum, e) => sum + (e.score || 0), 0) / exams.length)
          : 0;

      const sessions = await db.study_sessions.toArray();
      const dayKey = (value) => {
        const d = new Date(value);
        return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      };
      const last7Days = Array.from({ length: 7 }, (_, i) => {
        const d = new Date();
        d.setDate(d.getDate() - (6 - i));
        return {
          dateStr: dayKey(d),
          dayName: d.toLocaleDateString('en-US', { weekday: 'short' }),
          minutes: 0,
        };
      });

      sessions.forEach((s) => {
        if (s.completed === 0) return;
        const day = last7Days.find((d) => d.dateStr === dayKey(s.created_at));
        if (day) day.minutes += s.duration_minutes || 0;
      });

      setAnalytics({ weekData: last7Days, mockAvg: avgScore, mockCount: exams.length });
    } catch (err) {
      console.error('Analytics load error:', err);
    }
  };

  const loadSubjects = async () => {
    setLoading(true);
    const [subs, allQbanks] = await Promise.all([getAllSubjects(), getAllQuestionBanks()]);
    setSubjects(subs);
    setQbanks(allQbanks);

    const progress = await getSubjectsProgress(subs.map((s) => s.id));
    setSubjectProgress(progress);
    const progressValues = Object.values(progress);
    const totalProgressSum = progressValues.reduce((sum, p) => sum + p, 0);

    setStats({
      totalUnits: subs.length,
      avgProgress: subs.length > 0 ? Math.round(totalProgressSum / subs.length) : 0,
      resumeProgress: subs.length > 0 ? progress[subs[0].id] ?? 0 : 0,
    });

    await loadAnalytics();
    setLoading(false);
  };

  useEffect(() => {
    loadSubjects();
  }, []);

  useEffect(() => {
    let timer;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(loadAnalytics, 150);
    };
    window.addEventListener('studymapper:xp', refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('studymapper:xp', refresh);
    };
  }, []);

  const cycleSubjectTab = () => {
    if (subjects.length === 0) {
      navigate('/create');
      return;
    }
    setSelectedSubjectIdx((i) => (i + 1 >= subjects.length ? -1 : i + 1));
    setTrayFlash(true);
    window.setTimeout(() => setTrayFlash(false), 420);
  };

  const handleComposerSend = (e) => {
    e.preventDefault();
    const activeSub = selectedSubjectIdx >= 0 ? subjects[selectedSubjectIdx] : null;
    const prefix = activeSub ? `[${activeSub.title}] ` : '';
    openAICoach(promptValue.trim() ? `${prefix}${promptValue.trim()}` : '');
    setPromptValue('');
  };

  const handleQuickAction = (item) => {
    if (item.path) {
      navigate(item.path);
      return;
    }
    if (item.action === 'coach') {
      openAICoach();
    } else if (item.action === 'mock') {
      if (qbanks.length > 0) navigate(`/mock-exam/setup/${qbanks[0].id}`);
      else navigate('/qb/create');
    }
  };

  const activeSubject = selectedSubjectIdx >= 0 ? subjects[selectedSubjectIdx] : null;
  const maxStudyMinutes = Math.max(...analytics.weekData.map((d) => d.minutes), 30);
  const weekMinutes = analytics.weekData.reduce((sum, d) => sum + d.minutes, 0);
  const avgMinutes = Math.round(weekMinutes / 7);
  const resumeSubject = subjects[0];
  const resumeProgress = resumeSubject ? stats.resumeProgress : 0;

  return (
    <div className="dashboard-content">
      {loading ? (
        <div className="sf-home-shell" style={{ paddingBlock: '2rem' }}>
          <div className="skeleton" style={{ height: '180px', borderRadius: '20px', marginBottom: '28px' }} />
          <div className="skeleton" style={{ height: '130px', borderRadius: '20px' }} />
        </div>
      ) : (
        <div className="sf-home-shell">
          {/* 1. StudyMapper Hero Companion Composer (composer-module__RyLZ2q) */}
          <section className="sf-composer-section" aria-label="Study companion composer">
            <h1 className="sf-composer-title">
              <StudyMapperAvatarSvg size={42} />
              <span>
                Good <em className="sf-highlight">{greeting}</em>
              </span>
            </h1>

            <div className="sf-composer-tray-wrap" data-flash={trayFlash ? 'true' : undefined}>
              <div className="sf-composer-tab-row">
                <div className="sf-composer-tab">
                  <button
                    type="button"
                    className="sf-composer-set-btn"
                    onClick={cycleSubjectTab}
                    aria-label="Switch active study subject"
                  >
                    <span className="sf-material-tiles" aria-hidden="true">
                      <span className="sf-material-tile" style={{ background: '#f9f284' }}>
                        <BookOpen size={11} />
                      </span>
                      <span className="sf-material-tile" style={{ background: '#bbeef0' }}>
                        <FileText size={11} />
                      </span>
                    </span>
                    <span className="sf-set-name">
                      {activeSubject ? activeSubject.title : subjects.length > 0 ? 'All courses' : 'Select or create course'}
                    </span>
                    <ChevronDown size={14} />
                  </button>
                </div>
              </div>

              <div className="sf-composer-tray-body">
                <form className="sf-composer-card" onSubmit={handleComposerSend}>
                  <div className="sf-composer-input-row">
                    <div className="sf-composer-field-wrap">
                      <input
                        type="text"
                        className="sf-composer-input"
                        value={promptValue}
                        onChange={(e) => setPromptValue(e.target.value)}
                        aria-label="Ask StudyMapper AI Coach"
                      />
                      {!promptValue && (
                        <span key={placeholderIdx} className="sf-composer-placeholder">
                          {CYCLING_PROMPTS[placeholderIdx]}
                        </span>
                      )}
                    </div>
                    <button
                      type="submit"
                      className="sf-composer-send"
                      aria-label="Ask AI Coach"
                    >
                      <ArrowUp size={17} />
                    </button>
                  </div>

                  <div className="sf-composer-toolbar">
                    <button
                      type="button"
                      className="sf-guided-btn"
                      aria-pressed={guided}
                      onClick={() => setGuided((v) => !v)}
                    >
                      <Sparkles size={13} />
                      <span>Guided study</span>
                    </button>
                    <button
                      type="button"
                      className="sf-toolbar-chip"
                      onClick={() => navigate('/create?tab=files')}
                    >
                      <Upload size={13} />
                      <span>Upload PDF / PPTX</span>
                    </button>
                    <button
                      type="button"
                      className="sf-toolbar-chip"
                      onClick={() => navigate('/create?tab=youtube')}
                    >
                      <Play size={13} />
                      <span>YouTube / Web URL</span>
                    </button>
                    <button
                      type="button"
                      className="sf-toolbar-chip"
                      onClick={() => navigate('/create?tab=text')}
                    >
                      <FileText size={13} />
                      <span>Paste text</span>
                    </button>
                    <button
                      type="button"
                      className="sf-toolbar-chip"
                      onClick={() => navigate('/qb/create')}
                    >
                      <Award size={13} />
                      <span>Upload bank</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </section>

          {/* 2. StudyMapper 2x4 Quick Action Tile Grid (composer-module__RyLZ2q__actions) */}
          <section className="sf-actions-section" aria-label="Study tools">
            <div className="sf-action-grid">
              {QUICK_ACTIONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="sf-action-btn"
                  onClick={() => handleQuickAction(item)}
                >
                  <span className="sf-action-tile">
                    <ModalityTileIcon kind={item.kind} size={46} />
                  </span>
                  <span className="sf-action-label">
                    <span>{item.title}</span>
                    <span><em>{item.hover}</em></span>
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* 3. StudyMapper SVG Library Folders Grid (HomeFolders-module__ulFXzW) */}
          <section className="sf-folders-section" aria-label="Your library">
            <div className="sf-section-head">
              <h2>Your study folders</h2>
              <div className="sf-section-head-actions">
                <button type="button" className="sf-head-pill" onClick={() => navigate('/qb/create')}>
                  + Question Bank
                </button>
                <button type="button" className="sf-head-pill is-dark" onClick={() => navigate('/create')}>
                  + New Subject
                </button>
              </div>
            </div>

            {subjects.length === 0 && qbanks.length === 0 ? (
              <div className="sf-empty-folder-stage-card" onClick={() => navigate('/create')} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') navigate('/create'); }}>
                <div className="sf-fanned-stage" aria-hidden="true">
                  <div className="sf-leaf" style={{ '--x': '-130', '--angle': '-18deg', background: '#f5d5ff' }}>Plan</div>
                  <div className="sf-leaf" style={{ '--x': '-65', '--angle': '-9deg', background: '#bcf887' }}>Cards</div>
                  <div className="sf-leaf" style={{ '--x': '0', '--angle': '0deg', background: '#f9f284' }}>Notes</div>
                  <div className="sf-leaf" style={{ '--x': '65', '--angle': '9deg', background: '#bbeef0' }}>Mock</div>
                  <div className="sf-leaf" style={{ '--x': '130', '--angle': '18deg', background: '#ffca98' }}>Code</div>
                  <div className="sf-fanned-plus">
                    <Plus size={22} />
                  </div>
                </div>
                <h3>Create your first subject folder</h3>
                <p>Drop in a syllabus PDF, DOCX, or photo to build notes, flashcards, and quizzes automatically.</p>
              </div>
            ) : (
              <div className="sf-folders-grid">
                {subjects.map((sub, i) => {
                  const pct = subjectProgress[sub.id] ?? 0;
                  const tone = FOLDER_TONES[i % FOLDER_TONES.length];
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      className="sf-folder-tile"
                      onClick={() => navigate(`/subject/${sub.id}`)}
                    >
                      <div className="sf-folder-shape">
                        <FolderShapeSvg tone={tone} className="sf-folder-svg" />
                        <div className="sf-folder-inside">
                          <span className="sf-folder-pct">{pct}%</span>
                          <span className="sf-folder-open-pill">Open map</span>
                        </div>
                      </div>
                      <span className="sf-folder-name">{sub.title}</span>
                      <span className="sf-folder-sub">{pct > 0 ? `${pct}% studied` : 'Ready to start'}</span>
                    </button>
                  );
                })}

                {qbanks.map((qb) => (
                  <button
                    key={qb.id}
                    type="button"
                    className="sf-folder-tile"
                    onClick={() => navigate(`/qb/${qb.id}`)}
                  >
                    <div className="sf-folder-shape">
                      <FolderShapeSvg tone="teal" className="sf-folder-svg" />
                      <div className="sf-folder-inside">
                        <span className="sf-folder-pct">QB</span>
                        <span className="sf-folder-open-pill">Practice</span>
                      </div>
                    </div>
                    <span className="sf-folder-name">{qb.title}</span>
                    <span className="sf-folder-sub">Question bank</span>
                  </button>
                ))}

                {/* Create New Subject Folder Slot */}
                <button
                  type="button"
                  className="sf-folder-tile is-create"
                  onClick={() => navigate('/create')}
                >
                  <div className="sf-folder-shape">
                    <FolderShapeSvg tone="muted" className="sf-folder-svg" />
                    <div className="sf-folder-inside">
                      <span className="sf-folder-plus-circle">
                        <Plus size={20} />
                      </span>
                    </div>
                  </div>
                  <span className="sf-folder-name">New Subject</span>
                  <span className="sf-folder-sub">Import notes or outline</span>
                </button>
              </div>
            )}
          </section>

          {/* Mobile inline Focus Timer */}
          {isMobile && (
            <div style={{ marginBottom: '12px' }}>
              <PomodoroTimer />
            </div>
          )}

          {/* 4. Resume Strip + Progress + Quests & 7-Day Focus Analytics */}
          <section className="dashboard-snapshot" aria-label="Learning snapshot">
            <button
              type="button"
              className="resume-card card-button"
              onClick={() => navigate(resumeSubject ? `/subject/${resumeSubject.id}` : '/create')}
            >
              {resumeSubject && (
                <span className="resume-initial" aria-hidden="true">
                  {resumeSubject.title.trim().charAt(0).toUpperCase()}
                </span>
              )}
              <span className="resume-kicker">
                <span className="resume-signal" aria-hidden="true" />
                {resumeSubject ? 'Continue learning' : 'Start here'}
              </span>
              <span className="resume-main">
                <span className="resume-copy">
                  <span className="resume-title">{resumeSubject ? resumeSubject.title : 'Create your first subject'}</span>
                  <span className="resume-meta">
                    {resumeSubject ? `${resumeProgress}% of topics studied` : 'Your first study map starts here.'}
                  </span>
                </span>
                <span className="resume-action" aria-hidden="true">
                  <Play size={20} fill="currentColor" />
                </span>
              </span>
              <span className="resume-footer">
                <span className="resume-progress-track" aria-hidden="true">
                  <span className="resume-progress-fill" style={{ width: `${resumeProgress}%` }} />
                </span>
                <span className="resume-progress-value tabular-nums">{resumeProgress}%</span>
              </span>
            </button>

            <div className="metric-card surface-card">
              <div className="metric-top">
                <span className="metric-label">Avg progress</span>
                <Award size={18} className="metric-icon metric-icon--amber" aria-hidden="true" />
              </div>
              <div className="metric-readout">
                <span className="metric-value tabular-nums">
                  {stats.avgProgress}<span className="metric-value-suffix">%</span>
                </span>
              </div>
              <div className="metric-progress">
                <span className="metric-progress-track" aria-hidden="true">
                  <span
                    className="metric-progress-fill"
                    style={{
                      width: `${stats.avgProgress}%`,
                      minWidth: stats.avgProgress > 0 ? '6px' : '0',
                    }}
                  />
                </span>
                <p className="metric-caption">
                  {stats.totalUnits === 0 ? 'Add a subject to begin' : `${stats.totalUnits} active subjects`}
                </p>
              </div>
            </div>
          </section>

          <GamificationDashboard userId="guest" />

          {/* Study Analytics */}
          <div className="surface-card premium-card analytics-panel">
            <div className="analytics-header">
              <div className="analytics-heading">
                <span className="analytics-icon-chip" aria-hidden="true">
                  <Activity size={18} />
                </span>
                <div>
                  <h2>Study analytics</h2>
                  <p className="analytics-subtitle">How your last seven days are shaping up</p>
                </div>
              </div>
              <span className="analytics-range">Last 7 days</span>
            </div>

            <div className="analytics-grid">
              <section className="analytics-chart-container" aria-label="Focus time over the last 7 days">
                <div className="analytics-stat-head">
                  <div>
                    <span className="analytics-stat-label">Focus time</span>
                    <div className="analytics-stat-value">
                      {weekMinutes}<span className="analytics-stat-unit">min</span>
                    </div>
                  </div>
                  <span className="analytics-stat-meta">{avgMinutes} min/day avg</span>
                </div>

                <div className="focus-chart">
                  <div className="focus-chart-grid" aria-hidden="true">
                    <span /><span /><span /><span />
                  </div>
                  <div className="focus-chart-columns">
                    {analytics.weekData.map((day, idx) => {
                      const heightPct = Math.min((day.minutes / maxStudyMinutes) * 100, 100);
                      const isToday = idx === analytics.weekData.length - 1;
                      return (
                        <div key={day.dateStr} className={`focus-column ${isToday ? 'is-today' : ''}`}>
                          <div className="focus-bar-track">
                            <div
                              className="focus-bar-fill"
                              style={{ height: `${heightPct}%`, minHeight: day.minutes > 0 ? '4px' : '0' }}
                            >
                              <span className="focus-bar-tooltip">{day.minutes} min</span>
                            </div>
                          </div>
                          <span className="focus-day-label">{day.dayName}</span>
                        </div>
                      );
                    })}
                  </div>
                  {weekMinutes === 0 && (
                    <div className="focus-chart-empty">
                      <Timer size={16} aria-hidden="true" />
                      <span>No focus sessions yet</span>
                    </div>
                  )}
                </div>
              </section>

              <section className="analytics-performance-container" aria-label="Mock exam performance">
                <div className="analytics-stat-head">
                  <div>
                    <span className="analytics-stat-label">Mock exams</span>
                    <div className="analytics-stat-value">
                      {analytics.mockAvg}<span className="analytics-stat-unit">%</span>
                    </div>
                  </div>
                  <span className="analytics-stat-meta">{analytics.mockCount} taken</span>
                </div>

                <div className="performance-card">
                  <div
                    className="radial-progress-wrapper"
                    style={{
                      background: `conic-gradient(var(--info) ${analytics.mockAvg * 3.6}deg, var(--border-strong) ${analytics.mockAvg * 3.6}deg)`,
                    }}
                  >
                    <div className="radial-progress-inner">
                      <span>{analytics.mockAvg}%</span>
                    </div>
                  </div>
                  <div className="performance-info">
                    <div className="performance-title">Average score</div>
                    <div className="performance-subtitle">
                      {analytics.mockCount === 0
                        ? 'Take a mock exam to set a baseline.'
                        : `Across ${analytics.mockCount} mock exam${analytics.mockCount === 1 ? '' : 's'}.`}
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
