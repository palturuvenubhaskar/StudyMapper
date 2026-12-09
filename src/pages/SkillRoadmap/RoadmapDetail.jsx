import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  Clock,
  Download,
  HelpCircle,
  Link as LinkIcon,
  ListChecks,
  Share2,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { NODE_TYPES, ROADMAP_CATEGORIES } from './data/roadmapMeta';
import { useToast } from '../../components/ToastProvider/toastContext';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { openAICoach } from '../../components/AIAssistant/coachBridge';
import RoadmapFlowchart from './RoadmapFlowchart';
import LinearRoadmap from './LinearRoadmap';

const PROGRESS_KEY = 'studymapper_roadmap_progress';
const BOOKMARK_KEY = 'studymapper_roadmap_bookmarks';

const CATEGORY_LABELS = Object.fromEntries(
  ROADMAP_CATEGORIES.map((category) => [category.id, category.label]),
);

const loadProgress = (roadmapId) => {
  try {
    const all = JSON.parse(localStorage.getItem(PROGRESS_KEY) || '{}');
    return all[roadmapId] || {};
  } catch {
    return {};
  }
};

const saveProgress = (roadmapId, progress) => {
  try {
    const all = JSON.parse(localStorage.getItem(PROGRESS_KEY) || '{}');
    all[roadmapId] = progress;
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(all));
  } catch {
    // Storage may be unavailable in private mode; in-memory state stays intact.
  }
};

const isBookmarked = (id) => {
  try {
    return JSON.parse(localStorage.getItem(BOOKMARK_KEY) || '[]').includes(id);
  } catch {
    return false;
  }
};

const toggleBookmarkStorage = (id) => {
  try {
    const bm = JSON.parse(localStorage.getItem(BOOKMARK_KEY) || '[]');
    const next = bm.includes(id) ? bm.filter((b) => b !== id) : [...bm, id];
    localStorage.setItem(BOOKMARK_KEY, JSON.stringify(next));
    return next.includes(id);
  } catch {
    return false;
  }
};

const collectLeaves = (items, out = []) => {
  (items || []).forEach((item) => {
    if (Array.isArray(item.children) && item.children.length > 0) {
      collectLeaves(item.children, out);
    } else if (item.type !== NODE_TYPES.SECTION && item.type !== 'subgroup') {
      out.push(item);
    }
  });
  return out;
};

const collectSectionIds = (items, out = []) => {
  (items || []).forEach((item) => {
    if (Array.isArray(item.children) && item.children.length > 0) {
      out.push(item.id);
      collectSectionIds(item.children, out);
    }
  });
  return out;
};

const isTrackableNode = (node) =>
  node.type === NODE_TYPES.TOPIC
  || node.type === NODE_TYPES.SUBTOPIC
  || node.type === NODE_TYPES.CHECKPOINT;

const findAncestors = (items, targetId, trail = []) => {
  for (const item of items || []) {
    if (item.id === targetId) return trail;
    if (Array.isArray(item.children) && item.children.length > 0) {
      const found = findAncestors(item.children, targetId, [...trail, item.id]);
      if (found) return found;
    }
  }
  return null;
};

const categoryLabel = (roadmap) => {
  if (!roadmap?.category) return null;
  return CATEGORY_LABELS[roadmap.category] || roadmap.category;
};

const statusMarker = (status) => (status === 'done' ? '[x]' : status === 'in-progress' ? '[-]' : '[ ]');

const buildMarkdownExport = (roadmap, nodeProgress) => {
  const lines = [`# ${roadmap.title}`, ''];
  if (roadmap.description) lines.push(roadmap.description, '');

  if (roadmap.layout === 'linear') {
    const walk = (items, depth = 0) => {
      (items || []).forEach((item) => {
        if (item.type === 'section') {
          lines.push(`## ${item.title}`, '');
          walk(item.children, 0);
          lines.push('');
        } else if (item.type === 'subgroup') {
          lines.push(`### ${item.title}`);
          walk(item.children, depth + 1);
        } else if (Array.isArray(item.children) && item.children.length > 0) {
          lines.push(`${'  '.repeat(depth)}- **${item.title}**`);
          walk(item.children, depth + 1);
        } else {
          const mark = statusMarker(nodeProgress[item.id]);
          lines.push(`${'  '.repeat(depth)}- ${mark} ${item.title}`);
        }
      });
    };
    walk(roadmap.items);
  } else {
    (roadmap.nodes || [])
      .filter(isTrackableNode)
      .forEach((node) => {
        const mark = statusMarker(nodeProgress[node.id]);
        lines.push(`- ${mark} ${node.label}`);
      });
  }

  return lines.join('\n');
};

const nodeTypeLabel = (type) => {
  if (type === NODE_TYPES.CHECKPOINT) return 'Checkpoint';
  if (type === NODE_TYPES.SUBTOPIC) return 'Subtopic';
  if (type === NODE_TYPES.SECTION) return 'Section';
  return 'Topic';
};

export default function RoadmapDetail({ roadmapId, onBack, onSelectRoadmap }) {
  const toast = useToast();
  const [roadmap, setRoadmap] = useState(null);
  const [loading, setLoading] = useState(true);
  const [bookmarked, setBookmarked] = useState(() => isBookmarked(roadmapId));
  const [faqOpen, setFaqOpen] = useState(false);
  const [nodeProgress, setNodeProgress] = useState(() => loadProgress(roadmapId));
  const [selectedNode, setSelectedNode] = useState(null);
  const [collapsed, setCollapsed] = useState({});
  const [statusFilter, setStatusFilter] = useState('all');

  useDocumentTitle(roadmap?.title ? `${roadmap.title} — Roadmap` : 'Skill Roadmap');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setSelectedNode(null);
    setBookmarked(isBookmarked(roadmapId));
    setNodeProgress(loadProgress(roadmapId));
    setStatusFilter('all');

    import('./data/roadmapData')
      .then(({ getRoadmapById }) => {
        if (cancelled) return;
        setRoadmap(getRoadmapById(roadmapId) || null);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setRoadmap(null);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [roadmapId]);

  useEffect(() => {
    if (!selectedNode) return undefined;
    const handleKey = (event) => {
      if (event.key === 'Escape') setSelectedNode(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selectedNode]);

  const isLinear = roadmap?.layout === 'linear';

  const trackableNodes = useMemo(() => {
    if (!roadmap) return [];
    return isLinear
      ? collectLeaves(roadmap.items)
      : (roadmap.nodes || []).filter(isTrackableNode);
  }, [roadmap, isLinear]);

  const allContainerIds = useMemo(
    () => (isLinear ? collectSectionIds(roadmap?.items) : []),
    [roadmap, isLinear],
  );

  if (loading) {
    return (
      <div className="loading-container">
        <div className="spinner spinner-lg" />
      </div>
    );
  }

  if (!roadmap) {
    return (
      <div className="rd-not-found">
        <h2>Roadmap Coming Soon</h2>
        <p>This roadmap is being developed. Check back later or browse another path.</p>
        <button type="button" className="btn btn-secondary" onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" />
          Back to all roadmaps
        </button>
      </div>
    );
  }

  const updateStatus = (nodeId, status) => {
    setNodeProgress((prev) => {
      const updated = { ...prev, [nodeId]: status };
      saveProgress(roadmapId, updated);
      return updated;
    });
  };

  const cycleNodeStatus = (node) => {
    const current = nodeProgress[node.id] || 'pending';
    const next = current === 'pending' ? 'in-progress' : current === 'in-progress' ? 'done' : 'pending';
    updateStatus(node.id, next);
  };

  const doneCount = trackableNodes.filter((node) => nodeProgress[node.id] === 'done').length;
  const activeCount = trackableNodes.filter((node) => nodeProgress[node.id] === 'in-progress').length;
  const totalCount = trackableNodes.length;
  const remainingCount = Math.max(totalCount - doneCount, 0);
  const progressPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  const nextUp = trackableNodes.find((node) => nodeProgress[node.id] !== 'done') || trackableNodes[0] || null;

  const resumeLabel = doneCount === 0
    ? 'Start roadmap'
    : progressPct === 100
      ? 'Review roadmap'
      : 'Continue learning';

  const handleResume = () => {
    if (!nextUp) return;
    if (isLinear) {
      const path = findAncestors(roadmap.items || [], nextUp.id);
      const expanded = { ...collapsed };
      (path || []).forEach((id) => {
        expanded[id] = true;
      });
      setCollapsed(expanded);
      setStatusFilter('all');
      setTimeout(() => {
        const target = document.getElementById(`lr-node-${nextUp.id}`);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 80);
    } else {
      setSelectedNode(nextUp);
    }
  };

  const handleToggleBookmark = () => {
    const next = toggleBookmarkStorage(roadmapId);
    setBookmarked(next);
    toast(next ? 'Roadmap saved to bookmarks' : 'Removed from bookmarks', 'success');
  };

  const handleDownload = () => {
    const md = buildMarkdownExport(roadmap, nodeProgress);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${roadmap.id}-roadmap.md`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    toast('Downloaded Markdown checklist', 'success');
  };

  const handleShare = async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      toast('Roadmap link copied', 'success');
    } catch {
      toast('Copy the page URL from your address bar to share', 'info');
    }
  };

  const handleExpandAll = (expand) => {
    const next = {};
    allContainerIds.forEach((id) => {
      next[id] = expand;
    });
    setCollapsed(next);
  };

  const anyExpanded = allContainerIds.some((id) => collapsed[id] !== false);

  const selectedHasChildren = Boolean(selectedNode?.children?.length)
    && selectedNode.type !== 'subgroup';
  const selectedLeaves = selectedHasChildren ? collectLeaves(selectedNode.children) : [];
  const selectedDone = selectedLeaves.filter((node) => nodeProgress[node.id] === 'done').length;

  return (
    <div className="roadmap-detail">
      <div className="rd-main-content">
        <div className="rd-topbar">
          <button type="button" className="rd-back-btn" onClick={onBack}>
            <ArrowLeft size={16} aria-hidden="true" />
            All roadmaps
          </button>

          <div className="rd-header-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm rd-coach-trigger"
              onClick={() =>
                openAICoach(
                  `I am studying the "${roadmap.title}" roadmap (${progressPct}% complete). Help me understand what to prioritize next.`,
                )
              }
            >
              <Sparkles size={14} aria-hidden="true" />
              Ask AI Coach
            </button>

            <button
              type="button"
              className={`rd-action-btn ${bookmarked ? 'active' : ''}`}
              onClick={handleToggleBookmark}
              title={bookmarked ? 'Remove bookmark' : 'Save roadmap'}
              aria-label={bookmarked ? 'Remove bookmark' : 'Save roadmap'}
              aria-pressed={bookmarked}
            >
              {bookmarked ? <BookmarkCheck size={17} /> : <Bookmark size={17} />}
            </button>

            <button
              type="button"
              className="rd-action-btn"
              onClick={handleDownload}
              title="Download Markdown checklist"
              aria-label="Download Markdown checklist"
            >
              <Download size={17} />
            </button>

            <button
              type="button"
              className="rd-action-btn"
              onClick={handleShare}
              title="Copy link"
              aria-label="Copy roadmap link"
            >
              <Share2 size={17} />
            </button>
          </div>
        </div>

        <header className="rd-hero">
          <div className="rd-hero-copy">
            <div className="rd-hero-meta">
              {categoryLabel(roadmap) && (
                <span className="rd-pill">{categoryLabel(roadmap)}</span>
              )}
              {totalCount > 0 && (
                <span className="rd-meta-item">
                  <ListChecks size={13} aria-hidden="true" />
                  {totalCount} steps
                </span>
              )}
              {roadmap.subscriberCount && (
                <span className="rd-meta-item">
                  <Users size={13} aria-hidden="true" />
                  {roadmap.subscriberCount} learners
                </span>
              )}
            </div>

            <h1 className="rd-title">{roadmap.title}</h1>
            <p className="rd-description">{roadmap.description}</p>
          </div>

          {totalCount > 0 && (
            <div className="rd-progress-card">
              <div className="rd-progress-head">
                <span className="rd-progress-label">Your progress</span>
                <span className="rd-progress-pct">
                  {progressPct}<small>%</small>
                </span>
              </div>

              <div className="rd-progress-track" aria-hidden="true">
                <div className="rd-progress-fill" style={{ width: `${progressPct}%` }} />
              </div>

              <div className="rd-progress-stats">
                <span className="rd-stat is-done">
                  <Check size={12} strokeWidth={3} aria-hidden="true" />
                  {doneCount} done
                </span>
                <span className="rd-stat is-active">
                  <span className="rd-dot" aria-hidden="true" />
                  {activeCount} active
                </span>
                <span className="rd-stat is-left">{remainingCount} left</span>
              </div>

              <button type="button" className="rd-resume" onClick={handleResume}>
                {resumeLabel}
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          )}
        </header>

        {roadmap.faq && (
          <div className={`rd-faq ${faqOpen ? 'is-open' : ''}`}>
            <button
              type="button"
              className="rd-faq-toggle"
              onClick={() => setFaqOpen((prev) => !prev)}
              aria-expanded={faqOpen}
            >
              <span className="rd-faq-icon" aria-hidden="true">
                <HelpCircle size={16} />
              </span>
              <span className="rd-faq-question">{roadmap.faq.question}</span>
              <ChevronDown className="rd-faq-caret" size={16} aria-hidden="true" />
            </button>
            {faqOpen && (
              <div className="rd-faq-content">
                <p>{roadmap.faq.answer}</p>
              </div>
            )}
          </div>
        )}

        {isLinear && (
          <div className="rd-linear-bar">
            <div className="rd-filter-group" role="group" aria-label="Filter roadmap steps">
              {[
                { id: 'all', label: 'All steps', count: totalCount },
                { id: 'remaining', label: 'Remaining', count: remainingCount },
                { id: 'done', label: 'Completed', count: doneCount },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`rd-filter-pill ${statusFilter === opt.id ? 'is-active' : ''}`}
                  aria-pressed={statusFilter === opt.id}
                  onClick={() => setStatusFilter(opt.id)}
                >
                  {opt.label}
                  <span>{opt.count}</span>
                </button>
              ))}
            </div>

            {allContainerIds.length > 0 && (
              <button
                type="button"
                className="rd-collapse-btn"
                onClick={() => handleExpandAll(!anyExpanded)}
              >
                {anyExpanded ? 'Collapse all' : 'Expand all'}
              </button>
            )}
          </div>
        )}

        {isLinear ? (
          <LinearRoadmap
            roadmap={roadmap}
            nodeProgress={nodeProgress}
            onNodeClick={setSelectedNode}
            onLinkClick={onSelectRoadmap}
            onToggleStatus={cycleNodeStatus}
            nextUpId={nextUp?.id}
            collapsed={collapsed}
            onToggleCollapse={(id) =>
              setCollapsed((prev) => ({
                ...prev,
                [id]: !(prev[id] === undefined ? true : prev[id]),
              }))
            }
            statusFilter={statusFilter}
            onResetFilter={() => setStatusFilter('all')}
          />
        ) : (
          <RoadmapFlowchart
            roadmap={roadmap}
            nodeProgress={nodeProgress}
            selectedNodeId={selectedNode?.id}
            onNodeClick={setSelectedNode}
            onLinkClick={onSelectRoadmap}
          />
        )}
      </div>

      {selectedNode && (() => {
        const nodeTitle = selectedNode.title || selectedNode.label || 'Topic';
        const nodeStatus = nodeProgress[selectedNode.id] || 'pending';

        return (
          <aside className="rd-node-panel" aria-label={`Details for ${nodeTitle}`}>
            <div className="rd-panel-header">
              <div className="rd-panel-title-wrap">
                <span className="rd-panel-type">{nodeTypeLabel(selectedNode.type)}</span>
                <h3>{nodeTitle}</h3>
              </div>
              <button
                type="button"
                className="rd-panel-close"
                onClick={() => setSelectedNode(null)}
                aria-label="Close topic inspector"
              >
                <X size={18} />
              </button>
            </div>

            <div className="rd-panel-body">
              {selectedHasChildren ? (
                <div className="rd-panel-progress">
                  <span className="rd-panel-label">Subtopic checklist</span>
                  <div className="rd-panel-progress-row">
                    <strong>{selectedDone}</strong>
                    <span>of {selectedLeaves.length} steps complete</span>
                  </div>
                  <div className="rd-progress-track" aria-hidden="true">
                    <div
                      className="rd-progress-fill"
                      style={{
                        width: `${selectedLeaves.length ? Math.round((selectedDone / selectedLeaves.length) * 100) : 0}%`,
                      }}
                    />
                  </div>
                  <ul className="rd-panel-checklist">
                    {selectedLeaves.map((leaf) => {
                      const leafDone = nodeProgress[leaf.id] === 'done';
                      return (
                        <li key={leaf.id}>
                          <button
                            type="button"
                            className={`rd-panel-check-item ${leafDone ? 'is-done' : ''}`}
                            onClick={() => cycleNodeStatus(leaf)}
                          >
                            <span className={`rd-panel-check-box ${leafDone ? 'is-done' : ''}`} aria-hidden="true">
                              {leafDone && <Check size={11} strokeWidth={3} />}
                            </span>
                            <span>{leaf.title || leaf.label}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : (
                <div className="rd-panel-status">
                  <span className="rd-panel-label">Progress status</span>
                  <div className="rd-status-buttons">
                    <button
                      type="button"
                      className={`rd-status-btn ${nodeStatus === 'pending' ? 'active pending' : ''}`}
                      onClick={() => updateStatus(selectedNode.id, 'pending')}
                    >
                      <Circle size={14} aria-hidden="true" />
                      Not Started
                    </button>
                    <button
                      type="button"
                      className={`rd-status-btn ${nodeStatus === 'in-progress' ? 'active in-progress' : ''}`}
                      onClick={() => updateStatus(selectedNode.id, 'in-progress')}
                    >
                      <Clock size={14} aria-hidden="true" />
                      In Progress
                    </button>
                    <button
                      type="button"
                      className={`rd-status-btn ${nodeStatus === 'done' ? 'active done' : ''}`}
                      onClick={() => updateStatus(selectedNode.id, 'done')}
                    >
                      <CheckCircle2 size={14} aria-hidden="true" />
                      Done
                    </button>
                  </div>
                </div>
              )}

              <div className="rd-panel-info">
                <h4>Study focus</h4>
                <p>
                  {selectedNode.description
                    ? selectedNode.description
                    : selectedNode.type === NODE_TYPES.CHECKPOINT
                      ? `Build a small project or solve practice problems covering ${nodeTitle} to verify your understanding before moving ahead.`
                      : `Study ${nodeTitle} in the context of ${roadmap.title}, then mark it In Progress while practicing or Done once you can apply it independently.`}
                </p>
              </div>

              <div className="rd-panel-actions">
                {selectedNode.link && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm rd-panel-action-btn"
                    onClick={() => onSelectRoadmap(selectedNode.link.id)}
                  >
                    <LinkIcon size={14} aria-hidden="true" />
                    Open {selectedNode.link.title}
                  </button>
                )}

                <button
                  type="button"
                  className="btn btn-primary btn-sm rd-panel-action-btn"
                  onClick={() =>
                    openAICoach(
                      `Explain "${nodeTitle}" for someone following the ${roadmap.title} roadmap. Include core concepts, common pitfalls, and a quick practice exercise.`,
                    )
                  }
                >
                  <Sparkles size={14} aria-hidden="true" />
                  Ask AI Coach about this topic
                </button>
              </div>
            </div>
          </aside>
        );
      })()}
    </div>
  );
}
