import { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Zap,
  Heart,
  Layers,
  Trophy,
  Clock,
  Flame,
  RotateCcw,
  ArrowLeft,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import {
  ARCADE_MODES,
  shuffleArray,
  loadArcadeSources,
  loadArcadePool,
  buildArcadeQuestions,
  getComboMultiplier,
  getArcadeHighScores,
  completeArcadeRun,
} from '../../core/arcade/arcadeEngine';
import { useToast } from '../../components/ToastProvider/ToastProvider';
import './Arcade.css';

const BLITZ_DURATION_SECONDS = 60;

export default function Arcade() {
  const toast = useToast();

  // Lobby & Data Sources
  const [sources, setSources] = useState({ subjects: [], decks: [], banks: [] });
  const [scopeChoice, setScopeChoice] = useState('all:all');
  const [paceMode, setPaceMode] = useState('standard'); // 'speed' | 'standard'
  const [pool, setPool] = useState([]);
  const [highScores, setHighScores] = useState({ bestByMode: { match: 0, blitz: 0, survival: 0 }, recent: [] });
  const [loading, setLoading] = useState(true);

  // Active Game Session
  const [activeMode, setActiveMode] = useState(null); // null | 'match' | 'blitz' | 'survival'
  const [runSummary, setRunSummary] = useState(null);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);

  // Match Mode state
  const [matchTerms, setMatchTerms] = useState([]);
  const [matchDefs, setMatchDefs] = useState([]);
  const [selectedTermId, setSelectedTermId] = useState(null);
  const [selectedDefId, setSelectedDefId] = useState(null);
  const [matchedIds, setMatchedIds] = useState([]);
  const [mismatchPair, setMismatchPair] = useState(null);
  const [matchElapsed, setMatchElapsed] = useState(0);

  // Blitz & Survival state
  const [quizDeck, setQuizDeck] = useState([]);
  const [qIdx, setQIdx] = useState(0);
  const [blitzLeft, setBlitzLeft] = useState(BLITZ_DURATION_SECONDS);
  const [lives, setLives] = useState(3);
  const [lastFeedback, setLastFeedback] = useState(null);

  const timerRef = useRef(null);
  const finishingRef = useRef(false);
  const runStatsRef = useRef({ score: 0, maxCombo: 0, answered: 0, correct: 0 });

  useEffect(() => {
    runStatsRef.current = { score, maxCombo, answered: answeredCount, correct: correctCount };
  }, [score, maxCombo, answeredCount, correctCount]);

  const refreshData = useCallback(async (choice = scopeChoice) => {
    setLoading(true);
    try {
      const [src, scores] = await Promise.all([loadArcadeSources(), getArcadeHighScores()]);
      setSources(src);
      setHighScores(scores);

      const [scopeType, scopeId] = choice.split(':');
      const loadedPool = await loadArcadePool({ scopeType, scopeId });
      setPool(loadedPool);
    } finally {
      setLoading(false);
    }
  }, [scopeChoice]);

  useEffect(() => {
    refreshData(scopeChoice);
  }, [scopeChoice, refreshData]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const getScopeTitle = useCallback(() => {
    if (scopeChoice === 'all:all') return 'All Study Library';
    const [type, id] = scopeChoice.split(':');
    if (type === 'subject') return sources.subjects.find((s) => s.id === id)?.title || 'Subject';
    if (type === 'deck') return sources.decks.find((d) => d.id === id)?.title || 'Flashcard Deck';
    if (type === 'bank') return sources.banks.find((b) => b.id === id)?.title || 'Question Bank';
    return 'Study Set';
  }, [scopeChoice, sources]);

  const finishGameRun = useCallback(
    async (mode, overrides = {}) => {
      if (finishingRef.current) return;
      finishingRef.current = true;
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }

      const finalScore = overrides.score ?? runStatsRef.current.score;
      const finalMaxCombo = overrides.maxCombo ?? runStatsRef.current.maxCombo;
      const finalAnswered = overrides.answered ?? runStatsRef.current.answered;
      const finalCorrect = overrides.correct ?? runStatsRef.current.correct;
      const accuracy =
        finalAnswered > 0 ? Math.round((finalCorrect / finalAnswered) * 100) : 100;

      const summary = await completeArcadeRun({
        userId: 'guest',
        mode,
        scopeId: scopeChoice,
        scopeTitle: getScopeTitle(),
        score: finalScore,
        accuracy,
        maxCombo: finalMaxCombo,
        itemsCompleted: finalCorrect,
      });

      setRunSummary(summary);
      setHighScores(await getArcadeHighScores());
    },
    [getScopeTitle, scopeChoice]
  );

  const startGame = (modeId) => {
    if (pool.length < 2) {
      toast('Add at least 2 flashcards or questions to play.', 'warning');
      return;
    }

    if (timerRef.current) clearInterval(timerRef.current);
    finishingRef.current = false;
    setActiveMode(modeId);
    setRunSummary(null);
    setScore(0);
    setCombo(0);
    setMaxCombo(0);
    setAnsweredCount(0);
    setCorrectCount(0);
    setLastFeedback(null);

    if (modeId === 'match') {
      const roundPairs = shuffleArray(pool).slice(0, 6);
      setMatchTerms(shuffleArray(roundPairs.map((p) => ({ id: p.id, label: p.term }))));
      setMatchDefs(shuffleArray(roundPairs.map((p) => ({ id: p.id, label: p.definition }))));
      setSelectedTermId(null);
      setSelectedDefId(null);
      setMatchedIds([]);
      setMismatchPair(null);
      setMatchElapsed(0);
      timerRef.current = setInterval(() => {
        setMatchElapsed((prev) => prev + 1);
      }, 1000);
      return;
    }

    const generated = buildArcadeQuestions(pool, paceMode);
    setQuizDeck(generated);
    setQIdx(0);

    if (modeId === 'blitz') {
      setBlitzLeft(BLITZ_DURATION_SECONDS);
      timerRef.current = setInterval(() => {
        setBlitzLeft((prev) => {
          if (prev <= 1) {
            clearInterval(timerRef.current);
            timerRef.current = null;
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else if (modeId === 'survival') {
      setLives(3);
    }
  };

  // Trigger Blitz end cleanly when clock hits 0
  useEffect(() => {
    if (activeMode === 'blitz' && blitzLeft === 0 && !runSummary && !finishingRef.current) {
      finishGameRun('blitz');
    }
  }, [activeMode, blitzLeft, runSummary, finishGameRun]);

  // Match board pair resolution
  const checkMatchAttempt = (nextTermId, nextDefId) => {
    if (!nextTermId || !nextDefId || finishingRef.current) return;
    const nextAnswered = answeredCount + 1;
    setAnsweredCount(nextAnswered);

    if (nextTermId === nextDefId) {
      const nextCombo = combo + 1;
      const nextMax = Math.max(maxCombo, nextCombo);
      const pts = 100 * getComboMultiplier(nextCombo);
      const nextScore = score + pts;
      const nextCorrect = correctCount + 1;
      const nextMatched = [...matchedIds, nextTermId];

      setCombo(nextCombo);
      setMaxCombo(nextMax);
      setScore(nextScore);
      setCorrectCount(nextCorrect);
      setMatchedIds(nextMatched);
      setSelectedTermId(null);
      setSelectedDefId(null);

      if (nextMatched.length >= matchTerms.length) {
        const speedBonus = Math.max(0, 60 - matchElapsed) * 5;
        finishGameRun('match', {
          score: nextScore + speedBonus,
          maxCombo: nextMax,
          answered: nextAnswered,
          correct: nextCorrect,
        });
      }
    } else {
      setCombo(0);
      setMismatchPair({ termId: nextTermId, defId: nextDefId });
      setTimeout(() => {
        setMismatchPair(null);
        setSelectedTermId(null);
        setSelectedDefId(null);
      }, 360);
    }
  };

  const handleSelectTerm = (id) => {
    if (matchedIds.includes(id)) return;
    setSelectedTermId(id);
    if (selectedDefId) checkMatchAttempt(id, selectedDefId);
  };

  const handleSelectDef = (id) => {
    if (matchedIds.includes(id)) return;
    setSelectedDefId(id);
    if (selectedTermId) checkMatchAttempt(selectedTermId, id);
  };

  const handleQuizAnswer = useCallback(
    (selectedOption) => {
      if (!activeMode || runSummary || finishingRef.current || quizDeck.length === 0) return;
      const currentQ = quizDeck[qIdx % quizDeck.length];
      const isRight = selectedOption === currentQ.correctAnswer;
      const isBossWave = activeMode === 'survival' && (qIdx + 1) % 5 === 0;

      const nextAnswered = answeredCount + 1;
      setAnsweredCount(nextAnswered);

      if (isRight) {
        const nextCombo = combo + 1;
        const nextMax = Math.max(maxCombo, nextCombo);
        const basePts = activeMode === 'survival' && isBossWave ? 220 : 100;
        const nextScore = score + basePts * getComboMultiplier(nextCombo);
        const nextCorrect = correctCount + 1;

        setCombo(nextCombo);
        setMaxCombo(nextMax);
        setScore(nextScore);
        setCorrectCount(nextCorrect);
        setLastFeedback({ ok: true, text: `+${basePts * getComboMultiplier(nextCombo)} pts` });

        if (activeMode === 'survival' && qIdx + 1 >= quizDeck.length) {
          finishGameRun('survival', {
            score: nextScore,
            maxCombo: nextMax,
            answered: nextAnswered,
            correct: nextCorrect,
          });
          return;
        }
        setQIdx((prev) => prev + 1);
      } else {
        setCombo(0);
        setLastFeedback({ ok: false, text: `Answer: ${currentQ.correctAnswer}` });

        if (activeMode === 'survival') {
          const nextLives = lives - 1;
          setLives(nextLives);
          if (nextLives <= 0) {
            finishGameRun('survival', {
              score,
              maxCombo,
              answered: nextAnswered,
              correct: correctCount,
            });
            return;
          }
          if (qIdx + 1 >= quizDeck.length) {
            finishGameRun('survival', {
              score,
              maxCombo,
              answered: nextAnswered,
              correct: correctCount,
            });
            return;
          }
        }
        setQIdx((prev) => prev + 1);
      }
    },
    [
      activeMode,
      answeredCount,
      combo,
      correctCount,
      finishGameRun,
      lives,
      maxCombo,
      qIdx,
      quizDeck,
      runSummary,
      score,
    ]
  );

  // Keyboard shortcuts for fast Blitz / Survival play (1-4 select option, Escape quits)
  useEffect(() => {
    if (!activeMode || runSummary) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (timerRef.current) clearInterval(timerRef.current);
        setActiveMode(null);
        return;
      }
      if ((activeMode === 'blitz' || activeMode === 'survival') && quizDeck.length > 0) {
        const currentQ = quizDeck[qIdx % quizDeck.length];
        const num = parseInt(e.key, 10);
        if (num >= 1 && num <= currentQ.options.length) {
          e.preventDefault();
          handleQuizAnswer(currentQ.options[num - 1]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeMode, handleQuizAnswer, qIdx, quizDeck, runSummary]);

  const currentQuestion =
    (activeMode === 'blitz' || activeMode === 'survival') && quizDeck.length > 0
      ? quizDeck[qIdx % quizDeck.length]
      : null;

  const exitToLobby = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setActiveMode(null);
    setRunSummary(null);
  };

  return (
    <div className="arc-page">
      <header className="arc-head">
        <div>
          <span className="arc-eyebrow">Practice · Game Arena</span>
          <h1 className="arc-title">Study Arcade</h1>
          <p className="arc-subtitle">
            Turn your flashcards and question banks into fast-paced sprints, pair matches, and survival challenges.
          </p>
        </div>

        <div className="arc-controls">
          <select
            className="input arc-scope-select"
            aria-label="Arcade study source"
            value={scopeChoice}
            onChange={(e) => setScopeChoice(e.target.value)}
            disabled={Boolean(activeMode)}
          >
            <option value="all:all">All Study Library</option>
            {sources.subjects.map((sub) => (
              <option key={sub.id} value={`subject:${sub.id}`}>
                Subject · {sub.title}
              </option>
            ))}
            {sources.decks.map((deck) => (
              <option key={deck.id} value={`deck:${deck.id}`}>
                Deck · {deck.title}
              </option>
            ))}
            {sources.banks.map((bank) => (
              <option key={bank.id} value={`bank:${bank.id}`}>
                Bank · {bank.title}
              </option>
            ))}
          </select>

          <div className="arc-pace-pills" role="group" aria-label="Arcade difficulty">
            <button
              type="button"
              className={`arc-pace-btn ${paceMode === 'standard' ? 'is-active' : ''}`}
              onClick={() => setPaceMode('standard')}
              disabled={Boolean(activeMode)}
            >
              Deep Dive
            </button>
            <button
              type="button"
              className={`arc-pace-btn ${paceMode === 'speed' ? 'is-active' : ''}`}
              onClick={() => setPaceMode('speed')}
              disabled={Boolean(activeMode)}
            >
              Speed Round
            </button>
          </div>
        </div>
      </header>

      {!activeMode ? (
        <>
          {!loading && pool.length < 2 && (
            <div className="arc-empty-banner card" role="status">
              <Layers size={18} aria-hidden="true" />
              <div>
                <strong>Need at least 2 flashcards or questions in this selection</strong>
                <p>Switch sources above or create flashcards in any topic before launching a game.</p>
              </div>
              <Link className="btn btn-primary btn-sm" to="/flashcards">
                Go to Flashcards
              </Link>
            </div>
          )}

          <div className="arc-modes-grid" data-testid="arcade-lobby">
            {ARCADE_MODES.map((mode) => {
              const ModeIcon = mode.id === 'match' ? Layers : mode.id === 'blitz' ? Zap : Heart;
              const best = highScores.bestByMode[mode.id] || 0;
              return (
                <article key={mode.id} className="arc-mode-card card">
                  <div className="arc-mode-top">
                    <span className="arc-mode-icon">
                      <ModeIcon size={20} aria-hidden="true" />
                    </span>
                    <span className="arc-mode-badge">{mode.badge}</span>
                  </div>
                  <h2>{mode.title}</h2>
                  <p>{mode.tagline}</p>

                  <div className="arc-mode-foot">
                    <span className="arc-best tabular-nums">
                      <Trophy size={14} aria-hidden="true" />
                      Best: {best}
                    </span>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => startGame(mode.id)}
                      disabled={pool.length < 2}
                    >
                      Play {mode.id === 'match' ? 'Match' : mode.id === 'blitz' ? 'Blitz' : 'Survival'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {highScores.recent.length > 0 && (
            <section className="arc-history card" aria-label="Personal high scores">
              <h2>
                <Trophy size={16} aria-hidden="true" />
                Recent runs
              </h2>
              <ul className="arc-history-list">
                {highScores.recent.map((row) => (
                  <li key={row.id} className="arc-history-row">
                    <span className="arc-history-mode">{row.mode}</span>
                    <span className="arc-history-scope">{row.scope_title}</span>
                    <strong className="tabular-nums">{row.score} pts</strong>
                    <span className="tabular-nums">{row.accuracy}%</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : (
        <section className="arc-arena card" data-testid={`arcade-arena-${activeMode}`}>
          <div className="arc-hud">
            <button type="button" className="btn btn-secondary btn-sm" onClick={exitToLobby}>
              <ArrowLeft size={14} aria-hidden="true" />
              Exit
            </button>

            <div className="arc-hud-stats">
              <span className="arc-hud-pill tabular-nums">
                <Trophy size={14} aria-hidden="true" />
                Score: <strong>{score}</strong>
              </span>
              <span className="arc-hud-pill tabular-nums">
                <Flame size={14} aria-hidden="true" />
                {getComboMultiplier(combo)}x ({combo})
              </span>
              {activeMode === 'match' && (
                <span className="arc-hud-pill tabular-nums">
                  <Clock size={14} aria-hidden="true" />
                  {matchElapsed}s
                </span>
              )}
              {activeMode === 'blitz' && (
                <span className={`arc-hud-pill tabular-nums ${blitzLeft <= 10 ? 'is-urgent' : ''}`}>
                  <Clock size={14} aria-hidden="true" />
                  {blitzLeft}s
                </span>
              )}
              {activeMode === 'survival' && (
                <span className="arc-hud-pill tabular-nums is-lives" aria-label={`${lives} lives left`}>
                  <Heart size={14} aria-hidden="true" />
                  {lives} / 3
                </span>
              )}
            </div>
          </div>

          {runSummary ? (
            <div className="arc-summary" data-testid="arcade-run-summary">
              {runSummary.isNewBest && (
                <span className="arc-new-best">
                  <Sparkles size={14} aria-hidden="true" />
                  New Personal Best!
                </span>
              )}
              <h2>Round Complete</h2>
              <div className="arc-summary-grid">
                <div>
                  <span>Final Score</span>
                  <strong className="tabular-nums">{runSummary.record.score}</strong>
                </div>
                <div>
                  <span>Accuracy</span>
                  <strong className="tabular-nums">{runSummary.record.accuracy}%</strong>
                </div>
                <div>
                  <span>Max Combo</span>
                  <strong className="tabular-nums">{runSummary.record.max_combo}x</strong>
                </div>
                <div>
                  <span>XP Earned</span>
                  <strong className="tabular-nums">+{runSummary.xpEarned} XP</strong>
                </div>
              </div>
              <div className="arc-summary-actions">
                <button type="button" className="btn btn-primary" onClick={() => startGame(activeMode)}>
                  <RotateCcw size={15} aria-hidden="true" />
                  Play again
                </button>
                <button type="button" className="btn btn-secondary" onClick={exitToLobby}>
                  Back to Arcade
                </button>
              </div>
            </div>
          ) : activeMode === 'match' ? (
            <div className="arc-match-board">
              <div className="arc-match-col" role="group" aria-label="Terms">
                <h3>Terms</h3>
                {matchTerms.map((item) => {
                  const isMatched = matchedIds.includes(item.id);
                  const isSelected = selectedTermId === item.id;
                  const isWrong = mismatchPair?.termId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`arc-tile ${isMatched ? 'is-matched' : ''} ${
                        isSelected ? 'is-selected' : ''
                      } ${isWrong ? 'is-wrong' : ''}`}
                      onClick={() => handleSelectTerm(item.id)}
                      disabled={isMatched}
                      aria-pressed={isSelected}
                    >
                      {isMatched && <CheckCircle2 size={14} aria-hidden="true" />}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="arc-match-col" role="group" aria-label="Definitions">
                <h3>Definitions</h3>
                {matchDefs.map((item) => {
                  const isMatched = matchedIds.includes(item.id);
                  const isSelected = selectedDefId === item.id;
                  const isWrong = mismatchPair?.defId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`arc-tile ${isMatched ? 'is-matched' : ''} ${
                        isSelected ? 'is-selected' : ''
                      } ${isWrong ? 'is-wrong' : ''}`}
                      onClick={() => handleSelectDef(item.id)}
                      disabled={isMatched}
                      aria-pressed={isSelected}
                    >
                      {isMatched && <CheckCircle2 size={14} aria-hidden="true" />}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            currentQuestion && (
              <div className="arc-quiz-stage">
                <div className="arc-stage-meta">
                  <span>
                    {activeMode === 'survival' && (qIdx + 1) % 5 === 0
                      ? 'Boss Round (2x pts)'
                      : `Question ${qIdx + 1}`}
                  </span>
                  {lastFeedback && (
                    <span className={`arc-feedback ${lastFeedback.ok ? 'is-ok' : 'is-err'}`}>
                      {lastFeedback.text}
                    </span>
                  )}
                </div>

                <h2 className="arc-prompt">{currentQuestion.prompt}</h2>

                <div className="arc-options">
                  {currentQuestion.options.map((opt, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="arc-opt-btn"
                      onClick={() => handleQuizAnswer(opt)}
                    >
                      <span className="arc-opt-key" aria-hidden="true">
                        {idx + 1}
                      </span>
                      <span>{opt}</span>
                    </button>
                  ))}
                </div>
              </div>
            )
          )}
        </section>
      )}
    </div>
  );
}
