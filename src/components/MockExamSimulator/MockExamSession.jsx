import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { Clock, ChevronLeft, ChevronRight } from 'lucide-react';
import * as repository from '../../data/repository';
import { generateQuestionVariant } from '../../core/api/aiService';
import { normalizeQuizQuestion } from '../../core/quiz/quizEngine';
import { QuizQuestionInput } from '../QuizEngine/QuizEngine';
import GeneratingState from '../GeneratingState/GeneratingState';
import './MockExam.css';

const MockExamSession = () => {
  const { bankId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  
  const [questions, setQuestions] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [markedForReview, setMarkedForReview] = useState(new Set());
  
  const [timeLeft, setTimeLeft] = useState(location.state?.duration * 60 || 3600);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  
  const timerRef = useRef(null);
  const questionsRef = useRef([]);
  const answersRef = useRef({});
  const submittingRef = useRef(false);

  // Keep refs in sync so the wall-clock timer can submit the *current*
  // answers instead of the empty object captured on the first render.
  useEffect(() => { questionsRef.current = questions; }, [questions]);
  useEffect(() => { answersRef.current = answers; }, [answers]);

  useEffect(() => {
    const initializeExam = async () => {
      try {
        const config = location.state;
        if (!config) {
          navigate(`/mock-exam/setup/${bankId}`, { replace: true });
          return;
        }

        let allQuestions = await repository.getQuestionsForBank(bankId);
        // Shuffle questions
        allQuestions.sort(() => 0.5 - Math.random());
        
        let selectedQuestions = allQuestions
          .slice(0, config.questionCount)
          .map((q, idx) => normalizeQuizQuestion(q, idx));

        if (config.includeVariants) {
          // Replace some questions with AI variants
          selectedQuestions = await Promise.all(selectedQuestions.map(async (q, index) => {
            if (index % 2 === 0) { // Replace every other question
              try {
                const variant = await generateQuestionVariant(q.text, q.marks);
                if (variant) {
                  return normalizeQuizQuestion(
                    { ...q, id: `v_${q.id}`, text: variant.text, question: variant.text, original_id: q.id, isVariant: true },
                    index
                  );
                }
              } catch {
                console.error("Variant generation failed for", q.id);
              }
            }
            return q;
          }));
        }

        setQuestions(selectedQuestions);
        questionsRef.current = selectedQuestions;
        setLoading(false);

        if (selectedQuestions.length > 0) {
          // Start timer
          timerRef.current = setInterval(() => {
            setTimeLeft(prev => (prev <= 1 ? 0 : prev - 1));
          }, 1000);
        }

      } catch (error) {
        console.error("Error initializing exam:", error);
        setLoading(false);
      }
    };

    initializeExam();

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
    // eslint-disable-next-line
  }, [bankId, location.state, navigate]);

  // Auto-submit exactly once when the clock hits zero. Running this in an
  // effect (not inside a setState updater) keeps StrictMode from firing twice.
  useEffect(() => {
    if (timeLeft !== 0 || loading || submittingRef.current) return;
    if (questionsRef.current.length === 0) return;
    handleSubmit(questionsRef.current, answersRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft, loading]);

  const formatTime = (seconds) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleAnswerChange = (text) => {
    setAnswers(prev => ({ ...prev, [questions[currentIndex].id]: text }));
  };

  const toggleMarkForReview = () => {
    setMarkedForReview(prev => {
      const newSet = new Set(prev);
      if (newSet.has(currentIndex)) {
        newSet.delete(currentIndex);
      } else {
        newSet.add(currentIndex);
      }
      return newSet;
    });
  };

  const handleSubmit = async (currentQuestions = questions, currentAnswers = answers) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    if (timerRef.current) clearInterval(timerRef.current);
    setSubmitting(true);
    
    try {
      // Save variants to DB if any
      const variantQuestions = currentQuestions.filter(q => q.isVariant);
      for (const vq of variantQuestions) {
         await repository.db.question_variants.add({
           original_question_id: vq.original_id,
           text: vq.text,
           marks: vq.marks,
           created_at: new Date().toISOString()
         });
      }

      // Save Mock Exam Record — including the paper and answers so the
      // results screen still works after a refresh or a later revisit.
      const examRecord = {
        bank_id: bankId,
        preset_id: location.state?.presetId || 'semester',
        duration_minutes: location.state?.duration,
        total_questions: currentQuestions.length,
        questions_json: JSON.stringify(currentQuestions),
        answers_json: JSON.stringify(currentAnswers),
        created_at: new Date().toISOString()
      };
      
      const mockExamId = await repository.db.mock_exams.add(examRecord);

      navigate(`/mock-exam/results/${mockExamId}`, {
        state: {
          questions: currentQuestions,
          answers: currentAnswers,
          presetId: location.state?.presetId || 'semester',
          bankId,
        }
      });
    } catch (error) {
      console.error('Failed to submit exam:', error);
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mock-exam-loading fullscreen">
        <GeneratingState
          size="lg"
          label="Preparing your exam"
          hint="Mixing questions and AI variants into a timed session."
        />
      </div>
    );
  }

  if (questions.length === 0) {
    return (
      <div className="mock-exam-error">
        <h2>No questions available</h2>
        <p>This question bank doesn’t have any questions to build an exam from.</p>
        <button className="btn btn-primary" onClick={() => navigate(`/qb/${bankId}`)}>
          Back to Question Bank
        </button>
      </div>
    );
  }

  const currentQuestion = questions[currentIndex];

  return (
    <div className="mock-exam-session">
      {/* Top Navigation Bar */}
      <div className="surface-card exam-header" style={{ borderRadius: 'var(--radius-lg)' }}>
        <div className="exam-title">Mock Exam</div>
        <div className={`exam-timer ${timeLeft < 300 ? 'danger' : ''}`}>
          <Clock size={20} />
          <span>{formatTime(timeLeft)}</span>
        </div>
        <button 
          className="btn btn-primary finish-btn" 
          onClick={() => {
            if(window.confirm("Are you sure you want to submit your exam?")) {
              handleSubmit();
            }
          }}
          disabled={submitting}
        >
          {submitting ? 'Submitting...' : 'Finish Exam'}
        </button>
      </div>

      <div className="exam-body">
        {/* Main Question Area */}
        <div className="surface-card exam-content" style={{ borderRadius: 'var(--radius-lg)' }}>
          <div className="question-header">
            <h2>Question {currentIndex + 1} of {questions.length}</h2>
            <span className="marks-badge">{currentQuestion.marks} Marks</span>
          </div>
          
          <div className="question-text">
            {currentQuestion.isVariant && <span className="variant-badge">AI Variant</span>}
          </div>

          <div className="answer-area">
            <QuizQuestionInput
              question={currentQuestion}
              index={currentIndex}
              value={answers[currentQuestion.id] || ''}
              onChange={(val) => handleAnswerChange(val)}
            />
          </div>

          <div className="question-actions">
            <label className="mark-review-checkbox">
              <input
                type="checkbox"
                checked={markedForReview.has(currentIndex)}
                onChange={toggleMarkForReview}
              />
              Mark for review
            </label>
            
            <div className="nav-buttons">
              <button 
                className="btn btn-secondary"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex(i => i - 1)}
              >
                <ChevronLeft size={20} /> Previous
              </button>
              <button 
                className="btn btn-primary"
                disabled={currentIndex === questions.length - 1}
                onClick={() => setCurrentIndex(i => i + 1)}
              >
                Next <ChevronRight size={20} />
              </button>
            </div>
          </div>
        </div>

        {/* Sidebar Navigation */}
        <div className="surface-card exam-sidebar" style={{ borderRadius: 'var(--radius-lg)' }}>
          <h3>Question Navigator</h3>
          <div className="question-grid">
            {questions.map((q, index) => {
              const isAnswered = answers[q.id] && answers[q.id].trim().length > 0;
              const isMarked = markedForReview.has(index);
              const isActive = index === currentIndex;
              
              let className = 'grid-item';
              if (isActive) className += ' active';
              else if (isMarked) className += ' marked';
              else if (isAnswered) className += ' answered';
              
              return (
                <button
                  key={q.id}
                  className={className}
                  onClick={() => setCurrentIndex(index)}
                  title={isMarked ? 'Marked for Review' : isAnswered ? 'Answered' : 'Unanswered'}
                >
                  {index + 1}
                </button>
              );
            })}
          </div>
          
          <div className="legend">
            <div className="legend-item"><span className="dot answered"></span> Answered</div>
            <div className="legend-item"><span className="dot marked"></span> Marked for Review</div>
            <div className="legend-item"><span className="dot"></span> Unanswered</div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MockExamSession;
