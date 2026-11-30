import { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Layers,
  MapPin,
  TrendingUp,
  Code2,
  Calendar,
  Bookmark,
  Settings,
  Search,
  Sparkles,
  Sun,
  Moon,
  PanelLeftClose,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeProvider';
import { getAllSubjects } from '../../data/repository';
import { prefetchPath, prefetchAIAssistant } from '../../utils/prefetch';
import { openAICoach } from '../AIAssistant/coachBridge';
import { StudyMapperAvatarSvg } from '../StudyMapperArt/StudyMapperArt';
import './Sidebar.css';

const NAV_ITEMS = [
  { name: 'Home', path: '/dashboard', icon: LayoutDashboard, tone: 'lemon' },
  { name: 'Flashcards', path: '/flashcards', icon: Layers, tone: 'peach' },
  { name: 'Study Plan', path: '/planner', icon: Calendar, tone: 'pink', isPlan: true },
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
    const saved = parseInt(localStorage.getItem('studymapper_sidebar_width') || '240', 10);
    return Number.isFinite(saved) && saved >= 200 && saved <= 320 ? saved : 240;
  });
  const [isResizing, setIsResizing] = useState(false);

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
    if (!isResizing) return undefined;
    const onMove = (e) => {
      const clamped = Math.max(200, Math.min(320, e.clientX));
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

  const userName = user?.name || 'Student';
  const initials = userName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');

  return (
    <div
      className={`sf-sidebar-holder ${isCollapsed ? 'is-collapsed' : ''}`}
      data-resizing={isResizing ? 'true' : undefined}
      style={{ width: isCollapsed ? 0 : `${width}px` }}
    >
      <aside className="app-sidebar" aria-label="Workspace navigation">
        <div className="sidebar-header">
          <button
            type="button"
            className="brand-wordmark"
            onClick={() => navigate('/dashboard')}
          >
            <StudyMapperAvatarSvg size={32} />
            <span className="brand-name">StudyMapper</span>
          </button>

          {onToggleCollapse && (
            <button
              type="button"
              className="sidebar-collapse-btn"
              onClick={onToggleCollapse}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <PanelLeftClose size={16} />
            </button>
          )}
        </div>

        {onSearchClick && (
          <button
            type="button"
            className="sidebar-search-btn"
            onClick={onSearchClick}
            aria-label="Search subjects and topics"
          >
            <Search size={14} aria-hidden="true" />
            <span className="sidebar-search-label">Quick jump</span>
            <kbd className="sidebar-search-kbd">{shortcutLabel}</kbd>
          </button>
        )}

        <div className="sidebar-nav-scrollable">
          <nav className="sidebar-nav">
            {NAV_ITEMS.map((item) => {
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
                  onClick={() => navigate(item.path)}
                >
                  <span className="nav-item-icon" aria-hidden="true">
                    <item.icon size={16} strokeWidth={1.85} />
                  </span>
                  <span className="nav-item-label">{item.name}</span>
                </button>
              );
            })}
          </nav>

          {/* StudyMapper-style Library Folders in Sidebar */}
          <div className="sidebar-library-group">
            <div className="sidebar-library-head">
              <span>Subjects</span>
              <button type="button" onClick={() => navigate('/create')}>
                + New
              </button>
            </div>
            {subjects.length === 0 ? (
              <button
                type="button"
                className="sidebar-folder-item"
                onClick={() => navigate('/create')}
              >
                <span className="sidebar-folder-dot" style={{ background: '#f9f284' }} />
                <span className="sidebar-folder-name">Create first subject…</span>
              </button>
            ) : (
              subjects.slice(0, 6).map((sub, i) => {
                const subActive = location.pathname.startsWith(`/subject/${sub.id}`);
                return (
                  <button
                    key={sub.id}
                    type="button"
                    className={`sidebar-folder-item ${subActive ? 'active' : ''}`}
                    onClick={() => navigate(`/subject/${sub.id}`)}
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

        <div className="sidebar-footer-stack">
          <button
            type="button"
            className="sidebar-coach-btn"
            onPointerEnter={prefetchAIAssistant}
            onFocus={prefetchAIAssistant}
            onClick={() => openAICoach()}
          >
            <Sparkles size={15} aria-hidden="true" />
            <span>Ask AI Coach</span>
          </button>

          <div className="sidebar-footer-profile">
            <button
              type="button"
              className="profile-card"
              onClick={() => navigate('/settings')}
              aria-label="Open account settings"
            >
              <div className="profile-avatar" aria-hidden="true">
                {user?.avatar ? (
                  <img src={user.avatar} alt="" />
                ) : (
                  <span className="profile-initials">{initials || 'S'}</span>
                )}
              </div>
              <div className="profile-info">
                <span className="profile-name">{userName}</span>
                <span className="profile-meta">Local workspace</span>
              </div>
            </button>

            <button
              type="button"
              className="sidebar-theme-btn"
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {isDark ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </aside>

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
  );
}
