import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ChevronDown,
  ChevronRight,
  LifeBuoy,
  Mail,
  MessageSquare,
  Search,
  X,
} from 'lucide-react';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { openAICoach } from '../../components/AIAssistant/coachBridge';
import helpArticles from './helpArticles.json';
import { HELP_CATEGORIES, getCategoryMeta } from './helpCategories';
import './Help.css';

const QUICK_FAQS = [
  {
    id: 'faq-offline',
    question: 'Why are my subjects only visible on this browser?',
    answer:
      'StudyMapper stores subjects, notes, and flashcards locally in your browser IndexedDB for instant offline access. Export a backup in Settings before switching browsers or devices.',
  },
  {
    id: 'faq-fallback',
    question: 'What happens if an AI model times out or hits a rate limit?',
    answer:
      'Requests automatically step through fallback models. If every model is busy or offline, you will see an inline Retry banner without losing your prompt or files.',
  },
  {
    id: 'faq-pdf',
    question: 'Why did my scanned PDF take longer to process?',
    answer:
      'Text-based PDFs extract instantly. Image-only or scanned slides fall back to local OCR and vision extraction so diagrams and equations stay searchable.',
  },
  {
    id: 'faq-shortcuts',
    question: 'What is the fastest way to jump between subjects?',
    answer:
      'Press Ctrl+K (or Cmd+K on macOS) anywhere in the app to open the Command Palette and jump straight to subjects, topics, decks, or tools.',
  },
];

function articleMatchesQuery(article, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  if (
    article.title.toLowerCase().includes(q) ||
    article.excerpt.toLowerCase().includes(q) ||
    article.content.toLowerCase().includes(q)
  ) {
    return true;
  }
  return Array.isArray(article.sections) && article.sections.some((section) => {
    if (section.heading?.toLowerCase().includes(q)) return true;
    if (section.paragraphs?.some((p) => p.toLowerCase().includes(q))) return true;
    if (section.steps?.some((s) => s.toLowerCase().includes(q))) return true;
    if (section.bullets?.some((b) => b.toLowerCase().includes(q))) return true;
    return false;
  });
}

export function HelpCenter() {
  useDocumentTitle('Help Center');
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [openFaqId, setOpenFaqId] = useState(QUICK_FAQS[0].id);
  const searchInputRef = useRef(null);

  const rawCategory = searchParams.get('category') || 'all';
  const activeCategory = HELP_CATEGORIES.some((c) => c.id === rawCategory) ? rawCategory : 'all';

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const tag = event.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable) {
        return;
      }
      event.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const selectCategory = (categoryId) => {
    const next = new URLSearchParams(searchParams);
    if (!categoryId || categoryId === 'all') {
      next.delete('category');
    } else {
      next.set('category', categoryId);
    }
    setSearchParams(next, { replace: true });
  };

  const trimmedQuery = search.trim();

  const matchingArticles = useMemo(
    () =>
      helpArticles.filter((article) => {
        const catOk = activeCategory === 'all' || article.category === activeCategory;
        return catOk && articleMatchesQuery(article, trimmedQuery);
      }),
    [activeCategory, trimmedQuery]
  );

  const groupedSections = useMemo(() => {
    if (trimmedQuery || activeCategory !== 'all') return null;
    return HELP_CATEGORIES.map((category) => ({
      category,
      articles: matchingArticles.filter((a) => a.category === category.id),
    })).filter((group) => group.articles.length > 0);
  }, [activeCategory, matchingArticles, trimmedQuery]);

  const activeCategoryMeta = activeCategory === 'all' ? null : getCategoryMeta(activeCategory);

  return (
    <div className="help-shell">
      <header className="help-hero">
        <div className="help-hero-top">
          <div className="help-hero-copy">
            <h1 className="help-title">Help Center</h1>
            <p className="help-subtitle">
              Guides, workspace shortcuts, and troubleshooting for every StudyMapper tool.
            </p>
          </div>
          <div className="help-hero-actions">
            <button
              type="button"
              className="help-action-btn"
              onClick={() => openAICoach('Help me troubleshoot or learn how to use StudyMapper.')}
            >
              <MessageSquare size={15} aria-hidden="true" />
              <span>Ask AI Coach</span>
            </button>
            <Link to="/support" className="help-action-btn is-primary">
              <LifeBuoy size={15} aria-hidden="true" />
              <span>Contact Support</span>
            </Link>
          </div>
        </div>

        <label className="help-search-bar" htmlFor="help-search-input">
          <Search size={18} aria-hidden="true" />
          <input
            ref={searchInputRef}
            id="help-search-input"
            type="search"
            aria-label="Search help guides"
            className="help-search-input"
            placeholder="Search guides (notes, IndexedDB, shortcuts, code runner…)"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search ? (
            <button
              type="button"
              className="help-clear-btn"
              aria-label="Clear search"
              onClick={() => {
                setSearch('');
                searchInputRef.current?.focus();
              }}
            >
              <X size={14} aria-hidden="true" />
            </button>
          ) : (
            <kbd className="help-kbd" aria-hidden="true">/</kbd>
          )}
        </label>

        <div className="help-filter-strip" role="tablist" aria-label="Help categories">
          <button
            type="button"
            role="tab"
            aria-selected={activeCategory === 'all'}
            className={`help-pill ${activeCategory === 'all' ? 'is-active' : ''}`}
            onClick={() => selectCategory('all')}
          >
            <span>All guides</span>
            <span className="help-pill-count">{helpArticles.length}</span>
          </button>

          {HELP_CATEGORIES.map((category) => {
            const count = helpArticles.filter((a) => a.category === category.id).length;
            const isActive = activeCategory === category.id;
            return (
              <button
                key={category.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`help-pill ${isActive ? 'is-active' : ''}`}
                onClick={() => selectCategory(category.id)}
              >
                <span>{category.name}</span>
                <span className="help-pill-count">{count}</span>
              </button>
            );
          })}
        </div>
      </header>

      <div className="help-workspace">
        <div className="help-directory">
          {(trimmedQuery || activeCategory !== 'all') && (
            <div className="help-results-bar">
              <p className="help-results-summary">
                {matchingArticles.length} {matchingArticles.length === 1 ? 'guide' : 'guides'}
                {activeCategoryMeta ? ` in ${activeCategoryMeta.name}` : ''}
                {trimmedQuery ? ` matching "${trimmedQuery}"` : ''}
              </p>
              {(trimmedQuery || activeCategory !== 'all') && (
                <button
                  type="button"
                  className="help-reset-link"
                  onClick={() => {
                    setSearch('');
                    selectCategory('all');
                  }}
                >
                  Show all guides
                </button>
              )}
            </div>
          )}

          {matchingArticles.length === 0 ? (
            <div className="help-empty">
              <span className="help-empty-icon" aria-hidden="true">
                <Search size={20} />
              </span>
              <h2>No guides matched</h2>
              <p>
                Nothing in {activeCategoryMeta ? activeCategoryMeta.name : 'the help library'} matched &ldquo;{trimmedQuery}&rdquo;. Reset filters or ask AI Coach directly.
              </p>
              <div className="help-empty-actions">
                <button
                  type="button"
                  className="help-action-btn is-primary"
                  onClick={() => {
                    setSearch('');
                    selectCategory('all');
                  }}
                >
                  Reset filters
                </button>
                <button
                  type="button"
                  className="help-action-btn"
                  onClick={() => openAICoach(`Help me with: ${trimmedQuery || 'using StudyMapper'}`)}
                >
                  <MessageSquare size={15} aria-hidden="true" />
                  <span>Ask AI Coach</span>
                </button>
                <Link to="/support" className="help-action-btn">
                  Contact Support
                </Link>
              </div>
            </div>
          ) : groupedSections ? (
            groupedSections.map(({ category, articles }) => {
              const Icon = category.icon;
              return (
                <section key={category.id} className="help-group" aria-labelledby={`help-cat-${category.id}`}>
                  <div className="help-group-head">
                    <div className="help-group-title-wrap">
                      <span className={`help-cat-badge ${category.tone}`} aria-hidden="true">
                        <Icon size={16} />
                      </span>
                      <div>
                        <h2 id={`help-cat-${category.id}`} className="help-group-title">
                          {category.name}
                        </h2>
                        <p className="help-group-desc">{category.description}</p>
                      </div>
                    </div>
                    <span className="help-group-count">
                      {articles.length} {articles.length === 1 ? 'guide' : 'guides'}
                    </span>
                  </div>

                  <div className="help-guide-list">
                    {articles.map((article) => (
                      <Link
                        key={article.id}
                        to={`/help/${article.id}`}
                        className="help-guide-row"
                      >
                        <div className="help-guide-copy">
                          <div className="help-guide-title-line">
                            <span className="help-guide-title">{article.title}</span>
                          </div>
                          <p className="help-guide-excerpt">{article.excerpt}</p>
                        </div>
                        <span className="help-guide-meta">
                          {article.readTime && (
                            <span className="help-read-time">{article.readTime}</span>
                          )}
                          <ChevronRight size={16} className="help-guide-chevron" aria-hidden="true" />
                        </span>
                      </Link>
                    ))}
                  </div>
                </section>
              );
            })
          ) : (
            <section className="help-group" aria-label="Filtered help guides">
              {activeCategoryMeta && (
                <div className="help-group-head">
                  <div className="help-group-title-wrap">
                    <span className={`help-cat-badge ${activeCategoryMeta.tone}`} aria-hidden="true">
                      <activeCategoryMeta.icon size={16} />
                    </span>
                    <div>
                      <h2 className="help-group-title">{activeCategoryMeta.name}</h2>
                      <p className="help-group-desc">{activeCategoryMeta.description}</p>
                    </div>
                  </div>
                </div>
              )}

              <div className="help-guide-list">
                {matchingArticles.map((article) => {
                  const cat = getCategoryMeta(article.category);
                  return (
                    <Link
                      key={article.id}
                      to={`/help/${article.id}`}
                      className="help-guide-row"
                    >
                      <div className="help-guide-copy">
                        <div className="help-guide-title-line">
                          <span className="help-guide-title">{article.title}</span>
                          {activeCategory === 'all' && (
                            <span className="help-guide-chip">{cat.name}</span>
                          )}
                        </div>
                        <p className="help-guide-excerpt">{article.excerpt}</p>
                      </div>
                      <span className="help-guide-meta">
                        {article.readTime && (
                          <span className="help-read-time">{article.readTime}</span>
                        )}
                        <ChevronRight size={16} className="help-guide-chevron" aria-hidden="true" />
                      </span>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        <aside className="help-side" aria-label="Quick answers and support">
          <section className="help-side-card">
            <h2 className="help-side-heading">Quick answers</h2>
            <div className="help-faq-list">
              {QUICK_FAQS.map((item) => {
                const isOpen = openFaqId === item.id;
                const panelId = `${item.id}-panel`;
                return (
                  <div key={item.id} className="help-faq-item">
                    <button
                      type="button"
                      className="help-faq-trigger"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                    >
                      <span>{item.question}</span>
                      <ChevronDown
                        size={15}
                        className={`help-faq-chevron ${isOpen ? 'is-open' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                    {isOpen && (
                      <p id={panelId} className="help-faq-answer">
                        {item.answer}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="help-side-card">
            <h2 className="help-side-heading">Keyboard shortcuts</h2>
            <div className="help-shortcut-rows">
              <div className="help-shortcut-row">
                <span>Open Command Palette</span>
                <kbd className="help-kbd">Ctrl+K</kbd>
              </div>
              <div className="help-shortcut-row">
                <span>Focus help search</span>
                <kbd className="help-kbd">/</kbd>
              </div>
              <div className="help-shortcut-row">
                <span>Run coding tests</span>
                <kbd className="help-kbd">Ctrl+Enter</kbd>
              </div>
            </div>
          </section>

          <section className="help-side-card help-support-card">
            <h2 className="help-side-heading">Still need a hand?</h2>
            <p className="help-support-copy">
              Ask AI Coach for step-by-step workspace help or file a support ticket stored locally in your workspace.
            </p>
            <div className="help-support-stack">
              <button
                type="button"
                className="help-action-btn"
                onClick={() => openAICoach('Help me with a question about StudyMapper.')}
              >
                <MessageSquare size={15} aria-hidden="true" />
                <span>Ask AI Coach</span>
              </button>
              <Link to="/support" className="help-action-btn is-primary">
                <LifeBuoy size={15} aria-hidden="true" />
                <span>Submit Support Ticket</span>
              </Link>
              <a href="mailto:palturuvenubhaskar@gmail.com" className="help-action-btn">
                <Mail size={15} aria-hidden="true" />
                <span>palturuvenubhaskar@gmail.com</span>
              </a>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
