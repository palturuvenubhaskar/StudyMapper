import { lazy, Suspense, useState, useEffect, useLayoutEffect } from 'react';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { ToastProvider } from './components/ToastProvider/ToastProvider';
import { ThemeProvider } from './context/ThemeProvider';
import { PlacementStateProvider } from './context/PlacementStateContext';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './context/authState';
import { getTopicById } from './data/repository';
import { AudioRecapProvider } from './components/AudioRecapPlayer/AudioRecapContext';
import PersistentMiniPlayer from './components/AudioRecapPlayer/PersistentMiniPlayer';
import Dashboard from './pages/Dashboard/Dashboard';
import Landing from './pages/Landing/Landing';
import { InlineLoading } from './components/Loading/InlineLoading';
import { routeLoaders } from './routes/routeLoaders';
import { prefetchNavRoutes, prefetchAIAssistant } from './utils/prefetch';

import Sidebar from './components/Sidebar/Sidebar';
import HomeTopbar from './components/HomeTopbar/HomeTopbar';
import CommandPalette from './components/CommandPalette/CommandPalette';
import MobileHeader from './components/MobileHeader/MobileHeader';
import MobileNav from './components/MobileNav/MobileNav';

import { ErrorBoundary } from './components/ErrorBoundary/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator/OfflineIndicator';
import { CookieConsentBanner } from './components/CookieConsent/CookieConsentBanner';
import { CookiePreferencesModal } from './components/CookieConsent/CookiePreferencesModal';
import { useCookieConsent } from './hooks/useCookieConsent';
import { useMediaQuery } from './hooks/useMediaQuery';

const lazyNamed = (loader, name) => lazy(() => loader().then((module) => ({ default: module[name] })));

const CreateSubject = lazy(routeLoaders.createSubject);
const SubjectView = lazy(routeLoaders.subjectView);
const TopicStudy = lazy(routeLoaders.topicStudy);
const FlashcardsStudy = lazy(routeLoaders.flashcardsStudy);
const SpacedHub = lazy(routeLoaders.spacedHub);
const SearchPage = lazy(routeLoaders.searchPage);
const BookmarksPage = lazy(routeLoaders.bookmarksPage);
const CreateQuestionBank = lazy(routeLoaders.createQuestionBank);
const QuestionBankView = lazy(routeLoaders.questionBankView);
const MockExamSetup = lazy(routeLoaders.mockExamSetup);
const MockExamSession = lazy(routeLoaders.mockExamSession);
const MockExamResults = lazy(routeLoaders.mockExamResults);
const SkillRoadmap = lazy(routeLoaders.skillRoadmap);
const Placement = lazy(routeLoaders.placement);
const AptitudePractice = lazy(routeLoaders.aptitudePractice);
const TechnicalInterview = lazy(routeLoaders.technicalInterview);
const HRInterview = lazy(routeLoaders.hrInterview);
const LearnMode = lazy(routeLoaders.learnMode);
const CodingPractice = lazy(routeLoaders.codingPractice);
const CodingWorkspace = lazy(routeLoaders.codingWorkspace);
const LearningWorkspace = lazy(routeLoaders.learningWorkspace);
const StudyPlanner = lazy(routeLoaders.studyPlanner);
const LiveLecture = lazy(routeLoaders.liveLecture);
const Arcade = lazy(routeLoaders.arcade);
const Roleplay = lazy(routeLoaders.roleplay);
const AIAssistant = lazy(routeLoaders.aiAssistant);
const Login = lazy(routeLoaders.login);

const PrivacyPolicy = lazyNamed(routeLoaders.privacyPolicy, 'PrivacyPolicy');
const TermsAndConditions = lazyNamed(routeLoaders.termsAndConditions, 'TermsAndConditions');
const CookiePolicy = lazyNamed(routeLoaders.cookiePolicy, 'CookiePolicy');
const Disclaimer = lazyNamed(routeLoaders.disclaimer, 'Disclaimer');
const SecurityPolicy = lazyNamed(routeLoaders.securityPolicy, 'SecurityPolicy');
const CommunityGuidelines = lazyNamed(routeLoaders.communityGuidelines, 'CommunityGuidelines');

const ForgotPassword = lazyNamed(routeLoaders.forgotPassword, 'ForgotPassword');
const ResetPassword = lazyNamed(routeLoaders.resetPassword, 'ResetPassword');

const AccountSettings = lazyNamed(routeLoaders.accountSettings, 'AccountSettings');
const Support = lazyNamed(routeLoaders.support, 'Support');
const HelpCenter = lazyNamed(routeLoaders.helpCenter, 'HelpCenter');
const HelpArticle = lazyNamed(routeLoaders.helpArticle, 'HelpArticle');

const NotFound = lazyNamed(routeLoaders.notFound, 'NotFound');
const Forbidden = lazyNamed(routeLoaders.forbidden, 'Forbidden');
const InternalError = lazyNamed(routeLoaders.internalError, 'InternalError');
const Maintenance = lazyNamed(routeLoaders.maintenance, 'Maintenance');
const Offline = lazyNamed(routeLoaders.offline, 'Offline');

function ScrollToTop() {
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    // The app shell scrolls inside .main-content-wrapper (desktop) or
    // .content-container (mobile), not the window.
    const scrollers = [
      document.querySelector('.landing-scroll'),
      document.querySelector('.main-content-wrapper'),
      document.querySelector('.content-container'),
      document.scrollingElement,
    ];
    scrollers.forEach((node) => {
      if (node) node.scrollTop = 0;
    });
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}

function AppContent() {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const location = useLocation();
  const isDesktop = useMediaQuery('(min-width: 769px)');
  const isLoginPage = location.pathname === '/login' || location.pathname === '/forgot-password' || location.pathname === '/reset-password';
  const isLandingPage = location.pathname === '/';
  const isAppPage = !isLoginPage && !isLandingPage;

  const { 
    consent, 
    isBannerVisible, 
    acceptAll, 
    rejectNonEssential, 
    updateConsent,
    dismissBanner 
  } = useCookieConsent();

  const { user } = useAuth() || {};
  const [showCookiePrefs, setShowCookiePrefs] = useState(false);
  const [currentActivity, setCurrentActivity] = useState('general');
  const [currentTopic, setCurrentTopic] = useState(null);

  useEffect(() => {
    const handler = () => setShowCookiePrefs(true);
    window.addEventListener('openCookiePrefs', handler);
    return () => window.removeEventListener('openCookiePrefs', handler);
  }, []);

  // Warm the route chunks while the browser is idle so screen changes are instant.
  useEffect(() => {
    prefetchNavRoutes();
    const idle = window.setTimeout(prefetchAIAssistant, 2500);
    return () => window.clearTimeout(idle);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Detect current activity and topic based on URL
  useEffect(() => {
    let cancelled = false;
    const path = location.pathname;

    if (path === '/' || path === '/dashboard') {
      setCurrentActivity('general');
      setCurrentTopic(null);
    } else if (path.startsWith('/coding')) {
      setCurrentActivity('coding');
      setCurrentTopic(null);
    } else if (path.startsWith('/placement')) {
      setCurrentActivity('placement');
      setCurrentTopic(null);
    } else if (path === '/planner') {
      setCurrentActivity('planning');
      setCurrentTopic(null);
    } else if (path.startsWith('/flashcards') || /^\/topic\/[^/]+\/flashcards/.test(path)) {
      setCurrentActivity('flashcards');
      const topicMatch = /^\/topic\/([^/]+)\/flashcards/.exec(path);
      if (topicMatch?.[1]) {
        setCurrentTopic(null);
        getTopicById(topicMatch[1])
          .then((topic) => {
            if (!cancelled) setCurrentTopic(topic?.title || null);
          })
          .catch(() => {
            if (!cancelled) setCurrentTopic(null);
          });
      } else {
        setCurrentTopic(null);
      }
    } else if (path.startsWith('/topic/')) {
      setCurrentActivity('topic');
      const topicId = path.slice('/topic/'.length).split('/')[0];
      setCurrentTopic(null);
      if (topicId) {
        getTopicById(topicId)
          .then((topic) => {
            if (!cancelled) setCurrentTopic(topic?.title || null);
          })
          .catch(() => {
            if (!cancelled) setCurrentTopic(null);
          });
      }
    } else if (path.startsWith('/subject/')) {
      setCurrentActivity('subject');
      setCurrentTopic(null);
    } else {
      setCurrentActivity('general');
      setCurrentTopic(null);
    }

    return () => {
      cancelled = true;
    };
  }, [location.pathname]);

  return (
    <ErrorBoundary>
      <ScrollToTop />
      <div className={`app-layout ${isLandingPage || isLoginPage ? 'landing-mode' : ''}`}>
        <a className="skip-link" href="#main-content">Skip to content</a>
        <OfflineIndicator />
        {isAppPage && (
          <Sidebar
            onSearchClick={() => setIsSearchOpen(true)}
            isCollapsed={isSidebarCollapsed}
            onToggleCollapse={() => setIsSidebarCollapsed((c) => !c)}
          />
        )}
        {isAppPage && <MobileHeader onSearchClick={() => setIsSearchOpen(true)} />}
        <div className={`content-container ${isAppPage && isSidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
          <main
            id="main-content"
            tabIndex={-1}
            className={`main-content-wrapper no-right-sidebar ${isLoginPage || isLandingPage ? 'full-width' : ''}`}
          >
            {isAppPage && isDesktop && (
              <HomeTopbar
                isSidebarCollapsed={isSidebarCollapsed}
                onToggleSidebar={() => setIsSidebarCollapsed((c) => !c)}
                onSearchClick={() => setIsSearchOpen(true)}
              />
            )}
            <Suspense fallback={<div className="route-loading"><InlineLoading text="Loading…" size="md" /></div>}>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/login" element={<Login />} />
              <Route path="/create" element={<CreateSubject />} />
              <Route path="/subject/:subjectId" element={<SubjectView />} />
              <Route path="/topic/:topicId" element={<TopicStudy />} />
              <Route path="/topic/:topicId/flashcards" element={<FlashcardsStudy />} />
              <Route path="/flashcards" element={<SpacedHub />} />
              <Route path="/search" element={<SearchPage />} />
              <Route path="/bookmarks" element={<BookmarksPage />} />
              <Route path="/subject/:subjectId/qb/create" element={<CreateQuestionBank />} />
              <Route path="/qb/create" element={<CreateQuestionBank />} />
              <Route path="/qb/:bankId" element={<QuestionBankView />} />
              {/* Mock Exam */}
              <Route path="/mock-exam/setup/:bankId" element={<MockExamSetup />} />
              <Route path="/mock-exam/session/:bankId" element={<MockExamSession />} />
              <Route path="/mock-exam/results/:examId" element={<MockExamResults />} />
              {/* AI Career Features */}
              <Route path="/roadmap" element={<SkillRoadmap />} />
              <Route path="/roadmap/:roadmapId" element={<SkillRoadmap />} />
              <Route path="/placement" element={<Placement />} />
              <Route path="/placement/:categoryId/learn" element={<LearnMode />} />
              <Route path="/placement/:categoryId/learn/:topicId" element={<LearnMode />} />
              <Route path="/placement/aptitude" element={<AptitudePractice />} />
              <Route path="/placement/aptitude/test" element={<AptitudePractice />} />
              <Route path="/placement/technical" element={<TechnicalInterview />} />
              <Route path="/placement/technical/test" element={<TechnicalInterview />} />
              <Route path="/placement/hr" element={<HRInterview />} />
              <Route path="/placement/hr/test" element={<HRInterview />} />
              <Route path="/coding" element={<CodingPractice />} />
              <Route path="/coding/workspace/:problemId" element={<CodingWorkspace />} />
              <Route path="/coding/learning/:lessonId" element={<LearningWorkspace />} />
              <Route path="/planner" element={<StudyPlanner />} />
              <Route path="/live-lecture" element={<LiveLecture />} />
              <Route path="/arcade" element={<Arcade />} />
              <Route path="/roleplay" element={<Roleplay />} />

              {/* Legal Routes */}
              <Route path="/privacy-policy" element={<PrivacyPolicy />} />
              <Route path="/terms-and-conditions" element={<TermsAndConditions />} />
              <Route path="/cookie-policy" element={<CookiePolicy />} />
              <Route path="/disclaimer" element={<Disclaimer />} />
              <Route path="/security" element={<SecurityPolicy />} />
              <Route path="/community-guidelines" element={<CommunityGuidelines />} />

              {/* Auth Routes */}
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />

              {/* Settings & Support */}
              <Route path="/settings/*" element={<AccountSettings />} />
              <Route path="/support" element={<Support />} />
              <Route path="/help" element={<HelpCenter />} />
              <Route path="/help/:articleId" element={<HelpArticle />} />

              {/* Error Routes */}
              <Route path="/403" element={<Forbidden />} />
              <Route path="/500" element={<InternalError />} />
              <Route path="/maintenance" element={<Maintenance />} />
              <Route path="/offline" element={<Offline />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
            </Suspense>
          </main>
        </div>
        {isAppPage && <MobileNav />}
        {isAppPage && (
          <Suspense fallback={null}>
            <AIAssistant
              userId={user?.id || 'guest'}
              currentActivity={currentActivity}
              currentTopic={currentTopic}
            />
          </Suspense>
        )}
        <PersistentMiniPlayer />

        <CommandPalette isOpen={isSearchOpen} onClose={setIsSearchOpen} />

        <CookieConsentBanner
          isVisible={isBannerVisible}
          onAcceptAll={acceptAll}
          onRejectNonEssential={rejectNonEssential}
          onOpenPreferences={() => setShowCookiePrefs(true)}
          onDismiss={dismissBanner}
        />

        <CookiePreferencesModal
          isOpen={showCookiePrefs}
          onClose={() => setShowCookiePrefs(false)}
          currentConsent={consent}
          onSave={updateConsent}
        />
      </div>
    </ErrorBoundary>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <PlacementStateProvider>
              <AudioRecapProvider>
                <AppContent />
              </AudioRecapProvider>
            </PlacementStateProvider>
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
