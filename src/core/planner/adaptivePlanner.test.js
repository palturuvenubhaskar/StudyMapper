import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { db } from '../../data/db';
import {
  generateAdaptivePlan,
  toggleTaskCompleted,
  addCustomTaskToPlan,
  moveTaskInPlan,
  deleteTaskFromPlan,
  applyNaturalLanguageScheduleCommand,
  parseDateOnly,
  toDateKey,
} from './adaptivePlanner';

const DAY_MS = 1000 * 60 * 60 * 24;

describe('Adaptive Planner Tests', () => {
  beforeEach(async () => {
    await db.study_plans.clear();
    await db.subjects.clear();
    await db.units.clear();
    await db.topics.clear();
  });

  afterEach(async () => {
    await db.study_plans.clear();
    await db.subjects.clear();
    await db.units.clear();
    await db.topics.clear();
  });

  it('allocates topics based on difficulty', async () => {
    await db.subjects.add({ id: 's1', title: 'Math' });
    await db.units.add({ id: 'u1', subject_id: 's1', title: 'Unit 1' });

    await db.topics.add({ id: 't1', unit_id: 'u1', title: 'Easy', difficulty_rating: 1 });
    await db.topics.add({ id: 't2', unit_id: 'u1', title: 'Medium', difficulty_rating: 3 });
    await db.topics.add({ id: 't3', unit_id: 'u1', title: 'Hard', difficulty_rating: 5 });

    const examDate = new Date();
    examDate.setDate(examDate.getDate() + 5);

    const plan = await generateAdaptivePlan('guest', examDate.toISOString(), ['s1']);
    const schedule = JSON.parse(plan.plan_json);

    let t1Count = 0;
    let t2Count = 0;
    let t3Count = 0;

    for (const day of Object.values(schedule)) {
      t1Count += day.filter((t) => t.topic_id === 't1').length;
      t2Count += day.filter((t) => t.topic_id === 't2').length;
      t3Count += day.filter((t) => t.topic_id === 't3').length;
    }

    expect(t1Count).toBe(1);
    expect(t2Count).toBe(2);
    expect(t3Count).toBe(3);
  });

  it('supports task completion, custom events, moving, and deleting while keeping start_date anchored', async () => {
    await db.subjects.add({ id: 's1', title: 'Physics' });
    await db.units.add({ id: 'u1', subject_id: 's1', title: 'Mechanics' });
    await db.topics.add({ id: 't1', unit_id: 'u1', title: 'Kinematics', difficulty_rating: 2 });

    const examDate = new Date();
    examDate.setDate(examDate.getDate() + 4);
    const plan = await generateAdaptivePlan('guest', toDateKey(examDate), ['s1']);
    const initialSchedule = JSON.parse(plan.plan_json);
    const firstTask = initialSchedule[0][0];

    const toggled = await toggleTaskCompleted(plan.id, 0, firstTask.id);
    expect(toggled.schedule['0'][0].completed).toBe(true);
    expect(toggled.plan.start_date).toBe(plan.start_date);

    const added = await addCustomTaskToPlan(plan.id, {
      dayIndex: 1,
      title: 'Mock Physics Paper',
      durationMinutes: 60,
      subjectId: 's1',
      timeSlot: 'evening',
      type: 'exam',
    });
    expect(added.schedule['1']).toHaveLength(1);
    expect(added.schedule['1'][0].timeSlot).toBe('evening');
    expect(added.schedule['1'][0].type).toBe('exam');

    const moved = await moveTaskInPlan(plan.id, 0, firstTask.id, 2, 'afternoon');
    expect(moved.schedule['0']).toHaveLength(0);
    expect(moved.schedule['2'][0].timeSlot).toBe('afternoon');

    const deleted = await deleteTaskFromPlan(plan.id, 2, firstTask.id);
    expect(deleted.schedule['2']).toHaveLength(0);
  });

  it('parses natural-language move and cram commands offline deterministically', async () => {
    await db.subjects.add({ id: 's-os', title: 'Operating Systems' });
    await db.units.add({ id: 'u-os', subject_id: 's-os', title: 'CPU Scheduling' });
    await db.topics.add({
      id: 't-os',
      unit_id: 'u-os',
      title: 'Process Synchronization',
      difficulty_rating: 5,
    });

    const today = parseDateOnly(new Date());
    const fridayOffset = (5 - today.getDay() + 7) % 7;
    const examDate = new Date(today.getTime() + 10 * DAY_MS);

    const plan = await generateAdaptivePlan('guest', toDateKey(examDate), ['s-os']);
    const rawSchedule = JSON.parse(plan.plan_json);

    // Ensure a task for Operating Systems sits on the target Friday index
    rawSchedule[fridayOffset] = [
      {
        id: 'os-fri-1',
        topic_id: 't-os',
        subjectId: 's-os',
        title: 'Process Synchronization',
        durationMinutes: 45,
        timeSlot: 'morning',
        type: 'study',
        completed: false,
      },
    ];
    await db.study_plans.update(plan.id, { plan_json: JSON.stringify(rawSchedule) });

    const lookups = {
      topics: new Map([['t-os', { id: 't-os', unit_id: 'u-os', title: 'Process Synchronization', difficulty_rating: 5 }]]),
      units: new Map([['u-os', { id: 'u-os', subject_id: 's-os', title: 'CPU Scheduling' }]]),
      subjectById: new Map([['s-os', { id: 's-os', title: 'Operating Systems' }]]),
    };

    const moveRes = await applyNaturalLanguageScheduleCommand(
      plan.id,
      "Move Friday's OS revision to Thursday evening",
      { lookups, useAiFallback: false }
    );
    expect(moveRes.action).toBe('move');
    expect(moveRes.schedule[String(fridayOffset)]).toHaveLength(0);

    const movedDayKey = Object.keys(moveRes.schedule).find((k) =>
      moveRes.schedule[k].some((t) => t.id === 'os-fri-1')
    );
    expect(movedDayKey).toBeDefined();
    const movedDate = new Date(today.getTime() + Number(movedDayKey) * DAY_MS);
    expect(movedDate.getDay()).toBe(4); // Thursday
    expect(moveRes.schedule[movedDayKey].find((t) => t.id === 'os-fri-1').timeSlot).toBe('evening');

    const cramRes = await applyNaturalLanguageScheduleCommand(
      plan.id,
      "Add 3 cram blocks before Monday's exam",
      { lookups, useAiFallback: false }
    );
    expect(cramRes.action).toBe('cram');
    const cramBlocks = Object.values(cramRes.schedule)
      .flat()
      .filter((t) => t.type === 'cram');
    expect(cramBlocks).toHaveLength(3);
  });
});
