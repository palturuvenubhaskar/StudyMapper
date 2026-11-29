import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, BookOpen, Layers, Calendar, Code2, MapPin, TrendingUp, Plus } from 'lucide-react';
import { db } from '../../data/db';
import './CommandPalette.css';

const QUICK_ROUTES = [
  { label: 'New Subject Map', path: '/create', icon: Plus, badge: 'Create' },
  { label: 'Study Planner', path: '/planner', icon: Calendar, badge: 'Schedule' },
  { label: 'Skill Roadmap', path: '/roadmap', icon: MapPin, badge: 'Careers' },
  { label: 'Placement Prep', path: '/placement', icon: TrendingUp, badge: 'Practice' },
  { label: 'Coding Workspace', path: '/coding', icon: Code2, badge: 'Python' },
];

export default function CommandPalette({ isOpen, onClose }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState({ subjects: [], topics: [] });
  const [searching, setSearching] = useState(false);
  const navigate = useNavigate();
  const inputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 40);
    } else {
      setQuery('');
      setResults({ subjects: [], topics: [] });
      setSearching(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults({ subjects: [], topics: [] });
      setSearching(false);
      return undefined;
    }

    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      const q = query.toLowerCase();
      try {
        const [subjects, topics] = await Promise.all([
          db.subjects.filter((s) => s.title.toLowerCase().includes(q)).toArray(),
          db.topics.filter((t) => t.title.toLowerCase().includes(q)).toArray(),
        ]);
        if (!cancelled) setResults({ subjects, topics });
      } catch (err) {
        console.error('Command palette search failed:', err);
        if (!cancelled) setResults({ subjects: [], topics: [] });
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const navigateTo = (path) => {
    navigate(path);
    onClose(false);
  };

  const hasQuery = query.trim().length >= 2;

  return (
    <div className="command-palette-overlay" onClick={() => onClose(false)}>
      <div
        className="command-palette"
        role="dialog"
        aria-modal="true"
        aria-label="Search and quick jump"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="command-input-row">
          <Search size={19} className="command-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            className="command-input"
            placeholder="Search subjects, topics, or jump to a workspace…"
            aria-label="Search subjects and topics"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd className="command-esc-hint">Esc</kbd>
          <button
            type="button"
            className="command-close"
            onClick={() => onClose(false)}
            aria-label="Close search"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>

        <div className="command-results">
          {!hasQuery && (
            <div className="command-section">
              <div className="command-section-title">Quick jump</div>
              {QUICK_ROUTES.map((item) => (
                <button
                  type="button"
                  key={item.path}
                  className="command-item"
                  onClick={() => navigateTo(item.path)}
                >
                  <span className="command-item-icon" aria-hidden="true">
                    <item.icon size={16} />
                  </span>
                  <span className="command-item-label">{item.label}</span>
                  <span className="command-item-badge">{item.badge}</span>
                </button>
              ))}
            </div>
          )}

          {hasQuery && results.subjects.length > 0 && (
            <div className="command-section">
              <div className="command-section-title">Subjects</div>
              {results.subjects.map((s) => (
                <button
                  type="button"
                  key={s.id}
                  className="command-item"
                  onClick={() => navigateTo(`/subject/${s.id}`)}
                >
                  <span className="command-item-icon command-item-icon--subject" aria-hidden="true">
                    <BookOpen size={15} />
                  </span>
                  <span className="command-item-label">{s.title}</span>
                </button>
              ))}
            </div>
          )}

          {hasQuery && results.topics.length > 0 && (
            <div className="command-section">
              <div className="command-section-title">Topics</div>
              {results.topics.map((t) => (
                <button
                  type="button"
                  key={t.id}
                  className="command-item"
                  onClick={() => navigateTo(`/topic/${t.id}`)}
                >
                  <span className="command-item-icon command-item-icon--topic" aria-hidden="true">
                    <Layers size={15} />
                  </span>
                  <span className="command-item-label">{t.title}</span>
                </button>
              ))}
            </div>
          )}

          {hasQuery && results.subjects.length === 0 && results.topics.length === 0 && (
            searching ? (
              <div className="command-empty">Searching your library…</div>
            ) : (
              <div className="command-empty">No results found for “{query}”</div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
