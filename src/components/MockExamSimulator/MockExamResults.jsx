import React, { useState, useEffect, useCallback } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { analyzeMockExamPerformance } from '../../core/api/aiService';
import {
  getExamPreset,
  gradeQuizSession,
  convertMissedQuestionsToFlashcards,
} from '../../core/quiz/quizEngine';
import { recordQuizPerformance } from '../../core/analytics/weaknessDetector';
import { QuizResultSummary } from '../QuizEngine/QuizEngine';
import MarkdownRenderer from '../MarkdownRenderer/MarkdownRenderer';
import GeneratingState from '../GeneratingState/GeneratingState';
import GenerationError from '../GenerationError/GenerationError';
import { CheckCircle, ArrowLeft } from 'lucide-react';
import * as repository from '../../data/repository';
import './MockExam.css';

const MockExamResults = () => {
  const { examId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const [analysis, setAnalysis] = useState('');
  const [gradedSummary, setGradedSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [convertingCards, setConvertingCards] = useState(false);
  const [convertedResult, setConvertedResult] = useState(null);
  const [examContext, setExamContext] = useState({ bankId: location.state?.bankId || null, presetId: location.state?.presetId || 'semester' });
  const [paper, setPaper] = useState(() => {
    const state = location.state;
    return state && state.questions && state.answers
      ? { questions: state.questions, answers: state.answers }
      : null;
  });

  const analyzeResults = useCallback(async () => {
    setLoading(true);
    setError(null);

    let questions = location.state?.questions;
    let answers = location.state?.answers;
    let presetId = location.state?.presetId || 'semester';
    let bankId = location.state?.bankId || null;
    let savedAnalysis = '';

    if (!questions || !answers) {
      const examIdNum = Number(examId);
      const record = Number.isFinite(examIdNum)
        ? await repository.db.mock_exams.get(examIdNum)
        : null;

      if (!record) {
        setError('Missing exam data to analyze.');
        setLoading(false);
        return;
      }

      try {
        questions = record.questions_json ? JSON.parse(record.questions_json) : [];
        answers = record.answers_json ? JSON.parse(record.answers_json) : {};
      } catch {
        questions = [];
        answers = {};
      }
      presetId = record.preset_id || 'semester';
      bankId = record.bank_id || null;
      savedAnalysis = record.ai_analysis || '';
    }

    if (!questions || questions.length === 0) {
      setError('Missing exam data to analyze.');
      setLoading(false);
      return;
    }

    setExamContext({ bankId, presetId });
    setPaper({ questions, answers: answers || {} });

    const graded = await gradeQuizSession(questions, answers || {}, {
      presetId,
      useAi: !savedAnalysis,
    });
    setGradedSummary(graded);

    if (bankId) {
      recordQuizPerformance('guest', `qb_${bankId}`, graded.accuracyPct).catch(() => {});
    }

    if (savedAnalysis) {
      setAnalysis(savedAnalysis);
      setLoading(false);
      return;
    }

    try {
      const preset = getExamPreset(presetId);
      const result = await analyzeMockExamPerformance(questions, answers || {}, preset.label);
      setAnalysis(result);

      if (examId) {
        await repository.db.mock_exams
          .update(Number(examId), {
            ai_analysis: result,
            score: graded.accuracyPct,
          })
          .catch(() => {});
      }
    } catch (err) {
      console.error('Analysis failed', err);
      setError('AI summary unavailable right now, but itemized grading below is complete.');
    } finally {
      setLoading(false);
    }
  }, [examId, location.state]);

  useEffect(() => {
    analyzeResults();
  }, [analyzeResults]);

  const handleConvertMissed = async () => {
    if (!gradedSummary?.missedItems?.length) return;
    setConvertingCards(true);
    try {
      const res = await convertMissedQuestionsToFlashcards({
        topicId: examContext.bankId ? `qb_${examContext.bankId}` : 'mock_exam_review',
        topicTitle: 'Mock Exam',
        missedItems: gradedSummary.missedItems,
      });
      setConvertedResult(res);
    } finally {
      setConvertingCards(false);
    }
  };

  const questions = paper?.questions || [];
  const answers = paper?.answers || {};

  return (
    <div className="mock-exam-results-container">
      <div className="results-header">
        <button className="btn btn-outline" onClick={() => navigate('/dashboard')}>
          <ArrowLeft size={18} /> Back to Dashboard
        </button>
        <h1>Mock Exam Results</h1>
      </div>

      {gradedSummary && (
        <QuizResultSummary
          gradedSummary={gradedSummary}
          onConvertMissedToFlashcards={handleConvertMissed}
          convertingFlashcards={convertingCards}
          convertedResult={convertedResult}
        />
      )}

      <div className="results-grid">
        <div className="results-analysis">
          <h2><CheckCircle size={24} className="icon-success" /> Performance Analysis</h2>
          {loading ? (
            <div className="analysis-loading">
              <GeneratingState
                label="Grading your exam"
                hint="Reviewing each answer and spotting patterns."
              />
            </div>
          ) : error ? (
            <GenerationError
              title="AI summary unavailable"
              message={error}
              onRetry={analyzeResults}
              retrying={loading}
            />
          ) : (
            <div className="analysis-content">
              <MarkdownRenderer content={analysis} />
            </div>
          )}
        </div>

        <div className="results-review">
          <h2>Submitted Answers &amp; Explanations</h2>
          <div className="review-list">
            {questions.map((q, i) => {
              const itemResult = gradedSummary?.results?.[i];
              return (
                <div key={q.id || i} className="review-item">
                  <div className="review-question">
                    <strong>Q{i + 1}:</strong> {q.text || q.question}{' '}
                    <span className="marks-badge">
                      ({itemResult ? `${itemResult.earnedMarks}/${q.marks || itemResult.marks}` : `${q.marks} Marks`})
                    </span>
                  </div>
                  <div className="review-answer">
                    <strong>Your Answer:</strong>
                    <p>{answers[q.id] || answers[i] || <span className="no-answer">Not Answered</span>}</p>
                  </div>
                  {itemResult?.whyFeedback && (
                    <div className={`qe-feedback is-${itemResult.status}`}>
                      <strong>{itemResult.isCorrect ? 'Why right:' : 'Why wrong:'}</strong>{' '}
                      <span>{itemResult.whyFeedback}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export default MockExamResults;
