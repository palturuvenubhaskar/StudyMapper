import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Calendar,
  ChevronRight,
  Flame,
  FolderOpen,
  PanelLeft,
  Plus,
  Search,
  Timer,
} from 'lucide-react';
import { getAllQuestionBanks, getAllSubjects } from '../../data/repository';
import { getGamificationProfile } from '../../core/gamification/xpEngine';
import PomodoroTimer from '../PomodoroTimer/PomodoroTimer';
import './HomeTopbar.css';

export default function HomeTopbar({
  isSidebarCollapsed,
  onToggleSidebar,
  onSearchClick,
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [openPopover, setOpenPopover] = useState(null); // 'timer' | 'library' | null
  const [subjects, setSubjects] = useState([]);
  const [qbanks, setQbanks] = useState([]);
  const [streak, setStreak] = useState(0);
  const wrapRef = useRef(null);

  const shortcutLabel =
    typeof navigator !== 'undefined' && /mac/i.test(navigator.platform) ? '⌘K' : 'Ctrl K';

  const loadTopbarData = async () => {
    try {
      const [subs, banks, stats] = await Promise.all([
        getAllSubjects(),
        getAllQuestionBanks(),
        getGamificationProfile(),
      ]);
      setSubjects(subs || []);
      setQbanks(banks || []);
      setStreak(stats?.streak_days || 0);
    } catch {
      // ignore initial offline load errors
    }
  };

  useEffect(() => {
    loadTopbarData();
    const onRefresh = () => loadTopbarData();
    window.addEventListener('studymapper:xp', onRefresh);
    return () => window.removeEventListener('studymapper:xp', onRefresh);
  }, [location.pathname]);

  useEffect(() => {
    const onOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpenPopover(null);
      }
    };
    const onEsc = (e) => {
      if (e.key === 'Escape') setOpenPopover(null);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, []);

  const isPlanner = location.pathname === '/planner';

  return (
    <header className="sf-topbar" ref={wrapRef} aria-label="Workspace controls">
      <div className="sf-topbar-left">
        <button
          type="button"
          className="sf-topbar-btn is-icon"
          onClick={onToggleSidebar}
          aria-label={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <PanelLeft size={16} />
        </button>

        <button
          type="button"
          className="sf-topbar-btn sf-topbar-search"
          onClick={onSearchClick}
          aria-label="Quick jump search"
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
            <Search size={14} />
            Quick jump…
          </span>
          <kbd>{shortcutLabel}</kbd>
        </button>

        <button
          type="button"
          className={`sf-topbar-btn sf-topbar-hide-sm ${isPlanner ? 'is-plan-active' : ''}`}
          onClick={() => navigate('/planner')}
        >
          <Calendar size={14} />
          <span>Study Plan</span>
        </button>
      </div>

      <div className="sf-topbar-right" data-topbar-actions="true">
        <button
          type="button"
          className="sf-topbar-btn sf-topbar-streak"
          onClick={() => navigate('/dashboard')}
          title="Study streak"
        >
          <Flame size={14} />
          <span>{streak}d</span>
        </button>

        {/* Subjects & Banks Library Popover */}
        <div className="sf-topbar-pop-wrap">
          <button
            type="button"
            className="sf-topbar-btn sf-topbar-hide-sm"
            aria-expanded={openPopover === 'library'}
            onClick={() => setOpenPopover((p) => (p === 'library' ? null : 'library'))}
          >
            <FolderOpen size={14} />
            <span>Library ({subjects.length + qbanks.length})</span>
          </button>

          {openPopover === 'library' && (
            <div className="sf-topbar-popover" role="dialog" aria-label="Library quick drawer">
              <div className="sf-pop-section-head">
                <span>Your Subjects</span>
                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover(null);
                    navigate('/create');
                  }}
                >
                  + New
                </button>
              </div>
              <div className="sf-pop-list">
                {subjects.length === 0 ? (
                  <div className="sf-pop-empty">No subjects yet. Create your first map.</div>
                ) : (
                  subjects.slice(0, 6).map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      className="sf-pop-item"
                      onClick={() => {
                        setOpenPopover(null);
                        navigate(`/subject/${sub.id}`);
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        <BookOpen size={14} />
                        {sub.title}
                      </span>
                      <ChevronRight size={14} />
                    </button>
                  ))
                )}
              </div>

              <div className="sf-pop-section-head">
                <span>Question Banks</span>
                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover(null);
                    navigate('/qb/create');
                  }}
                >
                  + Upload
                </button>
              </div>
              <div className="sf-pop-list">
                {qbanks.length === 0 ? (
                  <div className="sf-pop-empty">No question banks yet.</div>
                ) : (
                  qbanks.slice(0, 5).map((qb) => (
                    <button
                      key={qb.id}
                      type="button"
                      className="sf-pop-item"
                      onClick={() => {
                        setOpenPopover(null);
                        navigate(`/qb/${qb.id}`);
                      }}
                    >
                      <span>{qb.title}</span>
                      <ChevronRight size={14} />
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Focus Timer Popover */}
        <div className="sf-topbar-pop-wrap">
          <button
            type="button"
            className="sf-topbar-btn sf-topbar-timer"
            aria-expanded={openPopover === 'timer'}
            onClick={() => setOpenPopover((p) => (p === 'timer' ? null : 'timer'))}
          >
            <Timer size={14} />
            <span>Focus</span>
          </button>

          {openPopover === 'timer' && (
            <div className="sf-topbar-popover" role="dialog" aria-label="Focus Timer">
              <PomodoroTimer compact />
            </div>
          )}
        </div>

        <button
          type="button"
          className="sf-topbar-btn is-primary"
          onClick={() => navigate('/create')}
        >
          <Plus size={14} />
          <span>New Subject</span>
        </button>
      </div>
    </header>
  );
}
