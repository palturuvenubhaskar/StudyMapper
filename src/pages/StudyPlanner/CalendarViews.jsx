import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Circle,
  Clock,
  Layers,
  BookOpen,
  Trash2,
  X,
  Flag,
  Flame,
  Plus,
  Calendar as CalendarIcon,
} from 'lucide-react';
import {
  startOfDay,
  addDays,
  isSameDay,
  toDateKey,
  getStartOfWeek,
  formatDuration,
} from './calendarUtils';

const TIME_SLOTS = [
  { id: 'morning', label: 'Morning', window: '09:00' },
  { id: 'afternoon', label: 'Afternoon', window: '14:00' },
  { id: 'evening', label: 'Evening', window: '18:00' },
];

const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const DEFAULT_TONE = {
  dot: 'var(--brand-sf-pink-800)',
  bg: 'var(--modality-tutor-bg)',
  ink: 'var(--modality-tutor-ink)',
  surface: 'var(--modality-tutor-surface)',
};

function CalendarTaskCard({
  task,
  dayIndex,
  subject,
  subjectTone,
  compact = false,
  onToggleComplete,
  onSelectTask,
}) {
  const tone = (subject && subjectTone?.get(subject.id)) || DEFAULT_TONE;
  const isExam = task.type === 'exam';
  const isCram = task.type === 'cram';

  return (
    <div
      className={`sp-cal-task ${compact ? 'sp-cal-task--compact' : ''} ${
        task.completed ? 'sp-cal-task--done' : ''
      } ${isExam ? 'sp-cal-task--exam' : ''} ${isCram ? 'sp-cal-task--cram' : ''}`}
      style={{
        '--task-dot': isExam ? 'var(--destructive)' : isCram ? 'var(--brand-sf-peach-800)' : tone.dot,
        '--task-bg': isExam ? 'var(--error-background)' : isCram ? 'var(--modality-warm-bg)' : tone.bg,
        '--task-ink': isExam ? 'var(--error-foreground)' : isCram ? 'var(--modality-warm-ink)' : tone.ink,
      }}
    >
      <button
        type="button"
        className="sp-cal-check"
        onClick={(e) => {
          e.stopPropagation();
          onToggleComplete(dayIndex, task);
        }}
        aria-label={task.completed ? `Mark "${task.title}" incomplete` : `Mark "${task.title}" complete`}
        aria-pressed={Boolean(task.completed)}
      >
        {task.completed ? <CheckCircle2 size={compact ? 14 : 16} /> : <Circle size={compact ? 14 : 16} />}
      </button>

      <button
        type="button"
        className="sp-cal-task-body"
        onClick={() => onSelectTask({ task, dayIndex, subject })}
        title={task.title}
      >
        <span className="sp-cal-task-title">{task.title}</span>

        {!compact && (
          <span className="sp-cal-task-meta">
            {subject && (
              <span className="sp-cal-task-subject">
                <span className="sp-cal-subject-dot" aria-hidden="true" />
                {subject.title}
              </span>
            )}
            {isCram && (
              <span className="sp-cal-badge sp-cal-badge--cram">
                <Flame size={11} aria-hidden="true" />
                Cram
              </span>
            )}
            {isExam && (
              <span className="sp-cal-badge sp-cal-badge--exam">
                <Flag size={11} aria-hidden="true" />
                Exam
              </span>
            )}
            <span className="sp-cal-task-dur-pill tabular-nums">
              {formatDuration(task.durationMinutes || 25)}
            </span>
          </span>
        )}

        {compact && (
          <span className="sp-cal-task-compact-foot">
            <span className="sp-cal-subject-dot" aria-hidden="true" />
            <span className="sp-cal-task-dur tabular-nums">
              {formatDuration(task.durationMinutes || 25)}
            </span>
            {isCram && <span className="sp-cal-mini-tag sp-cal-mini-tag--cram">Cram</span>}
            {isExam && <span className="sp-cal-mini-tag sp-cal-mini-tag--exam">Exam</span>}
          </span>
        )}
      </button>
    </div>
  );
}

export function DayView({
  focusDate,
  today,
  examDay,
  planStart,
  getDayTasks,
  getTaskSubject,
  subjectTone,
  onToggleComplete,
  onSelectTask,
  onQuickAddForDate,
}) {
  const dayIndex = Math.round((startOfDay(focusDate) - planStart) / (1000 * 60 * 60 * 24));
  const tasks = getDayTasks(dayIndex);
  const isToday = isSameDay(focusDate, today);
  const isExamDay = examDay && isSameDay(focusDate, examDay);
  const totalMinutes = tasks.reduce((sum, task) => sum + (task.durationMinutes || 0), 0);
  const doneCount = tasks.filter((t) => t.completed).length;

  return (
    <div className="sp-day-view" data-testid="calendar-day-view">
      <div className="sp-day-view-head">
        <div>
          <div className="sp-day-title-row">
            <h3>
              {focusDate.toLocaleDateString(undefined, {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
              })}
            </h3>
            {isToday && <span className="sp-day-flag sp-day-flag--today">Today</span>}
            {isExamDay && (
              <span className="sp-day-flag sp-day-flag--exam">
                <Flag size={11} aria-hidden="true" />
                Exam day
              </span>
            )}
          </div>
          <p className="sp-panel-sub tabular-nums">
            {tasks.length} {tasks.length === 1 ? 'block' : 'blocks'} · {formatDuration(totalMinutes)}
            {tasks.length > 0 && ` · ${doneCount}/${tasks.length} completed`}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary sp-quick-day-btn"
          onClick={() => onQuickAddForDate(toDateKey(focusDate))}
        >
          <Plus size={14} aria-hidden="true" />
          Add block
        </button>
      </div>

      <div className="sp-slots">
        {TIME_SLOTS.map((slot) => {
          const slotTasks = tasks.filter((t) => (t.timeSlot || 'morning') === slot.id);
          const slotMinutes = slotTasks.reduce((sum, t) => sum + (t.durationMinutes || 0), 0);

          return (
            <section key={slot.id} className="sp-slot" aria-label={`${slot.label} slot`}>
              <header className="sp-slot-head">
                <div className="sp-slot-title-group">
                  <span className="sp-slot-time tabular-nums">{slot.window}</span>
                  <span className="sp-slot-label">{slot.label}</span>
                  {slotMinutes > 0 && (
                    <span className="sp-slot-dur tabular-nums">{formatDuration(slotMinutes)}</span>
                  )}
                </div>
                <button
                  type="button"
                  className="sp-slot-add"
                  onClick={() => onQuickAddForDate(toDateKey(focusDate), slot.id)}
                  aria-label={`Add block to ${slot.label.toLowerCase()}`}
                  title={`Add block to ${slot.label.toLowerCase()}`}
                >
                  <Plus size={14} aria-hidden="true" />
                </button>
              </header>
              {slotTasks.length === 0 ? (
                <p className="sp-slot-empty">Open window — click + to schedule a session.</p>
              ) : (
                <div className="sp-slot-list">
                  {slotTasks.map((task) => (
                    <CalendarTaskCard
                      key={task.id}
                      task={task}
                      dayIndex={dayIndex}
                      subject={getTaskSubject(task)}
                      subjectTone={subjectTone}
                      onToggleComplete={onToggleComplete}
                      onSelectTask={onSelectTask}
                    />
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

export function WeekView({
  focusDate,
  today,
  examDay,
  planStart,
  getDayTasks,
  getTaskSubject,
  subjectTone,
  onToggleComplete,
  onSelectTask,
  onDrillToDay,
  onQuickAddForDate,
}) {
  const weekStart = getStartOfWeek(focusDate);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  return (
    <div className="sp-week-grid" data-testid="calendar-week-view">
      {weekDays.map((date) => {
        const dayIndex = Math.round((date - planStart) / (1000 * 60 * 60 * 24));
        const tasks = getDayTasks(dayIndex);
        const isToday = isSameDay(date, today);
        const isExamDay = examDay && isSameDay(date, examDay);
        const dayMinutes = tasks.reduce((sum, task) => sum + (task.durationMinutes || 0), 0);

        return (
          <article
            key={toDateKey(date)}
            className={`sp-week-col ${isToday ? 'sp-week-col--today' : ''} ${
              isExamDay ? 'sp-week-col--exam' : ''
            }`}
          >
            <div className="sp-week-col-top">
              <button
                type="button"
                className="sp-week-col-head"
                onClick={() => onDrillToDay(date)}
                title="Open Day view"
              >
                <div className="sp-week-col-row">
                  <span className="sp-week-col-dow">
                    {date.toLocaleDateString(undefined, { weekday: 'short' })}
                  </span>
                  {isToday && <span className="sp-week-today-dot" title="Today" />}
                </div>
                <div className="sp-week-col-row">
                  <span className="sp-week-col-num tabular-nums">{date.getDate()}</span>
                  {isExamDay ? (
                    <span className="sp-cal-badge sp-cal-badge--exam">
                      <Flag size={10} aria-hidden="true" />
                      Exam
                    </span>
                  ) : dayMinutes > 0 ? (
                    <span className="sp-week-col-mins tabular-nums">{formatDuration(dayMinutes)}</span>
                  ) : null}
                </div>
              </button>
              {onQuickAddForDate && (
                <button
                  type="button"
                  className="sp-week-col-add"
                  onClick={() => onQuickAddForDate(toDateKey(date))}
                  aria-label={`Add block on ${date.toDateString()}`}
                  title="Add block"
                >
                  <Plus size={13} aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="sp-week-col-tasks">
              {tasks.length === 0 ? (
                <span className="sp-week-col-empty">Open day</span>
              ) : (
                tasks.map((task) => (
                  <CalendarTaskCard
                    key={task.id}
                    task={task}
                    dayIndex={dayIndex}
                    subject={getTaskSubject(task)}
                    subjectTone={subjectTone}
                    compact
                    onToggleComplete={onToggleComplete}
                    onSelectTask={onSelectTask}
                  />
                ))
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function MonthView({
  focusDate,
  today,
  examDay,
  planStart,
  getDayTasks,
  getTaskSubject,
  subjectTone,
  onToggleComplete,
  onSelectTask,
  onDrillToDay,
}) {
  const monthStart = new Date(focusDate.getFullYear(), focusDate.getMonth(), 1);
  const gridStart = getStartOfWeek(monthStart);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));

  // Trim trailing full week if all 7 days belong to next month
  const lastWeekAllOutside = cells.slice(35).every((d) => d.getMonth() !== focusDate.getMonth());
  const visibleCells = lastWeekAllOutside ? cells.slice(0, 35) : cells;

  return (
    <div className="sp-month" data-testid="calendar-month-view">
      <div className="sp-month-weekdays" aria-hidden="true">
        {WEEKDAY_HEADERS.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>

      <div className="sp-month-grid">
        {visibleCells.map((date) => {
          const isCurrentMonth = date.getMonth() === focusDate.getMonth();
          const isToday = isSameDay(date, today);
          const isExamDay = examDay && isSameDay(date, examDay);
          const dayIndex = Math.round((date - planStart) / (1000 * 60 * 60 * 24));
          const tasks = getDayTasks(dayIndex);
          const overflowCount = tasks.length > 3 ? tasks.length - 3 : 0;

          return (
            <div
              key={toDateKey(date)}
              className={`sp-month-cell ${!isCurrentMonth ? 'sp-month-cell--muted' : ''} ${
                isToday ? 'sp-month-cell--today' : ''
              } ${isExamDay ? 'sp-month-cell--exam' : ''}`}
            >
              <button
                type="button"
                className="sp-month-cell-head"
                onClick={() => onDrillToDay(date)}
                aria-label={`View ${date.toDateString()}`}
              >
                <span className="sp-month-num tabular-nums">{date.getDate()}</span>
                {isExamDay && <Flag size={11} className="sp-month-exam-icon" aria-label="Exam day" />}
              </button>

              <div className="sp-month-cell-tasks">
                {tasks.slice(0, 3).map((task) => (
                  <CalendarTaskCard
                    key={task.id}
                    task={task}
                    dayIndex={dayIndex}
                    subject={getTaskSubject(task)}
                    subjectTone={subjectTone}
                    compact
                    onToggleComplete={onToggleComplete}
                    onSelectTask={onSelectTask}
                  />
                ))}
                {overflowCount > 0 && (
                  <button
                    type="button"
                    className="sp-month-more"
                    onClick={() => onDrillToDay(date)}
                  >
                    +{overflowCount} more
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function MicroPlanModal({
  selected,
  planStart,
  subjectTone,
  onClose,
  onToggleComplete,
  onMoveTask,
  onDeleteTask,
}) {
  useEffect(() => {
    if (!selected) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected, onClose]);

  if (!selected) return null;

  const { task, dayIndex, subject } = selected;
  const scheduledDate = addDays(planStart, dayIndex);
  const tone = (subject && subjectTone?.get(subject.id)) || DEFAULT_TONE;

  return (
    <div
      className="sp-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sp-microplan-title"
      onClick={onClose}
    >
      <div className="sp-modal" onClick={(e) => e.stopPropagation()}>
        <header className="sp-modal-head">
          <div className="sp-modal-badges">
            {subject && (
              <span
                className="sp-modal-subject"
                style={{ '--pill-bg': tone.bg, '--pill-ink': tone.ink, '--pill-dot': tone.dot }}
              >
                <span className="sp-legend-dot" style={{ background: tone.dot }} aria-hidden="true" />
                {subject.title}
              </span>
            )}
            <span className="sp-modal-chip tabular-nums">
              <Clock size={12} aria-hidden="true" />
              {formatDuration(task.durationMinutes || 25)}
            </span>
            {task.type === 'cram' && (
              <span className="sp-cal-badge sp-cal-badge--cram">
                <Flame size={11} aria-hidden="true" />
                Cram
              </span>
            )}
            {task.type === 'exam' && (
              <span className="sp-cal-badge sp-cal-badge--exam">
                <Flag size={11} aria-hidden="true" />
                Exam
              </span>
            )}
          </div>
          <button type="button" className="sp-modal-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <h3 id="sp-microplan-title" className="sp-modal-title">
          {task.title}
        </h3>
        <p className="sp-modal-date">
          <CalendarIcon size={13} aria-hidden="true" />
          <span>
            {scheduledDate.toLocaleDateString(undefined, {
              weekday: 'long',
              month: 'short',
              day: 'numeric',
            })}{' '}
            · {(task.timeSlot || 'morning').replace(/^\w/, (c) => c.toUpperCase())}
          </span>
        </p>

        <div className="sp-microplan-box">
          <h4>Session micro-plan</h4>
          <ol className="sp-microplan-steps">
            {(task.microPlan || []).map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </div>

        <div className="sp-modal-controls">
          <label className="sp-modal-slot-label">
            <span>Move date</span>
            <input
              type="date"
              className="input"
              value={toDateKey(scheduledDate)}
              onChange={(e) => {
                if (!e.target.value) return;
                const nextDate = new Date(`${e.target.value}T00:00:00`);
                const nextIndex = Math.round((nextDate - planStart) / (1000 * 60 * 60 * 24));
                onMoveTask(dayIndex, task, nextIndex, task.timeSlot || 'morning');
              }}
            />
          </label>
          <label className="sp-modal-slot-label">
            <span>Time slot</span>
            <select
              className="input"
              value={task.timeSlot || 'morning'}
              onChange={(e) => onMoveTask(dayIndex, task, dayIndex, e.target.value)}
            >
              <option value="morning">Morning (09:00)</option>
              <option value="afternoon">Afternoon (14:00)</option>
              <option value="evening">Evening (18:00)</option>
            </select>
          </label>
        </div>

        <footer className="sp-modal-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onToggleComplete(dayIndex, task)}
          >
            <CheckCircle2 size={15} aria-hidden="true" />
            {task.completed ? 'Mark incomplete' : 'Mark complete'}
          </button>

          {task.topic_id && (
            <>
              <Link className="btn btn-primary" to={`/topic/${task.topic_id}`}>
                <BookOpen size={15} aria-hidden="true" />
                Open topic
              </Link>
              <Link className="btn btn-secondary" to={`/topic/${task.topic_id}/flashcards`}>
                <Layers size={15} aria-hidden="true" />
                Flashcards
              </Link>
            </>
          )}

          <button
            type="button"
            className="btn sp-cram-btn sp-modal-del"
            onClick={() => onDeleteTask(dayIndex, task)}
            aria-label="Delete block"
          >
            <Trash2 size={15} aria-hidden="true" />
            Delete
          </button>
        </footer>
      </div>
    </div>
  );
}
