import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeProvider';
import { Search, Sun, Moon } from 'lucide-react';
import { StudyMapperAvatarSvg } from '../StudyMapperArt/StudyMapperArt';
import './MobileHeader.css';

export default function MobileHeader({ onSearchClick }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();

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

  return (
    <header className="mobile-header">
      <button type="button" className="mobile-brand" onClick={() => navigate('/dashboard')}>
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
        <button type="button" className="mobile-avatar" onClick={() => navigate('/settings')} aria-label="Open account settings">
          {user?.avatar ? (
            <img src={user.avatar} alt="" width="34" height="34" />
          ) : (
            <span className="mobile-avatar-initials">{initials || 'S'}</span>
          )}
        </button>
      </div>
    </header>
  );
}
