import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/authState';
import { useTheme } from '../../context/themeContext';
import { Menu, MessageSquare, Moon, Plus, Search, Sun, X } from 'lucide-react';
import { StudyMapperAvatarSvg } from '../StudyMapperArt/StudyMapperArt';
import { NAV_CATEGORIES, isNavPathActive } from '../../config/navCatalog';
import { openAICoach } from '../AIAssistant/coachBridge';
import './MobileHeader.css';

export default function MobileHeader({ onSearchClick }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const headerRef = useRef(null);

  const isDark =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const userName = user?.name || 'Student';
  const initials = userName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onOutside = (e) => {
      if (headerRef.current && !headerRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    const onEsc = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [menuOpen]);

  const goTo = (path) => {
    setMenuOpen(false);
    navigate(path);
  };

  return (
    <header className="mobile-header" ref={headerRef}>
      <button type="button" className="mobile-brand" onClick={() => goTo('/dashboard')}>
        <StudyMapperAvatarSvg size={28} />
        <span className="mobile-brand-name">StudyMapper</span>
      </button>

      <div className="mobile-header-actions">
        <button
          type="button"
          className="mobile-icon-btn"
          onClick={() => setTheme(isDark ? 'light' : 'dark')}
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {isDark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
        </button>
        <button type="button" className="mobile-icon-btn" onClick={onSearchClick} aria-label="Open search">
          <Search size={19} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`mobile-icon-btn ${menuOpen ? 'is-open' : ''}`}
          onClick={() => setMenuOpen((o) => !o)}
          aria-label={menuOpen ? 'Close workspace menu' : 'Open workspace menu'}
          aria-expanded={menuOpen}
        >
          {menuOpen ? <X size={19} aria-hidden="true" /> : <Menu size={19} aria-hidden="true" />}
        </button>
        <button type="button" className="mobile-avatar" onClick={() => goTo('/settings')} aria-label="Open account settings">
          {user?.avatar ? (
            <img src={user.avatar} alt="" width="34" height="34" />
          ) : (
            <span className="mobile-avatar-initials">{initials || 'S'}</span>
          )}
        </button>
      </div>

      {menuOpen && (
        <div className="mobile-nav-popup" role="dialog" aria-label="Categorized workspace menu">
          <div className="mobile-popup-quick">
            <button type="button" className="mobile-popup-cta is-primary" onClick={() => goTo('/create')}>
              <Plus size={15} /> New Subject
            </button>
            <button
              type="button"
              className="mobile-popup-cta"
              onClick={() => {
                setMenuOpen(false);
                openAICoach();
              }}
            >
              <MessageSquare size={15} /> AI Coach
            </button>
          </div>

          <div className="mobile-popup-categories">
            {NAV_CATEGORIES.map((category) => (
              <div key={category.id} className="mobile-popup-cat">
                <div className="mobile-popup-cat-title">{category.label}</div>
                <div className="mobile-popup-grid">
                  {category.items.map((item) => {
                    const active = isNavPathActive(item.path, location.pathname);
                    return (
                      <button
                        key={item.path}
                        type="button"
                        className={`mobile-popup-item ${active ? 'is-active' : ''}`}
                        onClick={() => goTo(item.path)}
                      >
                        <item.icon size={15} aria-hidden="true" />
                        <span>{item.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}
