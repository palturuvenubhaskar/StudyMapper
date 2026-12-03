import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { getStudentProfile, saveStudentProfile, getAllSubjects, getStudyPlan } from '../../data/repository';
import { db } from '../../data/db';
import {
  generateAdaptivePlan,
  triggerPanicMode,
  normalizeSchedule,
  ensureStudyPlan,
  toggleTaskCompleted,
  addCustomTaskToPlan,
  moveTaskInPlan,
  deleteTaskFromPlan,
  applyNaturalLanguageScheduleCommand,
} from '../../core/planner/adaptivePlanner';
import { downloadIcsFile } from '../../core/planner/icalExport';
import {
  Calendar,
  RefreshCw,
  Loader,
  AlertTriangle,
  Download,
  BookOpen,
  Clock,
  Hourglass,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Send,
  Plus,
  Filter,
  Flag,
  CheckCircle2,
} from 'lucide-react';
import { useToast } from '../../components/ToastProvider/toastContext';
import GeneratingState from '../../components/GeneratingState/GeneratingState';
import {
  DayView,
  WeekView,
  MonthView,
  MicroPlanModal,
} from './CalendarViews';
import {
  startOfDay,
  addDays,
  toDateKey,
  getStartOfWeek,
  formatDuration,
} from './calendarUtils';
import './StudyPlanner.css';

const DAY_MS = 1000 * 60 * 60 * 24;
const SUBJECT_COLORS = ['#4f46e5', '#0ea5e9', '#8b5cf6', '#059669', '#d97706', '#db2777'];
const PACE_MODES = [
  { id: 'standard', label: 'Standard' },
  { id: 'cram', label: 'Cram' },
  { id: 'comprehension', label: 'Deep' },
];
const NL_SUGGESTIONS = [
  "Move Friday's OS revision to Thursday evening",
  'Add 3 cram blocks before Monday exam',
];

const formatDate = (value, options) =>
  value ? new Date(value).toLocaleDateString(undefined, options) : '';

const formatExamDate = (value) =>
  value ? formatDate(`${value}T00:00:00`, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not set';

export default function StudyPlanner() {
  const [profile, setProfile] = useState(null);
  const [plan, setPlan] = useState(null);
  const [schedule, setSchedule] = useState(null);
  const [subjects, setSubjects] = useState([]);
  const [selectedSubjects, setSelectedSubjects] = useState([]);
  const [examDate, setExamDate] = useState('');
  const [paceMode, setPaceMode] = useState('standard');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [goal, setGoal] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [lookups, setLookups] = useState({ topics: new Map(), units: new Map(), subjectById: new Map() });
  const [topicCounts, setTopicCounts] = useState({});

  // Calendar UI state
  const [viewMode, setViewMode] = useState('week'); // 'day' | 'week' | 'month'
  const [focusDate, setFocusDate] = useState(() => startOfDay(new Date()));
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [hideCompleted, setHideCompleted] = useState(false);
  const [selectedBlock, setSelectedBlock] = useState(null);

  // Natural language bar state
  const [nlCommand, setNlCommand] = useState('');
  const [isApplyingNl, setIsApplyingNl] = useState(false);

  // Manual event / task form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customDate, setCustomDate] = useState(() => toDateKey(new Date()));
  const [customSlot, setCustomSlot] = useState('morning');
  const [customDuration, setCustomDuration] = useState(45);
  const [customSubjectId, setCustomSubjectId] = useState('');
  const [customType, setCustomType] = useState('custom');

  const toast = useToast();

  const loadProfileAndData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [prof, subs, units, topics] = await Promise.all([
        getStudentProfile(),
        getAllSubjects(),
        db.units.toArray(),
        db.topics.toArray(),
      ]);

      const topicMap = new Map(topics.map((topic) => [topic.id, topic]));
      const unitMap = new Map(units.map((unit) => [unit.id, unit]));
      const subjectMap = new Map(subs.map((subject) => [subject.id, subject]));

      const counts = {};
      const topicsPerUnit = new Map();
      topics.forEach((topic) => {
        topicsPerUnit.set(topic.unit_id, (topicsPerUnit.get(topic.unit_id) || 0) + 1);
      });
      units.forEach((unit) => {
        counts[unit.subject_id] = (counts[unit.subject_id] || 0) + (topicsPerUnit.get(unit.id) || 0);
      });

      setProfile(prof);
      setSubjects(subs);
      setTopicCounts(counts);
      setLookups({ topics: topicMap, units: unitMap, subjectById: subjectMap });

      if (prof) {
        const existingPlan = await getStudyPlan(prof.id);
        if (existingPlan && existingPlan.plan_json) {
          try {
            const parsed = normalizeSchedule(JSON.parse(existingPlan.plan_json));
            setPlan(existingPlan);
            setSchedule(parsed);
            setExamDate(existingPlan.exam_date || '');
            if (existingPlan.mode) setPaceMode(existingPlan.mode);

            const plannedSubjectIds = new Set();
            Object.values(parsed).flat().forEach((task) => {
              if (task.subjectId) {
                plannedSubjectIds.add(task.subjectId);
                return;
              }
              const topic = topicMap.get(task.topic_id);
              const unit = topic ? unitMap.get(topic.unit_id) : null;
              if (unit) plannedSubjectIds.add(unit.subject_id);
            });
            if (plannedSubjectIds.size > 0) {
              setSelectedSubjects((current) => (current.length > 0 ? current : [...plannedSubjectIds]));
            }
          } catch (err) {
            console.error('Saved study plan is corrupted:', err);
            toast('Your saved plan could not be read. You can generate a new one.', 'warning');
          }
        }
      }
    } catch (err) {
      console.error('Failed to load the study planner:', err);
      toast('Could not load your study planner. Please refresh and try again.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadProfileAndData();
  }, [loadProfileAndData]);

  const handleSubjectToggle = (id) => {
    setSelectedSubjects((prev) =>
      prev.includes(id) ? prev.filter((subjectId) => subjectId !== id) : [...prev, id]
    );
  };

  const generatePlan = async () => {
    if (!examDate) {
      toast('Please select an exam date', 'error');
      return;
    }
    if (selectedSubjects.length === 0) {
      toast('Please select at least one subject', 'error');
      return;
    }

    setIsGenerating(true);
    try {
      const newPlan = await generateAdaptivePlan(profile.id, examDate, selectedSubjects, paceMode);
      setPlan(newPlan);
      setSchedule(normalizeSchedule(JSON.parse(newPlan.plan_json)));
      setFocusDate(startOfDay(new Date()));
      toast('Adaptive study plan generated successfully!', 'success');
    } catch (err) {
      console.error(err);
      toast('Failed to generate plan: ' + err.message, 'error');
    }
    setIsGenerating(false);
  };

  const handlePanicMode = async () => {
    if (!plan) return;
    if (
      window.confirm(
        'Panic Mode will forcefully compress your remaining tasks into the days left, potentially dropping low-priority tasks. Continue?'
      )
    ) {
      setIsGenerating(true);
      try {
        const completedTopicIds = [];
        Object.values(schedule || {})
          .flat()
          .forEach((task) => {
            if (task.completed && task.topic_id) {
              completedTopicIds.push(task.topic_id);
            }
          });
        const updatedPlan = await triggerPanicMode(plan.id, completedTopicIds);
        setPlan(updatedPlan);
        setSchedule(normalizeSchedule(JSON.parse(updatedPlan.plan_json)));
        setPaceMode('cram');
        toast('Panic mode activated. Schedule compressed.', 'warning');
      } catch (err) {
        console.error(err);
        toast('Failed to activate panic mode.', 'error');
      }
      setIsGenerating(false);
    }
  };

  const handleExport = () => {
    if (!schedule) return;
    const exportStart = plan?.start_date
      ? startOfDay(`${plan.start_date}T00:00:00`)
      : plan?.updated_at
        ? startOfDay(plan.updated_at)
        : startOfDay(new Date());
    downloadIcsFile(schedule, exportStart);
    toast('Calendar file downloaded!', 'success');
  };

  const handleSaveProfile = async (event) => {
    event?.preventDefault();
    if (!goal.trim()) return;
    setIsSaving(true);
    try {
      await saveStudentProfile({ career_goal: goal.trim() });
      await loadProfileAndData();
      toast('Profile created successfully!', 'success');
    } catch {
      toast('Failed to save profile.', 'error');
    }
    setIsSaving(false);
  };

  const handleToggleComplete = async (dayIndex, task) => {
    if (!plan) return;
    try {
      const result = await toggleTaskCompleted(plan.id, dayIndex, task.id);
      setPlan(result.plan);
      setSchedule(result.schedule);
      if (selectedBlock && selectedBlock.task.id === task.id) {
        setSelectedBlock({ ...selectedBlock, task: result.task });
      }
      toast(result.task.completed ? 'Block marked complete!' : 'Block reopened.', 'success');
    } catch (err) {
      console.error(err);
      toast('Could not update task completion.', 'error');
    }
  };

  const handleMoveTask = async (fromDayIndex, task, toDayIndex, nextSlot) => {
    if (!plan) return;
    try {
      const result = await moveTaskInPlan(plan.id, fromDayIndex, task.id, toDayIndex, nextSlot);
      setPlan(result.plan);
      setSchedule(result.schedule);
      if (selectedBlock && selectedBlock.task.id === task.id) {
        setSelectedBlock({ ...selectedBlock, dayIndex: toDayIndex, task: result.task });
      }
      toast('Study block rescheduled.', 'success');
    } catch (err) {
      console.error(err);
      toast('Could not move study block.', 'error');
    }
  };

  const handleDeleteTask = async (dayIndex, task) => {
    if (!plan) return;
    try {
      const result = await deleteTaskFromPlan(plan.id, dayIndex, task.id);
      setPlan(result.plan);
      setSchedule(result.schedule);
      setSelectedBlock(null);
      toast('Removed block from calendar.', 'info');
    } catch (err) {
      console.error(err);
      toast('Could not delete block.', 'error');
    }
  };

  const handleNaturalLanguageSubmit = async (event, overrideCommand) => {
    event?.preventDefault();
    const text = (overrideCommand ?? nlCommand).trim();
    if (!text) return;

    setIsApplyingNl(true);
    try {
      const activePlan = plan || (await ensureStudyPlan(profile.id, examDate));
      const result = await applyNaturalLanguageScheduleCommand(activePlan.id, text, { lookups });
      setPlan(result.plan);
      setSchedule(result.schedule);
      if (!overrideCommand) setNlCommand('');
      toast(result.summary, 'success');
    } catch (err) {
      console.error(err);
      toast(err.message || 'Could not apply natural-language command.', 'error');
    } finally {
      setIsApplyingNl(false);
    }
  };

  const handleCreateCustomEvent = async (event) => {
    event?.preventDefault();
    if (!customTitle.trim()) {
      toast('Enter a title for the event.', 'error');
      return;
    }

    try {
      const activePlan = plan || (await ensureStudyPlan(profile.id, examDate || customDate));
      const result = await addCustomTaskToPlan(activePlan.id, {
        date: customDate,
        title: customTitle.trim(),
        durationMinutes: Number(customDuration) || 30,
        subjectId: customSubjectId || null,
        timeSlot: customSlot,
        type: customType,
      });
      setPlan(result.plan);
      setSchedule(result.schedule);
      setCustomTitle('');
      setShowAddForm(false);
      setFocusDate(startOfDay(`${customDate}T00:00:00`));
      toast(`Added "${result.task.title}" to calendar.`, 'success');
    } catch (err) {
      console.error(err);
      toast('Failed to add event.', 'error');
    }
  };

  const handleQuickAddForDate = (dateKey) => {
    setCustomDate(dateKey);
    setShowAddForm(true);
  };

  const navigateCalendar = (direction) => {
    setFocusDate((prev) => {
      if (viewMode === 'day') return addDays(prev, direction);
      if (viewMode === 'week') return addDays(prev, direction * 7);
      return new Date(prev.getFullYear(), prev.getMonth() + direction, 1);
    });
  };

  if (isLoading) {
    return (
      <div className="study-planner-container">
        <div className="sp-loading" aria-busy="true">
          <div className="skeleton" style={{ height: '52px', width: '46%' }} />
          <div className="skeleton" style={{ height: '18px', width: '32%' }} />
          <div className="sp-loading-grid">
            <div className="skeleton" style={{ height: '420px' }} />
            <div className="skeleton" style={{ height: '420px' }} />
          </div>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="study-planner-container">
        <div className="sp-gate">
          <span className="sp-gate-icon">
            <BookOpen size={22} aria-hidden="true" />
          </span>
          <h1>Set up your planner</h1>
          <p>
            Tell us what you're working toward. It gives your plan a goal to schedule around.
          </p>
          <form className="sp-gate-form" onSubmit={handleSaveProfile}>
            <label htmlFor="planner-goal">Primary learning or career goal</label>
            <input
              id="planner-goal"
              type="text"
              className="input"
              placeholder="e.g. Master React and Node.js"
              value={goal}
              onChange={(event) => setGoal(event.target.value)}
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!goal.trim() || isSaving}
            >
              {isSaving ? 'Saving…' : 'Create my planner'}
            </button>
          </form>
          <p className="sp-gate-hint">You can change this later in Settings.</p>
        </div>
      </div>
    );
  }

  const today = startOfDay(new Date());
  const planStart = plan?.start_date
    ? startOfDay(`${plan.start_date}T00:00:00`)
    : plan?.updated_at
      ? startOfDay(plan.updated_at)
      : today;

  const subjectColor = new Map(
    subjects.map((subject, index) => [subject.id, SUBJECT_COLORS[index % SUBJECT_COLORS.length]])
  );

  const getTaskSubject = (task) => {
    if (task.subjectId && lookups.subjectById.has(task.subjectId)) {
      return lookups.subjectById.get(task.subjectId);
    }
    const topic = lookups.topics.get(task.topic_id);
    const unit = topic ? lookups.units.get(topic.unit_id) : null;
    return unit ? lookups.subjectById.get(unit.subject_id) : null;
  };

  const getDayTasks = (dayIndex) => {
    if (!schedule) return [];
    const list = schedule[String(dayIndex)] || schedule[dayIndex] || [];
    return list.filter((task) => {
      if (hideCompleted && task.completed) return false;
      if (subjectFilter !== 'all') {
        const subject = getTaskSubject(task);
        if (!subject || subject.id !== subjectFilter) return false;
      }
      return true;
    });
  };

  const days = schedule
    ? Object.entries(schedule)
        .map(([rawIndex, tasks]) => {
          const index = Number(rawIndex);
          return { index, date: addDays(planStart, index), tasks: Array.isArray(tasks) ? tasks : [] };
        })
        .sort((a, b) => a.index - b.index)
    : [];

  const allTasks = days.flatMap((day) => day.tasks);
  const completedTasksCount = allTasks.filter((task) => task.completed).length;
  const totalMinutes = allTasks.reduce((sum, task) => sum + (task.durationMinutes || 0), 0);
  const uniqueTopicCount = new Set(allTasks.map((task) => task.topic_id).filter(Boolean)).size;

  const plannedSubjectIds = new Set();
  allTasks.forEach((task) => {
    const subject = getTaskSubject(task);
    if (subject) plannedSubjectIds.add(subject.id);
  });
  const plannedSubjects = subjects.filter((subject) => plannedSubjectIds.has(subject.id));

  const customMilestones = days.flatMap((day) =>
    day.tasks
      .filter((task) => task.type === 'exam')
      .map((task) => ({ ...task, date: day.date, dayIndex: day.index }))
  );

  const examDay = examDate ? startOfDay(`${examDate}T00:00:00`) : null;
  const daysToExam = examDay ? Math.round((examDay - today) / DAY_MS) : null;
  const countdownCopy =
    daysToExam === null
      ? 'Set an exam date'
      : daysToExam > 1
        ? `${daysToExam} days from today`
        : daysToExam === 1
          ? '1 day from today'
          : daysToExam === 0
            ? 'Your exam is today'
            : 'This date has already passed';

  const canGenerate =
    Boolean(examDate) &&
    daysToExam !== null &&
    daysToExam > 0 &&
    selectedSubjects.length > 0 &&
    !isGenerating;

  const activeRangeLabel = (() => {
    if (viewMode === 'day') {
      return formatDate(focusDate, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    }
    if (viewMode === 'week') {
      const start = getStartOfWeek(focusDate);
      const end = addDays(start, 6);
      return `${formatDate(start, { month: 'short', day: 'numeric' })} – ${formatDate(end, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })}`;
    }
    return formatDate(focusDate, { month: 'long', year: 'numeric' });
  })();

  return (
    <div className="study-planner-container">
      <header className="sp-head">
        <div>
          <h1 className="sp-title">Study planner</h1>
          <p className="sp-subtitle">
            Interactive study calendar built from topic difficulty, exam milestones, and natural-language commands.
          </p>
        </div>
        {schedule && (
          <div className="sp-head-actions">
            <button type="button" className="btn btn-secondary" onClick={handleExport}>
              <Download size={16} aria-hidden="true" />
              Export to calendar
            </button>
          </div>
        )}
      </header>

      <section className="sp-status" aria-label="Plan overview">
        <div className="sp-status-item">
          <Calendar size={16} aria-hidden="true" />
          <span>Exam</span>
          <strong>{formatExamDate(examDate)}</strong>
        </div>
        <span className="sp-status-divider" aria-hidden="true" />
        <div className="sp-status-item">
          <Hourglass size={16} aria-hidden="true" />
          <span>Time left</span>
          <strong>
            {daysToExam === null
              ? 'Not set'
              : daysToExam > 1
                ? `${daysToExam} days`
                : daysToExam === 1
                  ? '1 day'
                  : daysToExam === 0
                    ? 'Today'
                    : 'Passed'}
          </strong>
        </div>
        <span className="sp-status-divider" aria-hidden="true" />
        <div className="sp-status-item">
          <Clock size={16} aria-hidden="true" />
          <span>Planned</span>
          <strong>
            {schedule
              ? `${uniqueTopicCount || allTasks.length} ${uniqueTopicCount ? 'topics' : 'events'} · ${formatDuration(totalMinutes)}`
              : 'No plan yet'}
          </strong>
        </div>
        {schedule && allTasks.length > 0 && (
          <>
            <span className="sp-status-divider" aria-hidden="true" />
            <div className="sp-status-item">
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>Progress</span>
              <strong>
                {completedTasksCount}/{allTasks.length} completed
              </strong>
            </div>
          </>
        )}
      </section>

      <div className={`sp-layout ${schedule ? '' : 'sp-layout--empty'}`}>
        <main className="sp-main">
          <section className="sp-panel sp-nl-card" aria-label="Natural-language scheduler">
            <form className="sp-nl-form" onSubmit={handleNaturalLanguageSubmit}>
              <span className="sp-nl-icon" aria-hidden="true">
                <MessageSquare size={16} />
              </span>
              <input
                type="text"
                className="input sp-nl-input"
                aria-label="Natural-language planner command"
                placeholder='e.g. "Move Friday&apos;s OS revision to Thursday evening" or "Add 3 cram blocks before Monday exam"'
                value={nlCommand}
                onChange={(e) => setNlCommand(e.target.value)}
                disabled={isApplyingNl}
              />
              <button
                type="submit"
                className="btn btn-primary sp-nl-submit"
                disabled={!nlCommand.trim() || isApplyingNl}
              >
                {isApplyingNl ? <Loader className="spin-icon" size={15} /> : <Send size={15} />}
                Apply
              </button>
            </form>
            <div className="sp-nl-chips">
              <span className="sp-nl-hint">Try:</span>
              {NL_SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className="sp-nl-chip"
                  onClick={() => setNlCommand(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </section>

          {isGenerating ? (
            <section className="sp-panel sp-generating">
              <GeneratingState
                label="Building your adaptive plan"
                hint="Balancing difficulty, deadlines, and your available study days."
              />
            </section>
          ) : schedule ? (
            <section className="sp-panel sp-schedule" aria-labelledby="sp-schedule-title">
              <div className="sp-cal-toolbar">
                <div className="sp-cal-nav">
                  <button
                    type="button"
                    className="btn btn-secondary sp-icon-btn"
                    onClick={() => navigateCalendar(-1)}
                    aria-label="Previous period"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary sp-today-btn"
                    onClick={() => setFocusDate(today)}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary sp-icon-btn"
                    onClick={() => navigateCalendar(1)}
                    aria-label="Next period"
                  >
                    <ChevronRight size={16} />
                  </button>
                  <h2 id="sp-schedule-title" className="sp-cal-heading">
                    {activeRangeLabel}
                  </h2>
                </div>

                <div className="sp-view-switch" role="group" aria-label="Calendar view">
                  {['day', 'week', 'month'].map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={`sp-view-btn ${viewMode === mode ? 'sp-view-btn--active' : ''}`}
                      onClick={() => setViewMode(mode)}
                      aria-pressed={viewMode === mode}
                    >
                      {mode.charAt(0).toUpperCase() + mode.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              {plannedSubjects.length > 0 && (
                <ul className="sp-legend" aria-label="Subjects in this plan">
                  {plannedSubjects.map((subject) => (
                    <li key={subject.id}>
                      <span
                        className="sp-legend-dot"
                        style={{ background: subjectColor.get(subject.id) }}
                        aria-hidden="true"
                      />
                      {subject.title}
                    </li>
                  ))}
                </ul>
              )}

              {viewMode === 'day' && (
                <DayView
                  focusDate={focusDate}
                  today={today}
                  examDay={examDay}
                  planStart={planStart}
                  getDayTasks={getDayTasks}
                  getTaskSubject={getTaskSubject}
                  subjectColor={subjectColor}
                  onToggleComplete={handleToggleComplete}
                  onSelectTask={setSelectedBlock}
                  onQuickAddForDate={handleQuickAddForDate}
                />
              )}

              {viewMode === 'week' && (
                <WeekView
                  focusDate={focusDate}
                  today={today}
                  examDay={examDay}
                  planStart={planStart}
                  getDayTasks={getDayTasks}
                  getTaskSubject={getTaskSubject}
                  subjectColor={subjectColor}
                  onToggleComplete={handleToggleComplete}
                  onSelectTask={setSelectedBlock}
                  onDrillToDay={(date) => {
                    setFocusDate(date);
                    setViewMode('day');
                  }}
                />
              )}

              {viewMode === 'month' && (
                <MonthView
                  focusDate={focusDate}
                  today={today}
                  examDay={examDay}
                  planStart={planStart}
                  getDayTasks={getDayTasks}
                  getTaskSubject={getTaskSubject}
                  subjectColor={subjectColor}
                  onToggleComplete={handleToggleComplete}
                  onSelectTask={setSelectedBlock}
                  onDrillToDay={(date) => {
                    setFocusDate(date);
                    setViewMode('day');
                  }}
                />
              )}
            </section>
          ) : (
            <section className="sp-panel sp-empty">
              <span className="sp-empty-icon">
                <Calendar size={22} aria-hidden="true" />
              </span>
              <h2>No schedule yet</h2>
              {subjects.length === 0 ? (
                <>
                  <p>Your plan needs at least one subject or manual event to get started.</p>
                  <Link className="btn btn-primary" to="/create">Create a subject</Link>
                </>
              ) : (
                <p>Set an exam date and pick the subjects you want to cover, or add a manual event in the Events sidebar.</p>
              )}
            </section>
          )}
        </main>

        <aside className="sp-sidebar" aria-label="Events and plan settings">
          <section className="sp-panel sp-events-sidebar" aria-labelledby="sp-events-title">
            <div className="sp-panel-head">
              <h2 id="sp-events-title">Events &amp; filters</h2>
              <button
                type="button"
                className="btn btn-secondary sp-add-toggle"
                onClick={() => setShowAddForm((prev) => !prev)}
                aria-expanded={showAddForm}
              >
                <Plus size={14} aria-hidden="true" />
                {showAddForm ? 'Close' : 'Add event'}
              </button>
            </div>

            {showAddForm && (
              <form className="sp-custom-form" onSubmit={handleCreateCustomEvent}>
                <input
                  type="text"
                  className="input"
                  placeholder="Event or revision title"
                  aria-label="Event title"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                />
                <div className="sp-custom-row">
                  <input
                    type="date"
                    className="input"
                    aria-label="Event date"
                    value={customDate}
                    onChange={(e) => setCustomDate(e.target.value)}
                  />
                  <select
                    className="input"
                    aria-label="Event time slot"
                    value={customSlot}
                    onChange={(e) => setCustomSlot(e.target.value)}
                  >
                    <option value="morning">Morning</option>
                    <option value="afternoon">Afternoon</option>
                    <option value="evening">Evening</option>
                  </select>
                </div>
                <div className="sp-custom-row">
                  <select
                    className="input"
                    aria-label="Event type"
                    value={customType}
                    onChange={(e) => setCustomType(e.target.value)}
                  >
                    <option value="custom">Study block</option>
                    <option value="cram">Cram block</option>
                    <option value="exam">Exam milestone</option>
                  </select>
                  <input
                    type="number"
                    className="input"
                    aria-label="Duration minutes"
                    min={10}
                    max={240}
                    step={5}
                    value={customDuration}
                    onChange={(e) => setCustomDuration(e.target.value)}
                  />
                </div>
                {subjects.length > 0 && (
                  <select
                    className="input"
                    aria-label="Event subject"
                    value={customSubjectId}
                    onChange={(e) => setCustomSubjectId(e.target.value)}
                  >
                    <option value="">General / All subjects</option>
                    {subjects.map((subject) => (
                      <option key={subject.id} value={subject.id}>
                        {subject.title}
                      </option>
                    ))}
                  </select>
                )}
                <button type="submit" className="btn btn-primary sp-custom-save">
                  Save to calendar
                </button>
              </form>
            )}

            <div className="sp-filter-block">
              <div className="sp-filter-label">
                <Filter size={13} aria-hidden="true" />
                <span>Filter by subject</span>
              </div>
              <div className="sp-filter-pills">
                <button
                  type="button"
                  className={`sp-filter-pill ${subjectFilter === 'all' ? 'sp-filter-pill--active' : ''}`}
                  onClick={() => setSubjectFilter('all')}
                >
                  All
                </button>
                {subjects.map((subject) => (
                  <button
                    key={subject.id}
                    type="button"
                    className={`sp-filter-pill ${
                      subjectFilter === subject.id ? 'sp-filter-pill--active' : ''
                    }`}
                    onClick={() => setSubjectFilter(subject.id)}
                  >
                    <span
                      className="sp-legend-dot"
                      style={{ background: subjectColor.get(subject.id) }}
                      aria-hidden="true"
                    />
                    {subject.title}
                  </button>
                ))}
              </div>

              <label className="sp-hide-done">
                <input
                  type="checkbox"
                  checked={hideCompleted}
                  onChange={(e) => setHideCompleted(e.target.checked)}
                />
                <span>Hide completed blocks</span>
              </label>
            </div>

            <div className="sp-milestones">
              <div className="sp-filter-label">
                <Flag size={13} aria-hidden="true" />
                <span>Exam milestones</span>
              </div>
              <ul className="sp-milestone-list">
                {examDate ? (
                  <li className="sp-milestone-item">
                    <span>Target Exam</span>
                    <strong>{formatExamDate(examDate)}</strong>
                  </li>
                ) : (
                  <li className="sp-milestone-empty">No target exam date set yet.</li>
                )}
                {customMilestones.map((item) => (
                  <li key={item.id} className="sp-milestone-item">
                    <span>{item.title}</span>
                    <strong>{formatDate(item.date, { month: 'short', day: 'numeric' })}</strong>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="sp-setup sp-panel" aria-labelledby="sp-setup-title">
            <div className="sp-panel-head">
              <h2 id="sp-setup-title">Plan setup</h2>
            </div>

            <div className="sp-field">
              <label htmlFor="sp-exam-date">Exam date</label>
              <input
                id="sp-exam-date"
                type="date"
                className="input"
                value={examDate}
                onChange={(event) => setExamDate(event.target.value)}
                min={toDateKey(today)}
              />
              <p className="sp-helper">{countdownCopy}</p>
            </div>

            <div className="sp-field">
              <span className="sp-field-static-label">Study pace</span>
              <div className="sp-pace-switch" role="group" aria-label="Study pace mode">
                {PACE_MODES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`sp-pace-btn ${paceMode === item.id ? 'sp-pace-btn--active' : ''}`}
                    onClick={() => setPaceMode(item.id)}
                    aria-pressed={paceMode === item.id}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="sp-field">
              <div className="sp-field-label">
                <span>Subjects</span>
                <span className="sp-field-count">
                  {selectedSubjects.length} of {subjects.length} selected
                </span>
              </div>

              {subjects.length === 0 ? (
                <p className="sp-helper">
                  No subjects yet. <Link to="/create">Create your first subject</Link>.
                </p>
              ) : (
                <div className="sp-subjects">
                  {subjects.map((subject) => {
                    const count = topicCounts[subject.id] || 0;
                    return (
                      <label key={subject.id} className="sp-subject">
                        <input
                          type="checkbox"
                          checked={selectedSubjects.includes(subject.id)}
                          onChange={() => handleSubjectToggle(subject.id)}
                        />
                        <span className="sp-check" aria-hidden="true" />
                        <span
                          className="sp-subject-swatch"
                          style={{ background: subjectColor.get(subject.id) }}
                          aria-hidden="true"
                        />
                        <span className="sp-subject-copy">
                          <span className="sp-subject-name">{subject.title}</span>
                          <span className="sp-subject-count">
                            {count} {count === 1 ? 'topic' : 'topics'}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              className="btn btn-primary sp-generate"
              onClick={generatePlan}
              disabled={!canGenerate}
            >
              {isGenerating ? (
                <Loader className="spin-icon" size={16} aria-hidden="true" />
              ) : (
                <RefreshCw size={16} aria-hidden="true" />
              )}
              {plan ? 'Regenerate plan' : 'Generate plan'}
            </button>

            {!canGenerate && !isGenerating && (
              <p className="sp-helper sp-helper--center">
                {!examDate || (daysToExam !== null && daysToExam <= 0)
                  ? 'Choose a future exam date to continue.'
                  : 'Select at least one subject to continue.'}
              </p>
            )}

            {plan && (
              <div className="sp-cram">
                <h3>
                  <AlertTriangle size={16} aria-hidden="true" />
                  Panic mode
                </h3>
                <p>
                  Squeeze what's left into the days you have. Completed blocks are kept out, and
                  low-priority items drop if tight.
                </p>
                <button
                  type="button"
                  className="btn sp-cram-btn"
                  onClick={handlePanicMode}
                  disabled={isGenerating}
                >
                  Compress my schedule
                </button>
              </div>
            )}
          </section>
        </aside>
      </div>

      <MicroPlanModal
        selected={selectedBlock}
        planStart={planStart}
        subjectColor={subjectColor}
        onClose={() => setSelectedBlock(null)}
        onToggleComplete={handleToggleComplete}
        onMoveTask={handleMoveTask}
        onDeleteTask={handleDeleteTask}
      />
    </div>
  );
}
