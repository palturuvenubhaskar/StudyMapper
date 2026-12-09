import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getCodingProblem, updateCodingProblem, upsertCodingProblem } from '../../data/repository';
import {
  generateCodeReviewPrompt,
  generateCodingProblemPrompt,
  extractJson,
  parsePartialJsonObject,
  callOpenRouterStream,
  formatAIError,
} from '../../core/api/aiService';
import { useToast } from '../../components/ToastProvider/toastContext';
import { ConfirmDialog } from '../../components/ConfirmDialog/ConfirmDialog';
import { ArrowLeft, ChevronRight, CheckCircle2, FileText, Code2, Terminal, Loader } from 'lucide-react';
import { awardXP } from '../../core/gamification/xpEngine';
import { updateQuestProgress } from '../../core/gamification/dailyQuests';
import { updateWeeklyChallengeProgress } from '../../core/gamification/weeklyChallenges';
import { checkAchievements } from '../../core/gamification/achievementChecker';
import { logEvent } from '../../core/analytics/tracker';

import { Group as PanelGroup, Panel, Separator as PanelResizeHandle } from 'react-resizable-panels';
import { usePyodide } from './hooks/usePyodide';
import { useTestRunner } from './hooks/useTestRunner';
import { problems as localProblems } from './data/problemTestCases';

import ProblemPanel from './components/ProblemPanel';
import CodeEditorPanel from './components/CodeEditorPanel';
import TestCasePanel from './components/TestCasePanel';
import SubmissionModal from './components/SubmissionModal';
import AITutorDrawer from './components/AITutorDrawer';
import { useMainPaneCompact } from '../../hooks/useMainPaneCompact';

import './CodingPractice.css';
import './PracticeWorkspace.css';

const MOBILE_MAX_WIDTH = 900;
const WANDBOX_LANGUAGES = new Set(['C', 'C++', 'Java', 'JavaScript']);

const getStarterCode = (starterCode, language) => {
  if (!starterCode || !language) return '';
  return starterCode[language] ?? starterCode[String(language).toLowerCase()] ?? '';
};

export default function CodingWorkspace() {
  const { problemId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [problem, setProblem] = useState(null);
  const [code, setCode] = useState('');
  const [language, setLanguage] = useState('Python');
  const [loading, setLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState(null);
  const generationStartedRef = useRef(false);

  // AI Tutor State
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiMode, setAiMode] = useState('review');
  const [aiAnalyzing, setAiAnalyzing] = useState(false);
  const [aiStreamContent, setAiStreamContent] = useState('');
  const [aiError, setAiError] = useState(null);

  // Submission & Reset State
  const [showSubmissionModal, setShowSubmissionModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitResults, setSubmitResults] = useState([]);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  // Layout State
  const isMobile = useMainPaneCompact(MOBILE_MAX_WIDTH);
  const [activeTab, setActiveTab] = useState('problem');
  const [testsCollapsed, setTestsCollapsed] = useState(false);

  // Local Execution Hooks
  const pyodideConfig = usePyodide();
  const { results, status, runTime, runTests, reset: resetTests } = useTestRunner(pyodideConfig);

  const persistProblem = useCallback(async (changes, snapshotProblem = null) => {
    const base = snapshotProblem || problem;
    if (!base) return;
    try {
      await upsertCodingProblem(problemId, 'guest', {
        title: base.title,
        statement: base.statement || '',
        constraints: base.constraints || '',
        sample_input: base.sample_input || '',
        sample_output: base.sample_output || '',
        explanation: base.explanation || '',
        hints: base.hints || '',
        test_cases: base.test_cases || '',
        language: changes.language || base.language || language,
        topic: base.topic || 'General',
        difficulty: base.difficulty || 'Easy',
        status: base.status || 'unsolved',
        ...changes,
      });
    } catch {
      // Ignore storage errors if DB is unavailable
    }
  }, [problem, problemId, language]);

  const streamGenerateProblem = useCallback(async (pRecord) => {
    if (generationStartedRef.current) return;
    generationStartedRef.current = true;
    setIsGenerating(true);
    setGenerationError(null);

    try {
      const messages = generateCodingProblemPrompt(
        pRecord.language, pRecord.topic, pRecord.difficulty
      );

      let lastStreamUpdate = 0;
      const fullText = await callOpenRouterStream(messages, (textSoFar) => {
        const now = Date.now();
        if (now - lastStreamUpdate < 200) return;
        lastStreamUpdate = now;
        const partial = parsePartialJsonObject(textSoFar);
        if (partial && Object.keys(partial).length > 0) {
          setProblem(prev => ({
            ...prev,
            title: partial.title || prev.title,
            statement: partial.statement || prev.statement,
            constraints: partial.constraints || prev.constraints,
            sample_input: partial.sample_input || prev.sample_input,
            sample_output: partial.sample_output || prev.sample_output,
            explanation: partial.explanation || prev.explanation,
            hints: partial.hints || prev.hints,
          }));
        }
      });

      let parsed = extractJson(fullText);
      if (!parsed || !parsed.title) {
        parsed = parsePartialJsonObject(fullText);
      }
      if (parsed && parsed.title) {
        const updates = {
          title: parsed.title,
          statement: parsed.statement || '',
          constraints: parsed.constraints || '',
          sample_input: parsed.sample_input || '',
          sample_output: parsed.sample_output || '',
          explanation: parsed.explanation || '',
          hints: parsed.hints || '',
          test_cases: parsed.test_cases || '',
          status: 'unsolved',
        };
        await updateCodingProblem(pRecord.id, updates);
        setProblem(prev => ({ ...prev, ...updates }));
        toast('Problem generated!', 'success');
      } else {
        setGenerationError('The AI response was incomplete. Try again to build this problem.');
        await updateCodingProblem(pRecord.id, { status: 'unsolved' });
        setProblem(prev => ({ ...prev, status: 'unsolved' }));
      }
    } catch (err) {
      console.error('Generation failed:', err);
      setGenerationError(formatAIError(err));
      await updateCodingProblem(pRecord.id, { status: 'unsolved' });
      setProblem(prev => ({ ...prev, status: 'unsolved' }));
    }
    setIsGenerating(false);
  }, [toast]);

  const streamGenerateRef = useRef(streamGenerateProblem);
  streamGenerateRef.current = streamGenerateProblem;
  const prevLanguageRef = useRef(language);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    generationStartedRef.current = false;
    setIsGenerating(false);
    setGenerationError(null);
    setAiDrawerOpen(false);
    setAiStreamContent('');
    setAiError(null);
    setShowSubmissionModal(false);
    setSubmitResults([]);
    setShowResetConfirm(false);
    resetTests();

    (async () => {
      const localProblem = localProblems.find(p => p.id === problemId);

      let pRecord = null;
      try {
        pRecord = await getCodingProblem(problemId);
      } catch (err) {
        console.error('Failed to load coding problem:', err);
      }
      if (cancelled) return;

      if (!localProblem && !pRecord) {
        toast('Problem not found', 'error');
        navigate('/coding');
        return;
      }

      const mergedProblem = {
        ...(pRecord || {}),
        ...(localProblem || {}),
        status: pRecord?.status || 'unsolved',
      };

      const loadedLanguage = pRecord?.language || 'Python';
      prevLanguageRef.current = loadedLanguage;

      setProblem(mergedProblem);
      setLanguage(loadedLanguage);

      const savedCode = pRecord?.user_code;
      const starterCode = getStarterCode(localProblem?.starterCode, loadedLanguage);
      setCode(savedCode || starterCode);

      setLoading(false);

      if (pRecord && pRecord.status === 'generating') {
        streamGenerateRef.current(pRecord);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [problemId, navigate, toast, resetTests]);

  useEffect(() => {
    const previousLanguage = prevLanguageRef.current;
    if (previousLanguage === language) return;
    prevLanguageRef.current = language;

    setCode(current => {
      const previousStarter = getStarterCode(problem?.starterCode, previousLanguage);
      const untouched = !current.trim() || current === previousStarter;
      return untouched ? getStarterCode(problem?.starterCode, language) : current;
    });

    updateCodingProblem(problemId, { language }).catch(() => {});
  }, [language, problemId, problem?.starterCode]);

  const getTestCases = (includeHidden) => {
    let tests = [];
    if (problem.publicTestCases) {
      tests = [...problem.publicTestCases];
      if (includeHidden && problem.hiddenTestCases) {
        tests = [...tests, ...problem.hiddenTestCases];
      }
    }

    if (tests.length === 0) {
      const tc = problem.test_cases_json || problem.test_cases;
      if (tc) {
        try {
          const tcArr = typeof tc === 'string' ? JSON.parse(tc) : tc;
          if (Array.isArray(tcArr)) tests = tcArr;
        } catch {
          // Ignore malformed JSON
        }
      }
    }

    if (tests.length === 0 && problem.sample_input && (problem.sample_output || problem.expected_output)) {
      tests = [{
        input: problem.sample_input,
        expected: problem.sample_output || problem.expected_output,
        expected_output: problem.sample_output || problem.expected_output,
        is_hidden: false,
        isHidden: false,
      }];
    }

    return includeHidden ? tests : tests.filter(t => !t.isHidden && !t.is_hidden);
  };

  const handleRunTests = async () => {
    if (!code.trim()) { toast('Write some code first', 'error'); return; }

    if (language === 'Python' && !pyodideConfig.pyodide) {
      toast('Python is still loading — try again in a moment.', 'warning');
      return;
    }

    await persistProblem({ user_code: code, language });

    const publicTests = getTestCases(false);
    if (publicTests.length === 0) {
      toast('No visible test cases found for this problem', 'warning');
      return;
    }

    if (testsCollapsed) setTestsCollapsed(false);
    await runTests(code, publicTests, language);

    if (isMobile) setActiveTab('tests');
  };

  const handleSubmit = async () => {
    if (!code.trim()) { toast('Write some code first', 'error'); return; }

    if (language === 'Python' && !pyodideConfig.pyodide) {
      toast('Python is still loading — try again in a moment.', 'warning');
      return;
    }

    setIsSubmitting(true);
    setShowSubmissionModal(true);
    setSubmitResults([]);

    await persistProblem({ user_code: code, language });

    const allTests = getTestCases(true);
    if (allTests.length === 0) {
      toast('No test cases found for this problem', 'warning');
      setIsSubmitting(false);
      setShowSubmissionModal(false);
      return;
    }

    await runTests(code, allTests, language, (currentResults) => {
      setSubmitResults([...currentResults]);
    });

    setIsSubmitting(false);
  };

  useEffect(() => {
    const passedCount = submitResults.filter(r => r.passed).length;
    const totalCount = submitResults.length;

    if (!isSubmitting && submitResults.length > 0 && passedCount === totalCount && problem && problem.status !== 'solved') {
      (async () => {
        try {
          await persistProblem({ status: 'solved', user_code: code, language }, problem);
          setProblem(prev => ({ ...prev, status: 'solved' }));

          await awardXP('guest', 100, 'coding_problem', problemId);
          await updateQuestProgress('guest', 'solve_code', 1);
          await updateWeeklyChallengeProgress('guest', 'code', 1);
          await checkAchievements('guest');
          await logEvent('guest', problemId, 'coding_problem_solved', 0, 100);

          toast('Solution Accepted! You earned 100 XP.', 'success');
        } catch (err) {
          console.error('Failed to update status', err);
        }
      })();
    }
  }, [isSubmitting, submitResults, problem, problemId, code, language, persistProblem, toast]);

  const confirmReset = () => {
    const starter = getStarterCode(problem?.starterCode, language);
    setCode(starter);
    resetTests();
    setSubmitResults([]);
    persistProblem({ user_code: starter || null });
    toast('Editor reset to starter code', 'info');
  };

  const handleRetryGeneration = () => {
    if (!problem) return;
    generationStartedRef.current = false;
    streamGenerateProblem(problem);
  };

  const handleAskAI = async (mode = 'review') => {
    if (!code.trim()) { toast('Write some code first', 'error'); return; }

    setAiMode(mode);
    setAiDrawerOpen(true);
    setAiAnalyzing(true);
    setAiStreamContent('');
    setAiError(null);

    try {
      let messages;

      if (mode === 'explain-error') {
        const failedTest = results.find(r => !r.passed);
        const promptStr = failedTest
          ? `My code failed test case ${failedTest.name || failedTest.id}.\nInput: ${JSON.stringify(failedTest.input)}\nExpected: ${JSON.stringify(failedTest.expected)}\nActual output: ${failedTest.actual}\nError (if any): ${failedTest.stderr}\n\nHere is my code:\n${code}`
          : `My code is failing tests. Please help me debug it.\n\nCode:\n${code}`;

        messages = [
          {
            role: 'system',
            content: 'You are an expert coding tutor. Explain why the code fails the given test case and suggest a fix. Be concise and focus on the logical error.',
          },
          { role: 'user', content: promptStr },
        ];
      } else {
        messages = generateCodeReviewPrompt(problem, code, language);
      }

      await callOpenRouterStream(messages, (textSoFar) => {
        setAiStreamContent(textSoFar);
      });
    } catch (err) {
      console.error(err);
      setAiError(formatAIError(err));
    }
    setAiAnalyzing(false);
  };

  if (loading) {
    return (
      <div className="practice-loading">
        <Loader className="spin-icon" size={26} />
        <span>Opening problem…</span>
      </div>
    );
  }

  const goToPractice = () => navigate('/coding');

  const isCurrentlyGenerating = isGenerating || problem?.status === 'generating';
  const isSolved = problem?.status === 'solved';
  const starterCode = getStarterCode(problem?.starterCode, language);
  const hasWork = code.trim().length > 0 && code !== starterCode;

  const headerStatus = isCurrentlyGenerating
    ? { label: 'Building problem', tone: 'info' }
    : isSolved
      ? { label: 'Solved', tone: 'success' }
      : hasWork
        ? { label: 'In progress', tone: 'warning' }
        : { label: 'Not started', tone: 'neutral' };

  const env = language === 'Python'
    ? (pyodideConfig.loading
      ? { label: 'Loading Python', tone: 'loading' }
      : pyodideConfig.error
        ? { label: 'Python unavailable', tone: 'error' }
        : { label: 'Python ready', tone: 'ready' })
    : WANDBOX_LANGUAGES.has(language)
      ? { label: `${language} cloud runner`, tone: 'ready' }
      : { label: 'AI review mode', tone: 'neutral' };

  const publicTestCount = getTestCases(false).length;
  const totalSubmissionTests = getTestCases(true).length;
  const difficultyClass = (problem.difficulty || 'Easy').toLowerCase();

  const renderProblemPane = () => (
    <ProblemPanel
      problem={problem}
      isGenerating={isCurrentlyGenerating}
      generationError={generationError}
      onRetry={handleRetryGeneration}
    />
  );

  const renderTestsDock = (showToggle = true) => (
    <TestCasePanel
      results={results}
      status={status}
      runTime={runTime}
      totalTests={publicTestCount}
      onExplain={() => handleAskAI('explain-error')}
      collapsible={showToggle}
      collapsed={showToggle ? testsCollapsed : false}
      onToggleCollapse={showToggle ? () => setTestsCollapsed(v => !v) : undefined}
    />
  );

  const renderEditor = () => (
    <div className="practice-editor">
      <CodeEditorPanel
        code={code}
        setCode={setCode}
        language={language}
        setLanguage={setLanguage}
        onRun={handleRunTests}
        isRunning={status === 'running'}
        onSubmit={handleSubmit}
        isSubmitting={isSubmitting}
        onReset={() => setShowResetConfirm(true)}
        onAskAI={handleAskAI}
      />
    </div>
  );

  const renderCodePane = (showTests = true) => {
    if (!showTests) {
      return <div className="practice-code">{renderEditor()}</div>;
    }

    if (testsCollapsed) {
      return (
        <div className="practice-code">
          {renderEditor()}
          {renderTestsDock(true)}
        </div>
      );
    }

    return (
      <div className="practice-code">
        <PanelGroup orientation="vertical" className="practice-code-split">
          <Panel defaultSize={65} minSize={30} className="practice-code-panel">
            {renderEditor()}
          </Panel>
          <PanelResizeHandle className="practice-resize-v" aria-label="Resize editor and test results">
            <span className="practice-resize-grip-h" aria-hidden="true" />
          </PanelResizeHandle>
          <Panel defaultSize={35} minSize={18} className="practice-tests-panel">
            {renderTestsDock(true)}
          </Panel>
        </PanelGroup>
      </div>
    );
  };

  const mobileTabs = [
    { id: 'problem', label: 'Problem', icon: FileText },
    { id: 'code', label: 'Code', icon: Code2 },
    { id: 'tests', label: 'Tests', icon: Terminal },
  ];

  const hasTestResults = status === 'passed' || status === 'failed';

  return (
    <div className="practice-workspace">
      <header className="practice-bar">
        <button
          type="button"
          className="practice-back"
          onClick={goToPractice}
          aria-label="Back to Coding Lab"
          title="Back to Coding Lab"
        >
          <ArrowLeft size={17} />
        </button>

        <div className="practice-bar-main">
          <nav className="practice-crumbs" aria-label="Breadcrumb">
            <button type="button" className="practice-crumb-link" onClick={goToPractice}>
              Coding Lab
            </button>
            <ChevronRight size={12} className="practice-crumb-sep" aria-hidden="true" />
            <span>{problem.topic || 'Practice'}</span>
            {problem.difficulty && (
              <>
                <span className="practice-crumb-dot" aria-hidden="true" />
                <span className={`practice-crumb-diff is-${difficultyClass}`}>{problem.difficulty}</span>
              </>
            )}
          </nav>
          <h1 className="practice-heading" title={problem.title}>{problem.title || 'New problem'}</h1>
        </div>

        <div className="practice-bar-side">
          {env && (
            <span className={`practice-env is-${env.tone}`} title={env.label}>
              <span className="practice-env-dot" aria-hidden="true" />
              {env.label}
            </span>
          )}
          <span className={`practice-status is-${headerStatus.tone}`}>
            {headerStatus.tone === 'info' && <Loader size={12} className="spin-icon" />}
            {headerStatus.tone === 'success' && <CheckCircle2 size={12} />}
            {headerStatus.label}
          </span>
        </div>
      </header>

      {isMobile ? (
        <>
          <div className="practice-mobile-tabs" role="tablist" aria-label="Workspace">
            {mobileTabs.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                className="practice-mobile-tab"
                aria-selected={activeTab === id}
                onClick={() => setActiveTab(id)}
              >
                <Icon size={15} />
                {label}
                {id === 'tests' && hasTestResults && <span className="practice-tab-dot" aria-hidden="true" />}
              </button>
            ))}
          </div>

          <div className="practice-mobile-body">
            {activeTab === 'problem' && renderProblemPane()}
            {activeTab === 'code' && renderCodePane(false)}
            {activeTab === 'tests' && renderTestsDock(false)}
          </div>
        </>
      ) : (
        <div className="practice-shell">
          <PanelGroup orientation="horizontal">
            <Panel defaultSize={44} minSize={30}>
              {renderProblemPane()}
            </Panel>

            <PanelResizeHandle className="practice-resize" aria-label="Resize problem and editor panels">
              <span className="practice-resize-grip" aria-hidden="true" />
            </PanelResizeHandle>

            <Panel defaultSize={56} minSize={38}>
              {renderCodePane(true)}
            </Panel>
          </PanelGroup>
        </div>
      )}

      <AITutorDrawer
        isOpen={aiDrawerOpen}
        onClose={() => setAiDrawerOpen(false)}
        streamContent={aiStreamContent}
        isAnalyzing={aiAnalyzing}
        mode={aiMode}
        error={aiError}
        onRetry={() => handleAskAI(aiMode)}
      />

      {showSubmissionModal && (
        <SubmissionModal
          results={submitResults}
          isRunning={isSubmitting}
          totalTests={totalSubmissionTests}
          onClose={() => setShowSubmissionModal(false)}
        />
      )}

      <ConfirmDialog
        isOpen={showResetConfirm}
        onClose={() => setShowResetConfirm(false)}
        onConfirm={confirmReset}
        title="Reset editor code?"
        description="This will restore the starter template and clear your current test results."
        confirmLabel="Reset code"
        cancelLabel="Keep editing"
        variant="warning"
      />
    </div>
  );
}
