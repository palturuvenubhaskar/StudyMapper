import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock3,
  Code2,
  FileText,
  Flame,
  Layers,
  MapPin,
  Menu,
  MessageSquare,
  Play,
  Plus,
  Sparkles,
  Star,
  Timer,
  TrendingUp,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  HeroBirdsSvg,
  HeroPictographSvg,
  ModalityTileIcon,
  StudyMapperAvatarSvg,
} from '../../components/StudyFetchArt/StudyFetchArt';
import './Landing.css';
import './LandingSections.css';
import './LandingVisuals.css';
import './LandingResponsive.css';

const FEATURES = [
  {
    id: 'notes',
    label: 'Notes',
    tone: 'mint',
    kicker: 'AI notes',
    title: 'Notes that actually explain',
    body: 'Turn a syllabus line or a lecture slide into structured notes with examples, diagrams, and the context your textbook skips.',
    points: ['Beginner-friendly breakdowns', 'Auto-generated diagrams', 'Built from your own material'],
    path: '/create',
    cta: 'Create a subject',
    visual: 'notes',
  },
  {
    id: 'flashcards',
    label: 'Flashcards',
    tone: 'lemon',
    kicker: 'Smart recall',
    title: 'Cards that come back at the right time',
    body: 'Every card is scheduled with spaced repetition, so the hard ones return sooner and the ones you know stop wasting your time.',
    points: ['SM-2 spaced repetition', 'Flip, rate, and move on', 'Generated from your notes'],
    path: '/create',
    cta: 'Build a deck',
    visual: 'flashcards',
  },
  {
    id: 'planner',
    label: 'Planner',
    tone: 'lilac',
    kicker: 'Study planner',
    title: 'A plan that bends, not breaks',
    body: 'Add your exam dates and StudyMapper spreads the work across real days. Fall behind and it rebalances instead of guilt-tripping you.',
    points: ['Adaptive weekly schedule', 'Cram mode for tight deadlines', 'Calendar export'],
    path: '/planner',
    cta: 'Open the planner',
    visual: 'planner',
  },
  {
    id: 'banks',
    label: 'Question banks',
    tone: 'peach',
    kicker: 'Question banks',
    title: 'Practice that thinks in marks',
    body: 'Generate questions with mark allocations and model answers, then drill the ones your exam actually rewards.',
    points: ['Mark-weighted answers', 'Wrong-answer analysis', 'Import your own papers'],
    path: '/qb/create',
    cta: 'Create a bank',
    visual: 'banks',
  },
  {
    id: 'exams',
    label: 'Mock exams',
    tone: 'aqua',
    kicker: 'Mock exams',
    title: 'Rehearse the real thing',
    body: 'Build a timed paper from your question bank, sit it without hints, and get a score breakdown the moment you submit.',
    points: ['Timed exam mode', 'Question shuffling', 'Topic-level results'],
    path: '/qb/create',
    cta: 'Set up a mock',
    visual: 'exams',
  },
  {
    id: 'roadmaps',
    label: 'Roadmaps',
    tone: 'pink',
    kicker: 'Skill roadmaps',
    title: 'See the whole path, not just the next step',
    body: 'Pick a career goal and get an ordered roadmap of skills, why each one matters, and how long it should take.',
    points: ['Goal-based curriculum', 'Prerequisite ordering', 'Progress you can see'],
    path: '/roadmap',
    cta: 'Explore roadmaps',
    visual: 'roadmaps',
  },
  {
    id: 'placement',
    label: 'Placement',
    tone: 'sand',
    kicker: 'Placement prep',
    title: 'Walk into the interview ready',
    body: 'Practice aptitude sets, technical rounds, and HR answers in one place, with feedback on what to tighten.',
    points: ['Aptitude, technical, and HR', 'Answer feedback', 'Session history'],
    path: '/placement',
    cta: 'Start placement prep',
    visual: 'placement',
  },
  {
    id: 'coding',
    label: 'Coding',
    tone: 'sky',
    kicker: 'Coding practice',
    title: 'Learn by running the code',
    body: 'Solve DSA problems in the browser, run the test cases, and ask for a hint before the solution is spoiled.',
    points: ['Python in the browser', 'Real test cases', 'Hints before answers'],
    path: '/coding',
    cta: 'Open the workspace',
    visual: 'coding',
  },
];

const NAV_MENUS = {
  features: {
    label: 'Features',
    sections: [
      {
        heading: 'Core Study Tools',
        items: [
          { kind: 'notes', title: 'AI Notes', desc: 'Structured topic breakdowns & diagrams', path: '/create' },
          { kind: 'flashcards', title: 'Flashcards', desc: 'SM-2 spaced repetition review decks', path: '/flashcards' },
          { kind: 'planner', title: 'Study Plan', desc: 'Adaptive semester schedule & cram mode', path: '/planner' },
          { kind: 'banks', title: 'Question Banks', desc: 'Mark-weighted practice & model answers', path: '/qb/create' },
        ],
      },
      {
        heading: 'Practice & Labs',
        items: [
          { kind: 'exams', title: 'Mock Exams', desc: 'Timed exam simulation with topic breakdown', path: '/qb/create' },
          { kind: 'roadmap', title: 'Skill Roadmaps', desc: 'Prerequisite-ordered career paths', path: '/roadmap' },
          { kind: 'coding', title: 'Coding Lab', desc: 'Run Python against test cases in browser', path: '/coding' },
          { kind: 'coach', title: 'AI Coach', desc: '24/7 Socratic tutoring inside your notes', path: '/dashboard' },
        ],
      },
    ],
  },
  modes: {
    label: 'Study Modes',
    sections: [
      {
        heading: 'Active Learning Studios',
        items: [
          { kind: 'notes', title: 'Live Lecture', desc: 'Record lectures with instant transcript & Q&A', path: '/live-lecture' },
          { kind: 'flashcards', title: 'Study Arcade', desc: 'Match, Speed Blitz, and Survival drills', path: '/arcade' },
          { kind: 'banks', title: 'Essay Grader', desc: 'Rubric-based grading & inline coaching', path: '/essay-grader' },
          { kind: 'coach', title: 'Oral Viva & Roleplay', desc: 'Voice & text interview rehearsal personas', path: '/roleplay' },
        ],
      },
    ],
  },
  resources: {
    label: 'Resources',
    sections: [
      {
        heading: 'Platform & Support',
        items: [
          { kind: 'planner', title: 'Offline Architecture', desc: 'Local IndexedDB library ready anywhere', scroll: 'offline' },
          { kind: 'roadmap', title: 'Placement Prep', desc: 'Aptitude, technical & HR interview drills', path: '/placement' },
          { kind: 'notes', title: 'Help Center', desc: 'Guides for importing & mapping courses', path: '/help' },
          { kind: 'coach', title: 'FAQ & Support', desc: 'Answers and direct support channel', scroll: 'faq' },
        ],
      },
    ],
  },
};

const FAQS = [
  {
    q: 'What can I upload?',
    a: 'PDFs, Word documents, images of notes, or plain text. StudyMapper reads the material, pulls out units and topics, and builds the map for you.',
  },
  {
    q: 'Do I need an account?',
    a: 'No. StudyMapper runs in your browser and keeps your work on your device, so you can start studying straight away. An account is optional.',
  },
  {
    q: 'How are notes generated?',
    a: 'Your syllabus and topic prompts go to the AI service configured for the app. Notes are generated topic by topic, and you can regenerate or edit anything that does not fit.',
  },
  {
    q: 'Does it work offline?',
    a: 'Your saved subjects, notes, flashcards, and progress stay available offline. Generating brand-new AI content needs a connection, but your library does not.',
  },
  {
    q: 'Can I use it for placement prep?',
    a: 'Yes. Placement prep covers aptitude, technical interviews, and HR rounds, and the coding workspace runs your Python against real test cases.',
  },
  {
    q: 'What if my exam is tomorrow?',
    a: 'The planner has a cram mode that ranks the highest-value topics first, so a short session goes to what is most likely to move your score.',
  },
  {
    q: 'Is my data private?',
    a: 'Your study library is stored locally in your browser with IndexedDB. Only the material needed for a generation request is sent to the AI service.',
  },
];

function BrandMark({ size = 'md' }) {
  const px = size === 'sm' ? 24 : 34;
  return (
    <span className={`lp-brand-mark lp-brand-mark-${size}`} aria-hidden="true">
      <StudyMapperAvatarSvg size={px} />
    </span>
  );
}

function HeroPreview() {
  return (
    <div className="lp-hero-preview" aria-hidden="true">
      <div className="lp-preview-window">
        <div className="lp-preview-bar">
          <span className="lp-preview-dots">
            <i />
            <i />
            <i />
          </span>
          <span className="lp-preview-url">studymapper.app/dashboard</span>
          <span className="lp-preview-avatar">S</span>
        </div>
        <div className="lp-preview-body">
          <div className="lp-preview-rail">
            <span className="lp-rail-logo">
              <BrandMark size="sm" />
            </span>
            <span className="lp-rail-item is-active">
              <Layers size={14} />
            </span>
            <span className="lp-rail-item">
              <CalendarDays size={14} />
            </span>
            <span className="lp-rail-item">
              <Code2 size={14} />
            </span>
            <span className="lp-rail-item">
              <MapPin size={14} />
            </span>
          </div>
          <div className="lp-preview-main">
            <div className="lp-preview-heading">
              <div>
                <p className="lp-preview-eyebrow">Your study map</p>
                <h3>Operating Systems</h3>
              </div>
              <span className="lp-preview-pill">
                <Check size={12} /> 68% mapped
              </span>
            </div>
            <div className="lp-preview-progress">
              <span style={{ width: '68%' }} />
            </div>
            <div className="lp-preview-units">
              <div className="lp-unit is-done">
                <span className="lp-unit-check">
                  <Check size={11} />
                </span>
                <div>
                  <strong>Unit 1 · Foundations</strong>
                  <small>8 of 8 topics studied</small>
                </div>
                <span className="lp-unit-pct">100%</span>
              </div>
              <div className="lp-unit is-active">
                <span className="lp-unit-check">
                  <Play size={10} />
                </span>
                <div>
                  <strong>Unit 2 · Processes &amp; threads</strong>
                  <small>5 of 7 topics studied</small>
                </div>
                <span className="lp-unit-pct">72%</span>
              </div>
              <div className="lp-unit">
                <span className="lp-unit-check">
                  <BookOpen size={11} />
                </span>
                <div>
                  <strong>Unit 3 · Deadlocks</strong>
                  <small>2 of 6 topics studied</small>
                </div>
                <span className="lp-unit-pct">35%</span>
              </div>
              <div className="lp-unit">
                <span className="lp-unit-check">
                  <BookOpen size={11} />
                </span>
                <div>
                  <strong>Unit 4 · Memory management</strong>
                  <small>Not started</small>
                </div>
                <span className="lp-unit-pct">0%</span>
              </div>
              <div className="lp-unit">
                <span className="lp-unit-check">
                  <BookOpen size={11} />
                </span>
                <div>
                  <strong>Unit 5 · File systems</strong>
                  <small>Not started</small>
                </div>
                <span className="lp-unit-pct">0%</span>
              </div>
              <div className="lp-unit">
                <span className="lp-unit-check">
                  <BookOpen size={11} />
                </span>
                <div>
                  <strong>Unit 6 · I/O systems</strong>
                  <small>Not started</small>
                </div>
                <span className="lp-unit-pct">0%</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="lp-float-card lp-float-flash">
        <div className="lp-float-card-top">
          <span className="lp-float-tag">Flashcard · 4/12</span>
          <span className="lp-float-streak">
            <Flame size={12} /> 12 day streak
          </span>
        </div>
        <p className="lp-float-question">What is a deadlock?</p>
        <p className="lp-float-answer">
          Two processes each hold a resource the other needs, so neither can move.
        </p>
        <div className="lp-float-actions">
          <span>Again</span>
          <span>Hard</span>
          <span className="is-good">Good</span>
        </div>
      </div>

      <div className="lp-float-card lp-float-plan">
        <span className="lp-float-plan-icon">
          <CalendarDays size={15} />
        </span>
        <div>
          <strong>Plan is on track</strong>
          <small>3 sessions this week</small>
        </div>
        <CheckCircle2 size={17} className="lp-float-plan-check" />
      </div>

      <span className="lp-hero-spark lp-hero-spark-1">
        <Star size={15} />
      </span>
      <span className="lp-hero-spark lp-hero-spark-2">
        <Sparkles size={14} />
      </span>
    </div>
  );
}

function StepArt({ type }) {
  if (type === 'upload') {
    return (
      <div className="lp-step-art lp-art-upload">
        <div className="lp-art-file lp-art-file-pdf">
          <FileText size={15} /> Syllabus.pdf
        </div>
        <div className="lp-art-file lp-art-file-doc">
          <FileText size={15} /> Timetable.docx
        </div>
        <div className="lp-art-file lp-art-file-img">
          <Layers size={15} /> Notes.jpg
        </div>
        <span className="lp-art-plus">
          <Plus size={16} />
        </span>
      </div>
    );
  }

  if (type === 'map') {
    return (
      <div className="lp-step-art lp-art-map">
        <span className="lp-art-node is-root">Semester 5</span>
        <span className="lp-art-node lp-art-node-a">Operating Systems</span>
        <span className="lp-art-node lp-art-node-b">DBMS</span>
        <span className="lp-art-node lp-art-node-c">Computer Networks</span>
        <span className="lp-art-node lp-art-node-d">Deadlocks</span>
        <span className="lp-art-node lp-art-node-e">Processes</span>
      </div>
    );
  }

  return (
    <div className="lp-step-art lp-art-tools">
      <span className="lp-art-tool">
        <BookOpen size={14} /> Notes
      </span>
      <span className="lp-art-tool">
        <Layers size={14} /> Flashcards
      </span>
      <span className="lp-art-tool">
        <ClipboardCheck size={14} /> Mock exam
      </span>
      <span className="lp-art-tool">
        <Code2 size={14} /> Code
      </span>
      <span className="lp-art-tool is-muted">
        <CalendarDays size={14} /> Plan
      </span>
    </div>
  );
}

function FeatureVisual({ type }) {
  if (type === 'notes') {
    return (
      <div className="lp-visual lp-visual-notes">
        <div className="lp-doc">
          <div className="lp-doc-head">
            <span className="lp-doc-label">Unit 3 · Deadlocks</span>
            <span className="lp-doc-chip">
              <Sparkles size={11} /> AI notes
            </span>
          </div>
          <h4>Why deadlocks happen</h4>
          <p>A deadlock needs four conditions to hold at the same time:</p>
          <ul>
            <li>Mutual exclusion of a resource</li>
            <li>Hold and wait by a process</li>
            <li>No preemption allowed</li>
            <li>Circular wait between processes</li>
          </ul>
          <div className="lp-doc-diagram">
            <span>P1</span>
            <i />
            <span>R1</span>
            <i />
            <span>P2</span>
            <i />
            <span>R2</span>
          </div>
          <p className="lp-doc-note">Break any one condition and the cycle can be resolved.</p>
        </div>
        <span className="lp-visual-float">
          <CheckCircle2 size={13} /> Generated in 8s
        </span>
      </div>
    );
  }

  if (type === 'flashcards') {
    return (
      <div className="lp-visual lp-visual-flash">
        <div className="lp-flash-stack">
          <div className="lp-flash-card lp-flash-card-back" />
          <div className="lp-flash-card lp-flash-card-mid" />
          <div className="lp-flash-card lp-flash-card-front">
            <div className="lp-flash-meta">
              <span>Calculus</span>
              <span>Card 4 / 12</span>
            </div>
            <p className="lp-flash-q">What is a derivative?</p>
            <p className="lp-flash-a">The slope of a curve at a single point.</p>
            <div className="lp-flash-rate">
              <span>Again</span>
              <span>Hard</span>
              <span className="is-good">Good</span>
            </div>
          </div>
        </div>
        <span className="lp-visual-float lp-visual-float-right">
          <Clock3 size={13} /> Next review in 3 days
        </span>
      </div>
    );
  }

  if (type === 'planner') {
    return (
      <div className="lp-visual lp-visual-planner">
        <div className="lp-plan-head">
          <div>
            <span className="lp-plan-label">This week</span>
            <strong>Finals in 18 days</strong>
          </div>
          <span className="lp-plan-badge">On track</span>
        </div>
        <div className="lp-plan-grid">
          {[
            ['Mon', 'OS · 45m'],
            ['Tue', 'DSA · 30m'],
            ['Wed', 'DBMS · 45m'],
            ['Thu', 'Mock test'],
            ['Fri', 'OS · 30m'],
            ['Sat', 'Review'],
            ['Sun', 'Rest'],
          ].map(([day, task], index) => (
            <div className={`lp-plan-day ${index === 3 ? 'is-test' : ''} ${index === 6 ? 'is-rest' : ''}`} key={day}>
              <span>{day}</span>
              <strong>{task}</strong>
            </div>
          ))}
        </div>
        <div className="lp-plan-foot">
          <span className="lp-plan-progress">
            <i style={{ width: '64%' }} />
          </span>
          <small>8 of 12 sessions done</small>
        </div>
      </div>
    );
  }

  if (type === 'banks') {
    return (
      <div className="lp-visual lp-visual-banks">
        <div className="lp-bank-card">
          <div className="lp-bank-head">
            <span className="lp-bank-tag">Unit 2 · Processes</span>
            <span className="lp-bank-marks">6 marks</span>
          </div>
          <p className="lp-bank-q">
            Explain why a deadlock can still occur when every process releases its resources after use.
          </p>
          <div className="lp-bank-answer">
            <span className="lp-bank-answer-label">
              <Sparkles size={11} /> Model answer
            </span>
            <p>
              Release after use removes one hold-and-wait case, but a circular wait can still form when
              processes acquire resources in different orders.
            </p>
          </div>
          <div className="lp-bank-actions">
            <span>Mark answer</span>
            <span className="is-primary">Generate another</span>
          </div>
        </div>
      </div>
    );
  }

  if (type === 'exams') {
    return (
      <div className="lp-visual lp-visual-exams">
        <div className="lp-exam-card">
          <div className="lp-exam-top">
            <span className="lp-exam-timer">
              <Timer size={14} /> 42:18
            </span>
            <span className="lp-exam-count">Question 7 of 20</span>
          </div>
          <p className="lp-exam-q">Which scheduling algorithm can starve a low-priority process indefinitely?</p>
          <div className="lp-exam-options">
            <span>A. First come, first served</span>
            <span>B. Round robin</span>
            <span className="is-picked">
              <Check size={12} /> C. Priority scheduling
            </span>
            <span>D. Shortest job first</span>
          </div>
          <div className="lp-exam-foot">
            <span>Flag for review</span>
            <span className="is-primary">Next question</span>
          </div>
        </div>
      </div>
    );
  }

  if (type === 'roadmaps') {
    return (
      <div className="lp-visual lp-visual-roadmaps">
        <div className="lp-roadmap">
          <div className="lp-roadmap-head">
            <span className="lp-roadmap-label">Backend engineer</span>
            <span className="lp-roadmap-time">14 weeks</span>
          </div>
          <div className="lp-roadmap-step is-done">
            <span className="lp-roadmap-dot">
              <Check size={11} />
            </span>
            <div>
              <strong>Python fundamentals</strong>
              <small>2 weeks · complete</small>
            </div>
          </div>
          <div className="lp-roadmap-step is-active">
            <span className="lp-roadmap-dot">2</span>
            <div>
              <strong>Data structures</strong>
              <small>3 weeks · in progress</small>
            </div>
          </div>
          <div className="lp-roadmap-step">
            <span className="lp-roadmap-dot">3</span>
            <div>
              <strong>APIs and databases</strong>
              <small>4 weeks · up next</small>
            </div>
          </div>
          <div className="lp-roadmap-step">
            <span className="lp-roadmap-dot">4</span>
            <div>
              <strong>System design</strong>
              <small>5 weeks · locked</small>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (type === 'placement') {
    return (
      <div className="lp-visual lp-visual-placement">
        <div className="lp-chat">
          <div className="lp-chat-head">
            <span className="lp-chat-avatar">AI</span>
            <div>
              <strong>Technical round</strong>
              <small>Question 3 of 8</small>
            </div>
            <span className="lp-chat-live">Live</span>
          </div>
          <div className="lp-chat-bubble is-bot">
            Walk me through the project on your resume and the hardest tradeoff you made.
          </div>
          <div className="lp-chat-bubble is-user">
            I built a study planner with offline storage. The hardest part was keeping the schedule
            responsive while the AI plan was still streaming.
          </div>
          <div className="lp-chat-feedback">
            <TrendingUp size={13} />
            <span>Strong start. Add one measurable outcome.</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="lp-visual lp-visual-coding">
      <div className="lp-code">
        <div className="lp-code-head">
          <span>
            <Code2 size={13} /> two_sum.py
          </span>
          <span className="lp-code-run">
            <Play size={11} /> Run
          </span>
        </div>
        <pre>
          <code>
            <span className="lp-code-key">def</span> <span className="lp-code-fn">two_sum</span>(nums, target):{'\n'}
            {'    '}seen = {'{}'}
            {'\n'}
            {'    '}
            <span className="lp-code-key">for</span> i, n <span className="lp-code-key">in</span> enumerate(nums):
            {'\n'}
            {'        '}
            <span className="lp-code-key">if</span> target - n <span className="lp-code-key">in</span> seen:
            {'\n'}
            {'            '}
            <span className="lp-code-key">return</span> [seen[target - n], i]{'\n'}
            {'        '}seen[n] = i
          </code>
        </pre>
        <div className="lp-code-result">
          <CheckCircle2 size={13} /> 2 / 2 tests passed
          <span>0.04s</span>
        </div>
      </div>
    </div>
  );
}

export default function Landing() {
  useDocumentTitle('The AI study companion that maps your semester');

  const navigate = useNavigate();
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileMenuCat, setMobileMenuCat] = useState('features');
  const [bannerOpen, setBannerOpen] = useState(true);
  const [openNavPanel, setOpenNavPanel] = useState(null); // 'features' | 'modes' | 'resources' | null
  const [activeFeature, setActiveFeature] = useState(FEATURES[0].id);
  const [openFaq, setOpenFaq] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const [retracted, setRetracted] = useState(false);

  const featureIndex = Math.max(
    0,
    FEATURES.findIndex((item) => item.id === activeFeature),
  );
  const feature = FEATURES[featureIndex] ?? FEATURES[0];

  const stepFeature = (delta) => {
    const nextIdx = (featureIndex + delta + FEATURES.length) % FEATURES.length;
    setActiveFeature(FEATURES[nextIdx].id);
  };

  useEffect(() => {
    const scroller = document.querySelector('.landing-scroll');
    const container = document.querySelector('.content-container');
    let lastTop = 0;
    const onScroll = () => {
      const top = Math.max(
        scroller?.scrollTop ?? 0,
        container?.scrollTop ?? 0,
        window.scrollY || 0,
      );
      setScrolled(top > 24);
      if (top > 180 && top > lastTop + 6) {
        setRetracted(true);
        setOpenNavPanel(null);
      } else if (top < lastTop - 6 || top <= 120) {
        setRetracted(false);
      }
      lastTop = top;
    };
    onScroll();
    const targets = [scroller, container].filter(Boolean);
    targets.forEach((target) => target.addEventListener('scroll', onScroll, { passive: true }));
    window.addEventListener('scroll', onScroll, { passive: true });
    const mq = window.matchMedia?.('(min-width: 901px)');
    const onBpChange = (e) => { if (e.matches) setMenuOpen(false); };
    mq?.addEventListener?.('change', onBpChange);
    return () => {
      targets.forEach((target) => target.removeEventListener('scroll', onScroll));
      window.removeEventListener('scroll', onScroll);
      mq?.removeEventListener?.('change', onBpChange);
    };
  }, []);

  useEffect(() => {
    const nodes = document.querySelectorAll('.landing .lp-reveal');
    if (!nodes.length) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      nodes.forEach((node) => node.classList.add('is-visible'));
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' },
    );
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, []);

  const go = (path) => {
    setMenuOpen(false);
    navigate(path);
  };

  const scrollTo = (id) => {
    setMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="landing-scroll">
      <div className={`landing ${bannerOpen ? 'has-banner' : ''}`}>
        {bannerOpen && (
          <div className="lp-announcement" role="region" aria-label="Announcement">
            <p>
              StudyMapper 2.0 is here with our StudyFetch-inspired workspace.{' '}
              <button type="button" onClick={() => go('/dashboard')}>
                Try it now ↗
              </button>
            </p>
            <button
              type="button"
              className="lp-announcement-close"
              aria-label="Dismiss announcement"
              onClick={() => setBannerOpen(false)}
            >
              <X size={14} />
            </button>
          </div>
        )}

        <header
          className={`lp-header ${scrolled ? 'is-scrolled' : ''} ${retracted && !menuOpen ? 'is-retracted' : ''}`}
          onMouseLeave={() => setOpenNavPanel(null)}
        >
          <div className="lp-header-inner">
            <button type="button" className="lp-brand" onClick={() => scrollTo('top')} aria-label="StudyMapper home">
              <BrandMark />
              <span className="lp-brand-name">StudyMapper</span>
            </button>

            <nav className="lp-nav" aria-label="Main navigation">
              {Object.entries(NAV_MENUS).map(([key, cfg]) => {
                const isOpen = openNavPanel === key;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`lp-nav-trigger ${isOpen ? 'is-open' : ''}`}
                    aria-expanded={isOpen}
                    onMouseEnter={() => setOpenNavPanel(key)}
                    onClick={() => setOpenNavPanel(isOpen ? null : key)}
                  >
                    <span>{cfg.label}</span>
                    <ChevronDown size={14} className="lp-nav-chevron" aria-hidden="true" />
                  </button>
                );
              })}
              <button
                type="button"
                onMouseEnter={() => setOpenNavPanel(null)}
                onClick={() => scrollTo('how')}
              >
                How it works
              </button>
            </nav>

            <div className="lp-header-actions">
              <button type="button" className="lp-btn lp-btn-ghost" onClick={() => go('/login')}>
                Log in
              </button>
              <button type="button" className="lp-btn lp-btn-dark" onClick={() => go('/dashboard')}>
                {user ? 'Open dashboard' : 'Start for free'}
                <ArrowUpRight size={15} />
              </button>
              <button
                type="button"
                className="lp-menu-toggle"
                aria-label={menuOpen ? 'Close menu' : 'Open menu'}
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((open) => !open)}
              >
                {menuOpen ? <X size={20} /> : <Menu size={20} />}
              </button>
            </div>
          </div>

          {/* Level-2 Mega-Menu Dropdown Panel (StudyFetch sfb-nav-panel) */}
          <div
            className="lp-nav-panel"
            data-open={openNavPanel ? 'true' : 'false'}
            role="region"
            aria-label={openNavPanel ? `${NAV_MENUS[openNavPanel]?.label} menu` : 'Submenu'}
          >
            {openNavPanel && (
              <div className="lp-nav-panel-grid">
                {NAV_MENUS[openNavPanel].sections.map((section) => (
                  <div key={section.heading} className="lp-nav-panel-section">
                    <span className="lp-nav-panel-heading">{section.heading}</span>
                    <div className="lp-nav-panel-items">
                      {section.items.map((item) => (
                        <button
                          key={item.title}
                          type="button"
                          className="lp-nav-panel-item"
                          onClick={() => {
                            setOpenNavPanel(null);
                            if (item.scroll) scrollTo(item.scroll);
                            else go(item.path);
                          }}
                        >
                          <span className="lp-nav-panel-icon">
                            <ModalityTileIcon kind={item.kind} size={36} />
                          </span>
                          <span className="lp-nav-panel-copy">
                            <strong>{item.title}</strong>
                            <small>{item.desc}</small>
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {menuOpen && (
            <div className="lp-mobile-menu" role="dialog" aria-label="Mobile navigation menu">
              <div className="lp-mobile-cat-list">
                {Object.entries(NAV_MENUS).map(([key, cfg]) => {
                  const isExpanded = mobileMenuCat === key;
                  return (
                    <div key={key} className="lp-mobile-cat">
                      <button
                        type="button"
                        className={`lp-mobile-cat-btn ${isExpanded ? 'is-open' : ''}`}
                        aria-expanded={isExpanded}
                        onClick={() => setMobileMenuCat(isExpanded ? null : key)}
                      >
                        <span>{cfg.label}</span>
                        <ChevronDown size={16} />
                      </button>
                      {isExpanded && (
                        <div className="lp-mobile-cat-items">
                          {cfg.sections.flatMap((s) => s.items).map((item) => (
                            <button
                              key={item.title}
                              type="button"
                              className="lp-mobile-subitem"
                              onClick={() => {
                                if (item.scroll) scrollTo(item.scroll);
                                else go(item.path);
                              }}
                            >
                              <ModalityTileIcon kind={item.kind} size={28} />
                              <span>
                                <strong>{item.title}</strong>
                                <small>{item.desc}</small>
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                <button type="button" className="lp-mobile-direct-link" onClick={() => scrollTo('how')}>
                  How it works
                </button>
              </div>
              <div className="lp-mobile-menu-actions">
                <button type="button" className="lp-btn lp-btn-outline" onClick={() => go('/login')}>
                  Log in
                </button>
                <button type="button" className="lp-btn lp-btn-dark" onClick={() => go('/dashboard')}>
                  {user ? 'Open dashboard' : 'Start for free'}
                  <ArrowUpRight size={15} />
                </button>
              </div>
            </div>
          )}
        </header>

        <main id="top">
          <section className="lp-hero">
            <div className="lp-hero-glow" aria-hidden="true" />
            <div className="lp-hero-doodle lp-hero-doodle--sound" style={{ '--doodle-rot': '-8deg' }} aria-hidden="true">
              <HeroPictographSvg type="sound" />
            </div>
            <div className="lp-hero-doodle lp-hero-doodle--slides" style={{ '--doodle-rot': '7deg' }} aria-hidden="true">
              <HeroPictographSvg type="slides" />
            </div>
            <div className="lp-hero-doodle lp-hero-doodle--cards" style={{ '--doodle-rot': '-5deg' }} aria-hidden="true">
              <HeroPictographSvg type="flashcards" />
            </div>
            <div className="lp-hero-doodle lp-hero-doodle--star" style={{ '--doodle-rot': '9deg' }} aria-hidden="true">
              <HeroPictographSvg type="star" />
            </div>
            <div className="lp-hero-inner">
              <div className="lp-hero-birds" aria-hidden="true">
                <HeroBirdsSvg />
              </div>
              <span className="lp-badge">
                <Sparkles size={13} />
                Your AI study companion
                <ArrowRight size={13} />
              </span>
              <h1>
                Learning that
                <br />
                <em>maps to you</em>
              </h1>
              <p className="lp-hero-sub">
                Turn any syllabus into notes, flashcards, mock exams, and a study plan that fits your
                real week.
              </p>
              <div className="lp-hero-ctas">
                <button type="button" className="lp-btn lp-btn-dark lp-btn-lg" onClick={() => go('/dashboard')}>
                  Start studying free
                  <ArrowRight size={16} />
                </button>
                <button type="button" className="lp-btn lp-btn-outline lp-btn-lg" onClick={() => scrollTo('how')}>
                  <Play size={14} />
                  See how it works
                </button>
              </div>
              <p className="lp-hero-micro">
                <Check size={13} /> Free to start
                <span />
                <Check size={13} /> Works offline
                <span />
                <Check size={13} /> Your data stays yours
              </p>
            </div>
            <HeroPreview />
          </section>

          <section className="lp-trust lp-reveal" aria-labelledby="lp-trust-title">
            <div className="lp-trust-head">
              <h2 id="lp-trust-title">Built for students who&apos;d rather understand than cram.</h2>
              <p>
                One map for the whole semester, with the tools to actually work through it.
              </p>
            </div>
            <div className="lp-trust-cards">
              <article className="lp-trust-card is-aqua">
                <span className="lp-trust-icon">
                  <Layers size={17} />
                </span>
                <strong>8+</strong>
                <span>study tools in one place</span>
                <div className="lp-trust-mini">
                  <span>Notes</span>
                  <span>Cards</span>
                  <span>Tests</span>
                </div>
              </article>
              <article className="lp-trust-card is-cream">
                <span className="lp-trust-icon">
                  <WifiOff size={17} />
                </span>
                <strong>100%</strong>
                <span>of your library stays on your device</span>
                <div className="lp-trust-device">
                  <span className="lp-trust-device-screen">
                    <CheckCircle2 size={18} />
                  </span>
                  <span>Offline ready</span>
                </div>
              </article>
              <article className="lp-trust-card is-lemon">
                <span className="lp-trust-icon">
                  <Sparkles size={17} />
                </span>
                <strong>24/7</strong>
                <span>AI help when you get stuck</span>
                <div className="lp-trust-mini">
                  <span>Explain</span>
                  <span>Hints</span>
                  <span>Summarise</span>
                </div>
              </article>
            </div>
          </section>

          <section className="lp-how lp-reveal" id="how" aria-labelledby="lp-how-title">
            <div className="lp-section-head">
              <h2 id="lp-how-title">
                From syllabus to study session <em>in seconds.</em>
              </h2>
              <p>
                Upload what you already have. StudyMapper does the sorting, sequencing, and
                scheduling before you open a single tab.
              </p>
            </div>
            <div className="lp-steps">
              <article className="lp-step">
                <span className="lp-step-num">01</span>
                <StepArt type="upload" />
                <h3>Add your syllabus</h3>
                <p>Drop in a PDF, a Word file, a photo of the board, or just type the topics.</p>
              </article>
              <article className="lp-step">
                <span className="lp-step-num">02</span>
                <StepArt type="map" />
                <h3>AI maps the semester</h3>
                <p>Units, topics, prerequisites, and a realistic plan ordered the way you should learn.</p>
              </article>
              <article className="lp-step">
                <span className="lp-step-num">03</span>
                <StepArt type="tools" />
                <h3>Study your way</h3>
                <p>Read the notes, drill the cards, sit a mock, or open the code editor.</p>
              </article>
            </div>
          </section>

          <section className="lp-features lp-reveal" id="features" aria-labelledby="lp-features-title">
            <div className="lp-section-head">
              <h2 id="lp-features-title">
                One map. <em>Every way</em> to learn.
              </h2>
              <p>
                The same topic, rebuilt as whatever your brain needs next: a clear explanation, a
                quick recall drill, or a timed test.
              </p>
            </div>

            <div className="lp-feature-tabs" role="tablist" aria-label="Study tools">
              {FEATURES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  id={`lp-tab-${item.id}`}
                  aria-selected={activeFeature === item.id}
                  aria-controls="lp-feature-panel"
                  className={`lp-feature-tab ${activeFeature === item.id ? 'is-active' : ''}`}
                  onClick={() => setActiveFeature(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Desktop StudyFetch Stacked Interactive Card Deck */}
            <div
              className="lp-stack-carousel"
              role="region"
              aria-roledescription="carousel"
              aria-label="Features carousel, use arrow keys to navigate"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  stepFeature(1);
                } else if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  stepFeature(-1);
                }
              }}
            >
              {FEATURES.map((item, idx) => {
                const offset = (idx - featureIndex + FEATURES.length) % FEATURES.length;
                const pos = offset <= 4 ? String(offset) : 'hidden';
                const isFront = offset === 0;
                return (
                  <article
                    key={item.id}
                    className={`lp-stack-card is-${item.tone}`}
                    data-pos={pos}
                    aria-hidden={!isFront}
                    onClick={() => {
                      if (!isFront) setActiveFeature(item.id);
                    }}
                  >
                    <div className="lp-feature-copy">
                      <span className="lp-feature-kicker">{item.kicker}</span>
                      <h3>{item.title}</h3>
                      <p>{item.body}</p>
                      <ul>
                        {item.points.map((point) => (
                          <li key={point}>
                            <Check size={14} />
                            {point}
                          </li>
                        ))}
                      </ul>
                      <div className="lp-feature-actions">
                        <button
                          type="button"
                          className="lp-btn lp-btn-dark"
                          tabIndex={isFront ? 0 : -1}
                          onClick={(e) => {
                            e.stopPropagation();
                            go(item.path);
                          }}
                        >
                          {item.cta}
                          <ArrowRight size={15} />
                        </button>
                        <button
                          type="button"
                          className="lp-text-link"
                          tabIndex={isFront ? 0 : -1}
                          onClick={(e) => {
                            e.stopPropagation();
                            go('/dashboard');
                          }}
                        >
                          Open the app
                          <ArrowUpRight size={13} />
                        </button>
                      </div>
                    </div>
                    <div className="lp-feature-visual-wrap">
                      <FeatureVisual type={item.visual} />
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Mobile / Tablet Single Active Stage */}
            <div
              className={`lp-feature-stage lp-stack-mobile-only is-${feature.tone}`}
              id="lp-feature-panel"
              role="tabpanel"
              aria-labelledby={`lp-tab-${feature.id}`}
            >
              <div className="lp-feature-copy">
                <span className="lp-feature-kicker">{feature.kicker}</span>
                <h3>{feature.title}</h3>
                <p>{feature.body}</p>
                <ul>
                  {feature.points.map((point) => (
                    <li key={point}>
                      <Check size={14} />
                      {point}
                    </li>
                  ))}
                </ul>
                <div className="lp-feature-actions">
                  <button type="button" className="lp-btn lp-btn-dark" onClick={() => go(feature.path)}>
                    {feature.cta}
                    <ArrowRight size={15} />
                  </button>
                  <button type="button" className="lp-text-link" onClick={() => go('/dashboard')}>
                    Open the app
                    <ArrowUpRight size={13} />
                  </button>
                </div>
              </div>
              <div className="lp-feature-visual-wrap">
                <FeatureVisual type={feature.visual} />
              </div>
            </div>
          </section>

          <section className="lp-proof" aria-labelledby="lp-proof-title">
            <div className="lp-proof-inner">
              <h2 id="lp-proof-title">
                Study less. <em>Understand more.</em>
              </h2>
              <p className="lp-proof-sub">
                StudyMapper is built on the study methods that already work. It just removes the
                setup work that stops most people from using them.
              </p>
              <div className="lp-proof-stats">
                <div className="lp-proof-stat">
                  <strong>8+</strong>
                  <span>ways to revisit the same topic</span>
                </div>
                <div className="lp-proof-stat">
                  <strong>100%</strong>
                  <span>of your library stored locally</span>
                </div>
                <div className="lp-proof-stat">
                  <strong>24/7</strong>
                  <span>help the moment you are stuck</span>
                </div>
              </div>
              <p className="lp-proof-foot">
                Grounded in retrieval practice, spaced repetition, and adaptive planning. No cloud
                account required.
              </p>
            </div>
          </section>

          <section className="lp-offline lp-reveal" id="offline" aria-labelledby="lp-offline-title">
            <div className="lp-offline-copy">
              <h2 id="lp-offline-title">
                Your notes shouldn&apos;t need <em>the cloud.</em>
              </h2>
              <p>
                Subjects, notes, cards, and progress live in your browser. A dead Wi-Fi signal should
                not end a study session.
              </p>
              <ul className="lp-offline-list">
                <li>
                  <Check size={15} /> Works on a train, a flight, or campus Wi-Fi that gave up
                </li>
                <li>
                  <Check size={15} /> Your library stays on your device with IndexedDB
                </li>
                <li>
                  <Check size={15} /> Export your study plan to your calendar
                </li>
              </ul>
              <button type="button" className="lp-btn lp-btn-dark" onClick={() => go('/dashboard')}>
                Open the app
                <ArrowRight size={15} />
              </button>
            </div>
            <div className="lp-offline-visual" aria-hidden="true">
              <div className="lp-device">
                <div className="lp-device-top">
                  <span className="lp-device-camera" />
                  <span className="lp-device-time">9:41</span>
                  <WifiOff size={13} />
                </div>
                <div className="lp-device-screen">
                  <span className="lp-device-badge">
                    <CheckCircle2 size={13} /> Offline ready
                  </span>
                  <p className="lp-device-title">Operating Systems</p>
                  <div className="lp-device-row is-done">
                    <span>
                      <Check size={10} />
                    </span>
                    Deadlocks
                    <small>Reviewed</small>
                  </div>
                  <div className="lp-device-row">
                    <span>
                      <BookOpen size={10} />
                    </span>
                    Memory management
                    <small>12 cards</small>
                  </div>
                  <div className="lp-device-row">
                    <span>
                      <ClipboardCheck size={10} />
                    </span>
                    Mock exam
                    <small>20 questions</small>
                  </div>
                </div>
              </div>
              <span className="lp-offline-note">
                <CheckCircle2 size={14} /> Synced to this device
              </span>
            </div>
          </section>

          <section className="lp-faq lp-reveal" id="faq" aria-labelledby="lp-faq-title">
            <div className="lp-faq-head">
              <h2 id="lp-faq-title">
                Got questions?
                <br />
                <em>Good. Ask away.</em>
              </h2>
              <p>Here is what students usually want to know before they start.</p>
              <button type="button" className="lp-btn lp-btn-outline" onClick={() => go('/support')}>
                <MessageSquare size={15} />
                Talk to support
              </button>
            </div>
            <div className="lp-faq-list">
              {FAQS.map((item, index) => {
                const isOpen = openFaq === index;
                return (
                  <div className={`lp-faq-item ${isOpen ? 'is-open' : ''}`} key={item.q}>
                    <button
                      type="button"
                      className="lp-faq-question"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? -1 : index)}
                    >
                      <span>{item.q}</span>
                      <ChevronDown size={18} />
                    </button>
                    <div className="lp-faq-answer" hidden={!isOpen}>
                      <p>{item.a}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="lp-personas lp-reveal" aria-labelledby="lp-personas-title">
            <div className="lp-personas-head">
              <h2 id="lp-personas-title">
                Built for the way <em>you actually study.</em>
              </h2>
            </div>
            <div className="lp-persona-grid">
              <article className="lp-persona-card">
                <span className="lp-persona-tag">Semester mode</span>
                <p>
                  Six subjects, three deadlines, one map. Every syllabus becomes a topic list you can
                  actually finish.
                </p>
                <span className="lp-persona-foot">
                  <BookOpen size={14} /> For the full course load
                </span>
              </article>
              <article className="lp-persona-card is-featured">
                <span className="lp-persona-tag">Placement season</span>
                <p>
                  Aptitude drills, technical rounds, HR answers, and code that runs against real
                  tests. Practise the whole loop before the first interview.
                </p>
                <span className="lp-persona-foot">
                  <TrendingUp size={14} /> For the offer you want
                </span>
              </article>
              <article className="lp-persona-card">
                <span className="lp-persona-tag">The night before</span>
                <p>
                  When time is short, the planner surfaces what matters tonight and quietly drops
                  what can wait until the weekend.
                </p>
                <span className="lp-persona-foot">
                  <Timer size={14} /> For the deadline you have
                </span>
              </article>
            </div>
          </section>

          <section className="lp-cta lp-reveal" aria-labelledby="lp-cta-title">
            <div className="lp-cta-card">
              <span className="lp-cta-doodle" aria-hidden="true">
                <Sparkles size={18} />
              </span>
              <h2 id="lp-cta-title">
                Ready to map <em>your semester?</em>
              </h2>
              <p>Start with one subject. The rest of the map builds itself.</p>
              <div className="lp-cta-actions">
                <button type="button" className="lp-btn lp-btn-dark lp-btn-lg" onClick={() => go('/dashboard')}>
                  Start studying free
                  <ArrowRight size={16} />
                </button>
                <button type="button" className="lp-btn lp-btn-outline lp-btn-lg" onClick={() => scrollTo('features')}>
                  Browse the tools
                </button>
              </div>
            </div>
          </section>
        </main>

        <footer className="lp-footer">
          <div className="lp-footer-top">
            <div className="lp-footer-brand">
              <button type="button" className="lp-brand" onClick={() => scrollTo('top')} aria-label="StudyMapper home">
                <BrandMark />
                <span className="lp-brand-name">StudyMapper</span>
              </button>
              <p>
                An AI study companion that turns the syllabus you were given into the semester you
                can actually handle.
              </p>
              <span className="lp-footer-note">
                <CheckCircle2 size={13} /> Offline-first by design
              </span>
            </div>
            <div className="lp-footer-col">
              <strong>Product</strong>
              <button type="button" onClick={() => scrollTo('features')}>Features</button>
              <button type="button" onClick={() => go('/planner')}>Study planner</button>
              <button type="button" onClick={() => go('/qb/create')}>Question banks</button>
              <button type="button" onClick={() => go('/dashboard')}>Dashboard</button>
            </div>
            <div className="lp-footer-col">
              <strong>Learn</strong>
              <button type="button" onClick={() => go('/roadmap')}>Skill roadmaps</button>
              <button type="button" onClick={() => go('/placement')}>Placement prep</button>
              <button type="button" onClick={() => go('/coding')}>Coding practice</button>
              <button type="button" onClick={() => go('/create')}>Create a subject</button>
            </div>
            <div className="lp-footer-col">
              <strong>Support</strong>
              <button type="button" onClick={() => go('/help')}>Help center</button>
              <button type="button" onClick={() => go('/support')}>Contact support</button>
              <button type="button" onClick={() => go('/privacy-policy')}>Privacy policy</button>
              <button type="button" onClick={() => go('/terms-and-conditions')}>Terms</button>
            </div>
          </div>
          <div className="lp-footer-bottom">
            <span>© {new Date().getFullYear()} StudyMapper. Built for learners.</span>
            <span className="lp-footer-status">
              <span className="lp-status-dot" /> Your data stays on your device
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}
