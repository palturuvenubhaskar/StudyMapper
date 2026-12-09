import { useState, useEffect, useCallback, useMemo } from 'react';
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
  SlidersHorizontal,
  ArrowRight,
  X,
  Pencil,
  Check,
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

// Harmonized StudyMapper Modality Palette (auto-adapts to Light & Dark themes)
const SUBJECT_MODALITY_TONES = [
  {
    dot: 'var(--brand-sf-pink-800)',
    bg: 'var(--modality-tutor-bg)',
    surface: 'var(--modality-tutor-surface)',
    ink: 'var(--modality-tutor-ink)',
  },
  {
    dot: 'var(--brand-sf-blue-800)',
    bg: 'var(--modality-assess-bg)',
    surface: 'var(--modality-assess-surface)',
    ink: 'var(--modality-assess-ink)',
  },
  {
    dot: 'var(--brand-sf-lime-700)',
    bg: 'var(--modality-practice-bg)',
    surface: 'var(--modality-practice-surface)',
    ink: 'var(--modality-practice-ink)',
  },
  {
    dot: 'var(--brand-sf-lemon-800)',
    bg: 'var(--modality-notes-bg)',
    surface: 'var(--modality-notes-surface)',
    ink: 'var(--modality-notes-ink)',
  },
  {
    dot: 'var(--brand-sf-peach-800)',
    bg: 'var(--modality-warm-bg)',
    surface: 'var(--modality-warm-surface)',
    ink: 'var(--modality-warm-ink)',
  },
];

const PACE_MODES = [
  { id: 'standard', label: 'Standard', desc: 'Balanced 2-day spacing' },
  { id: 'cram', label: 'Cram', desc: 'Daily rapid-recall sprints' },
  { id: 'comprehension', label: 'Deep', desc: 'Extended 3-day synthesis' },
];

const NL_SUGGESTIONS = [
  "Move Friday's OS revision to Thursday evening",
  'Add 3 cram blocks before Monday exam',
  'Mark OS revision complete',
];

const GOAL_PRESETS = [
  'Ace Semester Finals',
  'Master Data Structures & Algorithms',
  'Placement & Coding Interview Prep',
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
  const [goalDraft, setGoalDraft] = useState('');
  const [isEditingGoal, setIsEditingGoal] = useState(false);
  const [isSavingGoal, setIsSavingGoal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [lookups, setLookups] = useState({ topics: new Map(), units: new Map(), subjectById: new Map() });
  const [topicCounts, setTopicCounts] = useState({});

  // Calendar UI state
  const [viewMode, setViewMode] = useState('week'); // 'day' | 'week' | 'month'
  const [focusDate, setFocusDate] = useState(() => startOfDay(new Date()));
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [hideCompleted, setHideCompleted] = useState(false);
  const [selectedBlock, setSelectedBlock] = useState(null);
  const [showPlanSetup, setShowPlanSetup] = useState(false);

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
      setGoalDraft(prof?.career_goal || '');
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

  const subjectTone = useMemo(
    () =>
      new Map(
        subjects.map((subject, index) => [
          subject.id,
          SUBJECT_MODALITY_TONES[index % SUBJECT_MODALITY_TONES.length],
        ])
      ),
    [subjects]
  );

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
      const trimmedRole = goalDraft.trim();
      if (trimmedRole && trimmedRole !== (profile?.career_goal || '')) {
        await saveStudentProfile({ career_goal: trimmedRole });
        setProfile((prev) => (prev ? { ...prev, career_goal: trimmedRole } : prev));
      }
      const newPlan = await generateAdaptivePlan(profile.id, examDate, selectedSubjects, paceMode);
      setPlan(newPlan);
      setSchedule(normalizeSchedule(JSON.parse(newPlan.plan_json)));
      setFocusDate(startOfDay(new Date()));
      setShowPlanSetup(false);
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
        setShowPlanSetup(false);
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

  const handleUpdateGoal = async (event) => {
    event?.preventDefault();
    const trimmed = goalDraft.trim();
    if (!trimmed) {
      toast('Enter a target role or goal.', 'error');
      return;
    }
    setIsSavingGoal(true);
    try {
      await saveStudentProfile({ career_goal: trimmed });
      setProfile((prev) => (prev ? { ...prev, career_goal: trimmed } : prev));
      setIsEditingGoal(false);
      toast('Target role updated.', 'success');
    } catch {
      toast('Could not update target role.', 'error');
    } finally {
      setIsSavingGoal(false);
    }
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

  const handleQuickAddForDate = (dateKey, slot) => {
    setCustomDate(dateKey);
    if (slot) setCustomSlot(slot);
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
          <div className="skeleton" style={{ height: '48px', width: '42%' }} />
          <div className="sp-loading-strip">
            <div className="skeleton" style={{ height: '84px' }} />
            <div className="skeleton" style={{ height: '84px' }} />
            <div className="skeleton" style={{ height: '84px' }} />
            <div className="skeleton" style={{ height: '84px' }} />
          </div>
          <div className="skeleton" style={{ height: '76px' }} />
          <div className="skeleton" style={{ height: '380px' }} />
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="study-planner-container">
        <div className="sp-gate">
          <div className="sp-gate-icon">
            <Calendar size={24} aria-hidden="true" />
          </div>
          <h1>Set up your study plan</h1>
          <p>
            Tell us what you’re working toward. StudyMapper builds an adaptive calendar around your
            exam dates and topic difficulty.
          </p>

          <div className="sp-gate-presets" aria-label="Quick goal suggestions">
            {GOAL_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`sp-gate-preset ${goal === preset ? 'sp-gate-preset--active' : ''}`}
                onClick={() => setGoal(preset)}
              >
                {preset}
              </button>
            ))}
          </div>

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
              {!isSaving && <ArrowRight size={15} aria-hidden="true" />}
            </button>
          </form>
          <p className="sp-gate-hint">Stored locally in your browser · Editable anytime in Settings.</p>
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
  const completionPct = allTasks.length > 0 ? Math.round((completedTasksCount / allTasks.length) * 100) : 0;
  const totalMinutes = allTasks.reduce((sum, task) => sum + (task.durationMinutes || 0), 0);
  const uniqueTopicCount = new Set(allTasks.map((task) => task.topic_id).filter(Boolean)).size;

  const todayIndex = Math.round((today - planStart) / DAY_MS);
  const todayTasks = schedule ? schedule[String(todayIndex)] || schedule[todayIndex] || [] : [];
  const todayRemaining = todayTasks.filter((t) => !t.completed);
  const todayMinutes = todayRemaining.reduce((sum, t) => sum + (t.durationMinutes || 0), 0);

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

  const activePaceLabel = PACE_MODES.find((m) => m.id === paceMode)?.label || 'Standard';
  const showSetupDrawer = !schedule || showPlanSetup;

  return (
    <div className="study-planner-container">
      <header className="sp-head">
        <div className="sp-head-copy">
          <div className="sp-head-title-row">
            <h1 className="sp-title">
              Study <em>plan</em>
            </h1>
            {isEditingGoal ? (
              <form
                className="sp-goal-edit-form"
                onSubmit={handleUpdateGoal}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setGoalDraft(profile?.career_goal || '');
                    setIsEditingGoal(false);
                  }
                }}
              >
                <input
                  type="text"
                  className="sp-goal-edit-input"
                  aria-label="Target role or goal"
                  placeholder="e.g. AI Engineer"
                  value={goalDraft}
                  onChange={(e) => setGoalDraft(e.target.value)}
                  autoFocus
                />
                <button
                  type="submit"
                  className="sp-goal-edit-save"
                  disabled={!goalDraft.trim() || isSavingGoal}
                  aria-label="Save target role"
                >
                  <Check size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="sp-goal-edit-cancel"
                  onClick={() => {
                    setGoalDraft(profile?.career_goal || '');
                    setIsEditingGoal(false);
                  }}
                  aria-label="Cancel editing target role"
                >
                  <X size={13} aria-hidden="true" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                className="sp-goal-pill"
                onClick={() => {
                  setGoalDraft(profile?.career_goal || '');
                  setIsEditingGoal(true);
                }}
                title="Edit target role or goal"
                aria-label={
                  profile?.career_goal
                    ? `Edit target role: ${profile.career_goal}`
                    : 'Set target role'
                }
              >
                <span className="sp-goal-pill-text">
                  {profile?.career_goal || 'Set target role'}
                </span>
                <Pencil size={12} className="sp-goal-pill-icon" aria-hidden="true" />
              </button>
            )}
          </div>
          <p className="sp-subtitle">
            Adaptive calendar balanced by topic difficulty, exam milestones, and natural-language adjustments.
          </p>
        </div>

        <div className="sp-head-actions">
          <button
            type="button"
            className={`btn btn-secondary sp-action-btn ${showAddForm ? 'sp-action-btn--active' : ''}`}
            onClick={() => setShowAddForm((prev) => !prev)}
            aria-expanded={showAddForm}
          >
            <Plus size={15} aria-hidden="true" />
            {showAddForm ? 'Close form' : 'Add event'}
          </button>

          {schedule && (
            <button
              type="button"
              className={`btn btn-secondary sp-action-btn ${showPlanSetup ? 'sp-action-btn--active' : ''}`}
              onClick={() => setShowPlanSetup((prev) => !prev)}
              aria-expanded={showPlanSetup}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              Plan setup
              <span className="sp-mode-chip">{activePaceLabel}</span>
            </button>
          )}

          {schedule && (
            <button type="button" className="btn btn-primary sp-action-btn" onClick={handleExport}>
              <Download size={15} aria-hidden="true" />
              Export .ics
            </button>
          )}
        </div>
      </header>

      {/* 4-cell compact telemetry strip */}
      <section className="sp-status" aria-label="Plan overview">
        <div className="sp-status-card sp-status-card--exam">
          <div className="sp-status-top">
            <span>Target exam</span>
            <Calendar size={15} aria-hidden="true" />
          </div>
          <strong className="sp-status-value">{formatExamDate(examDate)}</strong>
          <span className="sp-status-sub tabular-nums">
            {daysToExam === null
              ? 'No exam date set'
              : daysToExam > 1
                ? `${daysToExam} days remaining`
                : daysToExam === 1
                  ? 'Tomorrow'
                  : daysToExam === 0
                    ? 'Exam is today'
                    : 'Date passed'}
          </span>
        </div>

        <div className="sp-status-card sp-status-card--load">
          <div className="sp-status-top">
            <span>Planned load</span>
            <Clock size={15} aria-hidden="true" />
          </div>
          <strong className="sp-status-value tabular-nums">
            {schedule ? formatDuration(totalMinutes) : '0m'}
          </strong>
          <span className="sp-status-sub tabular-nums">
            {schedule
              ? `${uniqueTopicCount || allTasks.length} ${uniqueTopicCount ? 'topics' : 'events'} · ${activePaceLabel} pace`
              : 'Generate or add blocks'}
          </span>
        </div>

        <div className="sp-status-card sp-status-card--progress">
          <div className="sp-status-top">
            <span>Completion</span>
            <CheckCircle2 size={15} aria-hidden="true" />
          </div>
          <strong className="sp-status-value tabular-nums">
            {schedule && allTasks.length > 0 ? `${completionPct}%` : '—'}
          </strong>
          {schedule && allTasks.length > 0 ? (
            <div className="sp-progress-wrap">
              <div className="sp-progress-track" aria-hidden="true">
                <div className="sp-progress-fill" style={{ width: `${completionPct}%` }} />
              </div>
              <span className="sp-status-sub tabular-nums">
                {completedTasksCount}/{allTasks.length} blocks
              </span>
            </div>
          ) : (
            <span className="sp-status-sub">No blocks scheduled</span>
          )}
        </div>

        <div className="sp-status-card sp-status-card--today">
          <div className="sp-status-top">
            <span>Today’s queue</span>
            <Hourglass size={15} aria-hidden="true" />
          </div>
          <strong className="sp-status-value tabular-nums">
            {schedule
              ? todayRemaining.length > 0
                ? `${todayRemaining.length} ${todayRemaining.length === 1 ? 'block' : 'blocks'}`
                : todayTasks.length > 0
                  ? 'All done'
                  : 'Open day'
              : 'Ready'}
          </strong>
          <div className="sp-status-foot">
            <span className="sp-status-sub tabular-nums">
              {schedule && todayRemaining.length > 0
                ? `${formatDuration(todayMinutes)} left`
                : 'Focus view'}
            </span>
            {schedule && (
              <button
                type="button"
                className="sp-status-link"
                onClick={() => {
                  setFocusDate(today);
                  setViewMode('day');
                }}
              >
                Open today
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Natural-Language Command Tray */}
      <section className="sp-nl-tray" aria-label="Natural-language scheduler">
        <div className="sp-nl-card">
          <form className="sp-nl-form" onSubmit={handleNaturalLanguageSubmit}>
            <span className="sp-nl-icon" aria-hidden="true">
              <MessageSquare size={16} />
            </span>
            <input
              type="text"
              className="sp-nl-input"
              aria-label="Natural-language planner command"
              placeholder='Try: "Move Friday&apos;s OS revision to Thursday evening" or "Add 3 cram blocks before Monday exam"'
              value={nlCommand}
              onChange={(e) => setNlCommand(e.target.value)}
              disabled={isApplyingNl}
            />
            <button
              type="submit"
              className="btn btn-primary sp-nl-submit"
              disabled={!nlCommand.trim() || isApplyingNl}
            >
              {isApplyingNl ? <Loader className="spin-icon" size={15} /> : <Send size={14} />}
              Apply
            </button>
          </form>
        </div>

        <div className="sp-nl-chips">
          <span className="sp-nl-hint">Commands:</span>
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

      {/* Inline Add Event Panel */}
      {showAddForm && (
        <section className="sp-panel sp-add-drawer" aria-label="Add manual study block">
          <div className="sp-panel-head">
            <div>
              <h2>Add event or study block</h2>
              <p className="sp-panel-sub">Drop a custom revision session, cram sprint, or exam milestone onto any day.</p>
            </div>
            <button
              type="button"
              className="sp-modal-close"
              onClick={() => setShowAddForm(false)}
              aria-label="Close add event form"
            >
              <X size={18} />
            </button>
          </div>

          <form className="sp-custom-form" onSubmit={handleCreateCustomEvent}>
            <div className="sp-custom-grid">
              <label className="sp-form-field sp-form-field--wide">
                <span>Title</span>
                <input
                  type="text"
                  className="input"
                  placeholder="e.g. Deadlocks past paper practice"
                  aria-label="Event title"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                />
              </label>

              <label className="sp-form-field">
                <span>Date</span>
                <input
                  type="date"
                  className="input"
                  aria-label="Event date"
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                />
              </label>

              <label className="sp-form-field">
                <span>Time slot</span>
                <select
                  className="input"
                  aria-label="Event time slot"
                  value={customSlot}
                  onChange={(e) => setCustomSlot(e.target.value)}
                >
                  <option value="morning">Morning (09:00)</option>
                  <option value="afternoon">Afternoon (14:00)</option>
                  <option value="evening">Evening (18:00)</option>
                </select>
              </label>

              <label className="sp-form-field">
                <span>Type</span>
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
              </label>

              <label className="sp-form-field">
                <span>Duration (min)</span>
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
              </label>

              {subjects.length > 0 && (
                <label className="sp-form-field">
                  <span>Subject</span>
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
                </label>
              )}
            </div>

            <div className="sp-custom-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowAddForm(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Save to calendar
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Plan Setup & Panic Mode Studio */}
      {showSetupDrawer && (
        <section className="sp-panel sp-setup-studio" aria-labelledby="sp-setup-title">
          <div className="sp-panel-head">
            <div>
              <h2 id="sp-setup-title">{plan ? 'Adjust adaptive plan' : 'Configure your study plan'}</h2>
              <p className="sp-panel-sub">
                Choose your exam date, study pace, and subjects. Harder topics automatically receive extra blocks.
              </p>
            </div>
            {schedule && (
              <button
                type="button"
                className="sp-modal-close"
                onClick={() => setShowPlanSetup(false)}
                aria-label="Close plan setup"
              >
                <X size={18} />
              </button>
            )}
          </div>

          <div className="sp-setup-grid">
            <div className="sp-setup-col">
              <div className="sp-field">
                <label htmlFor="sp-target-role">Target role or learning goal</label>
                <div className="sp-goal-setup-row">
                  <input
                    id="sp-target-role"
                    type="text"
                    className="input"
                    placeholder="e.g. AI Engineer, Ace Semester Finals"
                    value={goalDraft}
                    onChange={(event) => setGoalDraft(event.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary sp-goal-setup-save"
                    onClick={handleUpdateGoal}
                    disabled={
                      !goalDraft.trim() ||
                      isSavingGoal ||
                      goalDraft.trim() === (profile?.career_goal || '')
                    }
                  >
                    {isSavingGoal ? 'Saving…' : 'Save'}
                  </button>
                </div>
              </div>

              <div className="sp-field">
                <label htmlFor="sp-exam-date">Target exam date</label>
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
                      <span className="sp-pace-name">{item.label}</span>
                      <span className="sp-pace-desc">{item.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="sp-setup-submit">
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
                  <p className="sp-helper">
                    {!examDate || (daysToExam !== null && daysToExam <= 0)
                      ? 'Choose a future exam date to enable plan generation.'
                      : 'Select at least one subject to generate blocks.'}
                  </p>
                )}
              </div>
            </div>

            <div className="sp-setup-col">
              <div className="sp-field">
                <div className="sp-field-label">
                  <span>Subjects to include</span>
                  <span className="sp-field-count tabular-nums">
                    {selectedSubjects.length} of {subjects.length} selected
                  </span>
                </div>

                {subjects.length === 0 ? (
                  <div className="sp-no-subjects">
                    <p>No subjects in your library yet.</p>
                    <Link className="btn btn-secondary btn-sm" to="/create">
                      <BookOpen size={14} aria-hidden="true" />
                      Create first subject
                    </Link>
                  </div>
                ) : (
                  <div className="sp-subjects">
                    {subjects.map((subject) => {
                      const count = topicCounts[subject.id] || 0;
                      const tone = subjectTone.get(subject.id);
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
                            style={{ background: tone?.dot || 'var(--brand-sf-pink-800)' }}
                            aria-hidden="true"
                          />
                          <span className="sp-subject-copy">
                            <span className="sp-subject-name">{subject.title}</span>
                            <span className="sp-subject-count tabular-nums">
                              {count} {count === 1 ? 'topic' : 'topics'}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {plan && (
                <div className="sp-cram">
                  <div className="sp-cram-copy">
                    <h3>
                      <AlertTriangle size={15} aria-hidden="true" />
                      Panic mode
                    </h3>
                    <p>
                      Compress incomplete blocks into remaining days and drop low-priority items if tight.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn sp-cram-btn"
                    onClick={handlePanicMode}
                    disabled={isGenerating}
                  >
                    Compress schedule
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Main Calendar Area */}
      <main className="sp-main">
        {isGenerating ? (
          <section className="sp-panel sp-generating">
            <GeneratingState
              label="Building your adaptive plan"
              hint="Balancing topic difficulty, exam deadlines, and your available study days."
            />
          </section>
        ) : schedule ? (
          <section className="sp-panel sp-schedule" aria-labelledby="sp-schedule-title">
            <div className="sp-cal-toolbar">
              <div className="sp-cal-nav">
                <div className="sp-cal-arrows">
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
                </div>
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

            {/* Unified Filter, Legend & Milestones Strip */}
            <div className="sp-cal-filters">
              <div className="sp-filter-pills" role="group" aria-label="Filter by subject">
                <span className="sp-filter-prefix">
                  <Filter size={13} aria-hidden="true" />
                </span>
                <button
                  type="button"
                  className={`sp-filter-pill ${subjectFilter === 'all' ? 'sp-filter-pill--active' : ''}`}
                  onClick={() => setSubjectFilter('all')}
                >
                  All subjects
                </button>
                {(plannedSubjects.length > 0 ? plannedSubjects : subjects).map((subject) => {
                  const tone = subjectTone.get(subject.id);
                  return (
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
                        style={{ background: tone?.dot || 'var(--brand-sf-pink-800)' }}
                        aria-hidden="true"
                      />
                      {subject.title}
                    </button>
                  );
                })}
              </div>

              <div className="sp-cal-filters-right">
                {customMilestones.length > 0 && (
                  <div className="sp-milestone-inline" aria-label="Custom exam milestones">
                    <Flag size={12} aria-hidden="true" />
                    <span>
                      {customMilestones.length}{' '}
                      {customMilestones.length === 1 ? 'milestone' : 'milestones'}
                    </span>
                  </div>
                )}

                <label className="sp-hide-done">
                  <input
                    type="checkbox"
                    checked={hideCompleted}
                    onChange={(e) => setHideCompleted(e.target.checked)}
                  />
                  <span>Hide completed</span>
                </label>
              </div>
            </div>

            {viewMode === 'day' && (
              <DayView
                focusDate={focusDate}
                today={today}
                examDay={examDay}
                planStart={planStart}
                getDayTasks={getDayTasks}
                getTaskSubject={getTaskSubject}
                subjectTone={subjectTone}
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
                subjectTone={subjectTone}
                onToggleComplete={handleToggleComplete}
                onSelectTask={setSelectedBlock}
                onDrillToDay={(date) => {
                  setFocusDate(date);
                  setViewMode('day');
                }}
                onQuickAddForDate={handleQuickAddForDate}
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
                subjectTone={subjectTone}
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
            <h2>Your study calendar will appear here</h2>
            {subjects.length === 0 ? (
              <>
                <p>
                  Create your first subject from a syllabus or PDF, or click <strong>Add event</strong> above to schedule a manual session.
                </p>
                <Link className="btn btn-primary" to="/create">
                  Create a subject
                </Link>
              </>
            ) : (
              <p>
                Pick an exam date and subjects in the setup panel above, then click <strong>Generate plan</strong>—or add a manual block anytime.
              </p>
            )}
          </section>
        )}
      </main>

      <MicroPlanModal
        selected={selectedBlock}
        planStart={planStart}
        subjectTone={subjectTone}
        onClose={() => setSelectedBlock(null)}
        onToggleComplete={handleToggleComplete}
        onMoveTask={handleMoveTask}
        onDeleteTask={handleDeleteTask}
      />
    </div>
  );
}
