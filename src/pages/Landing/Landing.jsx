import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Menu,
  Play,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  DrawnArrowSvg,
  FooterSceneSvg,
  HeroBirdsSvg,
  HeroPictographSvg,
  HeroSceneSvg,
  MascotOwnerSvg,
  ModalityTileIcon,
  PerchedMascotSvg,
  ResearchStatIconSvg,
  StudyMapperAvatarSvg,
} from '../../components/StudyFetchArt/StudyFetchArt';
import './Landing.css';
import './LandingSections.css';
import './LandingVisuals.css';
import './LandingResponsive.css';

const FEATURES_MEGA = [
  {
    col: 'Organize',
    items: [
      { kind: 'planner', title: 'Study Plan', desc: 'Build a personalized semester schedule', path: '/planner' },
      { kind: 'notes', title: 'Subject Notes', desc: 'Generate structured explanations from syllabi', path: '/create' },
      { kind: 'coach', title: 'Quick Jump', desc: 'Jump to any topic, card, or problem (⌘K)', path: '/search' },
      { kind: 'banks', title: 'Bookmarks', desc: 'Keep key explanations one click away', path: '/bookmarks' },
    ],
  },
  {
    col: 'Learn',
    items: [
      { kind: 'coach', title: 'AI Study Coach', desc: 'Get 1-on-1 context-aware help anytime', path: '/dashboard' },
      { kind: 'roadmap', title: 'Skill Roadmaps', desc: 'Track structured career & tech paths', path: '/roadmap' },
      { kind: 'notes', title: 'Mermaid Diagrams', desc: 'Visual concept flows inside every topic', path: '/create' },
      { kind: 'planner', title: 'Offline-First Sync', desc: 'Your full library stored fast in IndexedDB', path: '/dashboard' },
    ],
  },
  {
    col: 'Practice & Test',
    items: [
      { kind: 'flashcards', title: 'Flashcards (SM-2)', desc: 'Adaptive spaced-repetition recall intervals', path: '/dashboard' },
      { kind: 'banks', title: 'Question Banks', desc: 'Mark-weighted questions & answer keys', path: '/qb/create' },
      { kind: 'exams', title: 'Mock Exams', desc: 'Timed exam simulator with topic breakdown', path: '/qb/create' },
      { kind: 'coding', title: 'Coding Practice', desc: 'Browser Python runner & test cases', path: '/coding' },
    ],
  },
  {
    col: 'Career & Setup',
    items: [
      { kind: 'roadmap', title: 'Placement Prep', desc: 'Aptitude, technical & HR mock interviews', path: '/placement' },
      { kind: 'coach', title: 'Focus Timer', desc: 'Built-in Pomodoro sprints with XP tracking', path: '/dashboard' },
      { kind: 'notes', title: 'Themes & Display', desc: 'Warm daylight paper & charcoal studio modes', path: '/settings' },
      { kind: 'banks', title: 'Help Center', desc: 'Offline guides, shortcuts & support', path: '/help' },
    ],
  },
];

const WORKSPACE_MEGA = [
  {
    col: 'Core Workspace',
    items: [
      { kind: 'notes', title: 'Curriculum Mapper', desc: 'Turn PDFs, DOCX, or photos into topic trees', path: '/create' },
      { kind: 'coach', title: 'AI Coach Drawer', desc: 'Grounded help across coding, placement & notes', path: '/dashboard' },
      { kind: 'planner', title: 'Adaptive Study Plan', desc: 'Auto-rebalance around exam countdowns', path: '/planner' },
    ],
  },
  {
    col: 'Interview & Code Labs',
    items: [
      { kind: 'coding', title: 'Interactive Python Lab', desc: 'Run and validate algorithms in the browser', path: '/coding' },
      { kind: 'roadmap', title: 'Role Roadmaps', desc: 'Guided skill graphs with prerequisites', path: '/roadmap' },
      { kind: 'exams', title: 'Placement Simulator', desc: 'Aptitude & behavioral practice sessions', path: '/placement' },
    ],
  },
];

const STACK_CARDS = [
  {
    id: 'study-plan',
    tab: 'Study Plan',
    kicker: 'Study Plan',
    title: 'Know exactly what comes next',
    body: 'StudyMapper builds an adaptive study schedule around your syllabi and exam dates, balancing daily sessions automatically.',
    face: 'var(--brand-sf-pink-500, #f5d5ff)',
    cta: 'Open planner',
    path: '/planner',
  },
  {
    id: 'notes',
    tab: 'Notes',
    kicker: 'Notes AI',
    title: 'Notes that actually explain',
    body: 'Turn dense syllabus lines or uploaded slides into clean, example-rich study guides with crisp Mermaid concept diagrams.',
    face: 'var(--brand-sf-lemon-500, #f9f284)',
    cta: 'Create subject',
    path: '/create',
  },
  {
    id: 'coach',
    tab: 'AI Coach',
    kicker: 'AI Tutor',
    title: 'Personalized 1-on-1 guidance',
    body: 'Ask questions right alongside any topic, problem, or mock exam without switching windows or losing context.',
    face: 'var(--brand-sf-blue-500, #bbeef0)',
    cta: 'Ask AI Coach',
    path: '/dashboard',
  },
  {
    id: 'flashcards',
    tab: 'Flashcards',
    kicker: 'Flashcards',
    title: 'Cards tuned to your memory',
    body: 'Every review adjusts your SM-2 interval—hard cards surface right away while mastered concepts stay out of your way.',
    face: 'var(--brand-sf-lime-500, #bcf887)',
    cta: 'Open workspace',
    path: '/dashboard',
  },
  {
    id: 'banks',
    tab: 'Question Banks',
    kicker: 'Assessments',
    title: 'Practice that thinks in marks',
    body: 'Generate mark-weighted short and long-answer question banks, flag weak topics, and drill high-yield papers.',
    face: 'var(--brand-sf-peach-500, #ffca98)',
    cta: 'Create a bank',
    path: '/qb/create',
  },
  {
    id: 'exams',
    tab: 'Mock Exams',
    kicker: 'Exam Mode',
    title: 'Rehearse under real timing',
    body: 'Sit timed mock exams shuffled from your question banks with instant score breakdown and per-topic remediation.',
    face: 'var(--brand-sf-lemon-400, #fdff96)',
    cta: 'Start a mock',
    path: '/qb/create',
  },
  {
    id: 'coding',
    tab: 'Coding Lab',
    kicker: 'Practice & Placement',
    title: 'Write, test & refine solutions',
    body: 'Practice DSA, Python in-browser execution, and placement aptitude tests without any external IDE setup.',
    face: '#eceae0',
    cta: 'Open Coding Lab',
    path: '/coding',
  },
];

const CAROUSEL_SLIDES = [
  {
    kicker: 'Architecture',
    title: 'Offline-first IndexedDB storage built for zero wait time',
    body: 'All your subjects, notes, spaced-repetition intervals, mock attempts, and coding progress persist locally inside Dexie/IndexedDB—even on airplane Wi-Fi or zero connection.',
    cta: 'Open your workspace',
    path: '/dashboard',
    metrics: [
      { label: 'Subjects, units & notes', value: 'IndexedDB · Local' },
      { label: 'Flashcard SM-2 state', value: 'Instant (<10ms)' },
      { label: 'PDF, DOCX & Photo OCR', value: 'In-browser parse' },
    ],
  },
  {
    kicker: 'Career Readiness',
    title: 'Structured Skill Roadmaps & Placement Prep in one hub',
    body: 'Follow ordered prerequisite paths from CS fundamentals to system design, then pressure-test yourself with aptitude, technical, and HR practice modes.',
    cta: 'Explore Skill Roadmaps',
    path: '/roadmap',
    metrics: [
      { label: 'Guided role roadmaps', value: 'Full interactive graph' },
      { label: 'In-browser Python runner', value: 'Pyodide sandbox' },
      { label: 'Focus sprints & streaks', value: 'Built-in Pomodoro' },
    ],
  },
];

const FAQS = [
  {
    q: 'What does StudyMapper create from my syllabus or files?',
    a: 'Drop in a PDF, DOCX, photo of handwritten notes, or pasted outline. StudyMapper extracts a clean unit and topic tree, generates structured study guides, Mermaid diagrams, SM-2 flashcards, and mark-weighted question banks.',
  },
  {
    q: 'Does my study library work offline?',
    a: 'Yes. Subjects, topic guides, flashcard review queues, mock exam history, bookmarks, and Pomodoro sessions are persisted locally in IndexedDB so you can review and study anywhere without a connection.',
  },
  {
    q: 'How does the AI Coach connect to what I am studying?',
    a: 'Your active workspace route, coding workspace, placement mode, or topic context follows you cleanly—so asking a follow-up gives focused, step-by-step explanations instead of generic answers.',
  },
  {
    q: 'Are Placement Prep, Skill Roadmaps, and Coding Practice included?',
    a: 'Yes. Beyond semester coursework, StudyMapper includes interactive career roadmaps, aptitude and interview practice modes, and an in-browser Python coding lab with test cases.',
  },
  {
    q: 'Can I switch between Light warm paper mode and Dark studio mode?',
    a: 'Yes. Toggle anytime from the sidebar or Settings—light mode defaults to StudyFetch’s warm #f7f6ef canvas with high-contrast #171717 sidebar, while dark mode shifts to #191919 charcoal.',
  },
];

const PICTOGRAPH_POOL = ['sound', 'slides', 'video', 'flashcards', 'star'];

const DEMO_STEPS = [
  {
    id: 'upload',
    label: '1. Drop Syllabus / Notes',
    heading: 'Parsed OS_Syllabus_Sem5.pdf → 4 units mapped',
    lines: ['Unit 1: Process Scheduling & Threads', 'Unit 2: Synchronization & Deadlocks', 'Unit 3: Paging & Virtual Memory', 'Unit 4: File Systems & I/O'],
  },
  {
    id: 'notes',
    label: '2. Generate Notes & Flashcards',
    heading: 'Structured explanation + 18 SM-2 cards ready',
    lines: ['Deadlock 4 Coffman Conditions summary', 'Banker’s Algorithm step walkthrough', 'Mermaid resource allocation diagram', 'Spaced repetition queue scheduled'],
  },
  {
    id: 'quiz',
    label: '3. Sit Mock Exam & Drill',
    heading: 'Timed Mock: 45 min · 25 Questions · Mark breakdown',
    lines: ['Instant answer explanations', 'Weak-topic retry filter active', 'Study plan auto-rebalanced for Friday'],
  },
];

export default function Landing() {
  useDocumentTitle('Learning that adapts to you | StudyMapper');
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const scrollRef = useRef(null);

  const [bannerVisible, setBannerVisible] = useState(true);
  const [navDocked, setNavDocked] = useState(false);
  const [openMenu, setOpenMenu] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [picStep, setPicStep] = useState(0);
  const [demoOpen, setDemoOpen] = useState(false);
  const [demoStepIdx, setDemoStepIdx] = useState(0);
  const [frontIndex, setFrontIndex] = useState(0);
  const [slideIndex, setSlideIndex] = useState(0);
  const [openFaq, setOpenFaq] = useState(0);

  const primaryCtaPath = !loading && user ? '/dashboard' : '/login';
  const primaryCtaLabel = !loading && user ? 'Open workspace' : 'Try for free';

  // @property --dock scroll observer on .landing-scroll
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const onScroll = () => {
      const docked = el.scrollTop > 20;
      setNavDocked(docked);
      if (docked) {
        setOpenMenu(null);
        document.documentElement.setAttribute('data-nav-docked', 'true');
      } else {
        document.documentElement.removeAttribute('data-nav-docked');
      }
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      document.documentElement.removeAttribute('data-nav-docked');
    };
  }, []);

  // StudyFetch Hero pictograph cycling animation
  useEffect(() => {
    const timer = window.setInterval(() => {
      setPicStep((n) => (n + 1) % PICTOGRAPH_POOL.length);
    }, 2600);
    return () => window.clearInterval(timer);
  }, []);

  // Close megamenu on Escape or click outside
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const goTo = (path) => {
    setOpenMenu(null);
    setMobileMenuOpen(false);
    if (path.startsWith('#')) {
      const target = document.querySelector(path);
      if (target) target.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    navigate(path);
  };

  const getDeckPos = (index) => {
    const total = STACK_CARDS.length;
    const offset = (index - frontIndex + total) % total;
    return offset <= 4 ? String(offset) : 'hidden';
  };

  const handleDeckKey = (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      setFrontIndex((i) => (i + 1) % STACK_CARDS.length);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      setFrontIndex((i) => (i - 1 + STACK_CARDS.length) % STACK_CARDS.length);
    }
  };

  const slot0Type = PICTOGRAPH_POOL[picStep % PICTOGRAPH_POOL.length];
  const slot1Type = PICTOGRAPH_POOL[(picStep + 1) % PICTOGRAPH_POOL.length];
  const slot2Type = PICTOGRAPH_POOL[(picStep + 2) % PICTOGRAPH_POOL.length];

  return (
    <div className="landing-scroll" ref={scrollRef}>
      <div
        className="landing"
        data-nav-docked={navDocked ? 'true' : undefined}
        style={{ '--sfb-nav-banner-offset': bannerVisible && !navDocked ? '44px' : '0px' }}
        onMouseLeave={() => setOpenMenu(null)}
      >
        {/* Top Pink Announcement Banner */}
        {bannerVisible && (
          <div className="sf-top-banner" role="region" aria-label="Announcement">
            <p>
              StudyMapper has a new look!
              <button
                type="button"
                className="sf-banner-link"
                onClick={() => navigate('/dashboard')}
              >
                Open workspace ↗
              </button>
            </p>
            <button
              type="button"
              className="sf-banner-close"
              aria-label="Dismiss banner"
              onClick={() => setBannerVisible(false)}
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* Sticky Scroll-Docking Navbar + Megamenus */}
        <div className="sf-sticky-header">
          <header className="sf-header" role="banner">
            <div className="sfb-nav-pill">
              <button
                type="button"
                className="sfb-brand"
                aria-label="StudyMapper Home"
                onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
              >
                <StudyMapperAvatarSvg size={42} />
                <span className="sfb-brand-wordmark">StudyMapper</span>
              </button>

              <nav className="sfb-main-nav" aria-label="Main navigation">
                <ul className="sfb-nav-list">
                  <li>
                    <button
                      type="button"
                      className="sfb-nav-trigger"
                      aria-haspopup="true"
                      aria-expanded={openMenu === 'features'}
                      onMouseEnter={() => setOpenMenu('features')}
                      onClick={() => setOpenMenu((m) => (m === 'features' ? null : 'features'))}
                    >
                      Features
                      <ChevronDown size={13} />
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      className="sfb-nav-trigger"
                      aria-haspopup="true"
                      aria-expanded={openMenu === 'workspace'}
                      onMouseEnter={() => setOpenMenu('workspace')}
                      onClick={() => setOpenMenu((m) => (m === 'workspace' ? null : 'workspace'))}
                    >
                      Workspace &amp; Career
                      <ChevronDown size={13} />
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      className="sfb-nav-trigger"
                      onMouseEnter={() => setOpenMenu(null)}
                      onClick={() => goTo('#landing-faq')}
                    >
                      FAQ
                    </button>
                  </li>
                </ul>
              </nav>

              <div className="sfb-nav-actions">
                <button
                  type="button"
                  className="sfb-nav-login"
                  onClick={() => goTo('/login')}
                >
                  Login
                </button>
                <button
                  type="button"
                  className="sfb-nav-cta"
                  onClick={() => goTo('/dashboard')}
                >
                  Start for Free
                </button>
              </div>

              <div className="sfb-mobile-right">
                <button
                  type="button"
                  className="sfb-nav-cta"
                  style={{ minHeight: '38px', paddingInline: '14px', fontSize: '0.85rem' }}
                  onClick={() => goTo('/dashboard')}
                >
                  Open App
                </button>
                <button
                  type="button"
                  className="sfb-hamburger"
                  aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                  onClick={() => setMobileMenuOpen((v) => !v)}
                >
                  {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
                </button>
              </div>
            </div>

            {/* Desktop Features Megamenu */}
            <div
              className="sfb-nav-panel"
              data-open={openMenu === 'features' ? 'true' : 'false'}
              role="dialog"
              aria-label="Features"
              aria-hidden={openMenu !== 'features'}
            >
              <div className="sfb-mega-grid">
                {FEATURES_MEGA.map((group) => (
                  <div key={group.col} className="sfb-mega-col">
                    <p className="sfb-mega-col-title">{group.col}</p>
                    <ul>
                      {group.items.map((item) => (
                        <li key={item.title}>
                          <button
                            type="button"
                            className="sfb-mega-item"
                            onClick={() => goTo(item.path)}
                          >
                            <ModalityTileIcon kind={item.kind} size={36} />
                            <span className="sfb-mega-copy">
                              <span className="sfb-mega-title">{item.title}</span>
                              <span className="sfb-mega-desc">{item.desc}</span>
                            </span>
                            <ArrowRight size={14} className="sfb-mega-arrow" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>

            {/* Desktop Workspace & Career Megamenu */}
            <div
              className="sfb-nav-panel"
              data-open={openMenu === 'workspace' ? 'true' : 'false'}
              role="dialog"
              aria-label="Workspace and Career"
              aria-hidden={openMenu !== 'workspace'}
            >
              <div className="sfb-mega-grid sfb-mega-grid--compact">
                {WORKSPACE_MEGA.map((group) => (
                  <div key={group.col} className="sfb-mega-col">
                    <p className="sfb-mega-col-title">{group.col}</p>
                    <ul>
                      {group.items.map((item) => (
                        <li key={item.title}>
                          <button
                            type="button"
                            className="sfb-mega-item"
                            onClick={() => goTo(item.path)}
                          >
                            <ModalityTileIcon kind={item.kind} size={36} />
                            <span className="sfb-mega-copy">
                              <span className="sfb-mega-title">{item.title}</span>
                              <span className="sfb-mega-desc">{item.desc}</span>
                            </span>
                            <ArrowRight size={14} className="sfb-mega-arrow" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>

            {/* Mobile Drawer */}
            {mobileMenuOpen && (
              <div className="sfb-mobile-drawer">
                <button type="button" className="sfb-mobile-link" onClick={() => goTo('#landing-features')}>
                  Features <ArrowRight size={15} />
                </button>
                <button type="button" className="sfb-mobile-link" onClick={() => goTo('/roadmap')}>
                  Skill Roadmaps <ArrowRight size={15} />
                </button>
                <button type="button" className="sfb-mobile-link" onClick={() => goTo('/coding')}>
                  Coding Practice <ArrowRight size={15} />
                </button>
                <button type="button" className="sfb-mobile-link" onClick={() => goTo('#landing-faq')}>
                  FAQ <ArrowRight size={15} />
                </button>
                <div className="sfb-mobile-actions">
                  <button type="button" className="sfb-nav-login" onClick={() => goTo('/login')}>
                    Login
                  </button>
                  <button type="button" className="sfb-nav-cta" onClick={() => goTo('/dashboard')}>
                    Open Workspace
                  </button>
                </div>
              </div>
            )}
          </header>
        </div>

        {/* SECTION 0: Editorial Hero + Animated Scene, Steam & Floating Pictographs */}
        <section className="sf-hero">
          <div className="sf-hero-inner">
            <div className="sf-hero-pill-wrap">
              <button
                type="button"
                className="sf-hero-pill"
                onClick={() => goTo('/qb/create')}
              >
                <Check size={16} strokeWidth={2.4} />
                Question Banks &amp; Offline Workspace
                <span className="sf-hero-pill-arrow" aria-hidden="true">→</span>
              </button>
            </div>

            <h1 className="sf-hero-title">
              Learning that <em>adapts to you</em>
            </h1>

            <div className="sf-hero-cta-wrap">
              <button
                type="button"
                className="sf-hero-cta"
                onClick={() => goTo(primaryCtaPath)}
              >
                {primaryCtaLabel}
              </button>
            </div>

            {/* Mobile scene fallback */}
            <div className="sf-hero-mobile-scene" aria-hidden="true">
              <HeroSceneSvg className="sf-hero-scene-svg" />
            </div>
          </div>

          {/* Desktop StudyFetch-exact bottom corner scene, birds, steam wisps & cycling badges */}
          <div className="sf-hero-art-layer" aria-hidden="true">
            <div className="sf-hero-scene-anchor">
              <HeroSceneSvg className="sf-hero-scene-svg" />

              {/* Animated Rising Coffee Mug Steam Wisps */}
              <svg viewBox="0 0 514 291" fill="none" className="sf-hero-steam-svg">
                <defs>
                  <clipPath id="hero-steam-clip">
                    <rect x="0" y="0" width="514" height="205" />
                  </clipPath>
                </defs>
                <g clipPath="url(#hero-steam-clip)">
                  <path
                    className="sf-steam-path"
                    d="M43.2396 149.228C42.323 151.977 41.1772 157.564 41.7236 160.966C42.6403 166.764 47.1 167.716 47.6641 174.836C48.1224 180.635 44.1562 183.12 44.7732 189.007C45.3902 194.893 47.6641 198.26 47.6641 201.503C47.6641 204.745 45.0905 208.764 45.7956 214.051"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeDasharray="67.5"
                  />
                  <path
                    className="sf-steam-path sf-steam-path--slow"
                    d="M57.8706 173.303C58.1702 185.499 61.5195 185.041 61.5195 192.813C61.5195 200.586 57.236 207.019 57.377 214.174"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeDasharray="41.8"
                  />
                </g>
              </svg>

              {/* Left birds scene */}
              <HeroBirdsSvg className="sf-hero-birds" />

              {/* 3 Animated Pop-In Modality Pictographs */}
              <div className="sf-hero-slot sf-hero-slot--0">
                {PICTOGRAPH_POOL.map((kind) => (
                  <div key={kind} className="sf-hero-mark" data-active={slot0Type === kind ? 'true' : 'false'}>
                    <HeroPictographSvg type={kind} />
                  </div>
                ))}
              </div>
              <div className="sf-hero-slot sf-hero-slot--1">
                {PICTOGRAPH_POOL.map((kind) => (
                  <div key={kind} className="sf-hero-mark" data-active={slot1Type === kind ? 'true' : 'false'}>
                    <HeroPictographSvg type={kind} />
                  </div>
                ))}
              </div>
              <div className="sf-hero-slot sf-hero-slot--2">
                {PICTOGRAPH_POOL.map((kind) => (
                  <div key={kind} className="sf-hero-mark" data-active={slot2Type === kind ? 'true' : 'false'}>
                    <HeroPictographSvg type={kind} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 1: Trusted Platform + 3-Card Overlapping Collage */}
        <section className="sf-stats-section">
          <div className="sf-container">
            <div className="sf-stats-grid">
              <div className="sf-stats-left">
                <h2>The offline-first AI study workspace for students</h2>
              </div>

              <div className="sf-stats-collage">
                <article className="sf-collage-card sf-collage-card--1">
                  <span className="sf-collage-num">8+</span>
                  <p className="sf-collage-caption-bare">Integrated study &amp; career modalities</p>
                </article>

                <article className="sf-collage-card sf-collage-card--2">
                  <span className="sf-collage-num">100%</span>
                  <div className="sf-collage-white-box">
                    <p>IndexedDB persistence works even when completely offline</p>
                  </div>
                </article>

                <article className="sf-collage-card sf-collage-card--3">
                  <span className="sf-collage-num">
                    SM-2 <Sparkles size={24} />
                  </span>
                  <div className="sf-collage-white-box">
                    <p>Spaced-repetition memory &amp; adaptive weekly rebalancer</p>
                  </div>
                </article>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2: "Start really learning in seconds" Showcase */}
        <section className="sf-showcase-section" id="landing-workflow">
          <div className="sf-container">
            <h2 className="sf-showcase-title">
              Start <em>really</em> learning in seconds
            </h2>
            <p className="sf-showcase-sub">
              Stop fighting your notes. Understand them. See how StudyMapper turns course materials into notes, flashcards, and mock exams.
            </p>

            <div className="sf-showcase-frame-wrap">
              <div className="sf-showcase-callout" aria-hidden="true">
                <p>See how StudyMapper works</p>
                <DrawnArrowSvg className="sf-showcase-arrow" />
              </div>

              <PerchedMascotSvg className="sf-showcase-mascot" />

              <div className="sf-showcase-screen">
                <div className="sf-demo-cover">
                  <div className="sf-demo-sidebar">
                    {DEMO_STEPS.map((st, idx) => (
                      <button
                        key={st.id}
                        type="button"
                        className={`sf-demo-step-btn ${demoStepIdx === idx ? 'is-active' : ''}`}
                        onClick={() => {
                          setDemoOpen(true);
                          setDemoStepIdx(idx);
                        }}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                  <div className="sf-demo-canvas">
                    <div className="sf-stage-head">
                      <strong>{DEMO_STEPS[demoStepIdx].heading}</strong>
                      <span className="sf-stage-badge" style={{ background: '#f9f284', color: '#191919' }}>
                        Interactive preview
                      </span>
                    </div>
                    <div className="sf-stage-rows">
                      {DEMO_STEPS[demoStepIdx].lines.map((line) => (
                        <div key={line} className="sf-stage-row">
                          <span>{line}</span>
                          <Check size={15} />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {!demoOpen && (
                  <button
                    type="button"
                    className="sf-demo-watch-overlay"
                    aria-label="Explore interactive workflow demo"
                    onClick={() => setDemoOpen(true)}
                  >
                    <span className="sf-demo-play-pill">
                      <Play size={22} fill="currentColor" />
                      Explore · Interactive Tour
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3: 3D Stacked Fanned Feature Deck (sfb-stack-tabs + sfb-stack-card) */}
        <section className="sf-features-section" id="landing-features">
          <div className="sf-container">
            <p className="sf-kicker-italic">Features</p>
            <div className="sf-features-head">
              <h2>
                <em>Personalized</em> studying, totally redefined
              </h2>
              <p>
                Upload your course materials once and switch seamlessly between study plans, AI notes, spaced-repetition flashcards, mock exams, and coding labs.
              </p>
            </div>

            <div className="sf-deck-wrapper">
              <MascotOwnerSvg className="sf-deck-mascot-owner" />

              <div role="tablist" className="sfb-stack-tabs" aria-label="StudyMapper modalities">
                {STACK_CARDS.map((card, idx) => (
                  <button
                    key={card.id}
                    type="button"
                    role="tab"
                    className="sfb-stack-tab"
                    aria-selected={frontIndex === idx}
                    data-active={frontIndex === idx ? 'true' : undefined}
                    onClick={() => setFrontIndex(idx)}
                  >
                    {card.tab}
                  </button>
                ))}
              </div>

              <div
                tabIndex={0}
                role="region"
                aria-label="Features carousel, use arrow keys to navigate"
                className="sfb-stack-viewport"
                onKeyDown={handleDeckKey}
              >
                {STACK_CARDS.map((card, idx) => {
                  const pos = getDeckPos(idx);
                  return (
                    <div
                      key={card.id}
                      className="sfb-stack-card"
                      data-pos={pos}
                      aria-hidden={pos !== '0'}
                      style={{ '--card-face': card.face, background: card.face }}
                      onClick={() => {
                        if (pos !== '0') setFrontIndex(idx);
                      }}
                    >
                      <div className="sfb-stack-card-left">
                        <div>
                          <p className="sf-kicker-italic">{card.kicker}</p>
                          <h3>{card.title}</h3>
                          <p className="sfb-stack-card-desc">{card.body}</p>
                        </div>
                        <div className="sfb-stack-actions">
                          <button
                            type="button"
                            className="sfb-stack-cta"
                            onClick={(e) => {
                              e.stopPropagation();
                              goTo(card.path);
                            }}
                          >
                            {card.cta}
                          </button>
                        </div>
                      </div>

                      <div className="sfb-stack-stage-wrap">
                        <div className="sfb-stack-stage">
                          <StackStagePreview cardId={card.id} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: Dark #191919 Research / Architecture Band */}
        <section className="sf-research-section">
          <div className="sf-research-corner-card" aria-hidden="true">
            <span className="sf-stage-badge" style={{ background: '#bcf887', color: '#191919', width: 'fit-content' }}>
              Local-First Architecture
            </span>
            <p style={{ color: '#faf9f5', margin: 0, fontSize: '1.15rem', fontFamily: 'var(--font-heading)' }}>
              Zero vendor lock-in. Export iCal schedules, drill flashcards offline, and keep momentum daily.
            </p>
          </div>

          <div className="sf-container">
            <div className="sf-research-grid">
              <div className="sf-research-left">
                <p>Built for Focus</p>
                <h2>
                  Finals week puts tools to the test. Ours stays <em>calm</em>.
                </h2>
                <button
                  type="button"
                  className="sf-research-btn"
                  onClick={() => goTo('/dashboard')}
                >
                  Open workspace
                </button>
              </div>

              <div className="sf-research-rows">
                <div className="sf-research-row">
                  <div className="sf-research-row-inner">
                    <span className="sf-research-stat">100%</span>
                    <span className="sf-research-icon">
                      <ResearchStatIconSvg variant={1} />
                    </span>
                    <p className="sf-research-copy">offline availability via IndexedDB storage across notes &amp; banks</p>
                  </div>
                  <div className="sf-research-divider" />
                </div>

                <div className="sf-research-row">
                  <div className="sf-research-row-inner">
                    <span className="sf-research-stat">SM-2</span>
                    <span className="sf-research-icon">
                      <ResearchStatIconSvg variant={2} />
                    </span>
                    <p className="sf-research-copy">adaptive spaced-repetition scheduling tuned by your recall</p>
                  </div>
                  <div className="sf-research-divider" />
                </div>

                <div className="sf-research-row">
                  <div className="sf-research-row-inner">
                    <span className="sf-research-stat">8+</span>
                    <span className="sf-research-icon">
                      <ResearchStatIconSvg variant={3} />
                    </span>
                    <p className="sf-research-copy">study, exam, roadmap, placement &amp; Python tools connected</p>
                  </div>
                  <div className="sf-research-divider" />
                </div>

                <p className="sf-research-footnote">
                  *Architecture verified locally across IndexedDB tables, SM-2 interval engine, and Pyodide runner
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 5: Teal #bbeef0 Sliding Carousel */}
        <section className="sf-carousel-section" id="landing-offline" aria-label="StudyMapper Highlights">
          <div className="sf-container">
            <div className="sf-carousel-viewport">
              <div
                className="sf-carousel-track"
                style={{ transform: `translateX(-${slideIndex * 100}%)` }}
              >
                {CAROUSEL_SLIDES.map((slide) => (
                  <div key={slide.kicker} className="sf-carousel-slide">
                    <div className="sf-carousel-left">
                      <p className="sf-kicker-italic">{slide.kicker}</p>
                      <h2>{slide.title}</h2>
                      <p className="sf-carousel-body">{slide.body}</p>
                      <button
                        type="button"
                        className="sf-carousel-btn"
                        onClick={() => goTo(slide.path)}
                      >
                        {slide.cta}
                      </button>
                    </div>

                    <div className="sf-carousel-media">
                      <div className="sf-stage-head">
                        <strong>{slide.kicker} Snapshot</strong>
                        <span className="sf-stage-badge" style={{ background: '#bbeef0', color: '#191919' }}>
                          Active
                        </span>
                      </div>
                      <div className="sf-teal-mockup-list">
                        {slide.metrics.map((m) => (
                          <div key={m.label} className="sf-teal-mockup-row">
                            <span>{m.label}</span>
                            <strong>{m.value}</strong>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="sf-carousel-controls">
              <button
                type="button"
                className="sf-carousel-arrow"
                aria-label="Previous slide"
                onClick={() => setSlideIndex((i) => (i - 1 + CAROUSEL_SLIDES.length) % CAROUSEL_SLIDES.length)}
              >
                <ArrowLeft size={18} />
              </button>
              <button
                type="button"
                className="sf-carousel-arrow"
                aria-label="Next slide"
                onClick={() => setSlideIndex((i) => (i + 1) % CAROUSEL_SLIDES.length)}
              >
                <ArrowRight size={18} />
              </button>
              <div className="sf-carousel-dots">
                {CAROUSEL_SLIDES.map((s, idx) => (
                  <button
                    key={s.kicker}
                    type="button"
                    aria-label={`Go to slide ${idx + 1}`}
                    className={`sf-carousel-dot ${slideIndex === idx ? 'is-active' : ''}`}
                    onClick={() => setSlideIndex(idx)}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 6: Split FAQ + Stacked Cards */}
        <section className="sf-faq-section" id="landing-faq">
          <div className="sf-faq-pointer" aria-hidden="true">
            <span>Got questions?</span>
            <DrawnArrowSvg className="sf-showcase-arrow" />
          </div>

          <div className="sf-container">
            <div className="sf-faq-grid">
              <div className="sf-faq-left">
                <h2>Frequently asked questions</h2>
                <p>
                  Everything to know about mapping syllabi, working offline, spaced repetition, and StudyMapper’s workspace tools.
                </p>
                <div className="sf-faq-btns">
                  <button type="button" className="sf-faq-btn-dark" onClick={() => goTo('/support')}>
                    Contact support <ArrowRight size={16} />
                  </button>
                  <button type="button" className="sf-faq-btn-outline" onClick={() => goTo('/help')}>
                    Visit help center
                  </button>
                </div>

                <div className="sf-faq-collage" aria-hidden="true">
                  <div className="sf-faq-photo sf-faq-photo--1">
                    <span className="sf-stage-badge" style={{ background: '#191919', color: '#f9f284', width: 'fit-content' }}>
                      Offline Ready
                    </span>
                    <strong style={{ fontFamily: 'var(--font-heading)', fontSize: '1.35rem', fontWeight: 400 }}>
                      Notes, decks &amp; banks stay on your device
                    </strong>
                  </div>
                  <div className="sf-faq-photo sf-faq-photo--2">
                    <span className="sf-stage-badge" style={{ background: '#f5d5ff', color: '#191919', width: 'fit-content' }}>
                      Quick Jump ⌘K
                    </span>
                    <strong style={{ fontFamily: 'var(--font-heading)', fontSize: '1.5rem', fontWeight: 400 }}>
                      Switch smoothly between subjects, mock exams &amp; coding
                    </strong>
                  </div>
                </div>
              </div>

              <dl className="sf-faq-list">
                {FAQS.map((item, idx) => {
                  const isOpen = openFaq === idx;
                  return (
                    <div key={item.q} className="sf-faq-item">
                      <dt>
                        <button
                          type="button"
                          className="sf-faq-trigger"
                          aria-expanded={isOpen}
                          onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                        >
                          <span>{item.q}</span>
                          {isOpen ? <X size={18} /> : <Plus size={18} />}
                        </button>
                      </dt>
                      {isOpen && <dd>{item.a}</dd>}
                    </div>
                  );
                })}
              </dl>
            </div>
          </div>
        </section>

        {/* SECTION 7: Dark #191919 Staggered Editorial Highlights */}
        <section className="sf-reviews-section">
          <div className="sf-container">
            <p className="sf-reviews-kicker">Workflow Pillars</p>
            <hr className="sf-reviews-hr" />
            <h2 className="sf-reviews-heading">Built around how real students study.</h2>

            <ul className="sf-reviews-list">
              <li className="sf-review-row sf-review-row--0">
                <div className="sf-review-badge" style={{ background: '#f9f284' }}>
                  01
                </div>
                <figure>
                  <blockquote>
                    “Upload a syllabus PDF or paste lecture topics once—StudyMapper turns them into notes, diagrams, flashcards, and timed mock exams in one connected tree.”
                  </blockquote>
                  <figcaption>Curriculum Mapping · Subject &amp; Topic Engine</figcaption>
                </figure>
              </li>

              <li className="sf-review-row sf-review-row--1">
                <div className="sf-review-badge" style={{ background: '#bcf887' }}>
                  02
                </div>
                <figure>
                  <blockquote>
                    “Instead of re-reading passively before finals, SM-2 intervals bring back weak concepts automatically while adaptive study plans rebalance if you miss a day.”
                  </blockquote>
                  <figcaption>Active Recall · Flashcards &amp; Adaptive Study Planner</figcaption>
                </figure>
              </li>

              <li className="sf-review-row sf-review-row--2">
                <div className="sf-review-badge" style={{ background: '#f5d5ff' }}>
                  03
                </div>
                <figure>
                  <blockquote>
                    “Switch straight from semester exams to structured tech skill roadmaps, aptitude tests, and Python coding practice inside the same workspace.”
                  </blockquote>
                  <figcaption>Career Readiness · Roadmaps, Placement &amp; Code Lab</figcaption>
                </figure>
              </li>
            </ul>
          </div>
        </section>

        {/* Dark #191919 StudyFetch Footer */}
        <footer className="sf-footer-shell">
          <div className="sf-footer-body">
            <div className="sf-container">
              <div className="sf-footer-cta-row">
                <div className="sf-footer-cta-copy">
                  <h2>Ready to transform how you study?</h2>
                  <p>Map your courses, drill with SM-2, and keep every resource organized offline.</p>
                  <div className="sf-footer-cta-btns">
                    <button
                      type="button"
                      className="sf-footer-btn-light"
                      onClick={() => goTo('/dashboard')}
                    >
                      Start for Free <ArrowRight size={16} />
                    </button>
                    <button
                      type="button"
                      className="sf-footer-btn-outline"
                      onClick={() => goTo('/login')}
                    >
                      Login
                    </button>
                  </div>
                </div>
                <FooterSceneSvg className="sf-footer-scene" />
              </div>
            </div>

            <hr className="sf-footer-hr" />

            <div className="sf-container">
              <div className="sf-footer-links-area">
                <div className="sf-footer-brand-row">
                  <button
                    type="button"
                    className="sfb-brand"
                    onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
                  >
                    <StudyMapperAvatarSvg size={46} />
                    <span className="sfb-brand-wordmark" style={{ color: '#faf9f5' }}>
                      StudyMapper
                    </span>
                  </button>
                </div>

                <div className="sf-footer-columns">
                  <div className="sf-footer-col">
                    <h3>Website</h3>
                    <ul>
                      <li><button type="button" onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}>Home</button></li>
                      <li><button type="button" onClick={() => goTo('/dashboard')}>Dashboard</button></li>
                      <li><button type="button" onClick={() => goTo('/login')}>Login</button></li>
                    </ul>
                  </div>

                  <div className="sf-footer-col">
                    <h3>Study Tools</h3>
                    <ul>
                      <li><button type="button" onClick={() => goTo('/create')}>AI Subject Mapper</button></li>
                      <li><button type="button" onClick={() => goTo('/planner')}>Study Planner</button></li>
                      <li><button type="button" onClick={() => goTo('/qb/create')}>Question Banks &amp; Mocks</button></li>
                      <li><button type="button" onClick={() => goTo('/dashboard')}>AI Study Coach</button></li>
                    </ul>
                  </div>

                  <div className="sf-footer-col">
                    <h3>Career &amp; Labs</h3>
                    <ul>
                      <li><button type="button" onClick={() => goTo('/roadmap')}>Skill Roadmaps</button></li>
                      <li><button type="button" onClick={() => goTo('/placement')}>Placement Prep</button></li>
                      <li><button type="button" onClick={() => goTo('/coding')}>Python Coding Lab</button></li>
                      <li><button type="button" onClick={() => goTo('/bookmarks')}>Saved Bookmarks</button></li>
                    </ul>
                  </div>

                  <div className="sf-footer-col">
                    <h3>Support &amp; Legal</h3>
                    <ul>
                      <li><button type="button" onClick={() => goTo('/help')}>Help Center</button></li>
                      <li><button type="button" onClick={() => goTo('/support')}>Support</button></li>
                      <li><button type="button" onClick={() => goTo('/privacy')}>Privacy Policy</button></li>
                      <li><button type="button" onClick={() => goTo('/terms')}>Terms of Service</button></li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="sf-footer-bottom">
            <span>StudyMapper · Offline-First Study Companion</span>
            <div className="sf-footer-bottom-links">
              <button type="button" onClick={() => goTo('/terms')}>Terms of Service</button>
              <button type="button" onClick={() => goTo('/privacy')}>Privacy Policy</button>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}

function StackStagePreview({ cardId }) {
  if (cardId === 'study-plan') {
    return (
      <div className="sf-stage-card">
        <div className="sf-stage-head">
          <strong>Finals Week Plan · OS &amp; DBMS</strong>
          <span className="sf-stage-badge" style={{ background: '#f5d5ff', color: '#191919' }}>Auto-balanced</span>
        </div>
        <div className="sf-stage-rows">
          <div className="sf-stage-row is-active">
            <span>Mon · Process Scheduling &amp; Mutexes</span>
            <strong>45 min</strong>
          </div>
          <div className="sf-stage-row">
            <span>Tue · B+ Tree Indexing + SM-2 Review</span>
            <strong>60 min</strong>
          </div>
          <div className="sf-stage-row">
            <span>Thu · Full Mock Exam Timed Drill</span>
            <strong>90 min</strong>
          </div>
        </div>
      </div>
    );
  }
  if (cardId === 'notes') {
    return (
      <div className="sf-stage-card">
        <div className="sf-stage-head">
          <strong>Deadlocks · Structured Study Guide</strong>
          <span className="sf-stage-badge" style={{ background: '#f9f284', color: '#191919' }}>Streaming</span>
        </div>
        <div className="sf-stage-rows">
          <div className="sf-stage-row">
            <span>1. Mutual Exclusion — non-shareable lock held</span>
          </div>
          <div className="sf-stage-row">
            <span>2. Circular Wait — wait-for cycle detected<span className="sf-stage-caret" /></span>
          </div>
        </div>
      </div>
    );
  }
  if (cardId === 'coach') {
    return (
      <div className="sf-stage-card">
        <div className="sf-stage-head">
          <strong>AI Study Coach</strong>
          <span className="sf-stage-badge" style={{ background: '#bbeef0', color: '#191919' }}>Context-aware</span>
        </div>
        <div className="sf-stage-rows">
          <div className="sf-stage-row">
            <span>“Explain Banker’s safe sequence vs avoidance”</span>
          </div>
          <div className="sf-stage-row is-active">
            <span>Checks if Need &le; Work row-by-row so resources finish cleanly.<span className="sf-stage-caret" /></span>
          </div>
        </div>
      </div>
    );
  }
  if (cardId === 'flashcards') {
    return (
      <div className="sf-stage-card">
        <div className="sf-stage-head">
          <strong>Flashcard 4 / 12 · Virtual Memory</strong>
          <span className="sf-stage-badge" style={{ background: '#bcf887', color: '#191919' }}>SM-2 Active</span>
        </div>
        <div className="sf-stage-row">
          <span>Belady’s Anomaly: adding frames increases page faults under FIFO replacement.</span>
        </div>
        <div className="sf-stage-evals">
          <span style={{ background: '#f9f284' }}>Again</span>
          <span style={{ background: '#ffca98' }}>Hard</span>
          <span style={{ background: '#bcf887' }}>Easy</span>
        </div>
      </div>
    );
  }
  if (cardId === 'banks' || cardId === 'exams') {
    return (
      <div className="sf-stage-card">
        <div className="sf-stage-head">
          <strong>{cardId === 'exams' ? 'Timed Mock · 45:00' : 'Mark-Weighted Bank'}</strong>
          <span className="sf-stage-badge" style={{ background: '#ffca98', color: '#191919' }}>10 Marks</span>
        </div>
        <div className="sf-stage-rows">
          <div className="sf-stage-row is-active">
            <span>Q3 · Trace Belady’s anomaly step-by-step</span>
            <strong>5 pts</strong>
          </div>
          <div className="sf-stage-row">
            <span>Q4 · Compare Paging vs Segmentation</span>
            <strong>5 pts</strong>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="sf-stage-card">
      <div className="sf-stage-head">
        <strong>Python Sandbox · Pyodide</strong>
        <span className="sf-stage-badge" style={{ background: '#eceae0', color: '#191919' }}>3 / 3 passed</span>
      </div>
      <pre className="sf-stage-code">{`def two_sum(nums, target):\n  seen = {}\n  for i, n in enumerate(nums):\n    if target - n in seen: return [seen[target - n], i]\n    seen[n] = i`}</pre>
    </div>
  );
}
