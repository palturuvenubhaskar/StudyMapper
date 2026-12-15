import { useEffect, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Search,
  Sun,
  Moon,
  PanelLeft,
  PanelLeftClose,
  Folder,
  Plus,
  MessageSquare,
  Info,
  Map,
} from 'lucide-react';
import { useAuth } from '../../context/authState';
import { useTheme } from '../../context/themeContext';
import { getAllSubjects } from '../../data/repository';
import { prefetchPath } from '../../utils/prefetch';
import { openAICoach } from '../AIAssistant/coachBridge';
import { StudyMapperAvatarSvg } from '../StudyMapperArt/StudyMapperArt';
import { NAV_CATEGORIES, isNavPathActive } from '../../config/navCatalog';
import './Sidebar.css';

const FOLDER_TONES = ['#f7d060', '#6ee7b7', '#93c5fd', '#c7d2fe', '#fca58a'];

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
  const [activeCategory, setActiveCategory] = useState('all'); // 'all' | category.id
  const shellRef = useRef(null);
  const leaveTimerRef = useRef(null);
  const suppressHoverUntilRef = useRef(0);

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

  const activeSubject = subjects.find((s) => location.pathname.startsWith(`/subject/${s.id}`));
  const userName = user?.name || 'Student';
  const initials = userName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');

  const handleRailEnter = () => {
    if (!isCollapsed) return;
    if (Date.now() < suppressHoverUntilRef.current) return;
    if (leaveTimerRef.current) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    if (!isPreviewOpen) setIsPreviewOpen(true);
  };

  const handleShellEnter = () => {
    if (!isCollapsed) return;
    if (Date.now() < suppressHoverUntilRef.current) return;
    if (leaveTimerRef.current) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  };

  const handleShellLeave = () => {
    suppressHoverUntilRef.current = 0;
    if (!isCollapsed || isClickPinned) return;
    if (leaveTimerRef.current) window.clearTimeout(leaveTimerRef.current);
    leaveTimerRef.current = window.setTimeout(() => {
      setIsPreviewOpen(false);
    }, 110);
  };

  const handleRetract = () => {
    suppressHoverUntilRef.current = Date.now() + 200;
    setIsPreviewOpen(false);
    setIsClickPinned(false);
    if (onToggleCollapse) onToggleCollapse();
  };

  const handleCategoryRailClick = (catId) => {
    suppressHoverUntilRef.current = 0;
    if (isCollapsed) {
      if (isClickPinned && activeCategory === catId) {
        setIsClickPinned(false);
        setIsPreviewOpen(false);
      } else {
        setActiveCategory(catId);
        setIsClickPinned(true);
        setIsPreviewOpen(true);
      }
    } else {
      setActiveCategory((prev) => (prev === catId ? 'all' : catId));
    }
  };

  const goTo = (path) => {
    suppressHoverUntilRef.current = Date.now() + 180;
    setIsPreviewOpen(false);
    setIsClickPinned(false);
    navigate(path);
  };

  const visibleCategories =
    activeCategory === 'all'
      ? NAV_CATEGORIES
      : NAV_CATEGORIES.filter((c) => c.id === activeCategory);

  return (
    <div
      ref={shellRef}
      className="sf-two-level-shell"
      data-collapsed={isCollapsed ? 'true' : 'false'}
      data-preview={isCollapsed && isPreviewOpen ? 'true' : 'false'}
      onMouseEnter={handleShellEnter}
      onMouseLeave={handleShellLeave}
    >
      {/* LEVEL 1: Permanent Category & Utility Icon Rail (56px) */}
      <aside
        className="sf-icon-rail"
        aria-label="Primary category rail"
        onMouseEnter={handleRailEnter}
        onMouseMove={handleRailEnter}
      >
        <div className="sf-rail-top">
          <button
            type="button"
            className="sf-rail-avatar-btn"
            onClick={() => {
              setActiveCategory('all');
              goTo('/dashboard');
            }}
            aria-label="StudyMapper Home"
            data-tooltip="StudyMapper Home"
          >
            <StudyMapperAvatarSvg size={34} />
          </button>

          {onSearchClick && (
            <button
              type="button"
              className="sf-rail-btn"
              onClick={onSearchClick}
              aria-label="Quick jump search"
              data-tooltip={`Quick jump (${shortcutLabel})`}
            >
              <Search size={18} strokeWidth={1.6} />
            </button>
          )}

          <span className="sf-rail-divider" aria-hidden="true" />

          {NAV_CATEGORIES.map((cat) => {
            const hasActiveRoute = cat.items.some((item) =>
              isNavPathActive(item.path, location.pathname),
            );
            const isCatSelected = activeCategory === cat.id;
            const isPlanActive = cat.id === 'workspace' && location.pathname === '/planner';
            return (
              <button
                key={cat.id}
                type="button"
                className={`sf-rail-btn ${isCatSelected || (activeCategory === 'all' && hasActiveRoute) ? 'is-active' : ''} ${isPlanActive ? 'is-plan-active' : ''}`}
                onClick={() => handleCategoryRailClick(cat.id)}
                aria-label={cat.railTitle}
                data-tooltip={cat.railTitle}
                aria-pressed={isCatSelected}
              >
                <cat.icon size={18} strokeWidth={1.6} />
              </button>
            );
          })}

          <button
            type="button"
            className="sf-rail-btn"
            onClick={() => openAICoach()}
            aria-label="Ask AI Coach"
            data-tooltip="Ask AI Coach"
          >
            <MessageSquare size={18} strokeWidth={1.6} />
          </button>
        </div>

        <div className="sf-rail-bottom">
          <span className="sf-rail-divider" aria-hidden="true" />
          <button
            type="button"
            className="sf-rail-btn"
            onClick={() => goTo('/help')}
            aria-label="Help center"
            data-tooltip="Help center"
          >
            <Info size={17} strokeWidth={1.6} />
          </button>
          <button
            type="button"
            className="sf-rail-btn"
            onClick={() => setTheme(isDark ? 'light' : 'dark')}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            data-tooltip={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {isDark ? <Sun size={17} strokeWidth={1.6} /> : <Moon size={17} strokeWidth={1.6} />}
          </button>
          <button
            type="button"
            className="sf-rail-user-badge"
            onClick={() => goTo('/settings')}
            aria-label="Account settings"
            data-tooltip={`${userName} — Settings`}
          >
            {user?.avatar ? (
              <img src={user.avatar} alt="" />
            ) : (
              <span>{initials?.[0] || 'S'}</span>
            )}
          </button>
        </div>
      </aside>

      {/* LEVEL 2: Retractable Categorized Drawer */}
      <div
        className={`sf-drawer-holder ${isCollapsed ? 'is-retracted' : ''} ${isCollapsed && isPreviewOpen ? 'is-peeking' : ''}`}
        data-resizing={isResizing ? 'true' : undefined}
        style={{ width: isCollapsed ? 0 : `${width}px` }}
      >
        <div
          className="sf-drawer-panel"
          style={{ width: `${isCollapsed ? 256 : width}px` }}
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
                    <Folder size={15} fill="#f7d060" stroke="#0f172a" strokeWidth={1.6} />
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
                      onClick={handleRetract}
                      aria-label={isCollapsed ? 'Dock panel open' : 'Retract panel'}
                      title={isCollapsed ? 'Dock panel open' : 'Retract panel'}
                    >
                      {isCollapsed ? <PanelLeft size={15} /> : <PanelLeftClose size={15} />}
                    </button>
                  )}
                </div>
              </div>

              {activeCategory !== 'all' && (
                <div className="sf-drawer-filter-bar">
                  <span className="sf-drawer-filter-label">
                    {NAV_CATEGORIES.find((c) => c.id === activeCategory)?.label}
                  </span>
                  <button
                    type="button"
                    className="sf-drawer-filter-reset"
                    onClick={() => setActiveCategory('all')}
                  >
                    All categories
                  </button>
                </div>
              )}

              <div className="sidebar-nav-scrollable">
                <nav className="sidebar-nav" aria-label="Categorized study tools">
                  {visibleCategories.map((category) => (
                    <div key={category.id} className="sf-nav-category">
                      <div className="sf-nav-category-label">{category.label}</div>
                      {category.items.map((item) => {
                        const active = isNavPathActive(item.path, location.pathname);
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
                              <item.icon size={15} strokeWidth={1.75} />
                            </span>
                            <span className="nav-item-label">{item.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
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
                      <span className="sidebar-folder-dot" style={{ background: '#f7d060' }} />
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
