import { db } from '../../data/db';
import { v4 as uuidv4 } from 'uuid';
import { parseNaturalLanguageScheduleWithAI } from '../api/aiService';

const DAY_MS = 1000 * 60 * 60 * 24;

const WEEKDAYS = [
  { names: ['sunday', 'sun'], day: 0 },
  { names: ['monday', 'mon'], day: 1 },
  { names: ['tuesday', 'tue', 'tues'], day: 2 },
  { names: ['wednesday', 'wed'], day: 3 },
  { names: ['thursday', 'thu', 'thur', 'thurs'], day: 4 },
  { names: ['friday', 'fri'], day: 5 },
  { names: ['saturday', 'sat'], day: 6 },
];

const FILLER_QUERY_WORDS = new Set([
  'the', 'a', 'an', 'my', 'on', 'to', 'for', 'of', 'in', 'at', 'from', 'before', 'after',
  'revision', 'revise', 'review', 'study', 'session', 'sessions', 'block', 'blocks',
  'cram', 'exam', 'test', 'quiz', 'class', 'task', 'tasks', 'event',
  'morning', 'afternoon', 'evening', 'night', 'today', 'tomorrow', 'next', 'this',
  'sunday', 'sun', 'monday', 'mon', 'tuesday', 'tue', 'tues', 'wednesday', 'wed',
  'thursday', 'thu', 'thur', 'thurs', 'friday', 'fri', 'saturday', 'sat',
]);

/**
 * Parses a date string as a local calendar day so the day count does not
 * drift by one in timezones behind UTC.
 */
export const parseDateOnly = (value) => {
  const date =
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? new Date(`${value}T00:00:00`)
      : new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
};

export const toDateKey = (value) => {
  const date = parseDateOnly(value);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
};

/**
 * Whole calendar days between two dates.
 */
export const getDaysBetween = (start, end) =>
  Math.round((parseDateOnly(end) - parseDateOnly(start)) / DAY_MS);

export const getPlanStartDate = (plan) =>
  parseDateOnly(plan?.start_date || plan?.updated_at || new Date());

export const getDayIndexForDate = (plan, dateValue) =>
  getDaysBetween(getPlanStartDate(plan), dateValue);

const buildDefaultMicroPlan = (mode, type) => {
  if (type === 'exam') {
    return ['Full-length timed practice check', 'Review high-weight formulas & weak areas'];
  }
  if (mode === 'cram' || type === 'cram') {
    return ['Rapid key-concept & formula scan', '10m active recall sprint & flashcard drill'];
  }
  if (mode === 'comprehension') {
    return ['Deep concept read-through & note synthesis', 'Solve applied problems & explain aloud'];
  }
  return ['Read core topic summary & examples', 'Test recall with flashcards or quick quiz'];
};

const pickTimeSlotForDay = (tasksInDay = []) => {
  const counts = { morning: 0, afternoon: 0, evening: 0 };
  for (const t of tasksInDay) {
    const slot = t.timeSlot || 'morning';
    counts[slot] = (counts[slot] || 0) + 1;
  }
  if (counts.morning <= counts.afternoon && counts.morning <= counts.evening) return 'morning';
  if (counts.afternoon <= counts.evening) return 'afternoon';
  return 'evening';
};

/**
 * Ensures all schedule entries have stable ids and normalized task metadata
 * without breaking legacy plans saved without ids or timeSlots.
 */
export const normalizeSchedule = (rawSchedule = {}) => {
  const normalized = {};
  for (const [dayKey, tasks] of Object.entries(rawSchedule || {})) {
    const list = Array.isArray(tasks) ? tasks : [];
    normalized[dayKey] = list.map((task, idx) => ({
      ...task,
      id: task.id || `${dayKey}-${task.topic_id || 'custom'}-${idx}`,
      completed: Boolean(task.completed),
      timeSlot: task.timeSlot || 'morning',
      type: task.type || 'study',
      durationMinutes: task.durationMinutes || 25,
      microPlan:
        Array.isArray(task.microPlan) && task.microPlan.length > 0
          ? task.microPlan
          : buildDefaultMicroPlan('standard', task.type || 'study'),
    }));
  }
  return normalized;
};

const saveScheduleMutation = async (plan, schedule, extraFields = {}) => {
  const updated = {
    ...plan,
    ...extraFields,
    start_date: plan.start_date || toDateKey(plan.updated_at || new Date()),
    plan_json: JSON.stringify(schedule),
    updated_at: new Date().toISOString(),
  };
  await db.study_plans.put(updated);
  return updated;
};

const findTaskIndex = (dayTasks, taskKey) => {
  if (typeof taskKey === 'number') {
    return taskKey >= 0 && taskKey < dayTasks.length ? taskKey : -1;
  }
  const byId = dayTasks.findIndex((task) => task.id === taskKey);
  if (byId !== -1) return byId;
  return dayTasks.findIndex((task, idx) => `${task.topic_id || 'custom'}-${idx}` === taskKey);
};

/**
 * Distributes topics across available days.
 * Mode can be 'standard' | 'cram' | 'comprehension'.
 * Standard mode preserves original difficulty block counts:
 * 1-2 stars = 1 block, 3-4 stars = 2 blocks, 5 stars = 3 blocks.
 */
export const generateAdaptivePlan = async (
  userId,
  examDateString,
  subjectIds,
  mode = 'standard'
) => {
  const today = parseDateOnly(new Date());
  const examDate = parseDateOnly(examDateString);
  const daysAvailable = getDaysBetween(today, examDate);

  if (daysAvailable <= 0) throw new Error('Exam date must be in the future');

  const planId = uuidv4();
  const schedule = {};

  for (let i = 0; i < daysAvailable; i++) {
    schedule[i] = [];
  }

  const allTopics = [];
  for (const subjectId of subjectIds) {
    const subject = await db.subjects.get(subjectId);
    const units = await db.units.where('subject_id').equals(subjectId).toArray();
    for (const unit of units) {
      const topics = await db.topics.where('unit_id').equals(unit.id).toArray();
      allTopics.push(
        ...topics.map((t) => ({
          ...t,
          subjectId,
          subjectTitle: subject?.title || 'Subject',
        }))
      );
    }
  }

  let currentDay = 0;

  for (const topic of allTopics) {
    const difficulty = topic.difficulty_rating || 2;
    let blocks = 1;
    if (difficulty >= 3 && difficulty <= 4) blocks = 2;
    if (difficulty === 5) blocks = 3;

    if (mode === 'cram' && difficulty >= 4) {
      blocks = 3;
    }

    let dynamicDuration = 25;
    switch (difficulty) {
      case 1:
        dynamicDuration = 15;
        break;
      case 2:
        dynamicDuration = 25;
        break;
      case 3:
        dynamicDuration = 45;
        break;
      case 4:
        dynamicDuration = 60;
        break;
      case 5:
        dynamicDuration = 90;
        break;
      default:
        dynamicDuration = 25;
    }

    if (mode === 'cram') {
      dynamicDuration = Math.max(20, Math.min(45, Math.round(dynamicDuration * 0.7)));
    } else if (mode === 'comprehension') {
      dynamicDuration = Math.min(90, dynamicDuration + 15);
    }

    const spacingStep = mode === 'cram' ? 1 : mode === 'comprehension' ? 3 : 2;
    const blockType = mode === 'cram' ? 'cram' : 'study';

    for (let b = 0; b < blocks; b++) {
      let targetDay = currentDay + b * spacingStep;
      if (targetDay >= daysAvailable) targetDay = daysAvailable - 1;

      const timeSlot = pickTimeSlotForDay(schedule[targetDay]);
      schedule[targetDay].push({
        id: uuidv4(),
        topic_id: topic.id,
        subjectId: topic.subjectId,
        title: topic.title,
        durationMinutes: dynamicDuration,
        timeSlot,
        type: blockType,
        completed: false,
        microPlan: buildDefaultMicroPlan(mode, blockType),
      });
    }

    currentDay++;
    if (currentDay > daysAvailable - 1) currentDay = 0;
  }

  const plan = {
    id: planId,
    profile_id: userId,
    exam_date: examDateString,
    start_date: toDateKey(today),
    mode,
    plan_json: JSON.stringify(schedule),
    updated_at: new Date().toISOString(),
  };

  const existing = await db.study_plans.where({ profile_id: userId }).first();
  if (existing) {
    plan.id = existing.id;
    await db.study_plans.put(plan);
  } else {
    await db.study_plans.add(plan);
  }
  return plan;
};

/**
 * Creates a blank plan wrapper for manual event scheduling when no adaptive plan exists yet.
 */
export const ensureStudyPlan = async (userId, examDateString = '') => {
  const existing = await db.study_plans.where({ profile_id: userId }).first();
  if (existing) return existing;

  const today = parseDateOnly(new Date());
  const resolvedExamDate =
    examDateString || toDateKey(new Date(today.getTime() + 14 * DAY_MS));
  const daysAvailable = Math.max(1, getDaysBetween(today, resolvedExamDate));
  const schedule = {};
  for (let i = 0; i < daysAvailable; i++) {
    schedule[i] = [];
  }

  const plan = {
    id: uuidv4(),
    profile_id: userId,
    exam_date: resolvedExamDate,
    start_date: toDateKey(today),
    mode: 'standard',
    plan_json: JSON.stringify(schedule),
    updated_at: new Date().toISOString(),
  };
  await db.study_plans.add(plan);
  return plan;
};

/**
 * Toggles completion state on a scheduled study block.
 */
export const toggleTaskCompleted = async (planId, dayIndex, taskKey) => {
  const plan = await db.study_plans.get(planId);
  if (!plan) throw new Error('Plan not found');

  const schedule = normalizeSchedule(JSON.parse(plan.plan_json || '{}'));
  const key = String(dayIndex);
  const dayTasks = schedule[key] || [];
  const idx = findTaskIndex(dayTasks, taskKey);
  if (idx === -1) throw new Error('Task not found in day schedule');

  dayTasks[idx] = {
    ...dayTasks[idx],
    completed: !dayTasks[idx].completed,
  };
  schedule[key] = dayTasks;

  const updatedPlan = await saveScheduleMutation(plan, schedule);
  return { plan: updatedPlan, schedule, task: dayTasks[idx] };
};

/**
 * Adds a custom study block or exam milestone directly into the plan.
 */
export const addCustomTaskToPlan = async (
  planId,
  {
    date,
    dayIndex,
    title,
    durationMinutes = 30,
    subjectId = null,
    topic_id = null,
    timeSlot = 'morning',
    type = 'custom',
    microPlan = [],
  }
) => {
  const plan = await db.study_plans.get(planId);
  if (!plan) throw new Error('Plan not found');

  const targetIndex =
    typeof dayIndex === 'number'
      ? dayIndex
      : date
        ? getDayIndexForDate(plan, date)
        : 0;

  const schedule = normalizeSchedule(JSON.parse(plan.plan_json || '{}'));
  const key = String(targetIndex);
  if (!schedule[key]) schedule[key] = [];

  const task = {
    id: uuidv4(),
    topic_id: topic_id || undefined,
    subjectId: subjectId || undefined,
    title: title?.trim() || 'Study block',
    durationMinutes: Number(durationMinutes) || 30,
    timeSlot: timeSlot || 'morning',
    type,
    completed: false,
    microPlan:
      microPlan.length > 0 ? microPlan : buildDefaultMicroPlan(plan.mode || 'standard', type),
  };

  schedule[key].push(task);
  const updatedPlan = await saveScheduleMutation(plan, schedule);
  return { plan: updatedPlan, schedule, task, dayIndex: targetIndex };
};

/**
 * Moves a scheduled block to another day and/or time slot.
 */
export const moveTaskInPlan = async (planId, fromDayIndex, taskKey, toDayIndex, timeSlot) => {
  const plan = await db.study_plans.get(planId);
  if (!plan) throw new Error('Plan not found');

  const schedule = normalizeSchedule(JSON.parse(plan.plan_json || '{}'));
  const fromKey = String(fromDayIndex);
  const toKey = String(toDayIndex);
  const fromTasks = schedule[fromKey] || [];
  const idx = findTaskIndex(fromTasks, taskKey);
  if (idx === -1) throw new Error('Task not found in source day');

  const [moved] = fromTasks.splice(idx, 1);
  schedule[fromKey] = fromTasks;
  if (!schedule[toKey]) schedule[toKey] = [];

  const updatedTask = {
    ...moved,
    timeSlot: timeSlot || moved.timeSlot || 'morning',
  };
  schedule[toKey].push(updatedTask);

  const updatedPlan = await saveScheduleMutation(plan, schedule);
  return { plan: updatedPlan, schedule, task: updatedTask };
};

/**
 * Deletes a task block from a specific day.
 */
export const deleteTaskFromPlan = async (planId, dayIndex, taskKey) => {
  const plan = await db.study_plans.get(planId);
  if (!plan) throw new Error('Plan not found');

  const schedule = normalizeSchedule(JSON.parse(plan.plan_json || '{}'));
  const key = String(dayIndex);
  const dayTasks = schedule[key] || [];
  const idx = findTaskIndex(dayTasks, taskKey);
  if (idx === -1) throw new Error('Task not found');

  const [removed] = dayTasks.splice(idx, 1);
  schedule[key] = dayTasks;

  const updatedPlan = await saveScheduleMutation(plan, schedule);
  return { plan: updatedPlan, schedule, removed };
};

/**
 * Panic Mode compresses remaining uncompleted tasks into remaining days.
 * Discards 1-2 star difficulty topics if too crammed.
 */
export const triggerPanicMode = async (planId, completedTopicIds = []) => {
  const plan = await db.study_plans.get(planId);
  if (!plan) throw new Error('Plan not found');

  const examDate = parseDateOnly(plan.exam_date);
  const today = parseDateOnly(new Date());
  let daysAvailable = getDaysBetween(today, examDate);
  if (daysAvailable <= 0) daysAvailable = 1;

  const schedule = JSON.parse(plan.plan_json);

  let pendingTasks = [];
  for (const day of Object.values(schedule)) {
    for (const task of day) {
      if (!task.completed && (!task.topic_id || !completedTopicIds.includes(task.topic_id))) {
        pendingTasks.push(task);
      }
    }
  }

  pendingTasks = pendingTasks.filter(
    (v, i, a) =>
      a.findIndex((t) =>
        t.topic_id && v.topic_id ? t.topic_id === v.topic_id : t.id && t.id === v.id
      ) === i
  );

  if (pendingTasks.length / daysAvailable > 4) {
    const topicIds = pendingTasks.map((t) => t.topic_id).filter(Boolean);
    const topics = topicIds.length ? await db.topics.where('id').anyOf(topicIds).toArray() : [];
    pendingTasks = pendingTasks.filter((task) => {
      if (!task.topic_id) return true;
      const dbTopic = topics.find((t) => t.id === task.topic_id);
      return dbTopic && (dbTopic.difficulty_rating || 0) >= 3;
    });
  }

  const newSchedule = {};
  for (let i = 0; i < daysAvailable; i++) {
    newSchedule[i] = [];
  }

  pendingTasks.forEach((task, index) => {
    const day = index % daysAvailable;
    newSchedule[day].push({
      ...task,
      type: 'cram',
      timeSlot: pickTimeSlotForDay(newSchedule[day]),
    });
  });

  plan.plan_json = JSON.stringify(newSchedule);
  plan.start_date = toDateKey(today);
  plan.mode = 'cram';
  plan.updated_at = new Date().toISOString();
  await db.study_plans.put(plan);

  return plan;
};

/* ---------- Natural-language schedule parser & executor ---------- */

const buildAcronym = (text = '') =>
  text
    .split(/[\s\-_/]+/)
    .filter(Boolean)
    .map((word) => word[0].toLowerCase())
    .join('');

const doesTaskMatchQuery = (task, query, lookups = {}) => {
  if (!query) return true;
  const q = query.trim().toLowerCase();
  if (!q) return true;

  const topic = task.topic_id ? lookups.topics?.get?.(task.topic_id) : null;
  const unit = topic ? lookups.units?.get?.(topic.unit_id) : null;
  const subject =
    (task.subjectId && lookups.subjectById?.get?.(task.subjectId)) ||
    (unit && lookups.subjectById?.get?.(unit.subject_id)) ||
    null;

  const candidates = [task.title, topic?.title, unit?.title, subject?.title].filter(Boolean);
  return candidates.some((candidate) => {
    const lower = candidate.toLowerCase();
    return (
      lower.includes(q) ||
      q.includes(lower) ||
      (q.length >= 2 && buildAcronym(candidate) === q)
    );
  });
};

const extractTimeSlot = (text) => {
  const lower = text.toLowerCase();
  if (/\b(morning|am)\b/.test(lower)) return 'morning';
  if (/\b(afternoon|noon)\b/.test(lower)) return 'afternoon';
  if (/\b(evening|night|pm)\b/.test(lower)) return 'evening';
  return null;
};

const extractDurationMinutes = (text) => {
  const hourMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/i);
  if (hourMatch) return Math.max(15, Math.round(parseFloat(hourMatch[1]) * 60));
  const minMatch = text.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\b/i);
  if (minMatch) return Math.max(10, parseInt(minMatch[1], 10));
  return null;
};

const extractDateTokens = (text) => {
  const tokens = [];
  const lower = text.toLowerCase();
  const regex =
    /\b(\d{4}-\d{2}-\d{2}|today|tomorrow|sunday|sun|monday|mon|tuesday|tue|tues|wednesday|wed|thursday|thu|thur|thurs|friday|fri|saturday|sat)\b/gi;
  let match;
  while ((match = regex.exec(lower)) !== null) {
    tokens.push({ raw: match[1], index: match.index });
  }
  return tokens;
};

const weekdayIndexFromToken = (token) => {
  const found = WEEKDAYS.find((entry) => entry.names.includes(token.toLowerCase()));
  return found ? found.day : null;
};

const resolveTokenToDayIndex = (token, planStart, schedule, { preferMatchingQuery, query, lookups, referenceDayIndex, direction = 'forward' } = {}) => {
  const lower = token.toLowerCase();
  const today = parseDateOnly(new Date());
  const todayIndex = getDaysBetween(planStart, today);

  if (/^\d{4}-\d{2}-\d{2}$/.test(lower)) {
    return getDaysBetween(planStart, parseDateOnly(lower));
  }
  if (lower === 'today') return todayIndex;
  if (lower === 'tomorrow') return todayIndex + 1;

  const targetWeekday = weekdayIndexFromToken(lower);
  if (targetWeekday === null) return null;

  const dayEntries = Object.keys(schedule)
    .map((k) => Number(k))
    .filter((k) => !Number.isNaN(k))
    .sort((a, b) => a - b);

  // If moving/searching source tasks, prefer a day in the plan matching weekday & query
  if (preferMatchingQuery) {
    const matchingSourceDays = dayEntries.filter((idx) => {
      const date = new Date(planStart.getTime() + idx * DAY_MS);
      if (date.getDay() !== targetWeekday) return false;
      return (schedule[idx] || []).some((task) => doesTaskMatchQuery(task, query, lookups));
    });
    if (matchingSourceDays.length > 0) return matchingSourceDays[0];
  }

  // If moving near a reference day (e.g. "Move Friday's ... to Thursday"), find Thursday in same or next week
  if (typeof referenceDayIndex === 'number' && direction === 'sameWeekOrNext') {
    const refDate = new Date(planStart.getTime() + referenceDayIndex * DAY_MS);
    const refDow = refDate.getDay();
    const diff = targetWeekday - refDow;
    const candidateSameWeek = referenceDayIndex + diff;
    if (candidateSameWeek >= 0) return candidateSameWeek;
    return candidateSameWeek + 7;
  }

  // Otherwise pick matching day in plan starting from todayIndex (or >= todayIndex + 1 if reference asks before exam)
  const baseDate = new Date(planStart.getTime() + Math.max(0, todayIndex) * DAY_MS);
  const delta = (targetWeekday - baseDate.getDay() + 7) % 7;
  const nextOccurrence = Math.max(0, todayIndex) + delta;
  return nextOccurrence;
};

const cleanQueryPhrase = (phrase = '') =>
  phrase
    .replace(/'s\b/gi, '')
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9\-_+]/gi, ''))
    .filter((w) => w && !FILLER_QUERY_WORDS.has(w.toLowerCase()))
    .join(' ')
    .trim();

const formatShortDay = (planStart, dayIndex) => {
  const date = new Date(planStart.getTime() + dayIndex * DAY_MS);
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
};

/**
 * Parses and applies natural-language scheduling commands offline deterministically,
 * falling back to AI JSON parsing when needed and available.
 */
export const applyNaturalLanguageScheduleCommand = async (planId, commandText, context = {}) => {
  const trimmed = (commandText || '').trim();
  if (!trimmed) throw new Error('Enter a scheduling command first.');

  const plan = await db.study_plans.get(planId);
  if (!plan) throw new Error('Create or generate a plan before running commands.');

  const schedule = normalizeSchedule(JSON.parse(plan.plan_json || '{}'));
  const planStart = getPlanStartDate(plan);
  const lookups = context.lookups || {};
  const tokens = extractDateTokens(trimmed);
  const timeSlot = extractTimeSlot(trimmed);
  const durationMinutes = extractDurationMinutes(trimmed);
  const lower = trimmed.toLowerCase();

  // 1. MOVE command: "Move Friday's OS revision to Thursday evening"
  if (/\b(move|shift|reschedule)\b/i.test(lower)) {
    const toMatch = trimmed.match(/\bto\s+(.+)$/i);
    const beforeToText = toMatch ? trimmed.slice(0, toMatch.index) : trimmed;
    const afterToText = toMatch ? toMatch[1] : '';

    const sourceTokens = extractDateTokens(beforeToText);
    const destTokens = extractDateTokens(afterToText);

    const queryText = cleanQueryPhrase(
      beforeToText.replace(/\b(move|shift|reschedule|from)\b/gi, ' ')
    );

    let sourceDayIndex = null;
    if (sourceTokens.length > 0) {
      sourceDayIndex = resolveTokenToDayIndex(sourceTokens[0].raw, planStart, schedule, {
        preferMatchingQuery: true,
        query: queryText,
        lookups,
      });
    }

    const destToken = destTokens[0] || tokens[tokens.length - 1];
    if (!destToken) {
      throw new Error('Specify which day to move the session to (for example, "to Thursday evening").');
    }

    const toDayIndex = resolveTokenToDayIndex(destToken.raw, planStart, schedule, {
      referenceDayIndex: sourceDayIndex,
      direction: sourceDayIndex !== null ? 'sameWeekOrNext' : 'forward',
    });

    const candidateDays =
      sourceDayIndex !== null
        ? [sourceDayIndex]
        : Object.keys(schedule)
            .map(Number)
            .filter((idx) => idx !== toDayIndex);

    let movedCount = 0;
    const toKey = String(toDayIndex);
    if (!schedule[toKey]) schedule[toKey] = [];

    for (const dayIdx of candidateDays) {
      const key = String(dayIdx);
      const tasks = schedule[key] || [];
      const kept = [];
      for (const task of tasks) {
        if (doesTaskMatchQuery(task, queryText, lookups) && (movedCount === 0 || sourceDayIndex !== null)) {
          schedule[toKey].push({
            ...task,
            timeSlot: timeSlot || task.timeSlot || 'morning',
          });
          movedCount++;
        } else {
          kept.push(task);
        }
      }
      schedule[key] = kept;
    }

    if (movedCount === 0) {
      throw new Error(
        `No matching study blocks found${queryText ? ` for "${queryText}"` : ''}.`
      );
    }

    const updatedPlan = await saveScheduleMutation(plan, schedule);
    return {
      plan: updatedPlan,
      schedule,
      action: 'move',
      summary: `Moved ${movedCount} ${movedCount === 1 ? 'block' : 'blocks'} to ${formatShortDay(
        planStart,
        toDayIndex
      )}${timeSlot ? ` (${timeSlot})` : ''}.`,
    };
  }

  // 2. COMPLETE command: "Mark OS revision complete"
  if (/\b(complete|completed|finish|finished|done)\b/i.test(lower)) {
    const queryText = cleanQueryPhrase(
      trimmed.replace(/\b(mark|as|complete|completed|finish|finished|done)\b/gi, ' ')
    );
    const dayFilter =
      tokens.length > 0
        ? resolveTokenToDayIndex(tokens[0].raw, planStart, schedule, {
            preferMatchingQuery: true,
            query: queryText,
            lookups,
          })
        : null;

    let completedCount = 0;
    for (const [dayKey, tasks] of Object.entries(schedule)) {
      if (dayFilter !== null && Number(dayKey) !== dayFilter) continue;
      schedule[dayKey] = tasks.map((task) => {
        if (!task.completed && doesTaskMatchQuery(task, queryText, lookups)) {
          completedCount++;
          return { ...task, completed: true };
        }
        return task;
      });
    }

    if (completedCount === 0) {
      throw new Error('No incomplete matching blocks found to mark complete.');
    }

    const updatedPlan = await saveScheduleMutation(plan, schedule);
    return {
      plan: updatedPlan,
      schedule,
      action: 'complete',
      summary: `Marked ${completedCount} ${completedCount === 1 ? 'block' : 'blocks'} complete.`,
    };
  }

  // 3. DELETE / REMOVE command
  if (/\b(delete|remove|drop|cancel)\b/i.test(lower)) {
    const queryText = cleanQueryPhrase(
      trimmed.replace(/\b(delete|remove|drop|cancel)\b/gi, ' ')
    );
    const dayFilter =
      tokens.length > 0
        ? resolveTokenToDayIndex(tokens[0].raw, planStart, schedule, {
            preferMatchingQuery: true,
            query: queryText,
            lookups,
          })
        : null;

    let removedCount = 0;
    for (const [dayKey, tasks] of Object.entries(schedule)) {
      if (dayFilter !== null && Number(dayKey) !== dayFilter) continue;
      const kept = tasks.filter((task) => {
        const match = doesTaskMatchQuery(task, queryText, lookups);
        if (match) removedCount++;
        return !match;
      });
      schedule[dayKey] = kept;
    }

    if (removedCount === 0) {
      throw new Error('No matching blocks found to remove.');
    }

    const updatedPlan = await saveScheduleMutation(plan, schedule);
    return {
      plan: updatedPlan,
      schedule,
      action: 'delete',
      summary: `Removed ${removedCount} ${removedCount === 1 ? 'block' : 'blocks'}.`,
    };
  }

  // 4. ADD / SCHEDULE / CRAM command: "Add 3 cram blocks before Monday's exam"
  if (/\b(add|schedule|create|put|insert)\b/i.test(lower) || /\bcram\b/i.test(lower)) {
    const isCram = /\bcram\b/i.test(lower);
    const countMatch = trimmed.match(/\b(\d+)\s+(?:cram\s+|study\s+|revision\s+)?(?:blocks?|sessions?|tasks?)\b/i);
    const count = countMatch ? Math.min(10, Math.max(1, parseInt(countMatch[1], 10))) : 1;
    const isBefore = /\bbefore\b/i.test(lower);

    let anchorDayIndex = 0;
    if (tokens.length > 0) {
      anchorDayIndex = resolveTokenToDayIndex(tokens[tokens.length - 1].raw, planStart, schedule);
      // If "before Monday" resolves to day 0 (today is Monday), jump to next Monday (day 7)
      if (isBefore && anchorDayIndex <= getDaysBetween(planStart, new Date())) {
        anchorDayIndex += 7;
      }
    } else if (plan.exam_date && /\bexam\b/i.test(lower)) {
      anchorDayIndex = Math.max(1, getDaysBetween(planStart, plan.exam_date));
    }

    const queryText = cleanQueryPhrase(
      trimmed.replace(/\b(add|schedule|create|put|insert)\b/gi, ' ').replace(/\b\d+\b/g, ' ')
    );

    // Find matching topic(s) or subject(s) in lookups to enrich added blocks
    const matchingTopics = [];
    if (lookups.topics?.size) {
      for (const topic of lookups.topics.values()) {
        const unit = lookups.units?.get?.(topic.unit_id);
        const subject = unit ? lookups.subjectById?.get?.(unit.subject_id) : null;
        if (
          !queryText ||
          doesTaskMatchQuery({ title: topic.title, topic_id: topic.id, subjectId: subject?.id }, queryText, lookups)
        ) {
          matchingTopics.push({ topic, subject });
        }
      }
    }
    matchingTopics.sort((a, b) => (b.topic.difficulty_rating || 2) - (a.topic.difficulty_rating || 2));

    const addedDays = [];
    for (let i = 0; i < count; i++) {
      let targetDayIndex = anchorDayIndex;
      if (isBefore) {
        const spreadOffset = count <= 1 ? 1 : count - i;
        targetDayIndex = Math.max(0, anchorDayIndex - spreadOffset);
      }

      const key = String(targetDayIndex);
      if (!schedule[key]) schedule[key] = [];

      const picked = matchingTopics.length > 0 ? matchingTopics[i % matchingTopics.length] : null;
      const fallbackTitle = queryText
        ? `${queryText}${isCram ? ' cram' : ' review'}`
        : isCram
          ? `High-yield cram block ${i + 1}`
          : 'Focused study block';

      const slot = timeSlot || pickTimeSlotForDay(schedule[key]);
      const blockType = isCram ? 'cram' : 'custom';

      schedule[key].push({
        id: uuidv4(),
        topic_id: picked?.topic?.id,
        subjectId: picked?.subject?.id,
        title: picked ? (isCram ? `Cram: ${picked.topic.title}` : picked.topic.title) : fallbackTitle,
        durationMinutes: durationMinutes || (isCram ? 30 : 45),
        timeSlot: slot,
        type: blockType,
        completed: false,
        microPlan: buildDefaultMicroPlan(isCram ? 'cram' : 'standard', blockType),
      });
      addedDays.push(targetDayIndex);
    }

    const updatedPlan = await saveScheduleMutation(plan, schedule);
    const uniqueDays = [...new Set(addedDays)].sort((a, b) => a - b);
    return {
      plan: updatedPlan,
      schedule,
      action: isCram ? 'cram' : 'add',
      summary: `Added ${count} ${isCram ? 'cram ' : ''}${count === 1 ? 'block' : 'blocks'} (${uniqueDays
        .map((d) => formatShortDay(planStart, d))
        .join(', ')}).`,
    };
  }

  // 5. Optional AI fallback if command didn't match deterministic patterns
  if (context.useAiFallback !== false) {
    try {
      const subjectNames = [...(lookups.subjectById?.values?.() || [])].map((s) => s.title);
      const parsed = await parseNaturalLanguageScheduleWithAI(trimmed, {
        today: toDateKey(new Date()),
        examDate: plan.exam_date,
        subjectNames,
      });

      if (parsed && parsed.action === 'add') {
        const result = await addCustomTaskToPlan(plan.id, {
          date: parsed.toDate || toDateKey(new Date()),
          title: parsed.title || parsed.query || 'Study block',
          durationMinutes: parsed.durationMinutes || 30,
          timeSlot: parsed.timeSlot || 'morning',
          type: 'custom',
        });
        return {
          ...result,
          action: 'add',
          summary: `Added "${result.task.title}" to schedule.`,
        };
      }
    } catch {
      // Offline or unconfigured AI key -> fall through to clear help error
    }
  }

  throw new Error(
    'Could not understand command. Try: "Move Friday\'s OS revision to Thursday evening" or "Add 3 cram blocks before Monday\'s exam".'
  );
};
