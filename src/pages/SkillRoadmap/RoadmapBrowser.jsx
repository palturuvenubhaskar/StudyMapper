import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code,
  Compass,
  Database,
  GraduationCap,
  Layers,
  Lightbulb,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sprout,
  Wrench,
  X,
} from 'lucide-react';
import { ALL_ROADMAPS, ROADMAP_CATEGORIES, getCategoryCounts, getRoadmapSummary } from './data/roadmapCatalog';
import { getRoadmapForProfile, getStudentProfile } from '../../data/repository';
import { prefetchRoadmapData } from '../../utils/prefetch';

const BOOKMARK_KEY = 'studymapper_roadmap_bookmarks';
const PROGRESS_KEY = 'studymapper_roadmap_progress';
const DIRECTORY_PREVIEW_LIMIT = 8;
const RECOMMENDED_IDS = ['full-stack', 'datastructures-and-algorithms', 'ai-engineer'];

const CATEGORY_META = {
  role: { icon: Compass, tone: 'warm' },
  language: { icon: Code, tone: 'notes' },
  framework: { icon: Layers, tone: 'tutor' },
  tool: { icon: Wrench, tone: 'assess' },
  database: { icon: Database, tone: 'practice' },
  mobile: { icon: Smartphone, tone: 'warm' },
  concept: { icon: Lightbulb, tone: 'assess' },
  skill: { icon: GraduationCap, tone: 'tutor' },
  beginner: { icon: Sprout, tone: 'practice' },
  'best-practices': { icon: ShieldCheck, tone: 'notes' },
};

const TONE_ORDER = ['warm', 'notes', 'assess'];

const readStoredJson = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const getBookmarks = () => {
  const parsed = readStoredJson(BOOKMARK_KEY, []);
  return Array.isArray(parsed) ? parsed : [];
};

const persistBookmarks = (ids) => {
  try {
    localStorage.setItem(BOOKMARK_KEY, JSON.stringify(ids));
  } catch {
    // Storage can be unavailable; in-memory state still works for this visit.
  }
};

const getProgressSummaryMap = () => {
  const raw = readStoredJson(PROGRESS_KEY, {});
  if (!raw || typeof raw !== 'object') return {};

  const summary = {};
  for (const [roadmapId, nodes] of Object.entries(raw)) {
    if (!nodes || typeof nodes !== 'object') continue;
    const values = Object.values(nodes);
    const done = values.filter((status) => status === 'done').length;
    const active = values.filter((status) => status === 'in-progress').length;
    if (done > 0 || active > 0) {
      summary[roadmapId] = { done, active };
    }
  }
  return summary;
};

function RoadmapDirectoryRow({ roadmap, saved, progress, onOpen, onToggleSave }) {
  const meta = CATEGORY_META[roadmap.category] || CATEGORY_META.skill;
  const Icon = meta.icon;

  return (
    <article className="rm-row">
      <button
        type="button"
        className="rm-row-main"
        onMouseEnter={prefetchRoadmapData}
        onFocus={prefetchRoadmapData}
        onClick={() => onOpen(roadmap.id)}
      >
        <span className={`rm-row-icon is-${meta.tone}`} aria-hidden="true">
          <Icon size={16} />
        </span>

        <span className="rm-row-copy">
          <span className="rm-row-head">
            <span className="rm-row-title">{roadmap.title}</span>
            {progress && (
              <span className="rm-row-progress">
                {progress.done > 0 ? `${progress.done} done` : `${progress.active} active`}
              </span>
            )}
          </span>
          <span className="rm-row-desc">{roadmap.description}</span>
        </span>

        <ArrowUpRight size={15} className="rm-row-arrow" aria-hidden="true" />
      </button>

      <button
        type="button"
        className={`rm-row-save ${saved ? 'is-saved' : ''}`}
        onClick={() => onToggleSave(roadmap.id)}
        aria-pressed={saved}
        title={saved ? 'Remove from saved' : 'Save roadmap'}
        aria-label={saved ? `Remove ${roadmap.title} from saved roadmaps` : `Save ${roadmap.title}`}
      >
        {saved ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}
      </button>
    </article>
  );
}

export default function RoadmapBrowser({ onSelectRoadmap, onGenerateCustom }) {
  const searchInputRef = useRef(null);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('all');
  const [specialFilter, setSpecialFilter] = useState(null); // null | 'saved' | 'active'
  const [bookmarks, setBookmarks] = useState(getBookmarks);
  const [expandedGroups, setExpandedGroups] = useState({});
  const [customGoal, setCustomGoal] = useState(null);

  const progressMap = useMemo(() => getProgressSummaryMap(), []);
  const startedIds = useMemo(() => Object.keys(progressMap), [progressMap]);

  useEffect(() => {
    let cancelled = false;
    getStudentProfile()
      .then((profile) => (profile ? getRoadmapForProfile(profile.id) : null))
      .then((rm) => {
        if (!cancelled && rm?.career_goal) {
          setCustomGoal(rm.career_goal);
        }
      })
      .catch(() => {
        // IndexedDB can be unavailable in constrained browsers; fail quietly.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const tag = event.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable) {
        return;
      }
      event.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const counts = useMemo(() => getCategoryCounts(), []);
  const categories = useMemo(
    () =>
      ROADMAP_CATEGORIES
        .filter((category) => category.id !== 'all' && counts[category.id] > 0)
        .map((category) => ({ ...category, count: counts[category.id] })),
    [counts],
  );

  const categoryLabelMap = useMemo(
    () => Object.fromEntries(categories.map((category) => [category.id, category.label])),
    [categories],
  );

  const spotlightItems = useMemo(() => {
    const prioritizedIds = [
      ...startedIds,
      ...bookmarks.filter((id) => !progressMap[id]),
    ];

    if (prioritizedIds.length > 0) {
      return prioritizedIds
        .map(getRoadmapSummary)
        .filter(Boolean)
        .slice(0, 3)
        .map((item) => ({
          ...item,
          progress: progressMap[item.id] || null,
          saved: bookmarks.includes(item.id),
        }));
    }

    return RECOMMENDED_IDS
      .map(getRoadmapSummary)
      .filter(Boolean)
      .map((item) => ({ ...item, progress: null, saved: bookmarks.includes(item.id) }));
  }, [startedIds, bookmarks, progressMap]);

  const hasUserSpotlight = startedIds.length > 0 || bookmarks.length > 0;
  const query = search.trim().toLowerCase();

  const filteredRoadmaps = useMemo(
    () =>
      ALL_ROADMAPS.filter((roadmap) => {
        if (specialFilter === 'saved' && !bookmarks.includes(roadmap.id)) return false;
        if (specialFilter === 'active' && !progressMap[roadmap.id]) return false;
        if (!specialFilter && activeCategory !== 'all' && roadmap.category !== activeCategory) {
          return false;
        }
        if (query) {
          const catLabel = categoryLabelMap[roadmap.category] || '';
          const haystack = `${roadmap.title} ${roadmap.description} ${catLabel}`.toLowerCase();
          if (!haystack.includes(query)) return false;
        }
        return true;
      }),
    [activeCategory, specialFilter, bookmarks, progressMap, query, categoryLabelMap],
  );

  const groups = useMemo(
    () =>
      categories
        .map((category) => ({
          ...category,
          items: filteredRoadmaps.filter((roadmap) => roadmap.category === category.id),
        }))
        .filter((group) => group.items.length > 0),
    [categories, filteredRoadmaps],
  );

  const isFlatView = Boolean(query) || Boolean(specialFilter) || activeCategory !== 'all';
  const activeCategoryLabel = categoryLabelMap[activeCategory];

  const handleToggleSave = (id) => {
    const next = bookmarks.includes(id)
      ? bookmarks.filter((bookmarkId) => bookmarkId !== id)
      : [id, ...bookmarks];
    persistBookmarks(next);
    setBookmarks(next);
  };

  const clearFilters = () => {
    setSearch('');
    setActiveCategory('all');
    setSpecialFilter(null);
  };

  const flatHeading = query
    ? `Results for “${search.trim()}”`
    : specialFilter === 'saved'
      ? 'Saved roadmaps'
      : specialFilter === 'active'
        ? 'In-progress roadmaps'
        : activeCategoryLabel;

  const emptyCopy = query
    ? {
        title: `No roadmaps match “${search.trim()}”`,
        body: 'Try a broader keyword, or generate a custom AI roadmap tailored to that skill.',
      }
    : specialFilter === 'saved'
      ? {
          title: 'No saved roadmaps yet',
          body: 'Bookmark any path below to keep it pinned for quick access.',
        }
      : specialFilter === 'active'
        ? {
            title: 'No roadmaps in progress yet',
            body: 'Open any roadmap and mark your first topic to track progress here.',
          }
        : {
            title: 'Nothing in this category yet',
            body: 'Switch categories or generate a custom roadmap for your target role.',
          };

  return (
    <div className="roadmap-browser">
      <header className="rm-head">
        <div className="rm-head-copy">
          <h1 className="rm-title">
            Skill <em>Roadmaps</em>
          </h1>
          <p className="rm-subtitle">
            Structured learning paths for engineering roles, languages, frameworks, and core computer science.
          </p>
        </div>

        <button type="button" className="btn btn-primary rm-create" onClick={onGenerateCustom}>
          <Sparkles size={15} aria-hidden="true" />
          {customGoal ? 'My custom roadmap' : 'Custom AI roadmap'}
        </button>
      </header>

      <div className="rm-status-strip" role="region" aria-label="Roadmap library overview">
        <span className="rm-status-item">
          <strong className="rm-mono-num">{ALL_ROADMAPS.length}</strong>
          <span>guided paths</span>
        </span>

        <span className="rm-status-divider" aria-hidden="true" />

        <span className="rm-status-item">
          <strong className="rm-mono-num">{categories.length}</strong>
          <span>categories</span>
        </span>

        {startedIds.length > 0 && (
          <>
            <span className="rm-status-divider" aria-hidden="true" />
            <button
              type="button"
              className="rm-status-link"
              onClick={() => {
                setSpecialFilter(specialFilter === 'active' ? null : 'active');
                setActiveCategory('all');
              }}
            >
              <strong className="rm-mono-num">{startedIds.length}</strong>
              <span>in progress</span>
            </button>
          </>
        )}

        <span className="rm-status-divider" aria-hidden="true" />

        <button
          type="button"
          className="rm-status-link"
          onClick={() => {
            setSpecialFilter(specialFilter === 'saved' ? null : 'saved');
            setActiveCategory('all');
          }}
        >
          <strong className="rm-mono-num">{bookmarks.length}</strong>
          <span>saved</span>
        </button>

        {customGoal && (
          <>
            <span className="rm-status-divider" aria-hidden="true" />
            <button type="button" className="rm-status-custom" onClick={onGenerateCustom}>
              <Compass size={13} aria-hidden="true" />
              <span>Custom: {customGoal}</span>
              <ArrowRight size={13} aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {!isFlatView && spotlightItems.length > 0 && (
        <section className="rm-spotlight" aria-labelledby="rm-spotlight-title">
          <div className="rm-spotlight-head">
            <h2 id="rm-spotlight-title">
              {hasUserSpotlight ? 'Continue learning' : 'Recommended starting points'}
            </h2>
            <span className="rm-spotlight-note">
              {hasUserSpotlight ? 'Pick up where you left off' : 'Popular foundations across roles'}
            </span>
          </div>

          <div className="rm-spotlight-grid">
            {spotlightItems.map((item, idx) => {
              const meta = CATEGORY_META[item.category] || CATEGORY_META.skill;
              const Icon = meta.icon;
              const tone = TONE_ORDER[idx % TONE_ORDER.length];

              return (
                <button
                  key={item.id}
                  type="button"
                  className={`rm-spot-card is-${tone}`}
                  onMouseEnter={prefetchRoadmapData}
                  onFocus={prefetchRoadmapData}
                  onClick={() => onSelectRoadmap(item.id)}
                >
                  <div className="rm-spot-top">
                    <span className={`rm-spot-icon is-${tone}`} aria-hidden="true">
                      <Icon size={17} />
                    </span>
                    <span className="rm-spot-cat">
                      {categoryLabelMap[item.category] || item.category}
                    </span>
                  </div>

                  <div className="rm-spot-body">
                    <h3>{item.title}</h3>
                    <p>{item.description}</p>
                  </div>

                  <div className="rm-spot-foot">
                    {item.progress ? (
                      <span className="rm-spot-progress">
                        <CheckCircle2 size={13} aria-hidden="true" />
                        <span>
                          {item.progress.done} done
                          {item.progress.active > 0 ? ` · ${item.progress.active} active` : ''}
                        </span>
                      </span>
                    ) : (
                      <span className="rm-spot-action">
                        {item.saved ? 'Saved path' : 'Start path'}
                      </span>
                    )}
                    <ArrowRight size={15} className="rm-spot-arrow" aria-hidden="true" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div className="rm-toolbar">
        <div className="rm-search">
          <Search size={16} aria-hidden="true" />
          <input
            ref={searchInputRef}
            type="search"
            className="rm-search-input"
            placeholder="Search roadmaps (press /)"
            aria-label="Search roadmaps"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && search) {
                setSearch('');
              }
            }}
          />
          {search && (
            <button
              type="button"
              className="rm-search-clear"
              onClick={() => setSearch('')}
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="rm-chips" role="group" aria-label="Filter roadmaps by category">
          <button
            type="button"
            className={`rm-chip ${activeCategory === 'all' && !specialFilter ? 'is-active' : ''}`}
            aria-pressed={activeCategory === 'all' && !specialFilter}
            onClick={() => {
              setActiveCategory('all');
              setSpecialFilter(null);
            }}
          >
            All
            <span className="rm-chip-count">{counts.all}</span>
          </button>

          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              className={`rm-chip ${activeCategory === category.id && !specialFilter ? 'is-active' : ''}`}
              aria-pressed={activeCategory === category.id && !specialFilter}
              onClick={() => {
                setActiveCategory(category.id);
                setSpecialFilter(null);
              }}
            >
              {category.label}
              <span className="rm-chip-count">{category.count}</span>
            </button>
          ))}

          <span className="rm-chip-divider" aria-hidden="true" />

          {startedIds.length > 0 && (
            <button
              type="button"
              className={`rm-chip rm-chip-special ${specialFilter === 'active' ? 'is-active' : ''}`}
              aria-pressed={specialFilter === 'active'}
              onClick={() => {
                setSpecialFilter(specialFilter === 'active' ? null : 'active');
                setActiveCategory('all');
              }}
            >
              In progress
              <span className="rm-chip-count">{startedIds.length}</span>
            </button>
          )}

          <button
            type="button"
            className={`rm-chip rm-chip-saved ${specialFilter === 'saved' ? 'is-active' : ''}`}
            aria-pressed={specialFilter === 'saved'}
            onClick={() => {
              setSpecialFilter(specialFilter === 'saved' ? null : 'saved');
              setActiveCategory('all');
            }}
          >
            <Bookmark size={13} aria-hidden="true" />
            Saved
            <span className="rm-chip-count">{bookmarks.length}</span>
          </button>
        </div>
      </div>

      {filteredRoadmaps.length === 0 ? (
        <div className="rm-empty">
          <span className="rm-empty-icon" aria-hidden="true">
            <Compass size={22} />
          </span>
          <h2>{emptyCopy.title}</h2>
          <p>{emptyCopy.body}</p>
          <div className="rm-empty-actions">
            <button type="button" className="btn btn-secondary" onClick={clearFilters}>
              {specialFilter ? 'Browse all roadmaps' : 'Clear filters'}
            </button>
            <button type="button" className="btn btn-primary" onClick={onGenerateCustom}>
              <Sparkles size={15} aria-hidden="true" />
              Create custom roadmap
            </button>
          </div>
        </div>
      ) : isFlatView ? (
        <section className="rm-section" aria-labelledby="rm-flat-title">
          <div className="rm-section-head">
            <h2 id="rm-flat-title">{flatHeading}</h2>
            <span className="rm-section-count">{filteredRoadmaps.length}</span>
            <span className="rm-section-line" aria-hidden="true" />
            {(activeCategory !== 'all' || specialFilter || query) && (
              <button type="button" className="rm-reset-inline" onClick={clearFilters}>
                Show all
              </button>
            )}
          </div>
          <div className="rm-directory">
            {filteredRoadmaps.map((roadmap) => (
              <RoadmapDirectoryRow
                key={roadmap.id}
                roadmap={roadmap}
                saved={bookmarks.includes(roadmap.id)}
                progress={progressMap[roadmap.id] || null}
                onOpen={onSelectRoadmap}
                onToggleSave={handleToggleSave}
              />
            ))}
          </div>
        </section>
      ) : (
        groups.map((group) => {
          const expanded = Boolean(expandedGroups[group.id]);
          const visibleItems = expanded ? group.items : group.items.slice(0, DIRECTORY_PREVIEW_LIMIT);
          const meta = CATEGORY_META[group.id] || CATEGORY_META.skill;
          const GroupIcon = meta.icon;

          return (
            <section key={group.id} className="rm-section" aria-labelledby={`rm-group-${group.id}`}>
              <div className="rm-section-head">
                <span className={`rm-section-icon is-${meta.tone}`} aria-hidden="true">
                  <GroupIcon size={14} />
                </span>
                <h2 id={`rm-group-${group.id}`}>{group.label}</h2>
                <span className="rm-section-count">{group.items.length}</span>
                <span className="rm-section-line" aria-hidden="true" />
                {group.items.length > DIRECTORY_PREVIEW_LIMIT && (
                  <button
                    type="button"
                    className="rm-show-all"
                    aria-expanded={expanded}
                    onClick={() =>
                      setExpandedGroups((prev) => ({ ...prev, [group.id]: !prev[group.id] }))
                    }
                  >
                    {expanded ? (
                      <>
                        Show fewer <ChevronUp size={14} aria-hidden="true" />
                      </>
                    ) : (
                      <>
                        Show all {group.items.length} <ChevronDown size={14} aria-hidden="true" />
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className="rm-directory">
                {visibleItems.map((roadmap) => (
                  <RoadmapDirectoryRow
                    key={roadmap.id}
                    roadmap={roadmap}
                    saved={bookmarks.includes(roadmap.id)}
                    progress={progressMap[roadmap.id] || null}
                    onOpen={onSelectRoadmap}
                    onToggleSave={handleToggleSave}
                  />
                ))}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
