import { CheckCircle2, XCircle, AlertCircle, Sparkles, Layers } from 'lucide-react';
import { QUESTION_TYPES, EXAM_PRESETS, normalizeQuizQuestion } from '../../core/quiz/quizEngine';
import './QuizEngine.css';

const TYPE_LABEL_MAP = new Map(QUESTION_TYPES.map((t) => [t.id, t.label]));

/**
 * Shared configurator for selecting Exam Style Preset and Question Types.
 */
export function QuizConfigurator({
  presetId,
  onPresetChange,
  selectedTypes,
  onToggleType,
  questionCount,
  onCountChange,
  showCount = true,
  compact = false,
}) {
  return (
    <div className={`qe-config ${compact ? 'qe-config--compact' : ''}`}>
      <div className="qe-config-section">
        <span className="qe-config-label">Exam style preset</span>
        <div className="qe-preset-grid" role="group" aria-label="Exam style preset">
          {EXAM_PRESETS.map((preset) => {
            const active = presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                className={`qe-preset-btn ${active ? 'is-active' : ''}`}
                onClick={() => onPresetChange(preset)}
                aria-pressed={active}
                title={preset.description}
              >
                <strong>{preset.label}</strong>
                {!compact && <small>{preset.description}</small>}
              </button>
            );
          })}
        </div>
      </div>

      <div className="qe-config-row">
        <div className="qe-config-section qe-types-section">
          <span className="qe-config-label">Question types</span>
          <div className="qe-type-pills" role="group" aria-label="Question types">
            {QUESTION_TYPES.map((type) => {
              const selected = selectedTypes.includes(type.id);
              return (
                <button
                  key={type.id}
                  type="button"
                  className={`qe-type-pill ${selected ? 'is-active' : ''}`}
                  onClick={() => onToggleType(type.id)}
                  aria-pressed={selected}
                >
                  {type.label}
                </button>
              );
            })}
          </div>
        </div>

        {showCount && (
          <div className="qe-config-section qe-count-section">
            <span className="qe-config-label">Questions</span>
            <div className="qe-count-pills" role="group" aria-label="Question count">
              {[3, 5, 8].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`qe-type-pill ${questionCount === n ? 'is-active' : ''}`}
                  onClick={() => onCountChange(n)}
                  aria-pressed={questionCount === n}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Renders an interactive question input supporting MCQ, True/False,
 * Fill-in-the-Blank, Short Answer, and Free Response formats.
 */
export function QuizQuestionInput({
  question,
  index,
  value,
  onChange,
  gradedResult = null,
  disabled = false,
}) {
  const q = normalizeQuizQuestion(question, index);
  const typeLabel = TYPE_LABEL_MAP.get(q.type) || 'Question';
  const isRevealed = Boolean(gradedResult);

  return (
    <div className="qe-question" data-testid={`quiz-question-${index}`}>
      <div className="qe-question-head">
        <span className="qe-type-badge">{typeLabel}</span>
        {q.marks > 1 && <span className="qe-marks-badge">{q.marks} marks</span>}
        {isRevealed && (
          <span className={`qe-status-pill is-${gradedResult.status}`}>
            {gradedResult.status === 'correct' && <CheckCircle2 size={13} aria-hidden="true" />}
            {gradedResult.status === 'partial' && <AlertCircle size={13} aria-hidden="true" />}
            {(gradedResult.status === 'wrong' || gradedResult.status === 'unanswered') && (
              <XCircle size={13} aria-hidden="true" />
            )}
            {gradedResult.earnedMarks}/{gradedResult.marks}
          </span>
        )}
      </div>

      <p className="qe-question-text">
        {index + 1}. {q.question}
      </p>

      {(q.type === 'mcq' || q.type === 'true_false') && (
        <div className="qe-options">
          {q.options.map((opt, optIdx) => {
            const isSelected = value === opt;
            const isCorrectOption =
              q.answer && opt.trim().toLowerCase() === q.answer.trim().toLowerCase();
            const stateClass = isRevealed
              ? isCorrectOption
                ? 'is-correct'
                : isSelected
                  ? 'is-wrong'
                  : ''
              : isSelected
                ? 'is-selected'
                : '';

            return (
              <button
                key={optIdx}
                type="button"
                className={`qe-option ${stateClass}`}
                onClick={() => !disabled && !isRevealed && onChange(opt)}
                disabled={disabled || isRevealed}
              >
                <span className="qe-option-letter" aria-hidden="true">
                  {String.fromCharCode(65 + optIdx)}
                </span>
                <span className="qe-option-text">{opt}</span>
              </button>
            );
          })}
        </div>
      )}

      {q.type === 'fill_blank' && (
        <div className="qe-text-input-wrap">
          <input
            type="text"
            className="input qe-blank-input"
            aria-label={`Fill in the blank answer for question ${index + 1}`}
            placeholder="Type the missing term or value..."
            value={value || ''}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled || isRevealed}
          />
        </div>
      )}

      {(q.type === 'short_answer' || q.type === 'free_response') && (
        <div className="qe-text-input-wrap">
          <textarea
            className="textarea qe-essay-input"
            rows={q.type === 'free_response' ? 5 : 3}
            aria-label={`${typeLabel} response for question ${index + 1}`}
            placeholder={
              q.type === 'free_response'
                ? 'Write a thorough explanation with reasoning, trade-offs, or examples...'
                : 'Write a concise 1–3 sentence answer...'
            }
            value={value || ''}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled || isRevealed}
          />
        </div>
      )}

      {isRevealed && (
        <div className={`qe-feedback is-${gradedResult.status}`}>
          <strong>
            {gradedResult.isCorrect ? 'Why this is right:' : 'Why this is wrong / what to fix:'}
          </strong>{' '}
          <span>{gradedResult.whyFeedback}</span>
        </div>
      )}
    </div>
  );
}

/**
 * Renders quiz summary score + 1-click Missed Questions -> Flashcards CTA.
 */
export function QuizResultSummary({
  gradedSummary,
  onConvertMissedToFlashcards,
  convertingFlashcards = false,
  convertedResult = null,
}) {
  if (!gradedSummary) return null;

  const missedCount = gradedSummary.missedItems.length;

  return (
    <div className="qe-summary" data-testid="quiz-result-summary">
      <div className="qe-score-row">
        <div>
          <span className="qe-score-label">Score ({gradedSummary.preset.label})</span>
          <strong className="qe-score-value">
            {gradedSummary.earnedMarks} / {gradedSummary.totalMarks} marks ({gradedSummary.accuracyPct}%)
          </strong>
        </div>
        <span className="qe-correct-count">
          {gradedSummary.correctCount} / {gradedSummary.totalQuestions} exact
        </span>
      </div>

      {missedCount > 0 && onConvertMissedToFlashcards && (
        <div className="qe-missed-cta">
          <div className="qe-missed-copy">
            <Sparkles size={15} aria-hidden="true" />
            <span>
              {missedCount} {missedCount === 1 ? 'question needs' : 'questions need'} review and logged
              to your weakness radar.
            </span>
          </div>
          {convertedResult ? (
            <span className="qe-converted-badge">
              <CheckCircle2 size={14} aria-hidden="true" />
              Added {convertedResult.createdCount} cards to deck
            </span>
          ) : (
            <button
              type="button"
              className="btn btn-secondary qe-flashcard-btn"
              onClick={onConvertMissedToFlashcards}
              disabled={convertingFlashcards}
            >
              <Layers size={14} aria-hidden="true" />
              {convertingFlashcards
                ? 'Creating cards…'
                : 'Turn missed questions into Flashcards'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
