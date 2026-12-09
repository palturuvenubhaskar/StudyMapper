import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import StudyPlanner from './StudyPlanner';
import { ToastProvider } from '../../components/ToastProvider/ToastProvider';
import { db } from '../../data/db';
import { generateAdaptivePlan, toDateKey } from '../../core/planner/adaptivePlanner';

const DAY_MS = 1000 * 60 * 60 * 24;

describe('StudyPlanner Interactive Calendar UI', () => {
  beforeEach(async () => {
    await db.transaction('rw', db.tables, async () => {
      for (const table of db.tables) {
        await table.clear();
      }
    });
  });

  afterEach(async () => {
    await db.transaction('rw', db.tables, async () => {
      for (const table of db.tables) {
        await table.clear();
      }
    });
  });

  const seedPlannerData = async () => {
    await db.student_profiles.add({ id: 'p1', career_goal: 'Ace Systems Finals', created_at: new Date().toISOString() });
    await db.subjects.bulkAdd([
      { id: 's-os', title: 'Operating Systems' },
      { id: 's-math', title: 'Discrete Math' },
    ]);
    await db.units.bulkAdd([
      { id: 'u-os', subject_id: 's-os', title: 'Threads' },
      { id: 'u-math', subject_id: 's-math', title: 'Graphs' },
    ]);
    await db.topics.bulkAdd([
      { id: 't-os', unit_id: 'u-os', title: 'Deadlocks', difficulty_rating: 3 },
      { id: 't-math', unit_id: 'u-math', title: 'Dijkstra Shortest Path', difficulty_rating: 2 },
    ]);

    const exam = new Date(Date.now() + 7 * DAY_MS);
    await generateAdaptivePlan('p1', toDateKey(exam), ['s-os', 's-math']);
  };

  const renderPlanner = () =>
    render(
      <MemoryRouter>
        <ToastProvider>
          <StudyPlanner />
        </ToastProvider>
      </MemoryRouter>
    );

  it('switches between Week, Day, and Month views and shows interactive topic micro-plan modal', async () => {
    await seedPlannerData();
    renderPlanner();

    await waitFor(() => {
      expect(screen.getByTestId('calendar-week-view')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Month' }));
    expect(screen.getByTestId('calendar-month-view')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Day' }));
    expect(screen.getByTestId('calendar-day-view')).toBeInTheDocument();

    // Open Deadlocks micro-plan modal and check deep-links
    const taskButtons = screen.getAllByRole('button', { name: /Deadlocks/i });
    const bodyButton = taskButtons.find((btn) => btn.classList.contains('sp-cal-task-body'));
    fireEvent.click(bodyButton);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open topic/i })).toHaveAttribute('href', '/topic/t-os');
    expect(screen.getByRole('link', { name: /Flashcards/i })).toHaveAttribute(
      'href',
      '/topic/t-os/flashcards'
    );

    // Mark complete via checkbox or modal button
    fireEvent.click(screen.getByRole('button', { name: 'Mark complete' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Mark incomplete' })).toBeInTheDocument();
    });
  });

  it('adds manual custom events from Events sidebar and runs natural-language commands', async () => {
    await seedPlannerData();
    renderPlanner();

    await waitFor(() => {
      expect(screen.getByTestId('calendar-week-view')).toBeInTheDocument();
    });

    // Open Events sidebar Add Event form and create a custom block
    fireEvent.click(screen.getByRole('button', { name: /Add event/i }));
    fireEvent.change(screen.getByLabelText('Event title'), { target: { value: 'Practice Lab Exam' } });
    fireEvent.change(screen.getByLabelText('Event type'), { target: { value: 'exam' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save to calendar' }));

    await waitFor(() => {
      expect(screen.getAllByText('Practice Lab Exam').length).toBeGreaterThan(0);
    });

    // Run Natural-Language command to add cram blocks
    const nlInput = screen.getByLabelText('Natural-language planner command');
    fireEvent.change(nlInput, { target: { value: 'Add 2 cram blocks before Monday exam' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

    await waitFor(async () => {
      const saved = await db.study_plans.where({ profile_id: 'p1' }).first();
      const parsed = JSON.parse(saved.plan_json);
      const cramCount = Object.values(parsed)
        .flat()
        .filter((t) => t.type === 'cram').length;
      expect(cramCount).toBe(2);
    });
  });

  it('allows editing the target role from the header pill and inside Plan setup', async () => {
    await seedPlannerData();
    renderPlanner();

    await waitFor(() => {
      expect(screen.getByTestId('calendar-week-view')).toBeInTheDocument();
    });

    // Edit inline from header pill
    fireEvent.click(screen.getByRole('button', { name: /Edit target role: Ace Systems Finals/i }));
    const inlineInput = screen.getByLabelText('Target role or goal');
    fireEvent.change(inlineInput, { target: { value: 'AI Engineer' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save target role' }));

    await waitFor(async () => {
      expect(screen.getByRole('button', { name: /Edit target role: AI Engineer/i })).toBeInTheDocument();
      const prof = await db.student_profiles.get('p1');
      expect(prof.career_goal).toBe('AI Engineer');
    });

    // Also editable inside Plan setup
    fireEvent.click(screen.getByRole('button', { name: /Plan setup/i }));
    const setupInput = screen.getByLabelText('Target role or learning goal');
    expect(setupInput).toHaveValue('AI Engineer');
    fireEvent.change(setupInput, { target: { value: 'ML Systems Engineer' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(async () => {
      expect(
        screen.getByRole('button', { name: /Edit target role: ML Systems Engineer/i })
      ).toBeInTheDocument();
      const prof = await db.student_profiles.get('p1');
      expect(prof.career_goal).toBe('ML Systems Engineer');
    });
  });
});
