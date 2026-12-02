import { useEffect, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Layers,
  MapPin,
  TrendingUp,
  Code2,
  Calendar,
  Mic,
  Gamepad2,
  FileText,
  MessageSquare,
  Bookmark,
  Settings,
  Search,
  Sun,
  Moon,
  PanelLeft,
  PanelLeftClose,
  Folder,
  FolderOpen,
  ChevronRight,
  Plus,
  Sparkles,
  Info,
  Map,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeProvider';
import { getAllSubjects } from '../../data/repository';
import { prefetchPath } from '../../utils/prefetch';
import { openAICoach } from '../AIAssistant/coachBridge';
import { StudyMapperAvatarSvg } from '../StudyMapperArt/StudyMapperArt';
import './Sidebar.css';

const PRIMARY_NAV = [
  { name: 'Home', path: '/dashboard', icon: LayoutDashboard, tone: 'lemon' },
  { name: 'Study Plan', path: '/planner', icon: Calendar, tone: 'pink', isPlan: true },
  { name: 'Live Lecture', path: '/live-lecture', icon: Mic, tone: 'teal' },
  { name: 'Study Arcade', path: '/arcade', icon: Gamepad2, tone: 'pink' },
  { name: 'Essay Grader', path: '/essay-grader', icon: FileText, tone: 'lime' },
  { name: 'Oral Viva', path: '/roleplay', icon: MessageSquare, tone: 'teal' },
];

const PRACTICE_NAV = [
  { name: 'Flashcards', path: '/flashcards', icon: Layers, tone: 'peach' },
  { name: 'Skill Roadmap', path: '/roadmap', icon: MapPin, tone: 'teal' },
  { name: 'Placement Prep', path: '/placement', icon: TrendingUp, tone: 'teal' },
  { name: 'Coding Lab', path: '/coding', icon: Code2, tone: 'lime' },
  { name: 'Bookmarks', path: '/bookmarks', icon: Bookmark, tone: 'peach' },
  { name: 'Settings', path: '/settings', icon: Settings, tone: 'neutral' },
];

const FOLDER_TONES = ['#f9f284', '#bcf887', '#bbeef0', '#f5d5ff', '#ffca98'];

export default function Sidebar({
  onSearchClick,
  isCollapsed = false,
  onToggleCollapse,
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();
  const [subjects, setSubjects] = useState([]);
  const [width, setWidth] = useState(() => {
    const saved = parseInt(localStorage.getItem('studymapper_sidebar_width') || '248', 10);
    return Number.isFinite(saved) && saved >= 208 && saved <= 320 ? saved : 248;
  });
  const [isResizing, setIsResizing] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isClickPinned, setIsClickPinned] = useState(false);
  const [practiceOpen, setPracticeOpen] = useState(false);
  const shellRef = useRef(null);
  const leaveTimerRef = useRef(null);

  const isDark =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const shortcutLabel =
    typeof navigator !== 'undefined' && /mac/i.test(navigator.platform) ? '⌘K' : 'Ctrl K';

  useEffect(() => {
    let active = true;
    const loadSubs = async () => {
      try {
        const list = await getAllSubjects();
        if (active) setSubjects(list || []);
      } catch {
        // offline read safeguard
      }
    };
    loadSubs();
    const onRefresh = () => loadSubs();
    window.addEventListener('studymapper:xp', onRefresh);
    return () => {
      active = false;
      window.removeEventListener('studymapper:xp', onRefresh);
    };
  }, [location.pathname]);

  useEffect(() => {
    const inPractice = PRACTICE_NAV.some(
      (item) => location.pathname === item.path || location.pathname.startsWith(item.path + '/'),
    );
    if (inPractice) setPracticeOpen(true);
  }, [location.pathname]);

  useEffect(() => {
    if (!isCollapsed) {
      setIsPreviewOpen(false);
      setIsClickPinned(false);
    }
  }, [isCollapsed]);

  useEffect(() => {
    if (!isClickPinned) return undefined;
    const onOutside = (e) => {
      if (shellRef.current && !shellRef.current.contains(e.target)) {
        setIsClickPinned(false);
        setIsPreviewOpen(false);
      }
    };
    const onEsc = (e) => {
      if (e.key === 'Escape') {
        setIsClickPinned(false);
        setIsPreviewOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [isClickPinned]);

  useEffect(() => {
    if (!isResizing) return undefined;
    const onMove = (e) => {
      // Subtract Level-1 56px rail width so drag tracks pointer accurately
      const clamped = Math.max(208, Math.min(320, e.clientX - 56));
      setWidth(clamped);
    };
    const onUp = () => {
      setIsResizing(false);
      localStorage.setItem('studymapper_sidebar_width', String(width));
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    return () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [isResizing, width]);

  useEffect(() => {
    return () => {
      if (leaveTimerRef.current) window.clearTimeout(leaveTimerRef.current);
    };
  }, []);

  const isActive = (itemPath, currentPath) => {
    if (itemPath === '/dashboard') {
      return (
        currentPath === '/dashboard' ||
        currentPath.startsWith('/qb') ||
        currentPath.startsWith('/mock-exam') ||
        currentPath === '/create'
      );
    }
    return currentPath === itemPath || currentPath.startsWith(itemPath + '/');
  };

  const activeSubject = subjects.find((s) => location.pathname.startsWith(`/subject/${s.id}`));
  const userName = user?.name || 'Student';
  const initials = userName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');

  const handleShellEnter = () => {
    if (!isCollapsed) return;
    if (leaveTimerRef.current) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    setIsPreviewOpen(true);
  };

  const handleShellLeave = () => {
    if (!isCollapsed || isClickPinned) return;
    if (leaveTimerRef.current) window.clearTimeout(leaveTimerRef.current);
    leaveTimerRef.current = window.setTimeout(() => {
      setIsPreviewOpen(false);
    }, 150);
  };

  const goTo = (path) => {
    setIsPreviewOpen(false);
    setIsClickPinned(false);
    navigate(path);
  };

  return (
    <div
      ref={shellRef}
      className="sf-two-level-shell"
      data-collapsed={isCollapsed ? 'true' : 'false'}
      data-preview={isCollapsed && isPreviewOpen ? 'true' : 'false'}
      onMouseEnter={handleShellEnter}
      onMouseLeave={handleShellLeave}
    >
      {/* LEVEL 1: Permanent Compact Icon Rail (56px) */}
      <aside className="sf-icon-rail" aria-label="Primary icon rail">
        <div className="sf-rail-top">
          <button
            type="button"
            className="sf-rail-avatar-btn"
            onClick={() => goTo('/dashboard')}
            aria-label="StudyMapper Home"
            title="StudyMapper Home"
          >
            <StudyMapperAvatarSvg size={34} />
          </button>

          {onSearchClick && (
            <button
              type="button"
              className="sf-rail-btn"
              onClick={onSearchClick}
              aria-label="Quick jump search"
              title={`Quick jump (${shortcutLabel})`}
            >
              <Search size={18} strokeWidth={1.6} />
            </button>
          )}

          <button
            type="button"
            className={`sf-rail-btn ${!isCollapsed || isPreviewOpen || location.pathname.startsWith('/subject') ? 'is-active' : ''}`}
            onClick={() => {
              if (!isCollapsed && onToggleCollapse) {
                onToggleCollapse();
              } else if (isClickPinned) {
                setIsClickPinned(false);
                setIsPreviewOpen(false);
              } else {
                setIsClickPinned(true);
                setIsPreviewOpen(true);
              }
            }}
            aria-label={isCollapsed ? 'Open workspace drawer' : 'Retract workspace drawer'}
            title={isCollapsed ? 'Open workspace drawer' : 'Retract workspace drawer'}
          >
            <FolderOpen size={18} strokeWidth={1.6} />
          </button>

          <button
            type="button"
            className={`sf-rail-btn ${isActive('/planner', location.pathname) ? 'is-plan-active' : ''}`}
            onClick={() => goTo('/planner')}
            aria-label="Study Plan"
            title="Study Plan"
          >
            <Calendar size={18} strokeWidth={1.6} />
          </button>

          <button
            type="button"
            className={`sf-rail-btn ${isActive('/flashcards', location.pathname) ? 'is-active' : ''}`}
            onClick={() => goTo('/flashcards')}
            aria-label="Flashcards"
            title="Flashcards"
          >
            <Layers size={18} strokeWidth={1.6} />
          </button>

          <button
            type="button"
            className={`sf-rail-btn ${isActive('/coding', location.pathname) ? 'is-active' : ''}`}
            onClick={() => goTo('/coding')}
            aria-label="Coding Lab"
            title="Coding Lab"
          >
            <Code2 size={18} strokeWidth={1.6} />
          </button>

          <button
            type="button"
            className="sf-rail-btn"
            onClick={() => openAICoach()}
            aria-label="Ask AI Coach"
            title="Ask AI Coach"
          >
            <Sparkles size={18} strokeWidth={1.6} />
          </button>
        </div>

        <div className="sf-rail-bottom">
          <span className="sf-rail-divider" aria-hidden="true" />
          <button
            type="button"
            className="sf-rail-btn"
            onClick={() => goTo('/help')}
            aria-label="Help center"
            title="Help center"
          >
            <Info size={17} strokeWidth={1.6} />
          </button>
          <button
            type="button"
            className="sf-rail-btn"
            onClick={() => setTheme(isDark ? 'light' : 'dark')}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {isDark ? <Sun size={17} strokeWidth={1.6} /> : <Moon size={17} strokeWidth={1.6} />}
          </button>
          <button
            type="button"
            className="sf-rail-user-badge"
            onClick={() => goTo('/settings')}
            aria-label="Account settings"
            title={`${userName} — Settings`}
          >
            {user?.avatar ? (
              <img src={user.avatar} alt="" />
            ) : (
              <span>{initials?.[0] || 'S'}</span>
            )}
          </button>
        </div>
      </aside>

      {/* LEVEL 2: Retractable Context Drawer (Docked rounded-20px panel OR Floating hover-peek overlay) */}
      <div
        className={`sf-drawer-holder ${isCollapsed ? 'is-retracted' : ''} ${isCollapsed && isPreviewOpen ? 'is-peeking' : ''}`}
        data-resizing={isResizing ? 'true' : undefined}
        style={{ width: isCollapsed ? 0 : `${width}px` }}
      >
        <div
          className="sf-drawer-panel"
          style={{ width: `${isCollapsed ? 254 : width}px` }}
          aria-hidden={isCollapsed && !isPreviewOpen}
        >
          <div className="sf-drawer-clip">
            <aside className="sf-drawer-frame" aria-label="Workspace navigation">
              <div className="sf-drawer-ctx-header">
                <button
                  type="button"
                  className="sf-drawer-ctx-title"
                  onClick={() => goTo(activeSubject ? `/subject/${activeSubject.id}` : '/dashboard')}
                >
                  <span className="sf-drawer-folder-badge" aria-hidden="true">
                    <Folder size={15} fill="#f9f284" stroke="#191919" strokeWidth={1.6} />
                  </span>
                  <span className="sf-drawer-ctx-name">
                    {activeSubject ? activeSubject.title : 'Study Workspace'}
                  </span>
                </button>

                <div className="sf-drawer-ctx-actions">
                  <button
                    type="button"
                    className="sidebar-collapse-btn"
                    onClick={() => goTo('/roadmap')}
                    aria-label="Skill Roadmap"
                    title="Skill Roadmap"
                  >
                    <Map size={15} />
                  </button>
                  {onToggleCollapse && (
                    <button
                      type="button"
                      className="sidebar-collapse-btn"
                      onClick={() => {
                        setIsPreviewOpen(false);
                        setIsClickPinned(false);
                        onToggleCollapse();
                      }}
                      aria-label={isCollapsed ? 'Dock panel open' : 'Retract panel'}
                      title={isCollapsed ? 'Dock panel open' : 'Retract panel'}
                    >
                      {isCollapsed ? <PanelLeft size={15} /> : <PanelLeftClose size={15} />}
                    </button>
                  )}
                </div>
              </div>

              <div className="sidebar-nav-scrollable">
                <nav className="sidebar-nav" aria-label="Primary study tools">
                  {PRIMARY_NAV.map((item) => {
                    const active = isActive(item.path, location.pathname);
                    return (
                      <button
                        key={item.path}
                        type="button"
                        className={`nav-item ${active ? 'active' : ''} ${active && item.isPlan ? 'is-plan-active' : ''}`}
                        data-tone={item.tone}
                        aria-current={active ? 'page' : undefined}
                        onPointerEnter={() => prefetchPath(item.path)}
                        onFocus={() => prefetchPath(item.path)}
                        onClick={() => goTo(item.path)}
                      >
                        <span className="nav-item-icon" aria-hidden="true">
                          <item.icon size={16} strokeWidth={1.75} />
                        </span>
                        <span className="nav-item-label">{item.name}</span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    className={`nav-item sf-practice-toggle ${practiceOpen ? 'is-expanded' : ''}`}
                    aria-expanded={practiceOpen}
                    onClick={() => setPracticeOpen((v) => !v)}
                  >
                    <span className="nav-item-icon" aria-hidden="true">
                      <Layers size={16} strokeWidth={1.75} />
                    </span>
                    <span className="nav-item-label">Practice &amp; Activities</span>
                    <ChevronRight size={14} className="sf-practice-chevron" aria-hidden="true" />
                  </button>

                  {practiceOpen && (
                    <div className="sf-practice-submenu">
                      {PRACTICE_NAV.map((item) => {
                        const active = isActive(item.path, location.pathname);
                        return (
                          <button
                            key={item.path}
                            type="button"
                            className={`nav-item sf-sub-item ${active ? 'active' : ''}`}
                            data-tone={item.tone}
                            aria-current={active ? 'page' : undefined}
                            onPointerEnter={() => prefetchPath(item.path)}
                            onFocus={() => prefetchPath(item.path)}
                            onClick={() => goTo(item.path)}
                          >
                            <span className="nav-item-icon" aria-hidden="true">
                              <item.icon size={15} strokeWidth={1.75} />
                            </span>
                            <span className="nav-item-label">{item.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </nav>

                <button
                  type="button"
                  className="sf-drawer-upload-pill"
                  onClick={() => goTo('/create')}
                >
                  <Plus size={15} strokeWidth={2} />
                  <span>New Subject</span>
                </button>

                <div className="sidebar-library-group">
                  <div className="sidebar-library-head">
                    <span>Subjects</span>
                    <button type="button" onClick={() => goTo('/search')}>
                      View All
                    </button>
                  </div>
                  {subjects.length === 0 ? (
                    <button
                      type="button"
                      className="sidebar-folder-item"
                      onClick={() => goTo('/create')}
                    >
                      <span className="sidebar-folder-dot" style={{ background: '#f9f284' }} />
                      <span className="sidebar-folder-name">Create first subject…</span>
                    </button>
                  ) : (
                    subjects.slice(0, 8).map((sub, i) => {
                      const subActive = location.pathname.startsWith(`/subject/${sub.id}`);
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          className={`sidebar-folder-item ${subActive ? 'active' : ''}`}
                          onClick={() => goTo(`/subject/${sub.id}`)}
                        >
                          <span
                            className="sidebar-folder-dot"
                            style={{ background: FOLDER_TONES[i % FOLDER_TONES.length] }}
                          />
                          <span className="sidebar-folder-name">{sub.title}</span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </aside>
          </div>

          {!isCollapsed && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize sidebar"
              tabIndex={0}
              className="sf-sidebar-resize-handle"
              onMouseDown={() => setIsResizing(true)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
