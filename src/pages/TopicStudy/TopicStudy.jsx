import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { Group, Panel, Separator } from 'react-resizable-panels';
import { db } from '../../data/db';
import {
  getLatestTopicContent,
  saveTopicContent,
  recordTopicOpened,
  isTopicBookmarked,
  addBookmark,
  deleteBookmark,
  getBookmarksForTopic,
  getNotesForTopic,
  addNote,
  updateNote,
  deleteNote,
  getFlashcardDeckForTopic,
  createFlashcardDeck,
  saveFlashcards,
  getSourcesForSubject,
  saveAudioRecap,
  getAudioRecapsForTopic,
} from '../../data/repository';
import {
  callOpenRouter,
  callOpenRouterStream,
  formatAIError,
  getTopicNotesPrompt,
  extractJson,
  parsePartialJsonObject,
  generateFlashcardsPrompt,
  generatePodcastScriptPrompt,
  generateQuickQuizPrompt,
  generateConceptWebPrompt,
} from '../../core/api/aiService';
import { findBestMatchingPage } from '../../core/ocr/fileParserService';
import { explainWithLocalModel, getLocalModelStatus, subscribeLocalModelStatus } from '../../core/api/localModelService';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useMainPaneCompact } from '../../hooks/useMainPaneCompact';
import SourceViewer from '../../components/SourceViewer/SourceViewer';
import { openAICoach } from '../../components/AIAssistant/coachBridge';
import { useToast } from '../../components/ToastProvider/toastContext';
import GeneratingState from '../../components/GeneratingState/GeneratingState';
import GenerationError from '../../components/GenerationError/GenerationError';
import { ArrowLeft, RefreshCw, Bookmark, BookmarkCheck, StickyNote, Plus, Trash2, Save, ChevronDown, ChevronRight, Loader, Layers, Copy, Star, Volume2, Mic, CheckSquare, GitBranch, Pause, Square, Play, X, Clock, BookOpen, Eye, Wand2, Lightbulb, MessageSquare, FileText, PanelLeft, Cpu } from 'lucide-react';
import MarkdownRenderer from '../../components/MarkdownRenderer/MarkdownRenderer';
import MermaidRenderer from '../../components/MarkdownRenderer/MermaidRenderer';
import YouTubeLinker from '../../components/YouTubeLinker/YouTubeLinker';
import AudioRecapPlayer from '../../components/AudioRecapPlayer/AudioRecapPlayer';
import ExplainerPlayer from '../../components/ExplainerPlayer/ExplainerPlayer';
import {
  parseAudioRecapPayload,
  buildOfflineAudioRecap,
} from '../../core/audio/audioRecapEngine';
import { generateExplainerDeck } from '../../core/audio/explainerEngine';
import {
  QuizConfigurator,
  QuizQuestionInput,
  QuizResultSummary,
} from '../../components/QuizEngine/QuizEngine';
import {
  getExamPreset,
  normalizeQuizQuestion,
  gradeQuizSession,
  convertMissedQuestionsToFlashcards,
} from '../../core/quiz/quizEngine';
import { recordQuizPerformance } from '../../core/analytics/weaknessDetector';
import { awardXP } from '../../core/gamification/xpEngine';
import { updateQuestProgress } from '../../core/gamification/dailyQuests';
import { updateWeeklyChallengeProgress } from '../../core/gamification/weeklyChallenges';
import { checkAchievements } from '../../core/gamification/achievementChecker';
import { updateStreak } from '../../core/gamification/streakTracker';
import { logEvent } from '../../core/analytics/tracker';
import './TopicStudy.css';

const SECTION_MAP = [
  ['learning_objectives', 'Learning Objectives'],
  ['prerequisites', 'Prerequisites'],
  ['introduction', 'Introduction'],
  ['core_concepts', 'Core Concepts'],
  ['how_it_works', 'How It Works'],
  ['diagram', 'Diagram / Visual Representation'],
  ['real_life_analogy', 'Real-Life Analogy'],
  ['real_world_example', 'Real-World Example'],
  ['applications', 'Applications'],
  ['advantages', 'Advantages'],
  ['disadvantages', 'Disadvantages / Limitations'],
  ['comparison', 'Comparison'],
  ['key_terms', 'Key Terms'],
  ['key_points', 'Key Points to Remember'],
  ['summary', 'Summary'],
];

const INLINE_COMPONENTS = { p: 'span' };

// Sections that carry a different reading weight get their own accent.
const SECTION_TONES = {
  key_points: 'is-key',
  summary: 'is-summary',
  advantages: 'is-positive',
  disadvantages: 'is-caution',
};

const DEPTH_OPTIONS = [
  { id: 'summarized', label: 'Summarized', hint: 'Concise takeaways' },
  { id: 'in-depth', label: 'In-Depth', hint: 'Balanced walkthrough' },
  { id: 'comprehensive', label: 'Comprehensive', hint: 'Deep-dive guide' },
];

const LEVEL_OPTIONS = [
  { id: 'beginner', label: 'Beginner / HS' },
  { id: 'undergrad', label: 'Undergrad' },
  { id: 'pro', label: 'Exam / Pro' },
];

const hasSectionContent = (value) => {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return true;
};

const countWords = (value) => {
  if (!value) return 0;
  if (typeof value === 'string') return value.trim().split(/\s+/).filter(Boolean).length;
  if (Array.isArray(value)) return value.reduce((total, item) => total + countWords(item), 0);
  if (typeof value === 'object') return Object.values(value).reduce((total, item) => total + countWords(item), 0);
  return 0;
};

const hasAnyTopicSection = (data) =>
  Boolean(data && typeof data === 'object' && SECTION_MAP.some(([key]) => hasSectionContent(data[key])));

export default function TopicStudy() {
  const { topicId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const isViewportDesktop = useMediaQuery('(min-width: 769px)');
  const isPaneNarrow = useMainPaneCompact(900);
  const isDesktop = isViewportDesktop && !isPaneNarrow;

  const [topic, setTopic] = useState(null);
  const [subject, setSubject] = useState(null);
  const [prerequisites, setPrerequisites] = useState([]);
  const [content, setContent] = useState(null);
  const [parsedContent, setParsedContent] = useState(null);
  const [loading, setLoading] = useState(true);

  // Streaming
  const [streaming, setStreaming] = useState(false);
  const [streamParsed, setStreamParsed] = useState(null);
  const [generateError, setGenerateError] = useState(null);
  const previousContentRef = useRef({ content: null, parsed: null });

  const [bookmarked, setBookmarked] = useState(false);

  // Notes
  const [notes, setNotes] = useState([]);
  const [showNotes, setShowNotes] = useState(false);
  const [newNote, setNewNote] = useState('');
  const [editingNote, setEditingNote] = useState(null);
  const [editNoteText, setEditNoteText] = useState('');

  // Collapsed sections
  const [collapsedSections, setCollapsedSections] = useState(new Set());
  const [readingProgress, setReadingProgress] = useState(0);
  const [activeSection, setActiveSection] = useState(null);

  // Phase 9 Features
  const [isTTSPlaying, setIsTTSPlaying] = useState(false);
  const [isTTSPaused, setIsTTSPaused] = useState(false);
  
  const [podcastScript, setPodcastScript] = useState('');
  const [podcastFormat, setPodcastFormat] = useState('podcast');
  const [podcastData, setPodcastData] = useState(null);
  const [savedRecaps, setSavedRecaps] = useState([]);
  const [isGeneratingPodcast, setIsGeneratingPodcast] = useState(false);
  const [showPodcast, setShowPodcast] = useState(false);
  const [podcastError, setPodcastError] = useState(null);
  
  const [quickQuiz, setQuickQuiz] = useState(null);
  const [isGeneratingQuiz, setIsGeneratingQuiz] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState({});
  const [showQuizResult, setShowQuizResult] = useState(false);
  const [quizError, setQuizError] = useState(null);
  const [quizPresetId, setQuizPresetId] = useState('semester');
  const [quizTypes, setQuizTypes] = useState(['mcq', 'true_false', 'fill_blank', 'short_answer']);
  const [quizCount, setQuizCount] = useState(5);
  const [quizGraded, setQuizGraded] = useState(null);
  const [isGradingQuiz, setIsGradingQuiz] = useState(false);
  const [isConvertingCards, setIsConvertingCards] = useState(false);
  const [convertedCardsResult, setConvertedCardsResult] = useState(null);

  const [conceptWeb, setConceptWeb] = useState('');
  const [isGeneratingConceptWeb, setIsGeneratingConceptWeb] = useState(false);
  const [showConceptWeb, setShowConceptWeb] = useState(false);
  const [conceptWebError, setConceptWebError] = useState(null);

  const [explainerSlides, setExplainerSlides] = useState([]);
  const [isGeneratingExplainer, setIsGeneratingExplainer] = useState(false);
  const [showExplainer, setShowExplainer] = useState(false);

  // Depth & Audience Level preferences
  const [noteDepth, setNoteDepth] = useState(
    () => localStorage.getItem('studymapper_notes_depth') || 'in-depth',
  );
  const [noteLevel, setNoteLevel] = useState(
    () => localStorage.getItem('studymapper_notes_level') || 'undergrad',
  );

  // Top-level "Turn Into..." menu & Contextual Selection Popover
  const [showTurnInto, setShowTurnInto] = useState(false);
  const [turnIntoScope, setTurnIntoScope] = useState('full');
  const [isGeneratingFlashcards, setIsGeneratingFlashcards] = useState(false);
  const [selectionPopover, setSelectionPopover] = useState(null);
  const [localExplanation, setLocalExplanation] = useState({ state: 'idle', text: '', error: '' });
  const [localModelStatus, setLocalModelStatus] = useState(getLocalModelStatus);

  useEffect(() => subscribeLocalModelStatus(setLocalModelStatus), []);

  // Split-Screen Persistent Source Viewer state
  const [sources, setSources] = useState([]);
  const [selectedSourceId, setSelectedSourceId] = useState(null);
  const [sourcePage, setSourcePage] = useState(1);
  const [showSource, setShowSource] = useState(false);
  const [mobileSplitTab, setMobileSplitTab] = useState('notes'); // 'notes' | 'source'

  const turnIntoRef = useRef(null);
  const popoverRef = useRef(null);
  const notesContainerRef = useRef(null);
  const quizPanelRef = useRef(null);
  const podcastPanelRef = useRef(null);
  const conceptWebPanelRef = useRef(null);
  const explainerPanelRef = useRef(null);

  const studyStartTime = useRef(Date.now());

  const updateNoteDepth = (depth) => {
    setNoteDepth(depth);
    localStorage.setItem('studymapper_notes_depth', depth);
  };

  const updateNoteLevel = (level) => {
    setNoteLevel(level);
    localStorage.setItem('studymapper_notes_level', level);
  };

  // Use whichever data we have: final parsed or streaming partial
  const displayData = parsedContent || streamParsed;
  const visibleSections = displayData
    ? SECTION_MAP.filter(([key]) => hasSectionContent(displayData[key]))
    : [];
  const readMinutes = Math.max(1, Math.round(countWords(displayData) / 200));
  const progressPercent = Math.round(readingProgress);

  // Reading progress: this page scrolls inside the app shell, not on the window.
  useEffect(() => {
    const startedAt = studyStartTime.current;
    const measure = () => {
      const nodes = [
        document.scrollingElement,
        document.querySelector('.main-content-wrapper'),
        document.querySelector('.content-container'),
      ];
      let ratio = 0;
      for (const node of nodes) {
        if (!node) continue;
        const scrollable = node.scrollHeight - node.clientHeight;
        if (scrollable > 8 && node.scrollTop > 0) {
          ratio = Math.max(ratio, node.scrollTop / scrollable);
        }
      }
      setReadingProgress(Math.min(100, Math.max(0, ratio * 100)));
    };

    measure();
    document.addEventListener('scroll', measure, { capture: true, passive: true });
    window.addEventListener('resize', measure);

    return () => {
      document.removeEventListener('scroll', measure, { capture: true });
      window.removeEventListener('resize', measure);
      // Log duration when leaving the page
      if (topicId) {
        const durationSeconds = Math.floor((Date.now() - startedAt) / 1000);
        logEvent('guest', topicId, 'topic_study', durationSeconds, null).catch(console.error);
      }
    };
  }, [topicId]);

  // Keep the outline rail in sync with whichever section is in view.
  useEffect(() => {
    const updateActive = () => {
      const nodes = document.querySelectorAll('#topic-content-export .content-section');
      if (!nodes.length) {
        setActiveSection(null);
        return;
      }
      const shellTop = document.querySelector('.main-content-wrapper')?.getBoundingClientRect().top ?? 0;
      const threshold = shellTop + 150;
      const scroller = document.querySelector('.main-content-wrapper') || document.scrollingElement;
      const atBottom = scroller
        ? scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4
        : false;
      let current = nodes[0].getAttribute('data-section-key');
      nodes.forEach((node) => {
        if (node.getBoundingClientRect().top <= threshold) {
          current = node.getAttribute('data-section-key');
        }
      });
      if (atBottom) {
        current = nodes[nodes.length - 1].getAttribute('data-section-key');
      }
      setActiveSection(current);
    };

    updateActive();
    document.addEventListener('scroll', updateActive, { capture: true, passive: true });
    window.addEventListener('resize', updateActive);

    return () => {
      document.removeEventListener('scroll', updateActive, { capture: true });
      window.removeEventListener('resize', updateActive);
    };
  }, [displayData, collapsedSections]);

  const loadRequestRef = useRef(0);
  const podcastFormatRef = useRef(podcastFormat);
  podcastFormatRef.current = podcastFormat;
  const requestedSourceId = searchParams.get('sourceId');
  const requestedPageParam = searchParams.get('page');

  const loadTopicData = useCallback(async (id = topicId) => {
    const requestId = ++loadRequestRef.current;
    const isStale = () => requestId !== loadRequestRef.current;

    setLoading(true);

    // Clear everything tied to the previous topic first. Without this, opening
    // topic B briefly (or permanently, on a slow load) shows topic A's notes,
    // quiz and podcast under B's title.
    setTopic(null);
    setSubject(null);
    setPrerequisites([]);
    setContent(null);
    setParsedContent(null);
    setStreamParsed(null);
    setGenerateError(null);
    setStreaming(false);
    setBookmarked(false);
    setNotes([]);
    setQuickQuiz(null);
    setQuizAnswers({});
    setShowQuizResult(false);
    setQuizError(null);
    setQuizGraded(null);
    setConvertedCardsResult(null);
    setPodcastScript('');
    setPodcastData(null);
    setSavedRecaps([]);
    setPodcastError(null);
    setShowPodcast(false);
    setConceptWeb('');
    setConceptWebError(null);
    setShowConceptWeb(false);
    setExplainerSlides([]);
    setShowExplainer(false);
    setShowTurnInto(false);
    setTurnIntoScope('full');
    setSelectionPopover(null);
    setSources([]);
    setSelectedSourceId(null);
    setSourcePage(1);
    setMobileSplitTab('notes');
    previousContentRef.current = { content: null, parsed: null };

    try {
      const topicData = await db.topics.get(id);
      if (isStale()) return;
      if (!topicData) { navigate('/dashboard'); return; }
      setTopic(topicData);

      const unit = await db.units.get(topicData.unit_id);
      if (isStale()) return;
      if (unit) {
        const sub = await db.subjects.get(unit.subject_id);
        if (isStale()) return;
        setSubject(sub);
        if (sub?.id) {
          const subjectSources = await getSourcesForSubject(sub.id);
          if (isStale()) return;
          setSources(subjectSources);

          const requestedPage = parseInt(requestedPageParam || '', 10);
          const chosenSource =
            subjectSources.find((s) => s.id === requestedSourceId) || subjectSources[0] || null;

          if (chosenSource) {
            setSelectedSourceId(chosenSource.id);
            let initialPage = Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;
            if (!Number.isFinite(requestedPage) && chosenSource.pages_json) {
              try {
                const parsedPages = JSON.parse(chosenSource.pages_json);
                initialPage = findBestMatchingPage(parsedPages, topicData.title);
              } catch {
                initialPage = 1;
              }
            }
            setSourcePage(initialPage);
          }
          if (requestedSourceId || Number.isFinite(requestedPage)) {
            setShowSource(true);
            setMobileSplitTab('source');
          }
        }
      }

      if (topicData.prerequisite_topic_ids && topicData.prerequisite_topic_ids.length > 0) {
        const prereqs = await db.topics.where('id').anyOf(topicData.prerequisite_topic_ids).toArray();
        if (isStale()) return;
        setPrerequisites(prereqs);
      }

      await recordTopicOpened(id);
      const [bookmark, noteList, storedRecaps] = await Promise.all([
        isTopicBookmarked(id),
        getNotesForTopic(id),
        getAudioRecapsForTopic(id),
      ]);
      if (isStale()) return;
      setBookmarked(bookmark);
      setNotes(noteList);
      if (storedRecaps.length > 0) {
        setSavedRecaps(storedRecaps);
        const matching = storedRecaps.find((r) => r.format === podcastFormatRef.current) || storedRecaps[0];
        setPodcastData(matching);
        setPodcastFormat(matching.format || 'podcast');
      }

      const existing = await getLatestTopicContent(id);
      if (isStale()) return;
      if (existing) {
        setContent(existing);
        try {
          setParsedContent(JSON.parse(existing.generated_json));
        } catch {
          setParsedContent(null);
        }
      }
    } catch (err) {
      console.error('Failed to load topic:', err);
      if (!isStale()) toast('Could not load this topic. Please try again.', 'error');
    } finally {
      if (!isStale()) setLoading(false);
    }
  }, [topicId, navigate, toast, requestedSourceId, requestedPageParam]);

  useEffect(() => { loadTopicData(topicId); }, [loadTopicData, topicId]);

  // Refresh personal notes when AI Coach saves a message directly to this topic
  useEffect(() => {
    const onNoteAdded = async (e) => {
      if (e.detail?.topicId === topicId) {
        setNotes(await getNotesForTopic(topicId));
      }
    };
    window.addEventListener('studymapper:note-added', onNoteAdded);
    return () => window.removeEventListener('studymapper:note-added', onNoteAdded);
  }, [topicId]);

  // Jump directly to a cited source page when clicking inline [Source: Page N] links in AI Coach
  useEffect(() => {
    const onJumpSource = (e) => {
      const targetPage = parseInt(e.detail?.page, 10);
      const sourceName = (e.detail?.sourceName || '').toLowerCase();
      if (sourceName && sources.length > 0) {
        const matched = sources.find((s) =>
          (s.file_name || '').toLowerCase().includes(sourceName),
        );
        if (matched) setSelectedSourceId(matched.id);
      }
      if (Number.isFinite(targetPage) && targetPage > 0) {
        setSourcePage(targetPage);
      }
      setShowSource(true);
      setMobileSplitTab('source');
    };
    window.addEventListener('studymapper:jump-source', onJumpSource);
    return () => window.removeEventListener('studymapper:jump-source', onJumpSource);
  }, [sources]);

  const handleRateDifficulty = async (rating) => {
    if (!topic) return;
    try {
      const updated = { ...topic, difficulty_rating: rating };
      await db.topics.put(updated);
      setTopic(updated);
      toast(`Difficulty rated ${rating} stars`, 'success');
    } catch (err) {
      console.error(err);
      toast('Failed to save rating', 'error');
    }
  };

  const restorePreviousContent = () => {
    const previous = previousContentRef.current;
    if (previous?.content) {
      setContent(previous.content);
      setParsedContent(previous.parsed);
    }
    setStreamParsed(null);
  };

  // Close "Turn Into..." menu on outside click or Escape
  useEffect(() => {
    if (!showTurnInto) return undefined;
    const handlePointerDown = (e) => {
      if (turnIntoRef.current && !turnIntoRef.current.contains(e.target)) {
        setShowTurnInto(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setShowTurnInto(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [showTurnInto]);

  const clearSelectionPopover = useCallback(() => {
    setSelectionPopover(null);
    setLocalExplanation({ state: 'idle', text: '', error: '' });
    const sel = window.getSelection?.();
    if (sel && !sel.isCollapsed) {
      try {
        sel.removeAllRanges();
      } catch {
        // ignore selection range cleanup errors in synthetic environments
      }
    }
  }, []);

  const explainSelectionLocally = async (snippet) => {
    setLocalExplanation({ state: 'loading', text: '', error: '' });
    try {
      await explainWithLocalModel(topic?.title || 'Topic', snippet, (token) => {
        setLocalExplanation((current) => ({ ...current, text: current.text + token }));
      });
      setLocalExplanation((current) => ({ ...current, state: 'ready' }));
    } catch (error) {
      setLocalExplanation({ state: 'error', text: '', error: error.message || 'Local explanation failed.' });
    }
  };

  // Contextual text selection popover inside .ts-page notes
  useEffect(() => {
    const inspectSelection = () => {
      if (streaming || !notesContainerRef.current) {
        setSelectionPopover(null);
        return;
      }
      const sel = window.getSelection?.();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        setSelectionPopover(null);
        return;
      }
      const text = sel.toString().trim();
      if (text.length < 6) {
        setSelectionPopover(null);
        return;
      }
      const container = notesContainerRef.current;
      if (
        !container.contains(sel.anchorNode) ||
        !container.contains(sel.focusNode)
      ) {
        return;
      }

      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      const vw = typeof window !== 'undefined' ? window.innerWidth || 1024 : 1024;
      const paneRect = document.getElementById('main-content')?.getBoundingClientRect();
      const minX = paneRect && paneRect.width > 0 ? paneRect.left + 140 : 150;
      const maxX = paneRect && paneRect.width > 0 ? paneRect.right - 140 : vw - 150;
      const centerX = rect.width > 0 ? rect.left + rect.width / 2 : (minX + maxX) / 2;
      const clampedX = minX <= maxX ? Math.max(minX, Math.min(maxX, centerX)) : centerX;
      const placement = rect.top > 82 ? 'above' : 'below';
      const y = placement === 'above' ? Math.max(12, rect.top - 10) : (rect.bottom || 120) + 10;

      setLocalExplanation({ state: 'idle', text: '', error: '' });
      setSelectionPopover({
        text: text.slice(0, 1500),
        x: clampedX,
        y,
        placement,
      });
    };

    const handleMouseDown = (e) => {
      if (popoverRef.current && popoverRef.current.contains(e.target)) return;
      if (notesContainerRef.current && !notesContainerRef.current.contains(e.target)) {
        setSelectionPopover(null);
      }
    };

    const handleScroll = () => setSelectionPopover(null);
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') clearSelectionPopover();
    };

    document.addEventListener('mouseup', inspectSelection);
    document.addEventListener('keyup', inspectSelection);
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('scroll', handleScroll, { capture: true, passive: true });
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mouseup', inspectSelection);
      document.removeEventListener('keyup', inspectSelection);
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('scroll', handleScroll, { capture: true });
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [streaming, clearSelectionPopover]);

  const handleGenerate = async (regenerate = false) => {
    if (!subject || !topic) return;
    previousContentRef.current = { content, parsed: parsedContent };
    setGenerateError(null);
    setSelectionPopover(null);
    setShowTurnInto(false);
    setStreaming(true);
    setStreamParsed(null);
    setParsedContent(null);
    setContent(null);

    let lastSuccessfulParse = null;

    try {
      const messages = getTopicNotesPrompt(topic.title, subject.title, {
        depth: noteDepth,
        level: noteLevel,
      });

      let lastStreamUpdate = 0;
      const fullText = await callOpenRouterStream(messages, (textSoFar) => {
        const now = Date.now();
        if (now - lastStreamUpdate < 150) return;
        lastStreamUpdate = now;
        const partial = parsePartialJsonObject(textSoFar);
        if (partial) {
          lastSuccessfulParse = partial;
          setStreamParsed(partial);
        }
      });

      // Final parse
      let parsed = extractJson(fullText);
      if (!hasAnyTopicSection(parsed)) {
        // Fallback: salvage partial/truncated JSON without stripping inner ```mermaid blocks
        parsed = parsePartialJsonObject(fullText);
      }

      // Absolute final fallback: use the last successful parse from the stream
      if (!hasAnyTopicSection(parsed) && hasAnyTopicSection(lastSuccessfulParse)) {
        parsed = lastSuccessfulParse;
      }

      if (hasAnyTopicSection(parsed)) {
        const jsonStr = JSON.stringify(parsed);
        const saved = await saveTopicContent(topicId, jsonStr);
        setContent(saved);
        setParsedContent(parsed);
        setStreamParsed(null);
        
        if (!regenerate) {
          await awardXP('guest', 50, 'generate_notes', topicId);
          await updateQuestProgress('guest', 'generate_notes', 1);
          await updateWeeklyChallengeProgress('guest', 'notes', 1);
          await updateStreak('guest');
          await checkAchievements('guest');
          await logEvent('guest', topicId, 'generate_notes', 0, null);
        }

        toast(regenerate ? 'Topic regenerated!' : 'Notes generated!', 'success');
      } else {
        setGenerateError('The AI response was incomplete. Try again to finish generating these notes.');
        restorePreviousContent();
      }
    } catch (err) {
      console.error(err);
      setGenerateError(formatAIError(err));
      restorePreviousContent();
    }
    setStreaming(false);
  };

  const toggleBookmark = async () => {
    if (bookmarked) {
      const bms = await getBookmarksForTopic(topicId);
      for (const bm of bms) { if (!bm.section_id) await deleteBookmark(bm.id); }
      setBookmarked(false);
      toast('Bookmark removed', 'info');
    } else {
      await addBookmark(topicId);
      setBookmarked(true);
      toast('Topic bookmarked!', 'success');
    }
  };

  const handleAddNote = async () => {
    if (!newNote.trim()) return;
    await addNote(topicId, newNote.trim());
    setNewNote('');
    setNotes(await getNotesForTopic(topicId));
    toast('Note saved', 'success');
  };

  const handleUpdateNote = async (noteId) => {
    if (!editNoteText.trim()) return;
    await updateNote(noteId, editNoteText.trim());
    setEditingNote(null);
    setNotes(await getNotesForTopic(topicId));
    toast('Note updated', 'success');
  };

  const handleDeleteNote = async (noteId) => {
    await deleteNote(noteId);
    setNotes(await getNotesForTopic(topicId));
    toast('Note deleted', 'info');
  };

  const toggleSection = (key) => {
    setCollapsedSections(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const jumpToSection = (key) => {
    setCollapsedSections(prev => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
    requestAnimationFrame(() => {
      document.getElementById(`topic-section-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  // Phase 9 Handlers
  const handleTTSPlay = () => {
    if (!parsedContent) return;
    if (isTTSPaused) {
      window.speechSynthesis.resume();
      setIsTTSPaused(false);
      setIsTTSPlaying(true);
      return;
    }
    window.speechSynthesis.cancel();
    
    // Build text to read
    let textToRead = `${parsedContent.topic_header?.topic_name || topic?.title}. `;
    SECTION_MAP.forEach(([key, title]) => {
      if (parsedContent[key]) {
        textToRead += `${title}. `;
        if (Array.isArray(parsedContent[key])) {
          textToRead += parsedContent[key].map(item => typeof item === 'string' ? item : item.term).join('. ') + '. ';
        } else {
          textToRead += `${parsedContent[key]}. `;
        }
      }
    });

    const utterance = new SpeechSynthesisUtterance(textToRead);
    utterance.onend = () => { setIsTTSPlaying(false); setIsTTSPaused(false); };
    window.speechSynthesis.speak(utterance);
    setIsTTSPlaying(true);
    setIsTTSPaused(false);
  };

  const handleTTSPause = () => {
    window.speechSynthesis.pause();
    setIsTTSPaused(true);
    setIsTTSPlaying(false);
  };

  const handleTTSStop = () => {
    window.speechSynthesis.cancel();
    setIsTTSPlaying(false);
    setIsTTSPaused(false);
  };

  const getScopePayload = (scopeKey = turnIntoScope) => {
    const fallbackContent = content?.generated_json || JSON.stringify(displayData || {});
    if (!scopeKey || scopeKey === 'full' || !displayData?.[scopeKey]) {
      return {
        scopeTitle: topic?.title || 'Topic',
        scopeContent: fallbackContent,
      };
    }
    const sectionTitle = SECTION_MAP.find(([k]) => k === scopeKey)?.[1] || scopeKey;
    const rawSection = displayData[scopeKey];
    const serialized = typeof rawSection === 'string' ? rawSection : JSON.stringify(rawSection);
    return {
      scopeTitle: `${topic?.title || 'Topic'} — ${sectionTitle}`,
      scopeContent: serialized,
    };
  };

  const handleGenerateFlashcards = async (overrideTitle, overrideContent) => {
    const useOverride = typeof overrideTitle === 'string' && typeof overrideContent === 'string';
    const payload = useOverride
      ? { scopeTitle: overrideTitle, scopeContent: overrideContent }
      : getScopePayload();
    if (!payload.scopeContent) return;

    setShowTurnInto(false);
    setIsGeneratingFlashcards(true);
    try {
      const messages = generateFlashcardsPrompt(payload.scopeTitle, payload.scopeContent);
      const responseText = await callOpenRouter(messages);
      const parsed = extractJson(responseText);
      const cardsArray = Array.isArray(parsed) ? parsed : [];
      if (cardsArray.length === 0) {
        throw new Error('No flashcards returned');
      }

      let deck = await getFlashcardDeckForTopic(topicId);
      if (!deck) {
        deck = await createFlashcardDeck(topicId, `${topic?.title || 'Topic'} Flashcards`);
      }

      const today = new Date().toISOString().split('T')[0];
      const cardsWithSRS = cardsArray.map((card) => ({
        ...card,
        interval: 0,
        repetitions: 0,
        easiness_factor: 2.5,
        next_review_date: today,
      }));
      await saveFlashcards(deck.id, cardsWithSRS);
      toast(`Added ${cardsArray.length} flashcards to deck!`, 'success');
    } catch (err) {
      console.error(err);
      toast('Could not generate flashcards right now. Please try again.', 'error');
    } finally {
      setIsGeneratingFlashcards(false);
    }
  };

  const handleAudioFormatChange = (nextFormat) => {
    setPodcastFormat(nextFormat);
    const existing = savedRecaps.find((r) => r.format === nextFormat);
    if (existing) {
      setPodcastData(existing);
    } else if (parsedContent || streamParsed) {
      const offline = buildOfflineAudioRecap(topic?.title, parsedContent || streamParsed, nextFormat);
      setPodcastData({ topic_id: topicId, format: nextFormat, ...offline });
    }
  };

  const handleGeneratePodcast = async (overrideTitle, overrideContent, overrideFormat) => {
    const chosenFormat = typeof overrideFormat === 'string' ? overrideFormat : podcastFormat;
    const useOverride = typeof overrideTitle === 'string' && typeof overrideContent === 'string';
    const payload = useOverride
      ? { scopeTitle: overrideTitle, scopeContent: overrideContent }
      : getScopePayload();
    if (!payload.scopeContent) return;

    setShowTurnInto(false);
    setShowPodcast(true);
    setIsGeneratingPodcast(true);
    setPodcastError(null);
    setPodcastScript('');
    requestAnimationFrame(() => {
      podcastPanelRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    });

    try {
      const prompt = generatePodcastScriptPrompt(payload.scopeTitle, payload.scopeContent, chosenFormat);
      let lastUpdate = 0;
      const fullText = await callOpenRouterStream(prompt, (textSoFar) => {
        const now = Date.now();
        if (now - lastUpdate < 200) return;
        lastUpdate = now;
        setPodcastScript(textSoFar);
      });

      let parsed = parseAudioRecapPayload(fullText, payload.scopeTitle);
      if (!parsed.segments.length && (parsedContent || streamParsed)) {
        parsed = buildOfflineAudioRecap(payload.scopeTitle, parsedContent || streamParsed, chosenFormat);
      }

      if (parsed.segments.length > 0) {
        const persisted = await saveAudioRecap(
          topicId,
          chosenFormat,
          parsed.title,
          parsed.chapters,
          parsed.segments
        );
        const finalRecap = persisted || { topic_id: topicId, format: chosenFormat, ...parsed };
        setPodcastData(finalRecap);
        setSavedRecaps((prev) => [
          finalRecap,
          ...prev.filter((r) => r.format !== chosenFormat),
        ]);
      } else if (fullText) {
        setPodcastScript(fullText);
      }
    } catch (err) {
      console.error(err);
      if (parsedContent || streamParsed) {
        const offline = buildOfflineAudioRecap(payload.scopeTitle, parsedContent || streamParsed, chosenFormat);
        const persisted = await saveAudioRecap(
          topicId,
          chosenFormat,
          offline.title,
          offline.chapters,
          offline.segments
        );
        const finalRecap = persisted || { topic_id: topicId, format: chosenFormat, ...offline };
        setPodcastData(finalRecap);
        setSavedRecaps((prev) => [
          finalRecap,
          ...prev.filter((r) => r.format !== chosenFormat),
        ]);
      } else {
        setPodcastError(`${formatAIError(err)} Your notes are safe — try the script again.`);
      }
    }
    setIsGeneratingPodcast(false);
  };

  const handlePresetChange = (preset) => {
    setQuizPresetId(preset.id);
    if (Array.isArray(preset.defaultTypes) && preset.defaultTypes.length > 0) {
      setQuizTypes(preset.defaultTypes);
    }
  };

  const handleToggleQuizType = (typeId) => {
    setQuizTypes((prev) => {
      if (prev.includes(typeId)) {
        return prev.length > 1 ? prev.filter((id) => id !== typeId) : prev;
      }
      return [...prev, typeId];
    });
  };

  const handleGenerateQuickQuiz = async (overrideTitle, overrideContent) => {
    const useOverride = typeof overrideTitle === 'string' && typeof overrideContent === 'string';
    const payload = useOverride
      ? { scopeTitle: overrideTitle, scopeContent: overrideContent }
      : getScopePayload();
    if (!payload.scopeContent) return;

    const preset = getExamPreset(quizPresetId);
    setShowTurnInto(false);
    setShowQuizResult(false);
    setQuizGraded(null);
    setConvertedCardsResult(null);
    setQuizAnswers({});
    setQuickQuiz(null);
    setQuizError(null);
    setIsGeneratingQuiz(true);
    try {
      const prompt = generateQuickQuizPrompt(payload.scopeTitle, payload.scopeContent, {
        count: quizCount,
        types: quizTypes,
        presetLabel: preset.label,
        presetRubric: preset.rubricNote,
        difficulty: preset.difficulty,
      });
      let jsonString = '';
      await callOpenRouterStream(prompt, (t) => { jsonString = t; });
      const parsed = extractJson(jsonString);
      if (Array.isArray(parsed) && parsed.length > 0) {
        setQuickQuiz(parsed.map((q, idx) => normalizeQuizQuestion(q, idx)));
        requestAnimationFrame(() => {
          quizPanelRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
        });
      } else {
        setQuizError('The AI response was incomplete. Try again to build the quiz.');
      }
    } catch (err) {
      console.error(err);
      setQuizError(formatAIError(err));
    }
    setIsGeneratingQuiz(false);
  };

  const handleQuizSelect = (qIndex, option) => {
    setQuizAnswers(prev => ({ ...prev, [qIndex]: option }));
  };

  const handleQuizSubmit = async () => {
    if (!quickQuiz) return;
    setIsGradingQuiz(true);
    try {
      const graded = await gradeQuizSession(quickQuiz, quizAnswers, {
        presetId: quizPresetId,
        useAi: true,
      });
      setQuizGraded(graded);
      setShowQuizResult(true);
      try {
        await recordQuizPerformance('guest', topicId, graded.accuracyPct);
      } catch {
        // Non-blocking analytics persistence
      }
    } finally {
      setIsGradingQuiz(false);
    }
  };

  const handleConvertMissed = async () => {
    if (!quizGraded?.missedItems?.length) return;
    setIsConvertingCards(true);
    try {
      const res = await convertMissedQuestionsToFlashcards({
        topicId,
        topicTitle: topic?.title || 'Topic Quiz',
        missedItems: quizGraded.missedItems,
      });
      setConvertedCardsResult(res);
      toast(
        res.createdCount > 0
          ? `Added ${res.createdCount} missed question flashcards to your deck!`
          : 'All missed questions are already in your flashcard deck.',
        'success'
      );
    } catch (err) {
      console.error(err);
      toast('Failed to create flashcards from missed questions.', 'error');
    } finally {
      setIsConvertingCards(false);
    }
  };

  const handleGenerateExplainer = async (overrideTitle, overrideContent) => {
    const useOverride = typeof overrideTitle === 'string' && typeof overrideContent === 'string';
    const payload = useOverride
      ? { scopeTitle: overrideTitle, scopeContent: overrideContent }
      : getScopePayload();
    if (!payload.scopeContent) return;

    setShowTurnInto(false);
    setShowExplainer(true);
    setIsGeneratingExplainer(true);
    requestAnimationFrame(() => {
      explainerPanelRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    });

    try {
      const res = await generateExplainerDeck({
        topicTitle: payload.scopeTitle,
        contentString: payload.scopeContent,
        parsedData: !useOverride ? parsedContent || streamParsed : null,
        useAi: true,
      });
      setExplainerSlides(res.slides || []);
    } finally {
      setIsGeneratingExplainer(false);
    }
  };

  const handleGenerateConceptWeb = async (overrideTitle, overrideContent) => {
    const useOverride = typeof overrideTitle === 'string' && typeof overrideContent === 'string';
    const payload = useOverride
      ? { scopeTitle: overrideTitle, scopeContent: overrideContent }
      : getScopePayload();
    if (!payload.scopeContent) return;

    setShowTurnInto(false);
    setShowConceptWeb(true);
    setIsGeneratingConceptWeb(true);
    setConceptWebError(null);
    setConceptWeb('');
    requestAnimationFrame(() => {
      conceptWebPanelRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    });
    try {
      const prompt = generateConceptWebPrompt(payload.scopeTitle, payload.scopeContent);
      let mmText = '';
      await callOpenRouterStream(prompt, (t) => {
        mmText = t;
        const cleaned = t.replace(/```mermaid\n?/g, '').replace(/```/g, '');
        setConceptWeb(cleaned);
      });
      if (!mmText.trim()) {
        setConceptWebError('The AI response was empty. Try again to map this topic.');
      }
    } catch (err) {
      console.error(err);
      setConceptWebError(formatAIError(err));
    }
    setIsGeneratingConceptWeb(false);
  };

  const handleCopyContent = () => {
    if (!parsedContent && !streamParsed) return;
    const data = parsedContent || streamParsed;
    let fullText = `# ${data.topic_header?.topic_name || topic?.title}\n\n`;
    
    SECTION_MAP.forEach(([key, title]) => {
      if (data[key]) {
        fullText += `## ${title}\n`;
        if (Array.isArray(data[key])) {
          if (data[key].length > 0 && typeof data[key][0] === 'string') {
            data[key].forEach(item => fullText += `- ${item}\n`);
          } else if (data[key].length > 0 && typeof data[key][0] === 'object') {
            data[key].forEach(item => {
              if (item.term) fullText += `- **${item.term}**: ${item.definition}\n`;
            });
          }
        } else {
          fullText += `${data[key]}\n`;
        }
        fullText += '\n';
      }
    });

    navigator.clipboard.writeText(fullText)
      .then(() => toast('Content copied to clipboard!', 'success'))
      .catch(() => toast('Failed to copy content.', 'error'));
  };



  // Normalize markdown strings: fix literal \n, escaped pipes, table formatting
  const normalizeMarkdown = (text) => {
    if (typeof text !== 'string') return text;
    let result = text
      .replace(/\\n/g, '\n')       // literal \n → real newline
      .replace(/\\t/g, '\t')       // literal \t → real tab
      .replace(/\\\|/g, '|')       // escaped pipes → real pipes
      .replace(/\r\n/g, '\n');     // normalize line endings

    // Fix markdown tables: ensure table rows have no leading whitespace
    // and separator rows use proper dashes
    const lines = result.split('\n');
    const fixedLines = lines.map(line => {
      const trimmed = line.trim();
      // If line looks like a table row (starts and/or contains pipes)
      if (trimmed.startsWith('|') || (trimmed.includes('|') && trimmed.match(/^\|.*\|$/))) {
        return trimmed; // Remove leading/trailing whitespace
      }
      // Fix separator lines like |---|---|
      if (trimmed.match(/^\|[\s\-:]+(\|[\s\-:]+)+\|?$/)) {
        return trimmed;
      }
      return line;
    });
    result = fixedLines.join('\n');

    // Ensure a blank line before table starts (required by markdown parsers)
    result = result.replace(/([^\n])\n(\|[^\n]+\|\n\|[-:\s|]+\|)/g, '$1\n\n$2');

    return result;
  };

  // Render a section card (same for streaming and final)
  const renderSection = (key, title, data, index) => {
    if (!data) return null;
    const isCollapsed = collapsedSections.has(key);
    const tone = SECTION_TONES[key] || '';

    return (
      <section
        id={`topic-section-${key}`}
        data-section-key={key}
        className={`content-section ${tone}`}
        key={key}
      >
        <button
          type="button"
          className="section-header"
          onClick={() => toggleSection(key)}
          aria-expanded={!isCollapsed}
          aria-controls={`topic-section-body-${key}`}
        >
          <span className="section-index" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
          <h3 className="section-title">{title}</h3>
          <span className={`section-toggle ${isCollapsed ? '' : 'is-open'}`} aria-hidden="true">
            <ChevronDown size={16} />
          </span>
        </button>
        {!isCollapsed && (
          <div className="section-body" id={`topic-section-body-${key}`}>
            {typeof data === 'string' && (
              <MarkdownRenderer>
                {normalizeMarkdown(data)}
              </MarkdownRenderer>
            )}
            {Array.isArray(data) && data.length > 0 && (
              typeof data[0] === 'string' ? (
                <ul>{data.map((item, i) => <li key={i}><MarkdownRenderer components={INLINE_COMPONENTS}>{normalizeMarkdown(item)}</MarkdownRenderer></li>)}</ul>
              ) : (
                <div className="qa-list">
                  {data.map((item, i) => (
                    <div key={i} className="qa-item">
                      {item.term && <><strong>{item.term}:</strong> <MarkdownRenderer components={INLINE_COMPONENTS}>{normalizeMarkdown(item.definition)}</MarkdownRenderer></>}
                      {item.q && (
                        <>
                          <div className="qa-q"><strong>Q:</strong> <MarkdownRenderer components={INLINE_COMPONENTS}>{normalizeMarkdown(item.q)}</MarkdownRenderer></div>
                          <div className="qa-a"><strong>A:</strong> <MarkdownRenderer components={INLINE_COMPONENTS}>{normalizeMarkdown(item.a)}</MarkdownRenderer></div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )
            )}
          </div>
        )}
      </section>
    );
  };

  if (loading) {
    return (
      <div className="topic-study ts-page is-plain">
        <div className="ts-hero ts-skeleton-hero">
          <div className="skeleton skeleton-title"></div>
          <div className="skeleton skeleton-text"></div>
          <div className="skeleton skeleton-text short"></div>
        </div>
        <div className="ts-skeleton-body">
          <div className="skeleton skeleton-title" style={{ width: '40%' }}></div>
          <div className="skeleton skeleton-text"></div>
          <div className="skeleton skeleton-text"></div>
        </div>
      </div>
    );
  }

  // No content, not streaming
  if (!content && !streaming) {
    return (
      <div className="topic-study ts-page is-plain">
        <div className="ts-empty">
          <button type="button" className="ts-back ts-empty-back" onClick={() => navigate(-1)}>
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back</span>
          </button>
          <span className="ts-empty-icon" aria-hidden="true"><BookOpen size={20} /></span>
          {subject?.title && <span className="ts-eyebrow">{subject.title}</span>}
          <h1 className="ts-empty-title">{topic?.title}</h1>
          <p>No notes yet. Choose your preferred depth and audience level, then generate structured AI study notes.</p>

          <div className="ts-tuning-panel" aria-label="Note generation depth and level">
            <div className="ts-tuning-group">
              <span className="ts-tuning-label">Depth</span>
              <div className="ts-tuning-pills" role="group" aria-label="Note depth">
                {DEPTH_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={noteDepth === opt.id}
                    className={`ts-tuning-pill ${noteDepth === opt.id ? 'is-active' : ''}`}
                    onClick={() => updateNoteDepth(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="ts-tuning-group">
              <span className="ts-tuning-label">Level</span>
              <div className="ts-tuning-pills" role="group" aria-label="Audience level">
                {LEVEL_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={noteLevel === opt.id}
                    className={`ts-tuning-pill ${noteLevel === opt.id ? 'is-active' : ''}`}
                    onClick={() => updateNoteLevel(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {generateError && (
            <GenerationError
              title="Couldn't generate notes"
              message={generateError}
              onRetry={() => handleGenerate(false)}
              retrying={streaming}
              style={{ maxWidth: '520px', width: '100%' }}
            />
          )}
          <div className="ts-empty-actions">
            <button className="btn btn-primary btn-lg" onClick={() => handleGenerate(false)}>Generate notes</button>
            <button className="btn btn-secondary btn-lg" onClick={() => navigate(`/topic/${topicId}/flashcards`)}><Layers size={18} /> Flashcards</button>
            {subject?.id && (
              <button
                type="button"
                className="btn btn-secondary btn-lg"
                onClick={() => {
                  setShowSource((v) => !v);
                  setMobileSplitTab('source');
                }}
              >
                <FileText size={18} /> {showSource ? 'Hide Source' : `Source (${sources.length})`}
              </button>
            )}
          </div>
        </div>

        {showSource && subject?.id && (
          <div className="ts-empty-source-wrap">
            <SourceViewer
              subjectId={subject.id}
              sources={sources}
              selectedSourceId={selectedSourceId}
              onSelectSource={setSelectedSourceId}
              activePage={sourcePage}
              onPageChange={setSourcePage}
              topicTitle={topic?.title || ''}
              onSourceUploaded={(saved) => setSources((prev) => [saved, ...prev])}
              onClose={() => setShowSource(false)}
            />
          </div>
        )}
      </div>
    );
  }

  const handleToggleSource = () => {
    setShowSource((prev) => {
      const next = !prev;
      if (next && !isDesktop) setMobileSplitTab('source');
      return next;
    });
  };

  const sourceViewerElement = subject?.id ? (
    <SourceViewer
      subjectId={subject.id}
      sources={sources}
      selectedSourceId={selectedSourceId}
      onSelectSource={setSelectedSourceId}
      activePage={sourcePage}
      onPageChange={setSourcePage}
      topicTitle={topic?.title || ''}
      onSourceUploaded={(saved) => setSources((prev) => [saved, ...prev])}
      onClose={() => setShowSource(false)}
    />
  ) : null;

  const notesMainContent = (
    <div className="ts-main">
        <header className="ts-hero">
          <div className="ts-hero-top">
            <div className="ts-crumbs">
              <button type="button" className="ts-back" onClick={() => navigate(-1)}>
                <ArrowLeft size={15} aria-hidden="true" />
                <span>Back</span>
              </button>
              {subject?.title && (
                <span className="ts-crumb-path">
                  <span className="ts-crumb-sep" aria-hidden="true">/</span>
                  <span className="ts-crumb-name">{subject.title}</span>
                </span>
              )}
            </div>

            <button
              type="button"
              className={`ts-icon-btn ${bookmarked ? 'is-on' : ''}`}
              onClick={toggleBookmark}
              title={bookmarked ? 'Remove bookmark' : 'Bookmark topic'}
              aria-pressed={bookmarked}
              aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark topic'}
            >
              {bookmarked ? <BookmarkCheck size={17} fill="currentColor" /> : <Bookmark size={17} />}
            </button>
          </div>

          <div className="ts-hero-copy">
            {subject?.title && <span className="ts-eyebrow">{subject.title}</span>}
            <h1 className="ts-title">{displayData?.topic_title || topic?.title}</h1>

            <div className="ts-meta">
              <span className="ts-meta-item">
                <BookOpen size={14} aria-hidden="true" />
                {visibleSections.length} {visibleSections.length === 1 ? 'section' : 'sections'}
              </span>
              <span className="ts-meta-item">
                <Clock size={14} aria-hidden="true" />
                {readMinutes} min read
              </span>
              <span className="ts-meta-sep" aria-hidden="true" />
              <span className="ts-difficulty">
                <span className="ts-difficulty-label">Difficulty</span>
                <span className="ts-stars">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      className="star-btn"
                      onClick={() => handleRateDifficulty(star)}
                      aria-label={`Rate difficulty ${star} of 5`}
                    >
                      <Star
                        size={14}
                        fill={(topic?.difficulty_rating || 0) >= star ? '#f59e0b' : 'transparent'}
                        color={(topic?.difficulty_rating || 0) >= star ? '#f59e0b' : 'var(--text-muted)'}
                      />
                    </button>
                  ))}
                </span>
              </span>
            </div>
          </div>

          {prerequisites.length > 0 && (
            <div className="ts-prereqs">
              <span className="ts-prereq-label">Prerequisites</span>
              <div className="ts-prereq-list">
                {prerequisites.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    className="prereq-tag"
                    onClick={() => navigate(`/topic/${pr.id}`)}
                    title={`Go to ${pr.title}`}
                  >
                    <span>{pr.title}</span>
                    <ChevronRight size={12} aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="ts-toolbar">
            <div className="ts-toolbar-main">
              {!streaming && (
                <>
                  <button
                    type="button"
                    className={`ts-tool ${showNotes ? 'is-on' : ''}`}
                    onClick={() => setShowNotes(!showNotes)}
                  >
                    <StickyNote size={14} aria-hidden="true" />
                    <span>Notes</span>
                    <span className="ts-tool-count">{notes.length}</span>
                  </button>

                  <button
                    type="button"
                    className="ts-tool"
                    onClick={() => navigate(`/topic/${topicId}/flashcards`)}
                  >
                    <Layers size={14} aria-hidden="true" />
                    <span>Flashcards</span>
                  </button>

                  {isTTSPlaying ? (
                    <button type="button" className="ts-tool is-on" onClick={handleTTSPause}>
                      <Pause size={14} aria-hidden="true" />
                      <span>Pause</span>
                    </button>
                  ) : isTTSPaused ? (
                    <button type="button" className="ts-tool is-on" onClick={handleTTSPlay}>
                      <Play size={14} aria-hidden="true" />
                      <span>Resume</span>
                    </button>
                  ) : (
                    <button type="button" className="ts-tool" onClick={handleTTSPlay}>
                      <Volume2 size={14} aria-hidden="true" />
                      <span>Listen</span>
                    </button>
                  )}

                  {(isTTSPlaying || isTTSPaused) && (
                    <button
                      type="button"
                      className="ts-tool is-icon"
                      onClick={handleTTSStop}
                      title="Stop audio playback"
                      aria-label="Stop audio playback"
                    >
                      <Square size={12} fill="currentColor" />
                    </button>
                  )}

                  <button
                    type="button"
                    className="ts-tool is-icon"
                    onClick={handleCopyContent}
                    title="Copy notes to clipboard"
                    aria-label="Copy notes"
                  >
                    <Copy size={15} aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    className={`ts-tool ${showSource ? 'is-on' : ''}`}
                    onClick={handleToggleSource}
                    aria-pressed={showSource}
                  >
                    <PanelLeft size={14} aria-hidden="true" />
                    <span>{showSource ? 'Hide Source' : 'Show Source'}</span>
                    {sources.length > 0 && <span className="ts-tool-count">{sources.length}</span>}
                  </button>

                  {displayData && (
                    <div className="ts-turninto-wrap" ref={turnIntoRef}>
                      <button
                        type="button"
                        className={`ts-tool ts-turninto-trigger ${showTurnInto ? 'is-on' : ''}`}
                        aria-haspopup="menu"
                        aria-expanded={showTurnInto}
                        onClick={() => setShowTurnInto((v) => !v)}
                        disabled={isGeneratingFlashcards}
                      >
                        {isGeneratingFlashcards ? (
                          <Loader size={14} className="spin-icon" aria-hidden="true" />
                        ) : (
                          <Wand2 size={14} aria-hidden="true" />
                        )}
                        <span>Turn Into…</span>
                        <ChevronDown size={13} aria-hidden="true" />
                      </button>

                      {showTurnInto && (
                        <div className="ts-turninto-menu" role="menu" aria-label="Turn notes into study material">
                          <div className="ts-turninto-scope">
                            <label htmlFor="ts-turninto-scope-select">Source scope</label>
                            <select
                              id="ts-turninto-scope-select"
                              className="ts-turninto-select"
                              value={turnIntoScope}
                              onChange={(e) => setTurnIntoScope(e.target.value)}
                            >
                              <option value="full">Full Topic ({topic?.title})</option>
                              {visibleSections.map(([key, title]) => (
                                <option key={key} value={key}>
                                  Section: {title}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="ts-turninto-items">
                            <button
                              type="button"
                              role="menuitem"
                              className="ts-turninto-item"
                              onClick={() => handleGenerateFlashcards()}
                              disabled={isGeneratingFlashcards}
                            >
                              <Layers size={15} aria-hidden="true" />
                              <span>
                                <strong>Flashcards</strong>
                                <small>Generate SRS cards into deck</small>
                              </span>
                            </button>

                            <button
                              type="button"
                              role="menuitem"
                              className="ts-turninto-item"
                              onClick={() => handleGenerateQuickQuiz()}
                              disabled={isGeneratingQuiz}
                            >
                              <CheckSquare size={15} aria-hidden="true" />
                              <span>
                                <strong>Quick Quiz</strong>
                                <small>MCQ check with explanations</small>
                              </span>
                            </button>

                            <button
                              type="button"
                              role="menuitem"
                              className="ts-turninto-item"
                              onClick={() => handleGeneratePodcast()}
                              disabled={isGeneratingPodcast}
                            >
                              <Mic size={15} aria-hidden="true" />
                              <span>
                                <strong>Audio Recap</strong>
                                <small>Two-host conversational script</small>
                              </span>
                            </button>

                            <button
                              type="button"
                              role="menuitem"
                              className="ts-turninto-item"
                              onClick={() => handleGenerateConceptWeb()}
                              disabled={isGeneratingConceptWeb}
                            >
                              <GitBranch size={15} aria-hidden="true" />
                              <span>
                                <strong>Concept Web</strong>
                                <small>Visual mindmap diagram</small>
                              </span>
                            </button>

                            <button
                              type="button"
                              role="menuitem"
                              className="ts-turninto-item"
                              onClick={() => handleGenerateExplainer()}
                              disabled={isGeneratingExplainer}
                            >
                              <Eye size={15} aria-hidden="true" />
                              <span>
                                <strong>Explain Visually</strong>
                                <small>Narrated diagram slides</small>
                              </span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            <button
              type="button"
              className="ts-tool is-regenerate"
              onClick={() => handleGenerate(true)}
              disabled={streaming}
            >
              {streaming ? <Loader size={14} className="spin-icon" /> : <RefreshCw size={14} aria-hidden="true" />}
              <span>{streaming ? 'Generating…' : 'Regenerate'}</span>
            </button>
          </div>

          {/* Depth & Audience Level Pills */}
          <div className="ts-tuning-bar" aria-label="Notes depth and audience level">
            <div className="ts-tuning-group is-inline">
              <span className="ts-tuning-label">Depth</span>
              <div className="ts-tuning-pills" role="group" aria-label="Note depth">
                {DEPTH_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={noteDepth === opt.id}
                    className={`ts-tuning-pill ${noteDepth === opt.id ? 'is-active' : ''}`}
                    onClick={() => updateNoteDepth(opt.id)}
                    title={opt.hint}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="ts-tuning-group is-inline">
              <span className="ts-tuning-label">Level</span>
              <div className="ts-tuning-pills" role="group" aria-label="Audience level">
                {LEVEL_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={noteLevel === opt.id}
                    className={`ts-tuning-pill ${noteLevel === opt.id ? 'is-active' : ''}`}
                    onClick={() => updateNoteLevel(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </header>

        {streaming && (
          <div className="stream-indicator-bar">
            <GeneratingState inline label="Generating notes" hint="Sections appear as they're ready." />
          </div>
        )}

        {generateError && !streaming && (
          <GenerationError
            title="Couldn't regenerate notes"
            message={generateError}
            onRetry={() => handleGenerate(true)}
            className="topic-generate-error"
          />
        )}

        {/* Notes panel */}
        {showNotes && !streaming && (
          <div className="ts-panel notes-panel">
            <div className="ts-panel-head">
              <h3><StickyNote size={16} aria-hidden="true" /> Personal notes</h3>
              <span className="ts-pill">{notes.length}</span>
            </div>
            <div className="note-input-row">
              <textarea className="textarea" placeholder="Write a personal note…" value={newNote} onChange={(e) => setNewNote(e.target.value)} rows={2} />
              <button type="button" className="btn btn-primary btn-sm" onClick={handleAddNote}><Plus size={14} /> Add</button>
            </div>
            {notes.length === 0 && (
              <p className="ts-panel-hint">Notes you add here stay with this topic while you revise.</p>
            )}
            {notes.map(note => (
              <div key={note.id} className="note-item">
                {editingNote === note.id ? (
                  <div className="note-edit-row">
                    <textarea className="textarea" value={editNoteText} onChange={(e) => setEditNoteText(e.target.value)} rows={2} />
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => handleUpdateNote(note.id)}><Save size={14} /></button>
                  </div>
                ) : (
                  <>
                    <p>{note.content}</p>
                    <div className="note-actions">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setEditingNote(note.id); setEditNoteText(note.content); }}>Edit</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleDeleteNote(note.id)}><Trash2 size={12} /></button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Content sections — same layout for streaming and final */}
        <div className="content-sections" id="topic-content-export" ref={notesContainerRef}>
          {displayData && visibleSections.map(([key, title], index) =>
            renderSection(key, title, displayData[key], index)
          )}
        </div>

        {/* Contextual Selection Popover */}
        {selectionPopover && (
          <div
            ref={popoverRef}
            className={`ts-selection-popover is-${selectionPopover.placement}`}
            role="toolbar"
            aria-label="Actions for selected text"
            style={{ left: `${selectionPopover.x}px`, top: `${selectionPopover.y}px` }}
          >
            <button
              type="button"
              className="ts-sel-btn"
              onClick={() => {
                const snippet = selectionPopover.text;
                clearSelectionPopover();
                openAICoach(`Regarding "${topic?.title}":\n\n"${snippet}"\n\nPlease explain this in detail.`);
              }}
            >
              <MessageSquare size={13} aria-hidden="true" />
              <span>Ask AI Coach</span>
            </button>

            <button
              type="button"
              className="ts-sel-btn"
              onClick={() => {
                const snippet = selectionPopover.text;
                clearSelectionPopover();
                openAICoach(`Explain this excerpt from "${topic?.title}" simply (ELI5) with an easy analogy:\n\n"${snippet}"`);
              }}
            >
              <Lightbulb size={13} aria-hidden="true" />
              <span>Explain Simpler (ELI5)</span>
            </button>

            <button
              type="button"
              className="ts-sel-btn"
              onClick={() => explainSelectionLocally(selectionPopover.text)}
              disabled={localExplanation.state === 'loading'}
              title="Runs in this browser; the selected text is not sent to the cloud"
            >
              {localExplanation.state === 'loading' ? <Loader size={13} className="spin-icon" aria-hidden="true" /> : <Cpu size={13} aria-hidden="true" />}
              <span>{localExplanation.state === 'loading' ? (localModelStatus.state === 'loading' ? `Loading model ${localModelStatus.progress}%` : 'Explaining locally…') : 'Explain on this device'}</span>
            </button>

            <button
              type="button"
              className="ts-sel-btn"
              onClick={() => {
                const snippet = selectionPopover.text;
                clearSelectionPopover();
                handleGenerateFlashcards(`${topic?.title || 'Topic'} (Selection)`, snippet);
              }}
              disabled={isGeneratingFlashcards}
            >
              <Layers size={13} aria-hidden="true" />
              <span>Turn Into Flashcards</span>
            </button>

            <button
              type="button"
              className="ts-sel-btn"
              onClick={() => {
                const snippet = selectionPopover.text;
                clearSelectionPopover();
                handleGenerateQuickQuiz(`${topic?.title || 'Topic'} (Selection)`, snippet);
              }}
              disabled={isGeneratingQuiz}
            >
              <CheckSquare size={13} aria-hidden="true" />
              <span>Quiz Me on Selection</span>
            </button>

            <button
              type="button"
              className="ts-sel-btn"
              onClick={() => {
                const snippet = selectionPopover.text;
                clearSelectionPopover();
                handleGenerateExplainer(`${topic?.title || 'Topic'} (Visual)`, snippet);
              }}
              disabled={isGeneratingExplainer}
            >
              <Eye size={13} aria-hidden="true" />
              <span>Explain Visually</span>
            </button>
            {localExplanation.state !== 'idle' && (
              <div className="ts-local-explanation" aria-live="polite">
                <strong>On-device explanation</strong>
                {localExplanation.state === 'error' ? (
                  <p>{localExplanation.error}</p>
                ) : localExplanation.state === 'loading' && !localExplanation.text ? (
                  <p>{localModelStatus.message || 'Loading the model…'}</p>
                ) : (
                  <p>{localExplanation.text || 'Preparing explanation…'}</p>
                )}
              </div>
            )}
          </div>
        )}

        {!streaming && displayData && (
          <section className="ts-next">
            <div className="ts-next-head">
              <span className="ts-eyebrow">Keep going</span>
              <h2 className="ts-next-title">Turn these notes into practice</h2>
            </div>
            <div className="ts-next-grid">
              <button type="button" className="ts-next-card is-primary" onClick={() => handleGenerateQuickQuiz(topic?.title, content?.generated_json || JSON.stringify(displayData || {}))} disabled={isGeneratingQuiz}>
                <span className="ts-next-icon" aria-hidden="true">
                  {isGeneratingQuiz ? <Loader size={18} className="spin-icon" /> : <CheckSquare size={18} />}
                </span>
                <span className="ts-next-body">
                  <strong>Quick quiz</strong>
                  <span>Five questions on what you just read.</span>
                </span>
                <ChevronRight size={16} className="ts-next-arrow" aria-hidden="true" />
              </button>

              <button type="button" className="ts-next-card" onClick={() => handleGenerateConceptWeb(topic?.title, content?.generated_json || JSON.stringify(displayData || {}))} disabled={isGeneratingConceptWeb}>
                <span className="ts-next-icon" aria-hidden="true">
                  {isGeneratingConceptWeb ? <Loader size={18} className="spin-icon" /> : <GitBranch size={18} />}
                </span>
                <span className="ts-next-body">
                  <strong>Concept web</strong>
                  <span>See how the key ideas connect.</span>
                </span>
                <ChevronRight size={16} className="ts-next-arrow" aria-hidden="true" />
              </button>

              <button type="button" className="ts-next-card" onClick={() => handleGeneratePodcast(topic?.title, content?.generated_json || JSON.stringify(displayData || {}))} disabled={isGeneratingPodcast}>
                <span className="ts-next-icon" aria-hidden="true">
                  {isGeneratingPodcast ? <Loader size={18} className="spin-icon" /> : <Mic size={18} />}
                </span>
                <span className="ts-next-body">
                  <strong>Podcast script</strong>
                  <span>Hear this topic as a conversation.</span>
                </span>
                <ChevronRight size={16} className="ts-next-arrow" aria-hidden="true" />
              </button>

              <button type="button" className="ts-next-card" onClick={() => handleGenerateExplainer(topic?.title, content?.generated_json || JSON.stringify(displayData || {}))} disabled={isGeneratingExplainer}>
                <span className="ts-next-icon" aria-hidden="true">
                  {isGeneratingExplainer ? <Loader size={18} className="spin-icon" /> : <Eye size={18} />}
                </span>
                <span className="ts-next-body">
                  <strong>Explain Visually</strong>
                  <span>Narrated diagram slide walkthrough.</span>
                </span>
                <ChevronRight size={16} className="ts-next-arrow" aria-hidden="true" />
              </button>
            </div>
          </section>
        )}

        {quizError && !isGeneratingQuiz && (
          <GenerationError
            compact
            title="Couldn't build the quiz"
            message={quizError}
            onRetry={handleGenerateQuickQuiz}
            className="topic-generate-error"
          />
        )}

        {/* Chaptered Audio Recap Panel */}
        {showPodcast && (
          <div className="ts-panel podcast-panel" ref={podcastPanelRef}>
            <div className="ts-panel-head">
              <h2>Audio recap</h2>
              <button type="button" className="ts-icon-btn is-small" onClick={() => setShowPodcast(false)} aria-label="Close audio recap">
                <X size={16} />
              </button>
            </div>
            {isGeneratingPodcast && !podcastData && (
              <GeneratingState label="Composing your audio recap" hint="Structuring chapters and two-host dialogue." />
            )}
            {podcastError && !isGeneratingPodcast && !podcastData && (
              <GenerationError
                compact
                title="Couldn't build the audio recap"
                message={podcastError}
                onRetry={() => handleGeneratePodcast()}
                retrying={isGeneratingPodcast}
              />
            )}
            {(podcastData || !isGeneratingPodcast) && (
              <AudioRecapPlayer
                topicId={topicId}
                topicTitle={topic?.title || 'Audio Recap'}
                format={podcastFormat}
                onFormatChange={handleAudioFormatChange}
                localRecap={podcastData}
                isGenerating={isGeneratingPodcast}
                onRegenerate={(fmt) => handleGeneratePodcast(undefined, undefined, fmt)}
              />
            )}
            {isGeneratingPodcast && podcastScript && !podcastData && (
              <div className="markdown-body">
                <MarkdownRenderer>{podcastScript}</MarkdownRenderer>
              </div>
            )}
          </div>
        )}

        {/* Concept Web Panel */}
        {showConceptWeb && (
          <div className="ts-panel concept-web-panel" ref={conceptWebPanelRef}>
            <div className="ts-panel-head">
              <h2>Concept web</h2>
              <button type="button" className="ts-icon-btn is-small" onClick={() => setShowConceptWeb(false)} aria-label="Close concept web">
                <X size={16} />
              </button>
            </div>
            {isGeneratingConceptWeb && !conceptWeb && (
              <GeneratingState label="Mapping the concept web" hint="Connecting the key ideas in this topic." />
            )}
            {conceptWebError && !isGeneratingConceptWeb && (
              <GenerationError
                compact
                title="Couldn't build the concept web"
                message={conceptWebError}
                onRetry={handleGenerateConceptWeb}
                retrying={isGeneratingConceptWeb}
              />
            )}
            {conceptWeb && (
              <div className="mindmap-container">
                <MermaidRenderer chart={conceptWeb} />
              </div>
            )}
          </div>
        )}

        {/* Visual Explainer Slide Player Panel */}
        {showExplainer && (
          <div className="ts-panel explainer-panel" ref={explainerPanelRef}>
            {isGeneratingExplainer && explainerSlides.length === 0 ? (
              <GeneratingState label="Building visual slides" hint="Creating Mermaid diagrams and narrated slide steps." />
            ) : (
              <ExplainerPlayer
                slides={explainerSlides}
                topicTitle={topic?.title || 'Visual Explainer'}
                isGenerating={isGeneratingExplainer}
                onRegenerate={() => handleGenerateExplainer()}
                onClose={() => setShowExplainer(false)}
              />
            )}
          </div>
        )}

        {/* Quick Quiz (Adaptive Quiz) Panel */}
        {quickQuiz && (
          <div className="ts-panel quiz-panel" ref={quizPanelRef}>
            <div className="ts-panel-head">
              <h2>Adaptive Quiz</h2>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleGenerateQuickQuiz()}
                  disabled={isGeneratingQuiz}
                >
                  <RefreshCw size={13} aria-hidden="true" />
                  Rebuild quiz
                </button>
                <button type="button" className="ts-icon-btn is-small" onClick={() => setQuickQuiz(null)} aria-label="Close quiz">
                  <X size={16} />
                </button>
              </div>
            </div>

            <QuizConfigurator
              compact
              presetId={quizPresetId}
              onPresetChange={handlePresetChange}
              selectedTypes={quizTypes}
              onToggleType={handleToggleQuizType}
              questionCount={quizCount}
              onCountChange={setQuizCount}
            />

            <div className="quiz-questions">
              {quickQuiz.map((q, i) => (
                <QuizQuestionInput
                  key={q.id || i}
                  question={q}
                  index={i}
                  value={quizAnswers[i] ?? ''}
                  onChange={(val) => handleQuizSelect(i, val)}
                  gradedResult={showQuizResult ? quizGraded?.results?.[i] || null : null}
                  disabled={isGradingQuiz}
                />
              ))}
            </div>

            {!showQuizResult &&
              quickQuiz.every((_, i) => String(quizAnswers[i] ?? '').trim().length > 0) && (
                <button
                  type="button"
                  className="btn btn-primary btn-lg quiz-submit"
                  onClick={handleQuizSubmit}
                  disabled={isGradingQuiz}
                >
                  {isGradingQuiz ? 'Grading answers…' : 'Submit answers'}
                </button>
              )}

            {showQuizResult && quizGraded && (
              <QuizResultSummary
                gradedSummary={quizGraded}
                onConvertMissedToFlashcards={handleConvertMissed}
                convertingFlashcards={isConvertingCards}
                convertedResult={convertedCardsResult}
              />
            )}
          </div>
        )}

        {displayData?.video_queries && displayData.video_queries.length > 0 && (
          <YouTubeLinker
            queries={displayData.video_queries}
            subjectId={subject?.id || null}
            onTranscriptImported={(saved) => {
              setSources((prev) => [saved, ...prev]);
              setSelectedSourceId(saved.id);
              setSourcePage(1);
              setShowSource(true);
            }}
          />
        )}
    </div>
  );

  return (
    <div className={`topic-study ts-page ${showSource && isDesktop ? 'is-split-desktop' : ''}`}>
      <div className="reading-progress-bar" style={{ width: `${readingProgress}%` }} aria-hidden="true"></div>

      {showSource && isDesktop && sourceViewerElement ? (
        <Group orientation="horizontal" className="ts-split-group">
          <Panel id="ts-source-panel" defaultSize="42%" minSize="26%" maxSize="65%" className="ts-split-panel">
            {sourceViewerElement}
          </Panel>
          <Separator className="ts-split-separator" aria-label="Resize source and notes panes" />
          <Panel id="ts-notes-panel" minSize="35%" className="ts-split-panel ts-split-notes-panel">
            {notesMainContent}
          </Panel>
        </Group>
      ) : showSource && !isDesktop && sourceViewerElement ? (
        <div className="ts-mobile-split-wrap">
          <div className="ts-mobile-split-tabs" role="tablist" aria-label="Notes or Source view">
            <button
              type="button"
              role="tab"
              aria-selected={mobileSplitTab === 'notes'}
              className={`ts-mobile-tab ${mobileSplitTab === 'notes' ? 'is-active' : ''}`}
              onClick={() => setMobileSplitTab('notes')}
            >
              Notes
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileSplitTab === 'source'}
              className={`ts-mobile-tab ${mobileSplitTab === 'source' ? 'is-active' : ''}`}
              onClick={() => setMobileSplitTab('source')}
            >
              Source ({sources.length})
            </button>
          </div>
          {mobileSplitTab === 'source' ? sourceViewerElement : notesMainContent}
        </div>
      ) : (
        <>
          {notesMainContent}

          <aside className="ts-rail" aria-label="Reading outline">
            <div className="ts-rail-card">
              <div className="ts-rail-head">
                <span>Reading progress</span>
                <strong className="ts-rail-value">{progressPercent}%</strong>
              </div>
              <div
                className="ts-progress-track"
                role="progressbar"
                aria-label="Reading progress"
                aria-valuenow={progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <span className="ts-progress-fill" style={{ width: `${progressPercent}%` }} />
              </div>
              <p className="ts-rail-note">{readMinutes} min · {visibleSections.length} sections</p>
            </div>

            {visibleSections.length > 0 && (
              <nav className="ts-toc">
                <p className="ts-toc-title">On this page</p>
                <ul>
                  {visibleSections.map(([key, title], index) => (
                    <li key={key}>
                      <button
                        type="button"
                        className={`ts-toc-link ${activeSection === key ? 'is-active' : ''}`}
                        onClick={() => jumpToSection(key)}
                        aria-current={activeSection === key ? 'true' : undefined}
                      >
                        <span className="ts-toc-num">{String(index + 1).padStart(2, '0')}</span>
                        <span className="ts-toc-text">{title}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
          </aside>
        </>
      )}
    </div>
  );
}
