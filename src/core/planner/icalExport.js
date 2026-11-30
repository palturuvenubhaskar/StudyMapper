const SLOT_START_HOUR_UTC = {
  morning: 9,
  afternoon: 14,
  evening: 18,
};

/**
 * Generates an iCalendar (.ics) format string from a schedule.
 * @param {Object} schedule - Parsed plan_json object { dayIndex: [{ title, durationMinutes, timeSlot, completed, type }] }
 * @param {Date} startDate - The starting date of the plan (usually plan start_date or today)
 */
export const generateIcsString = (schedule, startDate = new Date()) => {
  let ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//StudyMapper//Smart Planner//EN',
    'CALSCALE:GREGORIAN'
  ];

  const formatDate = (date) => {
    return date.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  };

  const dtstamp = formatDate(new Date());

  for (const [dayStr, tasks] of Object.entries(schedule)) {
    const dayIndex = parseInt(dayStr, 10);
    if (Number.isNaN(dayIndex) || !Array.isArray(tasks)) continue;

    // Maintain a sequential cursor per time slot so multiple tasks in the same slot don't overlap
    const slotCursors = {};

    for (let idx = 0; idx < tasks.length; idx++) {
      const task = tasks[idx];
      const slot = task.timeSlot || 'morning';

      if (!slotCursors[slot]) {
        const slotDate = new Date(startDate);
        slotDate.setUTCDate(slotDate.getUTCDate() + dayIndex);
        slotDate.setUTCHours(SLOT_START_HOUR_UTC[slot] ?? 9, 0, 0, 0);
        slotCursors[slot] = slotDate;
      }

      const currentStart = slotCursors[slot];
      const dtstart = formatDate(currentStart);

      const currentEnd = new Date(currentStart);
      currentEnd.setUTCMinutes(currentEnd.getUTCMinutes() + (task.durationMinutes || 25));
      const dtend = formatDate(currentEnd);

      const safeTitle = (task.title || 'Study session').replace(/\r?\n/g, ' ');
      const prefix = task.type === 'exam' ? 'Exam' : task.type === 'cram' ? 'Cram' : 'Study';
      const status = task.completed ? 'COMPLETED' : 'CONFIRMED';

      ics.push('BEGIN:VEVENT');
      ics.push(`DTSTAMP:${dtstamp}`);
      ics.push(`DTSTART:${dtstart}`);
      ics.push(`DTEND:${dtend}`);
      ics.push(`STATUS:${status}`);
      ics.push(`SUMMARY:${prefix}: ${safeTitle}`);
      ics.push(`DESCRIPTION:StudyMapper ${task.type === 'custom' ? 'Custom Event' : 'Pomodoro Block'}${task.completed ? ' (Completed)' : ''}`);
      ics.push(`UID:${dtstamp}-${dayIndex}-${idx}-${safeTitle.replace(/[^a-zA-Z0-9]/g, '')}@studymapper`);
      ics.push('END:VEVENT');

      // Add a 5 minute break buffer for the next task in the same slot
      const nextStart = new Date(currentEnd);
      nextStart.setUTCMinutes(nextStart.getUTCMinutes() + 5);
      slotCursors[slot] = nextStart;
    }
  }

  ics.push('END:VCALENDAR');
  return ics.join('\r\n');
};

/**
 * Triggers a browser download of the ICS file
 */
export const downloadIcsFile = (schedule, startDate = new Date()) => {
  const icsString = generateIcsString(schedule, startDate);
  const blob = new Blob([icsString], { type: 'text/calendar;charset=utf-8' });
  const link = document.createElement('a');
  link.href = window.URL.createObjectURL(blob);
  link.setAttribute('download', 'study_plan.ics');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};
