import { describe, it, expect } from 'vitest';
import { generateIcsString } from './icalExport';

describe('iCal Export Tests', () => {
  it('generates a valid ICS string from a schedule', () => {
    const schedule = {
      0: [{ title: 'Math 101', durationMinutes: 25 }],
      1: [{ title: 'Physics 101', durationMinutes: 50 }],
    };

    const startDate = new Date('2026-08-25T00:00:00.000Z');

    const ics = generateIcsString(schedule, startDate);

    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('VERSION:2.0');
    expect(ics).toContain('SUMMARY:Study: Math 101');
    expect(ics).toContain('SUMMARY:Study: Physics 101');
    expect(ics).toContain('END:VCALENDAR');

    // Check Date formatting (e.g., 20260825T090000Z)
    expect(ics).toContain('DTSTART:20260825T090000Z'); // 9 AM on day 0
    expect(ics).toContain('DTSTART:20260826T090000Z'); // 9 AM on day 1
  });

  it('exports evening/afternoon timeSlots, completion status, and exam/cram prefixes', () => {
    const schedule = {
      0: [
        { title: 'OS Revision', durationMinutes: 30, timeSlot: 'evening', type: 'cram', completed: true },
        { title: 'Midterm', durationMinutes: 90, timeSlot: 'afternoon', type: 'exam', completed: false },
      ],
    };

    const startDate = new Date('2026-08-25T00:00:00.000Z');
    const ics = generateIcsString(schedule, startDate);

    expect(ics).toContain('DTSTART:20260825T180000Z');
    expect(ics).toContain('DTSTART:20260825T140000Z');
    expect(ics).toContain('SUMMARY:Cram: OS Revision');
    expect(ics).toContain('SUMMARY:Exam: Midterm');
    expect(ics).toContain('STATUS:COMPLETED');
    expect(ics).toContain('STATUS:CONFIRMED');
  });
});
