import { useNavigate, useLocation } from 'react-router-dom';
import { LayoutDashboard, MapPin, Code2, TrendingUp, Settings } from 'lucide-react';
import { prefetchPath } from '../../utils/prefetch';
import './MobileNav.css';

const NAV_ITEMS = [
  { name: 'Home', path: '/dashboard', icon: LayoutDashboard },
  { name: 'Roadmap', path: '/roadmap', icon: MapPin },
  { name: 'Placement', path: '/placement', icon: TrendingUp },
  { name: 'Coding', path: '/coding', icon: Code2 },
  { name: 'Settings', path: '/settings', icon: Settings },
];

export default function MobileNav() {
  const navigate = useNavigate();
  const location = useLocation();

  const isActive = (itemPath, currentPath) => {
    if (itemPath === '/dashboard') {
      return (
        currentPath === '/dashboard' ||
        currentPath.startsWith('/subject') ||
        currentPath.startsWith('/qb') ||
        currentPath.startsWith('/topic') ||
        currentPath.startsWith('/mock-exam') ||
        currentPath === '/create'
      );
    }
    return currentPath === itemPath || currentPath.startsWith(itemPath + '/');
  };

  return (
    <nav className="mobile-nav" aria-label="Mobile navigation">
      {NAV_ITEMS.map((item) => {
        const active = isActive(item.path, location.pathname);
        return (
          <button
            key={item.path}
            type="button"
            className={`mobile-nav-item ${active ? 'active' : ''}`}
            aria-current={active ? 'page' : undefined}
            onPointerEnter={() => prefetchPath(item.path)}
            onFocus={() => prefetchPath(item.path)}
            onClick={() => navigate(item.path)}
          >
            <item.icon size={19} className="mobile-nav-icon" aria-hidden="true" />
            <span className="mobile-nav-label">{item.name}</span>
          </button>
        );
      })}
    </nav>
  );
}
