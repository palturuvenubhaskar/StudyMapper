import { useState, useRef, useEffect, memo, useMemo } from 'react';
import MarkdownRenderer from '../MarkdownRenderer/MarkdownRenderer';
import {
  ArrowUp,
  Paperclip,
  Loader,
  X,
  FileText,
  GraduationCap,
  StickyNote,
  Layers,
  CheckSquare,
  Plus,
  Trash2,
  SlidersHorizontal,
  BookOpen,
  Copy,
  Check,
  Compass,
  Code2,
  Eye,
  MessageSquare,
  Zap,
} from 'lucide-react';
import {
  db,
  addAIMessage,
  createAISession,
  addNote,
  getTopicById,
  getFlashcardDeckForTopic,
  createFlashcardDeck,
  saveFlashcards,
  getAIPlugins,
  saveAIPlugin,
  deleteAIPlugin,
  getAllSubjectSources,
  getSourcesForSubject,
  getUnitsForSubject,
  getTopicsForUnits,
} from '../../data/repository';
import {
  BUILT_IN_AI_PLUGINS,
  callAIAssistantStream,
  callOpenRouter,
  extractJson,
  formatAIError,
  generateFlashcardsPrompt,
} from '../../core/api/aiService';
import { buildGroundedAIContext, tokenize } from '../../core/api/aiContextHelper';
import { matchPath, useLocation, useNavigate } from 'react-router-dom';
import { useToast } from '../ToastProvider/toastContext';
import GeneratingState from '../GeneratingState/GeneratingState';
import GenerationError from '../GenerationError/GenerationError';
import { StudyMapperAvatarSvg } from '../StudyMapperArt/StudyMapperArt';
import ExplainerPlayer from '../ExplainerPlayer/ExplainerPlayer';
import { generateExplainerDeck } from '../../core/audio/explainerEngine';

const SCOPE_OPTIONS = [
  { id: 'topic', label: 'Current Topic' },
  { id: 'subject', label: 'Current Subject Sources' },
  { id: 'all', label: 'All Courses' },
];

const formatCitationMarkdown = (text = '') =>
  String(text).replace(
    /\[(?:Source:\s*([^,\]]+?)\s*,\s*)?(?:Source:\s*)?(?:Page|p\.?)\s*(\d+)\]/gi,
    (_full, sourceName, pageNum) => {
      const cleanName = sourceName?.trim();
      const label = cleanName ? `${cleanName} · Page ${pageNum}` : `Source: Page ${pageNum}`;
      const params = new URLSearchParams({ page: String(pageNum) });
      if (cleanName) params.set('source', cleanName);
      return `[${label}](#citation?${params.toString()})`;
    },
  );

const ChatMessage = memo(function ChatMessage({
  message,
  onSaveAsNote,
  onMakeFlashcard,
  onQuizMeNext,
  onExplainVisually,
  onCitationClick,
  isBusy,
}) {
  const [copied, setCopied] = useState(false);

  const formattedAssistant = useMemo(
    () => (message.role === 'assistant' ? formatCitationMarkdown(message.content) : message.content),
    [message.role, message.content],
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const mdComponents = useMemo(
    () => ({
      a: ({ href, children, ...props }) => {
        if (typeof href === 'string' && href.startsWith('#citation?')) {
          const params = new URLSearchParams(href.slice('#citation?'.length));
          const page = parseInt(params.get('page') || '1', 10);
          const sourceName = params.get('source') || '';
          return (
            <button
              type="button"
              className="ai-citation-chip"
              onClick={() => onCitationClick?.({ page, sourceName })}
              title={`Jump to Page ${page}${sourceName ? ` in ${sourceName}` : ''}`}
            >
              <FileText size={11} aria-hidden="true" />
              <span>{children}</span>
            </button>
          );
        }
        return (
          <a href={href} {...props}>
            {children}
          </a>
        );
      },
    }),
    [onCitationClick],
  );

  return (
    <div className={`ai-message ${message.role}`}>
      {message.role === 'assistant' && (
        <div className="ai-avatar" aria-hidden="true">
          <StudyMapperAvatarSvg size={28} />
        </div>
      )}
      <div className="ai-message-bubble">
        {message.role === 'user' ? (
          <div className="ai-user-text">
            {message.content.replace(/--- Attached File:.*?---[\s\S]*```[\s\S]*?```/, '[File Attached]')}
          </div>
        ) : (
          <>
            <div className="ai-assistant-kicker">Buddy</div>
            <div className="markdown-body">
              <MarkdownRenderer components={mdComponents}>
                {formattedAssistant}
              </MarkdownRenderer>
            </div>
            <div className="ai-msg-chips" role="group" aria-label="Message quick actions">
              <button
                type="button"
                className="ai-msg-chip"
                onClick={() => onSaveAsNote?.(message)}
                disabled={isBusy}
              >
                <StickyNote size={12} aria-hidden="true" />
                <span>Save as Note</span>
              </button>
              <button
                type="button"
                className="ai-msg-chip"
                onClick={() => onMakeFlashcard?.(message)}
                disabled={isBusy}
              >
                <Layers size={12} aria-hidden="true" />
                <span>Make Flashcard</span>
              </button>
              <button
                type="button"
                className="ai-msg-chip"
                onClick={() => onQuizMeNext?.(message)}
                disabled={isBusy}
              >
                <CheckSquare size={12} aria-hidden="true" />
                <span>Quiz Me Next</span>
              </button>
              <button
                type="button"
                className="ai-msg-chip"
                onClick={() => onExplainVisually?.(message)}
                disabled={isBusy}
              >
                <Eye size={12} aria-hidden="true" />
                <span>Explain Visually</span>
              </button>
              <button
                type="button"
                className="ai-msg-chip ai-msg-chip-copy"
                onClick={handleCopy}
                aria-label="Copy response"
                title="Copy response"
              >
                {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
});

export default function AIChatPanel({
  sessionId,
  setSessionId,
  onSessionUpdated,
  messages,
  setMessages,
  initialPrompt = '',
  onConsumeInitialPrompt,
  currentTopic = null,
}) {
  const [input, setInput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isActionBusy, setIsActionBusy] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [attachment, setAttachment] = useState(null);
  const [isReadingAttachment, setIsReadingAttachment] = useState(false);
  const [sendError, setSendError] = useState(null);

  const [tutorMode, setTutorMode] = useState(
    () => localStorage.getItem('studymapper_tutor_mode') || 'direct',
  );
  const [ragScope, setRagScope] = useState(
    () => localStorage.getItem('studymapper_rag_scope') || 'subject',
  );
  const [groundedCount, setGroundedCount] = useState(0);
  const [activePluginId, setActivePluginId] = useState(
    () => localStorage.getItem('studymapper_ai_plugin') || 'default',
  );
  const [customPlugins, setCustomPlugins] = useState([]);
  const [showPluginManager, setShowPluginManager] = useState(false);
  const [pluginNameInput, setPluginNameInput] = useState('');
  const [pluginDescInput, setPluginDescInput] = useState('');
  const [pluginInstInput, setPluginInstInput] = useState('');
  const [visualExplainer, setVisualExplainer] = useState(null);

  const chatAreaRef = useRef(null);
  const chatEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);
  const lastRequestRef = useRef(null);
  const handleSendRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();

  const handleScopeChange = (nextScope) => {
    setRagScope(nextScope);
    localStorage.setItem('studymapper_rag_scope', nextScope);
  };

  const isTopicRoute = /^\/topic\/[^/]+/.test(location.pathname);
  const isSubjectRoute = isTopicRoute || /^\/subject\/[^/]+/.test(location.pathname);
  const effectiveScope = !isSubjectRoute
    ? 'all'
    : !isTopicRoute && ragScope === 'topic'
      ? 'subject'
      : ragScope;

  useEffect(() => {
    let active = true;
    getAIPlugins()
      .then((list) => {
        if (active && Array.isArray(list)) setCustomPlugins(list);
      })
      .catch((err) => console.error('Failed to load AI plugins:', err));
    return () => {
      active = false;
    };
  }, []);

  const allPlugins = useMemo(
    () => [...BUILT_IN_AI_PLUGINS, ...customPlugins],
    [customPlugins],
  );

  const activePlugin = useMemo(
    () => allPlugins.find((p) => p.id === activePluginId) || BUILT_IN_AI_PLUGINS[0],
    [allPlugins, activePluginId],
  );

  const handleTutorModeChange = (mode) => {
    setTutorMode(mode);
    localStorage.setItem('studymapper_tutor_mode', mode);
  };

  const handlePluginChange = (id) => {
    setActivePluginId(id);
    localStorage.setItem('studymapper_ai_plugin', id);
  };

  const handleSaveCustomPlugin = async (e) => {
    e.preventDefault();
    if (!pluginNameInput.trim() || !pluginInstInput.trim()) {
      toast('Enter both a plugin name and custom instruction.', 'error');
      return;
    }
    try {
      const saved = await saveAIPlugin({
        name: pluginNameInput,
        description: pluginDescInput,
        instruction: pluginInstInput,
      });
      const updated = await getAIPlugins();
      setCustomPlugins(updated);
      handlePluginChange(saved.id);
      setPluginNameInput('');
      setPluginDescInput('');
      setPluginInstInput('');
      setShowPluginManager(false);
      toast(`Saved teaching plugin "${saved.name}"`, 'success');
    } catch (err) {
      console.error(err);
      toast('Failed to save plugin.', 'error');
    }
  };

  const handleDeleteCustomPlugin = async (id) => {
    try {
      await deleteAIPlugin(id);
      const updated = await getAIPlugins();
      setCustomPlugins(updated);
      if (activePluginId === id) {
        handlePluginChange('default');
      }
      toast('Plugin deleted', 'info');
    } catch (err) {
      console.error(err);
      toast('Failed to delete plugin.', 'error');
    }
  };

  const scrollToBottom = () => {
    chatEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (messages.length > 0 || Boolean(streamingText)) {
      scrollToBottom();
    } else if (chatAreaRef.current) {
      chatAreaRef.current.scrollTop = 0;
    }
  }, [messages, streamingText]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  const handleFileAttach = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validTypes = [
      'text/plain',
      'text/markdown',
      'text/javascript',
      'application/json',
      'text/html',
      'text/css',
      'application/xml',
      'text/csv',
    ];
    const validTextExts = [
      '.js',
      '.jsx',
      '.ts',
      '.tsx',
      '.py',
      '.txt',
      '.md',
      '.json',
      '.html',
      '.css',
      '.xml',
      '.csv',
      '.java',
      '.cpp',
      '.c',
      '.h',
      '.hpp',
    ];
    const docExts = ['.pdf', '.docx', '.pptx'];
    const lowerName = (file.name || '').toLowerCase();
    const isTextOrCode =
      validTypes.includes(file.type) ||
      (file.type && file.type.startsWith('text/')) ||
      validTextExts.some((ext) => lowerName.endsWith(ext));
    const isRichDocOrImage =
      file.type === 'application/pdf' ||
      file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      file.type === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
      (file.type && file.type.startsWith('image/')) ||
      docExts.some((ext) => lowerName.endsWith(ext));

    const maxChars = 18000;
    const clipContent = (raw) => {
      const text = String(raw || '').trim();
      if (text.length <= maxChars) return text;
      return `${text.slice(0, maxChars)}\n\n...[truncated for chat context length]`;
    };

    if (isTextOrCode) {
      try {
        const raw =
          typeof file.text === 'function'
            ? await file.text()
            : await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = (ev) => resolve(ev.target.result);
                reader.onerror = () => reject(new Error('Failed to read file'));
                reader.readAsText(file);
              });
        setAttachment({ name: file.name, content: clipContent(raw) });
      } catch (err) {
        console.error(err);
        toast('Could not read this file.', 'error');
      }
    } else if (isRichDocOrImage) {
      setIsReadingAttachment(true);
      try {
        const { extractTextFromFile } = await import('../../core/ocr/fileParserService');
        const extracted = await extractTextFromFile(file);
        if (!String(extracted || '').trim()) {
          toast('No readable text could be extracted from this file.', 'error');
        } else {
          setAttachment({ name: file.name, content: clipContent(extracted) });
        }
      } catch (err) {
        console.error(err);
        toast(err?.message || 'Could not extract text from this file.', 'error');
      } finally {
        setIsReadingAttachment(false);
      }
    } else {
      toast('Unsupported file type. Attach code, text, PDF, DOCX, PPTX, or an image.', 'error');
    }
    e.target.value = null;
  };

  const removeAttachment = () => setAttachment(null);

  const handleSend = async (overrideText = null) => {
    const textToSend = typeof overrideText === 'string' ? overrideText : input;
    if ((!textToSend.trim() && !attachment) || isGenerating || isReadingAttachment) return;

    const existingSessionId = sessionId && sessionId !== 'new' ? sessionId : null;
    const isNewSession = !existingSessionId;
    const currentSessionId = existingSessionId
      ? existingSessionId
      : await createAISession(
          textToSend.substring(0, 30) + (textToSend.length > 30 ? '...' : ''),
        );

    let userContent = textToSend.trim();
    if (attachment) {
      userContent += `\n\n--- Attached File: ${attachment.name} ---\n\`\`\`\n${attachment.content}\n\`\`\``;
    }

    const newUserMsg = await addAIMessage(currentSessionId, 'user', userContent);
    setMessages((prev) => [...prev, newUserMsg]);
    if (isNewSession) {
      if (setSessionId) setSessionId(currentSessionId);
      if (onSessionUpdated) onSessionUpdated();
    }
    if (typeof overrideText !== 'string') {
      setInput('');
    }
    setAttachment(null);

    let currentContext = null;
    try {
      const rawQuery = textToSend.trim();
      const priorUserQueries = messages
        .filter((m) => m.role === 'user')
        .slice(-2)
        .map((m) => String(m.content || '').replace(/--- Attached File:[\s\S]*$/m, '').trim())
        .filter(Boolean);
      const retrievalQuery =
        tokenize(rawQuery).length >= 2
          ? rawQuery
          : [...priorUserQueries, rawQuery].filter(Boolean).join(' ');

      const grounded = await buildGroundedAIContext(location, {
        query: retrievalQuery,
        scope: effectiveScope,
      });
      currentContext = grounded.contextText;
      setGroundedCount(grounded.retrievedPassages.length);
    } catch (err) {
      console.error('Failed to build AI context:', err);
    }

    const apiHistory = messages.slice(-10).map((m) => ({
      role: m.role,
      content: m.content,
    }));
    apiHistory.push({ role: 'user', content: userContent });

    await runAssistant({
      apiHistory,
      currentContext,
      sessionId: currentSessionId,
      mode: tutorMode,
      plugin: activePlugin,
    });
  };

  handleSendRef.current = handleSend;

  useEffect(() => {
    const trimmed = typeof initialPrompt === 'string' ? initialPrompt.trim() : '';
    if (!trimmed) return;
    onConsumeInitialPrompt?.();
    handleSendRef.current?.(trimmed);
  }, [initialPrompt, onConsumeInitialPrompt]);

  const runAssistant = async ({
    apiHistory,
    currentContext,
    sessionId: targetSessionId,
    mode = tutorMode,
    plugin = activePlugin,
  }) => {
    lastRequestRef.current = {
      apiHistory,
      currentContext,
      sessionId: targetSessionId,
      mode,
      plugin,
    };
    setIsGenerating(true);
    setStreamingText('');
    setSendError(null);

    try {
      let lastStreamUpdate = 0;
      const fullResponse = await callAIAssistantStream(
        apiHistory,
        currentContext,
        (chunk) => {
          const now = Date.now();
          if (now - lastStreamUpdate < 150) return;
          lastStreamUpdate = now;
          setStreamingText(chunk);
        },
        {
          tutorMode: mode,
          pluginInstruction: plugin?.instruction || '',
          pluginName: plugin?.name || '',
        },
      );

      const newAsstMsg = await addAIMessage(targetSessionId, 'assistant', fullResponse);
      setMessages((prev) => [...prev, newAsstMsg]);
    } catch (err) {
      console.error(err);
      setSendError(`${formatAIError(err)} Your message is saved — try again.`);
    }

    setIsGenerating(false);
    setStreamingText('');
  };

  const handleSaveAsNote = async (message) => {
    const topicMatch = matchPath('/topic/:topicId', location.pathname);
    if (topicMatch?.params?.topicId) {
      setIsActionBusy(true);
      try {
        await addNote(topicMatch.params.topicId, message.content);
        window.dispatchEvent(
          new CustomEvent('studymapper:note-added', {
            detail: { topicId: topicMatch.params.topicId },
          }),
        );
        toast('Saved to topic personal notes!', 'success');
      } catch (err) {
        console.error(err);
        toast('Could not save note.', 'error');
      } finally {
        setIsActionBusy(false);
      }
      return;
    }

    try {
      await navigator.clipboard?.writeText(message.content);
      toast('Copied! Open any topic to attach directly to Personal Notes.', 'info');
    } catch {
      toast('Open any topic page to save directly as a Personal Note.', 'info');
    }
  };

  const handleMakeFlashcard = async (message) => {
    setIsActionBusy(true);
    try {
      const topicMatch = matchPath('/topic/:topicId', location.pathname);
      const topicId = topicMatch?.params?.topicId || null;
      const topic = topicId ? await getTopicById(topicId) : null;
      const scopeTitle = topic?.title || 'Buddy Highlights';

      const prompt = generateFlashcardsPrompt(scopeTitle, message.content);
      const raw = await callOpenRouter(prompt);
      const parsed = extractJson(raw);
      const cards = Array.isArray(parsed) ? parsed.slice(0, 3) : [];
      if (cards.length === 0) throw new Error('No flashcards extracted');

      let deck = topicId ? await getFlashcardDeckForTopic(topicId) : null;
      if (!deck && !topicId) {
        const allDecks = await db.flashcard_decks.toArray();
        deck = allDecks.find((d) => !d.topic_id && (d.title === 'Buddy Highlights' || d.title === 'AI Coach Highlights')) || null;
      }
      if (!deck) {
        deck = await createFlashcardDeck(
          topicId,
          topic ? `${topic.title} Flashcards` : 'Buddy Highlights',
        );
      }

      const today = new Date().toISOString().split('T')[0];
      await saveFlashcards(
        deck.id,
        cards.map((c) => ({
          ...c,
          interval: 0,
          repetitions: 0,
          easiness_factor: 2.5,
          next_review_date: today,
        })),
      );
      toast(
        `Saved ${cards.length} flashcard${cards.length !== 1 ? 's' : ''} to ${deck.title}!`,
        'success',
      );
    } catch (err) {
      console.error(err);
      toast('Could not create flashcards from this reply.', 'error');
    } finally {
      setIsActionBusy(false);
    }
  };

  const handleQuizMeNext = () => {
    handleSend('Quiz me with 1 focused question to check my understanding of what you just explained.');
  };

  const handleExplainVisually = async (message) => {
    setIsActionBusy(true);
    try {
      const res = await generateExplainerDeck({
        topicTitle: 'Buddy Visual Breakdown',
        contentString: message.content,
        useAi: true,
      });
      setVisualExplainer({ title: 'Buddy Visual Breakdown', slides: res.slides || [] });
    } catch (err) {
      console.error(err);
      toast('Could not generate visual explainer slides.', 'error');
    } finally {
      setIsActionBusy(false);
    }
  };

  const handleCitationClick = async ({ page, sourceName }) => {
    const onTopicRoute = matchPath('/topic/:topicId', location.pathname);
    if (onTopicRoute) {
      window.dispatchEvent(
        new CustomEvent('studymapper:jump-source', {
          detail: { page, sourceName },
        }),
      );
      return;
    }

    try {
      const subMatch = matchPath('/subject/:subjectId', location.pathname);
      const candidates = subMatch?.params?.subjectId
        ? await getSourcesForSubject(subMatch.params.subjectId)
        : await getAllSubjectSources();

      const matchedSource =
        (sourceName &&
          candidates.find((s) =>
            (s.file_name || '').toLowerCase().includes(sourceName.toLowerCase()),
          )) ||
        candidates[0];

      if (matchedSource?.subject_id) {
        const units = await getUnitsForSubject(matchedSource.subject_id);
        const topics = units.length > 0 ? await getTopicsForUnits(units.map((u) => u.id)) : [];
        if (topics.length > 0) {
          navigate(`/topic/${topics[0].id}?sourceId=${matchedSource.id}&page=${page}`);
          return;
        }
      }
      toast(`Open a topic in this subject to view Source Page ${page}.`, 'info');
    } catch (err) {
      console.error(err);
      toast(`Could not open Source Page ${page}.`, 'error');
    }
  };

  const handleRetrySend = () => {
    if (lastRequestRef.current) runAssistant(lastRequestRef.current);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const getStarterCards = () => {
    const path = location.pathname;
    if (path.startsWith('/coding')) {
      return [
        {
          title: 'Explain Algorithm',
          hint: 'Walk through the core logic and invariants',
          prompt: 'Explain the algorithm and key invariants for my current problem.',
          tone: 'lime',
          icon: Code2,
        },
        {
          title: 'Spot Edge Cases',
          hint: 'Find boundary bugs before submitting',
          prompt: 'What subtle edge cases and complexity pitfalls should I check?',
          tone: 'peach',
          icon: Compass,
        },
        {
          title: 'Optimize Complexity',
          hint: 'Improve time or space trade-offs',
          prompt: 'How can we optimize the time and space complexity step-by-step?',
          tone: 'blue',
          icon: Zap,
        },
        {
          title: 'Dry-Run Example',
          hint: 'Trace variables on a small input',
          prompt: 'Trace a small concrete input step-by-step to verify my intuition.',
          tone: 'pink',
          icon: GraduationCap,
        },
      ];
    }

    if (path.startsWith('/topic/')) {
      return [
        {
          title: 'Explain Topic',
          hint: currentTopic ? `Break down ${currentTopic}` : 'Clear breakdown with examples',
          prompt: currentTopic
            ? `Explain "${currentTopic}" clearly from first principles using my notes.`
            : 'Explain this topic clearly from first principles using my notes.',
          tone: 'pink',
          icon: GraduationCap,
        },
        {
          title: 'Summarize Sources',
          hint: 'Key takeaways & page citations',
          prompt: 'Summarize the key concepts and formulas from my attached sources with citations.',
          tone: 'lemon',
          icon: BookOpen,
        },
        {
          title: 'Quiz Me',
          hint: 'One active-recall check at a time',
          prompt: 'Quiz me on this topic one question at a time and check my reasoning.',
          tone: 'blue',
          icon: CheckSquare,
        },
        {
          title: 'Common Traps',
          hint: 'Mistakes students make on exams',
          prompt: 'What are the most common misconceptions and exam traps on this topic?',
          tone: 'peach',
          icon: Compass,
        },
      ];
    }

    if (path.startsWith('/subject/') || path.startsWith('/qb/')) {
      return [
        {
          title: 'Create Revision Sheet',
          hint: 'High-yield bullet review from sources',
          prompt: 'Create a structured high-yield revision sheet grounded in my course sources.',
          tone: 'lemon',
          icon: StickyNote,
        },
        {
          title: 'Generate Mini Quiz',
          hint: '5 targeted check questions',
          prompt: 'Generate a 5-question practice quiz from my course materials.',
          tone: 'blue',
          icon: CheckSquare,
        },
        {
          title: 'Connect Concepts',
          hint: 'See how units fit together',
          prompt: 'Map how the major concepts in this course connect to each other.',
          tone: 'pink',
          icon: Compass,
        },
        {
          title: 'Explain Simply',
          hint: 'Intuition-first analogy walkthrough',
          prompt: 'Walk me through the hardest concept here using a simple everyday analogy.',
          tone: 'lime',
          icon: BookOpen,
        },
      ];
    }

    return [
      {
        title: 'Summarize Notes',
        hint: 'Pull key ideas from your courses',
        prompt: 'Generate a concise study summary from my course materials.',
        tone: 'lemon',
        icon: StickyNote,
      },
      {
        title: 'Practice Questions',
        hint: 'Active recall with instant feedback',
        prompt: 'Give me practice questions grounded in my courses, one at a time.',
        tone: 'blue',
        icon: CheckSquare,
      },
      {
        title: 'Compare Concepts',
        hint: 'Side-by-side differences & trade-offs',
        prompt: 'Compare two related concepts from my courses in a concise table with when to use each.',
        tone: 'pink',
        icon: Compass,
      },
      {
        title: 'Spot Weak Gaps',
        hint: 'Diagnose blind spots before exams',
        prompt: 'Help me identify likely weak areas and tricky edge cases across my current study materials.',
        tone: 'lime',
        icon: Zap,
      },
    ];
  };

  return (
    <>
      {/* Buddy Mode & Teaching Persona Strip */}
      <div className="ai-mode-strip" aria-label="Tutor mode and teaching plugins">
        <div className="ai-mode-toggle" role="group" aria-label="Tutor mode">
          <button
            type="button"
            className={`ai-mode-pill ${tutorMode === 'direct' ? 'is-active' : ''}`}
            aria-pressed={tutorMode === 'direct'}
            onClick={() => handleTutorModeChange('direct')}
          >
            <MessageSquare size={12} aria-hidden="true" />
            <span>Direct</span>
          </button>
          <button
            type="button"
            className={`ai-mode-pill is-socratic ${tutorMode === 'socratic' ? 'is-active' : ''}`}
            aria-pressed={tutorMode === 'socratic'}
            onClick={() => handleTutorModeChange('socratic')}
            title="Socratic Tutor Me: guides you step-by-step with hints before revealing answers"
          >
            <GraduationCap size={13} aria-hidden="true" />
            <span>Tutor Me</span>
          </button>
        </div>

        <div className="ai-plugin-controls">
          <select
            className="ai-plugin-select"
            aria-label="Teaching plugin"
            value={activePlugin.id}
            onChange={(e) => handlePluginChange(e.target.value)}
          >
            {BUILT_IN_AI_PLUGINS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
            {customPlugins.length > 0 && (
              <optgroup label="Custom Plugins">
                {customPlugins.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <button
            type="button"
            className={`ai-plugin-manage-btn ${showPluginManager ? 'is-active' : ''}`}
            onClick={() => setShowPluginManager((v) => !v)}
            aria-label="Manage custom teaching plugins"
            aria-expanded={showPluginManager}
            title="Create or manage custom teaching plugins"
          >
            <SlidersHorizontal size={13} aria-hidden="true" />
          </button>
        </div>
      </div>

      {showPluginManager && (
        <div className="ai-plugin-drawer" aria-label="Custom teaching plugins">
          <div className="ai-plugin-drawer-head">
            <strong>Teaching Plugins</strong>
            <button
              type="button"
              className="ai-btn-ghost ai-btn-xs"
              onClick={() => setShowPluginManager(false)}
              aria-label="Close plugin manager"
            >
              <X size={14} />
            </button>
          </div>

          <p className="ai-plugin-active-desc">
            {activePlugin.description || activePlugin.instruction}
          </p>

          {customPlugins.length > 0 && (
            <div className="ai-custom-plugins-list">
              {customPlugins.map((p) => (
                <div key={p.id} className="ai-custom-plugin-row">
                  <button
                    type="button"
                    className={`ai-custom-plugin-pick ${activePluginId === p.id ? 'is-active' : ''}`}
                    onClick={() => handlePluginChange(p.id)}
                  >
                    <span>{p.name}</span>
                  </button>
                  <button
                    type="button"
                    className="ai-btn-ghost ai-btn-xs"
                    onClick={() => handleDeleteCustomPlugin(p.id)}
                    aria-label={`Delete plugin ${p.name}`}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <form className="ai-plugin-form" onSubmit={handleSaveCustomPlugin}>
            <input
              type="text"
              className="ai-plugin-input"
              placeholder="New plugin name (e.g. Strict Grader)"
              value={pluginNameInput}
              onChange={(e) => setPluginNameInput(e.target.value)}
            />
            <input
              type="text"
              className="ai-plugin-input"
              placeholder="Short description (optional)"
              value={pluginDescInput}
              onChange={(e) => setPluginDescInput(e.target.value)}
            />
            <textarea
              className="ai-plugin-textarea"
              rows={2}
              placeholder="System instruction (e.g. Grade my answer out of 10 and list missing edge cases)..."
              value={pluginInstInput}
              onChange={(e) => setPluginInstInput(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-sm">
              <Plus size={13} aria-hidden="true" />
              Save Custom Plugin
            </button>
          </form>
        </div>
      )}

      {/* Conversation Feed */}
      <div className="ai-chat-area" ref={chatAreaRef}>
        <div className="ai-chat-container">
          {messages.length === 0 && !isGenerating && (
            <div className="ai-empty-state">
              <div className="ai-empty-hero">
                <StudyMapperAvatarSvg size={50} />
                <h2>
                  {tutorMode === 'socratic'
                    ? 'Tutor Me is ready'
                    : 'Ask Buddy anything'}
                </h2>
                <p>
                  {tutorMode === 'socratic'
                    ? 'I will guide you step-by-step with hints and quick checks before revealing answers.'
                    : `Persona: ${activePlugin.name}. Grounded in your notes with clickable page citations.`}
                </p>
              </div>

              <div className="ai-starter-grid" aria-label="Suggested prompts">
                {getStarterCards().map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.title}
                      type="button"
                      className="ai-starter-card"
                      onClick={() => handleSend(card.prompt)}
                      disabled={isGenerating}
                    >
                      <span className={`ai-starter-icon is-${card.tone}`} aria-hidden="true">
                        <Icon size={14} />
                      </span>
                      <span className="ai-starter-body">
                        <span className="ai-starter-title">{card.title}</span>
                        <span className="ai-starter-hint">{card.hint}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {messages.map((m) => (
            <ChatMessage
              key={m.id}
              message={m}
              onSaveAsNote={handleSaveAsNote}
              onMakeFlashcard={handleMakeFlashcard}
              onQuizMeNext={handleQuizMeNext}
              onExplainVisually={handleExplainVisually}
              onCitationClick={handleCitationClick}
              isBusy={isGenerating || isActionBusy}
            />
          ))}

          {visualExplainer && visualExplainer.slides?.length > 0 && (
            <div style={{ margin: '12px 0' }}>
              <ExplainerPlayer
                compact
                slides={visualExplainer.slides}
                topicTitle={visualExplainer.title}
                onClose={() => setVisualExplainer(null)}
              />
            </div>
          )}

          {groundedCount > 0 && messages.length > 0 && !isGenerating && (
            <div className="ai-grounded-badge">
              <FileText size={11} aria-hidden="true" />
              <span>
                Grounded in {groundedCount} course passage{groundedCount !== 1 ? 's' : ''}
              </span>
            </div>
          )}

          {isGenerating && (
            <div className="ai-message assistant">
              <div className="ai-avatar" aria-hidden="true">
                <StudyMapperAvatarSvg size={28} />
              </div>
              <div className="ai-message-bubble">
                <div className="ai-assistant-kicker">Buddy</div>
                {streamingText ? (
                  <div className="markdown-body">
                    <MarkdownRenderer>
                      {streamingText}
                    </MarkdownRenderer>
                    <span className="cursor-blink" aria-hidden="true" />
                  </div>
                ) : (
                  <GeneratingState
                    inline
                    label="Thinking"
                    hint="Checking your notes and recent activity."
                  />
                )}
              </div>
            </div>
          )}

          {sendError && !isGenerating && (
            <div className="ai-chat-error">
              <GenerationError
                compact
                title="Couldn't get a reply"
                message={sendError}
                onRetry={handleRetrySend}
                retrying={isGenerating}
              />
            </div>
          )}
          <div ref={chatEndRef} />
        </div>
      </div>

      {/* StudyMapper Folder-Tab Grounded Composer */}
      <div className="ai-input-area">
        {attachment && (
          <div className="ai-attachment-bar">
            <div className="ai-attachment-pill">
              <FileText size={13} aria-hidden="true" />
              <span className="ai-attachment-name">{attachment.name}</span>
              <button
                type="button"
                className="ai-btn-ghost ai-btn-xs"
                onClick={removeAttachment}
                aria-label="Remove attached file"
              >
                <X size={13} />
              </button>
            </div>
          </div>
        )}

        <div className="ai-composer-tray-wrap">
          <div className="ai-composer-tab-row">
            <div className="ai-composer-tab">
              <span className="ai-material-tiles" aria-hidden="true">
                <span className="ai-material-tile is-lemon">
                  <BookOpen size={10} />
                </span>
                <span className="ai-material-tile is-blue">
                  <FileText size={10} />
                </span>
              </span>
              <select
                className="ai-scope-select"
                aria-label="Grounding scope"
                value={effectiveScope}
                onChange={(e) => handleScopeChange(e.target.value)}
                title={
                  !isSubjectRoute
                    ? 'Open a Subject or Topic to scope replies to that course; currently using All Courses'
                    : 'Select which course materials ground responses'
                }
              >
                {SCOPE_OPTIONS.map((opt) => {
                  const disabled =
                    (opt.id === 'topic' && !isTopicRoute) ||
                    (opt.id === 'subject' && !isSubjectRoute);
                  return (
                    <option key={opt.id} value={opt.id} disabled={disabled}>
                      {opt.label}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div className="ai-composer-tray-body">
            <div className="ai-input-wrapper">
              <input
                type="file"
                ref={fileInputRef}
                accept=".txt,.md,.js,.jsx,.ts,.tsx,.py,.json,.html,.css,.xml,.csv,.java,.c,.cpp,.h,.hpp,.pdf,.docx,.pptx,image/*"
                style={{ display: 'none' }}
                onChange={handleFileAttach}
              />

              <div className="ai-composer-main-row">
                <textarea
                  ref={textareaRef}
                  className="ai-textarea"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Message Buddy..."
                  rows={1}
                  disabled={isGenerating}
                />

                <button
                  type="button"
                  className="ai-btn-send"
                  onClick={() => handleSend()}
                  disabled={(!input.trim() && !attachment) || isGenerating}
                  aria-label="Send message"
                >
                  {isGenerating ? (
                    <Loader size={16} className="spin-icon" />
                  ) : (
                    <ArrowUp size={17} strokeWidth={2.5} />
                  )}
                </button>
              </div>

              <div className="ai-composer-toolbar">
                <button
                  type="button"
                  className="ai-composer-chip"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isReadingAttachment || isGenerating}
                  title="Attach code, text, PDF, DOCX, PPTX, or image"
                >
                  {isReadingAttachment ? (
                    <Loader size={13} className="spin-icon" aria-hidden="true" />
                  ) : (
                    <Paperclip size={13} aria-hidden="true" />
                  )}
                  <span>{isReadingAttachment ? 'Reading file...' : 'Attach file'}</span>
                </button>

                {tutorMode === 'socratic' && (
                  <span className="ai-composer-badge is-tutor">
                    <GraduationCap size={12} aria-hidden="true" />
                    <span>Guided Socratic</span>
                  </span>
                )}

                <span className="ai-composer-hint">Enter to send</span>
              </div>
            </div>
          </div>
        </div>

        <p className="ai-disclaimer">
          Buddy grounds replies in your selected materials — verify key exam facts.
        </p>
      </div>
    </>
  );
}
