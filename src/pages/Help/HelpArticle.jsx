import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronRight,
  Clock,
  Lightbulb,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { NotFound } from '../Errors/NotFound';
import helpArticles from './helpArticles.json';
import { getCategoryMeta } from './helpCategories';
import './Help.css';

function HelpArticleReader({ article, articleIndex }) {
  const [feedback, setFeedback] = useState(null);
  const category = getCategoryMeta(article.category);
  const CategoryIcon = category.icon;
  const sections = Array.isArray(article.sections) ? article.sections : [];
  const relatedArticles = helpArticles
    .filter((a) => a.category === article.category && a.id !== article.id);
  const prevArticle = articleIndex > 0 ? helpArticles[articleIndex - 1] : null;
  const nextArticle = articleIndex < helpArticles.length - 1 ? helpArticles[articleIndex + 1] : null;

  return (
    <div className="help-article-shell">
      <nav className="help-article-nav" aria-label="Help navigation">
        <Link to={`/help?category=${article.category}`} className="help-back-link">
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to {category.name}</span>
        </Link>

        <div className="help-breadcrumb">
          <Link to="/help">Help Center</Link>
          <ChevronRight size={13} aria-hidden="true" />
          <Link to={`/help?category=${article.category}`}>{category.name}</Link>
        </div>
      </nav>

      <div className="help-reader-layout">
        <div className="help-directory">
          <article className="help-article-card">
            <header className="help-article-header">
              <div className="help-article-meta">
                <Link to={`/help?category=${article.category}`} className={`help-article-cat ${category.tone}`}>
                  <CategoryIcon size={13} aria-hidden="true" />
                  <span>{category.name}</span>
                </Link>
                {article.readTime && (
                  <span className="help-article-time">
                    <Clock size={13} aria-hidden="true" />
                    <span>{article.readTime}</span>
                  </span>
                )}
              </div>

              <h1 className="help-article-title">{article.title}</h1>
              <p className="help-article-lead">{article.excerpt}</p>
            </header>

            <div className="help-article-body">
              <p className="help-article-intro">{article.content}</p>

              {sections.map((section) => (
                <section
                  key={section.id || section.heading}
                  id={section.id}
                  className="help-article-section"
                >
                  <h2>{section.heading}</h2>

                  {section.paragraphs?.map((paragraph, idx) => (
                    <p key={idx}>{paragraph}</p>
                  ))}

                  {section.steps && (
                    <ol className="help-article-steps">
                      {section.steps.map((step, idx) => (
                        <li key={idx}>{step}</li>
                      ))}
                    </ol>
                  )}

                  {section.bullets && (
                    <ul className="help-article-bullets">
                      {section.bullets.map((bullet, idx) => (
                        <li key={idx}>{bullet}</li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}

              {article.tip && (
                <aside className="help-tip-box" aria-label="Study tip">
                  <Lightbulb size={18} aria-hidden="true" />
                  <div>{article.tip}</div>
                </aside>
              )}
            </div>

            <footer className="help-feedback">
              <span className="help-feedback-label">Was this guide helpful?</span>
              {feedback ? (
                <span className="help-feedback-note">
                  {feedback === 'yes' ? (
                    'Thanks — glad it helped.'
                  ) : (
                    <>
                      Still stuck? <Link to="/support">Contact Support</Link>.
                    </>
                  )}
                </span>
              ) : (
                <div className="help-feedback-actions">
                  <button
                    type="button"
                    className="help-feedback-btn"
                    onClick={() => setFeedback('yes')}
                  >
                    <ThumbsUp size={14} aria-hidden="true" />
                    <span>Yes</span>
                  </button>
                  <button
                    type="button"
                    className="help-feedback-btn"
                    onClick={() => setFeedback('no')}
                  >
                    <ThumbsDown size={14} aria-hidden="true" />
                    <span>No</span>
                  </button>
                </div>
              )}
            </footer>
          </article>

          {(prevArticle || nextArticle) && (
            <nav className="help-pager" aria-label="Adjacent help guides">
              {prevArticle && (
                <Link to={`/help/${prevArticle.id}`} className="help-pager-card">
                  <span className="help-pager-dir">Previous guide</span>
                  <span className="help-pager-title">{prevArticle.title}</span>
                </Link>
              )}
              {nextArticle && (
                <Link to={`/help/${nextArticle.id}`} className="help-pager-card is-next">
                  <span className="help-pager-dir">Next guide</span>
                  <span className="help-pager-title">{nextArticle.title}</span>
                </Link>
              )}
            </nav>
          )}
        </div>

        <aside className="help-reader-rail" aria-label="Guide outline and related articles">
          {sections.length > 0 && (
            <div className="help-rail-box">
              <h2 className="help-rail-heading">In this guide</h2>
              <nav className="help-toc-list" aria-label="Article sections">
                {sections.map((section) => (
                  <a
                    key={section.id || section.heading}
                    href={`#${section.id}`}
                    className="help-toc-link"
                  >
                    {section.heading}
                  </a>
                ))}
              </nav>
            </div>
          )}

          {relatedArticles.length > 0 && (
            <div className="help-rail-box">
              <h2 className="help-rail-heading">More in {category.name}</h2>
              <nav className="help-toc-list" aria-label="Related guides">
                {relatedArticles.map((related) => (
                  <Link
                    key={related.id}
                    to={`/help/${related.id}`}
                    className="help-toc-link"
                  >
                    {related.title}
                  </Link>
                ))}
              </nav>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

export function HelpArticle() {
  const { articleId } = useParams();
  const articleIndex = helpArticles.findIndex((a) => a.id === articleId);
  const article = articleIndex >= 0 ? helpArticles[articleIndex] : null;

  useDocumentTitle(article ? article.title : 'Help Article');

  if (!article) {
    return <NotFound />;
  }

  return <HelpArticleReader key={article.id} article={article} articleIndex={articleIndex} />;
}
