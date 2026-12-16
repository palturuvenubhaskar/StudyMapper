import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Calendar,
  ChevronRight,
  FileText,
  Flame,
  FolderOpen,
  MoreHorizontal,
  PanelLeft,
  Plus,
  Search,
  Timer,
} from 'lucide-react';
import { db } from '../../data/db';
import { getAllQuestionBanks, getAllSubjects } from '../../data/repository';
import { getGamificationProfile } from '../../core/gamification/xpEngine';
import PomodoroTimer from '../PomodoroTimer/PomodoroTimer';
import { StudyMapperAvatarSvg } from '../StudyMapperArt/StudyMapperArt';
import './HomeTopbar.css';

const ROUTE_LABELS = {
  '/dashboard': 'Home',
  '/create': 'New Subject',
  '/flashcards': 'Flashcards',
  '/planner': 'Study Plan',
  '/live-lecture': 'Live Lecture',
  '/arcade': 'Study Arcade',
  '/roleplay': 'Oral Viva',
  '/roadmap': 'Skill Roadmap',
  '/placement': 'Placement Prep',
  '/coding': 'Coding Lab',
  '/bookmarks': 'Bookmarks',
  '/search': 'Search',
  '/settings': 'Settings',
  '/help': 'Help Center',
};

export default function HomeTopbar({
  isSidebarCollapsed,
  onToggleSidebar,
  onSearchClick,
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [openPopover, setOpenPopover] = useState(null); // 'timer' | 'library' | 'more' | null
  const [subjects, setSubjects] = useState([]);
  const [qbanks, setQbanks] = useState([]);
  const [streak, setStreak] = useState(0);
  const [crumbContext, setCrumbContext] = useState(null);
  const wrapRef = useRef(null);

  const shortcutLabel =
    typeof navigator !== 'undefined' && /mac/i.test(navigator.platform) ? '⌘K' : 'Ctrl K';

  useEffect(() => {
    let active = true;
    const loadTopbarData = async () => {
      try {
        const [subs, banks, stats] = await Promise.all([
          getAllSubjects(),
          getAllQuestionBanks(),
          getGamificationProfile(),
        ]);
        if (!active) return;
        setSubjects(subs || []);
        setQbanks(banks || []);
        setStreak(stats?.streak_days || 0);

        const path = location.pathname;
        if (path.startsWith('/subject/')) {
          const subId = path.split('/')[2];
          const sub = (subs || []).find((s) => String(s.id) === String(subId));
          setCrumbContext(
            sub
              ? { parentLabel: 'Subjects', parentPath: '/dashboard', title: sub.title, kind: 'subject' }
              : null,
          );
        } else if (path.startsWith('/topic/')) {
          const topicId = path.split('/')[2];
          const topic = await db.topics.get(topicId).catch(() => null);
          if (!active) return;
          if (topic) {
            const unit = await db.units.get(topic.unit_id).catch(() => null);
            if (!active) return;
            const sub = unit ? (subs || []).find((s) => String(s.id) === String(unit.subject_id)) : null;
            setCrumbContext({
              parentLabel: sub?.title || 'Study Set',
              parentPath: sub ? `/subject/${sub.id}` : '/dashboard',
              title: topic.title,
              kind: 'topic',
            });
          } else {
            setCrumbContext(null);
          }
        } else if (path.startsWith('/qb/')) {
          const bankId = path.split('/')[2];
          const bank = (banks || []).find((b) => String(b.id) === String(bankId));
          setCrumbContext(
            bank
              ? { parentLabel: 'Question Banks', parentPath: '/dashboard', title: bank.title, kind: 'topic' }
              : null,
          );
        } else {
          setCrumbContext(null);
        }
      } catch {
        // ignore initial offline load errors
      }
    };

    loadTopbarData();
    const onRefresh = () => loadTopbarData();
    window.addEventListener('studymapper:xp', onRefresh);
    return () => {
      active = false;
      window.removeEventListener('studymapper:xp', onRefresh);
    };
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
  const matchedRoute = Object.entries(ROUTE_LABELS).find(
    ([prefix]) => location.pathname === prefix || location.pathname.startsWith(prefix + '/'),
  );
  const fallbackTitle = matchedRoute ? matchedRoute[1] : 'Workspace';

  const renderLibraryPopoverContent = () => (
    <>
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
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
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
    </>
  );

  return (
    <header className="sf-topbar" ref={wrapRef} aria-label="Workspace controls">
      <div className="sf-topbar-left">
        {/* Only show expand button when Level 2 drawer is retracted (no extra duplicate button when docked) */}
        {isSidebarCollapsed && (
          <button
            type="button"
            className="sf-topbar-btn is-icon sf-topbar-sidebar-toggle"
            onClick={onToggleSidebar}
            aria-label="Open workspace sidebar"
            title="Open workspace sidebar"
          >
            <PanelLeft size={16} strokeWidth={1.7} />
          </button>
        )}

        <nav className="sf-topbar-crumb" aria-label="Breadcrumb">
          {crumbContext ? (
            <>
              <button
                type="button"
                className="sf-crumb-link"
                onClick={() => navigate(crumbContext.parentPath)}
              >
                {crumbContext.parentLabel}
              </button>
              <ChevronRight size={13} className="sf-crumb-sep" aria-hidden="true" />
              <span className="sf-crumb-current">
                <span className={`sf-crumb-badge is-${crumbContext.kind}`} aria-hidden="true">
                  <FileText size={11} />
                </span>
                <span className="sf-crumb-title">{crumbContext.title}</span>
              </span>
            </>
          ) : (
            <>
              <button
                type="button"
                className="sf-crumb-link sf-crumb-brand"
                onClick={() => navigate('/dashboard')}
              >
                <StudyMapperAvatarSvg size={18} />
                <span>StudyMapper</span>
              </button>
              <ChevronRight size={13} className="sf-crumb-sep" aria-hidden="true" />
              <span className="sf-crumb-current">
                <span className="sf-crumb-title">{fallbackTitle}</span>
              </span>
            </>
          )}
        </nav>
      </div>

      <div className="sf-topbar-right" data-topbar-actions="true">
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
        <div className="sf-topbar-pop-wrap sf-topbar-hide-sm">
          <button
            type="button"
            className="sf-topbar-btn"
            aria-expanded={openPopover === 'library'}
            onClick={() => setOpenPopover((p) => (p === 'library' ? null : 'library'))}
          >
            <FolderOpen size={14} />
            <span>Library ({subjects.length + qbanks.length})</span>
          </button>

          {openPopover === 'library' && (
            <div className="sf-topbar-popover" role="dialog" aria-label="Library quick drawer">
              {renderLibraryPopoverContent()}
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

        {/* Responsive Overflow Popup when Topbar is Narrow */}
        <div className="sf-topbar-pop-wrap sf-topbar-more-wrap">
          <button
            type="button"
            className="sf-topbar-btn is-icon sf-topbar-more-btn"
            aria-label="More workspace controls"
            aria-expanded={openPopover === 'more'}
            onClick={() => setOpenPopover((p) => (p === 'more' ? null : 'more'))}
          >
            <MoreHorizontal size={16} />
          </button>

          {openPopover === 'more' && (
            <div className="sf-topbar-popover" role="dialog" aria-label="Quick navigation popup">
              <div className="sf-pop-section-head">
                <span>Quick Actions</span>
              </div>
              <div className="sf-pop-list">
                <button
                  type="button"
                  className="sf-pop-item"
                  onClick={() => {
                    setOpenPopover(null);
                    onSearchClick();
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <Search size={14} /> Quick jump
                  </span>
                  <kbd style={{ fontSize: '0.68rem', color: 'var(--muted-foreground)' }}>{shortcutLabel}</kbd>
                </button>
                <button
                  type="button"
                  className="sf-pop-item"
                  onClick={() => {
                    setOpenPopover(null);
                    navigate('/planner');
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <Calendar size={14} /> Study Plan
                  </span>
                  <ChevronRight size={14} />
                </button>
              </div>
              {renderLibraryPopoverContent()}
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
