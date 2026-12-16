import { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  getAISessions,
  getAIMessages,
  deleteAISession,
  updateAISession,
} from '../../data/repository';
import { generateMorningDigest } from '../../core/analytics/morningDigest';
import {
  X,
  Plus,
  Trash2,
  Edit2,
  Check,
  History,
  MessageSquare,
  Maximize2,
  Minimize2,
  GraduationCap,
  AlertCircle,
  Flame,
  ArrowRight,
  PanelLeftClose,
} from 'lucide-react';
import GeneratingState from '../GeneratingState/GeneratingState';
import AIChatPanel from './AIChatPanel';
import { consumeAICoachRequest, consumeAICoachPrompt } from './coachBridge';
import { StudyMapperAvatarSvg } from '../StudyMapperArt/StudyMapperArt';
import './AIAssistant.css';

export default function AIAssistant({
  userId = 'guest',
  currentTopic = null,
  currentActivity = 'general',
}) {
  const [isOpen, setIsOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const isCoding = location.pathname.startsWith('/coding');

  const questPath = (type) => {
    if (type === 'solve_code') return '/coding';
    if (type === 'create_questions') return '/qb/create';
    return '/';
  };

  const launchPrompt = (promptText) => {
    setQueuedPrompt(promptText);
    setActiveSessionId('new');
    setMessages([]);
  };

  const getContextAwareActions = () => {
    if (currentActivity === 'coding') {
      return [
        {
          label: 'Code Review',
          description: 'Get feedback on your solution & edge cases',
          prompt: 'Review my current coding approach, edge cases, and time/space complexity.',
        },
        {
          label: 'Explain Concept',
          description: 'Break down the core algorithm step-by-step',
          prompt: 'Explain the core algorithm and intuition needed for this coding problem.',
        },
        {
          label: 'Practice Problem',
          description: 'Try a fresh follow-up problem at your level',
          prompt: 'Give me a related practice coding problem with hints and constraints.',
        },
      ];
    }

    if (currentActivity === 'placement') {
      return [
        {
          label: 'Mock Interview',
          description: 'Practice technical questions one at a time',
          prompt: 'Run a short mock technical interview with me, asking one question at a time.',
        },
        {
          label: 'Review Weak Areas',
          description: 'Target gaps from recent study sessions',
          prompt: 'Help me identify and drill my weakest placement prep topics.',
        },
      ];
    }

    if (currentActivity === 'flashcards') {
      return [
        {
          label: 'Create Flashcards',
          description: 'Turn a concept into active-recall cards',
          prompt: 'Create 5 high-yield active-recall flashcards on my current study topic.',
        },
        {
          label: 'Quiz Me',
          description: 'Test recall before flipping answers',
          prompt: 'Quiz me with rapid active-recall questions on my current topic.',
        },
      ];
    }

    if (currentTopic) {
      return [
        {
          label: `Study ${currentTopic}`,
          description: `Summarize & test understanding of ${currentTopic}`,
          prompt: `Help me understand "${currentTopic}" clearly, then ask one check question.`,
        },
      ];
    }

    return [
      {
        label: 'Plan Today’s Study',
        description: 'Build a focused 45-minute study block',
        prompt: 'Help me build a focused 45-minute study plan based on my weak areas.',
      },
    ];
  };

  const [historyOpen, setHistoryOpen] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [queuedPrompt, setQueuedPrompt] = useState('');
  const [editingTitleId, setEditingTitleId] = useState(null);
  const [newTitle, setNewTitle] = useState('');

  const [digest, setDigest] = useState(null);
  const [digestLoading, setDigestLoading] = useState(false);
  const [digestVersion, setDigestVersion] = useState(0);
  const skipSessionLoadRef = useRef(null);
  const digestUserRef = useRef(userId);
  const hasDigestRef = useRef(false);

  const [panelWidth, setPanelWidth] = useState(() => {
    return parseInt(localStorage.getItem('studymapper_ai_width'), 10) || 460;
  });
  const [isResizing, setIsResizing] = useState(false);

  useEffect(() => {
    const bump = () => setDigestVersion((v) => v + 1);
    window.addEventListener('studymapper:xp', bump);
    return () => window.removeEventListener('studymapper:xp', bump);
  }, []);

  useEffect(() => {
    if (digestUserRef.current !== userId) {
      digestUserRef.current = userId;
      hasDigestRef.current = false;
      setDigest(null);
    }
  }, [userId]);

  useEffect(() => {
    if (!isOpen) return undefined;
    if (hasDigestRef.current && activeSessionId !== null) return undefined;
    let cancelled = false;
    if (!hasDigestRef.current) setDigestLoading(true);
    (async () => {
      try {
        const morningData = await generateMorningDigest(userId, true);
        if (!cancelled && morningData) {
          hasDigestRef.current = true;
          setDigest(morningData);
        }
      } catch (error) {
        console.error('Morning digest failed:', error);
      } finally {
        if (!cancelled) setDigestLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeSessionId, userId, digestVersion]);

  useEffect(() => {
    const applyPendingOpen = () => {
      const nextPrompt = consumeAICoachPrompt();
      if (nextPrompt) {
        setQueuedPrompt(nextPrompt);
        setActiveSessionId('new');
        setMessages([]);
      } else {
        setActiveSessionId((prev) => prev || 'new');
      }
      setIsOpen(true);
    };
    const handleToggle = () => setIsOpen((prev) => !prev);
    const handleOpen = () => {
      consumeAICoachRequest();
      applyPendingOpen();
    };
    window.addEventListener('toggle-ai-coach', handleToggle);
    window.addEventListener('open-ai-coach', handleOpen);
    if (consumeAICoachRequest()) applyPendingOpen();
    return () => {
      window.removeEventListener('toggle-ai-coach', handleToggle);
      window.removeEventListener('open-ai-coach', handleOpen);
    };
  }, []);

  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!isResizing) return;
      const maxAllowed = Math.min(840, Math.max(340, Math.floor(window.innerWidth * 0.55)));
      const newWidth = window.innerWidth - e.clientX;
      if (newWidth >= 340 && newWidth <= maxAllowed) {
        setPanelWidth(newWidth);
      }
    };

    const handleMouseUp = () => {
      if (isResizing) {
        setIsResizing(false);
        localStorage.setItem('studymapper_ai_width', panelWidth);
      }
    };

    if (isResizing) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'ew-resize';
    } else {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.body.style.userSelect = 'auto';
      document.body.style.cursor = 'default';
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing, panelWidth]);

  useEffect(() => {
    loadSessions();
  }, []);

  useEffect(() => {
    if (activeSessionId && activeSessionId !== 'new') {
      if (skipSessionLoadRef.current === activeSessionId) {
        skipSessionLoadRef.current = null;
        return undefined;
      }
      let cancelled = false;
      loadMessages(activeSessionId, () => cancelled);
      return () => {
        cancelled = true;
      };
    }
    setMessages([]);
    return undefined;
  }, [activeSessionId]);

  const loadSessions = async () => {
    try {
      const s = await getAISessions();
      setSessions(s);
    } catch (err) {
      console.error('Error loading AI sessions:', err);
    }
  };

  const loadMessages = async (id, isCancelled = () => false) => {
    try {
      const m = await getAIMessages(id);
      if (!isCancelled()) {
        setMessages(m);
      }
    } catch (err) {
      console.error('Error loading AI messages:', err);
    }
  };

  const handleSelectSession = (id) => {
    setActiveSessionId(id);
    if (!isFullScreen || window.innerWidth < 768) {
      setHistoryOpen(false);
    }
  };

  const handleToggleOpen = () => {
    if (!isOpen) {
      setActiveSessionId((prev) => prev || 'new');
    }
    setIsOpen(!isOpen);
  };

  const groupSessionsByTime = (sessList) => {
    const groups = [
      { label: 'Today', items: [] },
      { label: 'Yesterday', items: [] },
      { label: 'Previous 7 Days', items: [] },
      { label: 'Previous 30 Days', items: [] },
      { label: 'Older', items: [] },
    ];

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const yesterdayStart = new Date(todayStart);
    yesterdayStart.setDate(yesterdayStart.getDate() - 1);

    const prev7Start = new Date(todayStart);
    prev7Start.setDate(prev7Start.getDate() - 7);

    const prev30Start = new Date(todayStart);
    prev30Start.setDate(prev30Start.getDate() - 30);

    sessList.forEach((s) => {
      const d = new Date(s.updated_at || s.created_at);
      if (d >= todayStart) {
        groups[0].items.push(s);
      } else if (d >= yesterdayStart) {
        groups[1].items.push(s);
      } else if (d >= prev7Start) {
        groups[2].items.push(s);
      } else if (d >= prev30Start) {
        groups[3].items.push(s);
      } else {
        groups[4].items.push(s);
      }
    });

    return groups.filter((g) => g.items.length > 0);
  };

  const handleDeleteSession = async (e, id) => {
    e.stopPropagation();
    if (window.confirm('Delete this conversation?')) {
      await deleteAISession(id);
      if (activeSessionId === id) setActiveSessionId('new');
      await loadSessions();
    }
  };

  const handleEditTitle = (e, session) => {
    e.stopPropagation();
    setEditingTitleId(session.id);
    setNewTitle(session.title);
  };

  const saveTitle = async (e, id) => {
    e.stopPropagation();
    if (newTitle.trim()) {
      await updateAISession(id, { title: newTitle.trim() });
      await loadSessions();
    }
    setEditingTitleId(null);
  };

  const timeGreeting = () => {
    const hr = new Date().getHours();
    if (hr < 12) return 'Good Morning';
    if (hr < 17) return 'Good Afternoon';
    return 'Good Evening';
  };

  return (
    <div
      className={`ai-assistant-wrapper ${!isOpen ? 'closed' : ''} ${isFullScreen ? 'fullscreen' : ''}`}
      style={{ width: isOpen ? (isFullScreen ? '100vw' : `${panelWidth}px`) : 0 }}
    >
      {isOpen && !isFullScreen && (
        <div
          className="ai-resize-handle"
          onMouseDown={() => setIsResizing(true)}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize Buddy panel"
        />
      )}

      {/* Floating Buddy Companion Launcher */}
      <button
        type="button"
        className="ai-fab"
        onClick={handleToggleOpen}
        style={{ display: isOpen ? 'none' : 'flex' }}
        title="Open StudyMapper Buddy"
        aria-label="Open StudyMapper Buddy"
      >
        <StudyMapperAvatarSvg size={32} />
        {digest && !isOpen && <span className="coach-notification-dot" aria-hidden="true" />}
      </button>

      {/* Main Companion Shell */}
      <div className="ai-sidebar" role="region" aria-label="StudyMapper Buddy">
        {/* Session History Rail */}
        <aside
          className={`ai-history-panel ${historyOpen ? 'is-open' : 'closed'}`}
          aria-label="Chat history"
        >
          <div className="ai-history-header">
            <div className="ai-history-title-wrap">
              <span className="ai-history-title">Sessions</span>
              <span className="ai-history-count">{sessions.length}</span>
            </div>
            <button
              type="button"
              className="ai-btn-ghost"
              onClick={() => setHistoryOpen(false)}
              aria-label="Close session history"
              title="Close session history"
            >
              <PanelLeftClose size={16} />
            </button>
          </div>

          <div className="ai-history-nav-pills">
            <button
              type="button"
              className={`ai-history-pill ${activeSessionId === null ? 'is-active' : ''}`}
              onClick={() => handleSelectSession(null)}
            >
              <GraduationCap size={14} aria-hidden="true" />
              <span>Coach</span>
            </button>
            <button
              type="button"
              className={`ai-history-pill is-primary ${activeSessionId === 'new' ? 'is-active' : ''}`}
              onClick={() => handleSelectSession('new')}
            >
              <Plus size={14} aria-hidden="true" />
              <span>New Chat</span>
            </button>
          </div>

          <div className="history-list">
            {sessions.length === 0 ? (
              <div className="ai-history-empty">
                <MessageSquare size={20} aria-hidden="true" />
                <p>Your study chats will appear here so you can pick up right where you left off.</p>
              </div>
            ) : (
              groupSessionsByTime(sessions).map((group) => (
                <div key={group.label} className="history-group">
                  <div className="history-group-label">{group.label}</div>
                  {group.items.map((s) => (
                    <div
                      key={s.id}
                      className={`history-item ${activeSessionId === s.id ? 'active' : ''}`}
                      onClick={() => handleSelectSession(s.id)}
                    >
                      {editingTitleId === s.id ? (
                        <div className="history-edit-row">
                          <input
                            autoFocus
                            className="history-edit-input"
                            value={newTitle}
                            onChange={(e) => setNewTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveTitle(e, s.id);
                              if (e.key === 'Escape') setEditingTitleId(null);
                            }}
                            onClick={(e) => e.stopPropagation()}
                          />
                          <button
                            type="button"
                            className="ai-btn-ghost ai-btn-xs"
                            onClick={(e) => saveTitle(e, s.id)}
                            aria-label="Save title"
                          >
                            <Check size={13} />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="history-item-main">
                            <MessageSquare size={14} aria-hidden="true" />
                            <span className="history-item-title">{s.title}</span>
                          </div>
                          <div className="history-item-actions">
                            <button
                              type="button"
                              className="ai-btn-ghost ai-btn-xs"
                              onClick={(e) => handleEditTitle(e, s)}
                              aria-label={`Rename ${s.title}`}
                            >
                              <Edit2 size={12} />
                            </button>
                            <button
                              type="button"
                              className="ai-btn-ghost ai-btn-xs"
                              onClick={(e) => handleDeleteSession(e, s.id)}
                              aria-label={`Delete ${s.title}`}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              ))
            )}
          </div>
        </aside>

        {/* Main Companion Surface */}
        <div className="ai-main-view">
          {historyOpen && !isFullScreen && (
            <button
              type="button"
              className="ai-history-backdrop"
              aria-label="Dismiss chat history"
              onClick={() => setHistoryOpen(false)}
            />
          )}

          {/* Top Bar */}
          <header className="ai-top-bar">
            <div className="ai-top-left">
              <button
                type="button"
                className={`ai-btn-ghost ai-icon-pill ${historyOpen ? 'is-active' : ''}`}
                onClick={() => setHistoryOpen((v) => !v)}
                aria-label="Toggle chat history"
                aria-expanded={historyOpen}
                title="Chat history"
              >
                <History size={16} />
              </button>

              <div className="ai-brand-lockup">
                <StudyMapperAvatarSvg size={28} />
                <div className="ai-brand-meta">
                  <h1 className="ai-brand-text">
                    {isCoding ? 'Coding Mentor' : 'Buddy'}
                  </h1>
                  <span className="ai-brand-sub">
                    {currentTopic ? currentTopic : isCoding ? 'Algorithm & Code Tutor' : 'StudyMapper'}
                  </span>
                </div>
              </div>
            </div>

            <div className="ai-top-actions">
              <button
                type="button"
                className={`ai-top-tab-btn ${activeSessionId === null ? 'is-active' : ''}`}
                onClick={() => setActiveSessionId(null)}
                title="Daily Coach Digest"
              >
                <GraduationCap size={13} aria-hidden="true" />
                <span>Digest</span>
              </button>
              <button
                type="button"
                className={`ai-top-tab-btn ${activeSessionId === 'new' ? 'is-active' : ''}`}
                onClick={() => setActiveSessionId('new')}
                title="Start a fresh chat"
              >
                <Plus size={13} aria-hidden="true" />
                <span>New</span>
              </button>
              <button
                type="button"
                className="ai-btn-ghost ai-fullscreen-btn"
                onClick={() => setIsFullScreen(!isFullScreen)}
                aria-label={isFullScreen ? 'Exit fullscreen' : 'Expand fullscreen'}
                title={isFullScreen ? 'Exit fullscreen' : 'Expand fullscreen'}
              >
                {isFullScreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              </button>
              <button
                type="button"
                className="ai-btn-ghost"
                onClick={() => setIsOpen(false)}
                aria-label="Close Buddy"
                title="Close"
              >
                <X size={18} />
              </button>
            </div>
          </header>

          {activeSessionId ? (
            <AIChatPanel
              sessionId={activeSessionId}
              setSessionId={(nextId) => {
                skipSessionLoadRef.current = nextId;
                setActiveSessionId(nextId);
              }}
              onSessionUpdated={loadSessions}
              messages={messages}
              setMessages={setMessages}
              initialPrompt={queuedPrompt}
              onConsumeInitialPrompt={() => setQueuedPrompt('')}
              currentTopic={currentTopic}
            />
          ) : (
            <div className="coach-dashboard-scrollable">
              <div className="coach-hero-card">
                <div className="coach-hero-top">
                  <StudyMapperAvatarSvg size={44} />
                  <div>
                    <h2 className="coach-greeting">
                      {timeGreeting()}
                    </h2>
                    <p className="coach-subtitle">
                      {digest
                        ? `You’re on a ${digest.streakDays}-day study streak. Ready to tackle today’s goals?`
                        : 'Your study coach is ready whenever you want to plan, quiz, or review.'}
                    </p>
                  </div>
                </div>

                {digest && (
                  <div className="coach-streak-pill">
                    <Flame size={14} aria-hidden="true" />
                    <span>{digest.streakDays} day streak</span>
                  </div>
                )}
              </div>

              {digest ? (
                <div className="coach-digest-stack">
                  {digest.weakTopics && digest.weakTopics.length > 0 && (
                    <section className="coach-alert" aria-label="Focus areas">
                      <div className="coach-alert-header">
                        <AlertCircle size={16} aria-hidden="true" />
                        <span>Focus Areas</span>
                      </div>
                      <p className="coach-alert-copy">
                        Recent check-ins show extra friction on these topics:
                      </p>
                      <ul className="coach-alert-list">
                        {digest.weakTopics.map((t, idx) => (
                          <li key={t.topic_id || idx}>
                            <button
                              type="button"
                              className="coach-weak-topic-btn"
                              onClick={() =>
                                launchPrompt(
                                  `Help me review "${t.title || 'this topic'}" — explain the core concepts and test me with 2 questions.`,
                                )
                              }
                            >
                              <span>{t.title || 'Unknown topic'}</span>
                              <ArrowRight size={13} aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {digest.incompleteQuests && digest.incompleteQuests.length > 0 && (
                    <section className="coach-quests" aria-label="Recommended quests">
                      <h3 className="coach-section-title">Recommended Quests</h3>
                      <div className="coach-quest-list">
                        {digest.incompleteQuests.map((q, idx) => (
                          <div key={q.id || idx} className="coach-quest-card">
                            <div className="coach-quest-meta">
                              <div className="coach-quest-title">{q.title}</div>
                              <div className="coach-quest-progress">
                                {typeof q.progress === 'number' ? `${q.progress} / ${q.target}` : q.type}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => {
                                setIsOpen(false);
                                navigate(questPath(q.type));
                              }}
                            >
                              Start
                            </button>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              ) : digestLoading ? (
                <GeneratingState
                  label="Preparing your morning digest"
                  hint="Reviewing your subjects, streaks, and tasks for today."
                />
              ) : null}

              <div className="coach-footer-cta">
                <button
                  type="button"
                  className="coach-start-chat-btn"
                  onClick={() => setActiveSessionId('new')}
                >
                  <MessageSquare size={17} aria-hidden="true" />
                  <span>Ask Buddy in Chat</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </button>

                <div className="coach-quick-grid">
                  {getContextAwareActions().map((action, idx) => (
                    <button
                      type="button"
                      key={idx}
                      className="coach-quick-card"
                      onClick={() => launchPrompt(action.prompt)}
                    >
                      <span className="coach-quick-label">{action.label}</span>
                      <span className="coach-quick-desc">{action.description}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
