import { describe, it, expect, beforeEach, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import SpacedHub from './SpacedHub';
import { db } from '../../data/db';

beforeAll(() => {
  if (!globalThis.ResizeObserver) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

describe('SpacedHub (/flashcards)', () => {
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

  it('shows empty state when no flashcard decks exist', async () => {
    render(
      <MemoryRouter>
        <SpacedHub />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/No flashcard decks yet/i)).toBeInTheDocument();
    });
  });

  it('aggregates decks across subjects, filters by subject, and launches combined sessions', async () => {
    const today = new Date().toISOString().split('T')[0];
    const future = '2099-12-31';

    await db.subjects.bulkAdd([
      { id: 'sub-os', title: 'Operating Systems', created_at: '2026-01-01T00:00:00Z' },
      { id: 'sub-db', title: 'DBMS', created_at: '2026-01-02T00:00:00Z' },
    ]);
    await db.units.bulkAdd([
      { id: 'u1', subject_id: 'sub-os', title: 'Unit 1', order_index: 0 },
      { id: 'u2', subject_id: 'sub-db', title: 'Unit 1', order_index: 0 },
    ]);
    await db.topics.bulkAdd([
      { id: 't1', unit_id: 'u1', title: 'Deadlocks', order_index: 0 },
      { id: 't2', unit_id: 'u2', title: 'B+ Trees', order_index: 0 },
    ]);
    await db.flashcard_decks.bulkAdd([
      { id: 'deck-os', topic_id: 't1', title: 'Deadlocks Flashcards', created_at: '2026-01-01T00:00:00Z' },
      { id: 'deck-db', topic_id: 't2', title: 'B+ Trees Flashcards', created_at: '2026-01-02T00:00:00Z' },
    ]);
    await db.flashcards.bulkAdd([
      {
        id: 'card-os-1',
        deck_id: 'deck-os',
        front: 'Coffman conditions?',
        back: 'Mutual exclusion, Hold & wait, No preemption, Circular wait',
        interval: 0,
        repetitions: 0,
        easiness_factor: 2.5,
        next_review_date: today,
      },
      {
        id: 'card-os-2',
        deck_id: 'deck-os',
        front: 'Banker algorithm?',
        back: 'Deadlock avoidance check',
        interval: 25,
        repetitions: 5,
        easiness_factor: 2.5,
        next_review_date: future,
      },
      {
        id: 'card-db-1',
        deck_id: 'deck-db',
        front: 'B+ Tree leaf property?',
        back: 'All data pointers live in linked leaf nodes.',
        interval: 0,
        repetitions: 0,
        easiness_factor: 2.5,
        next_review_date: today,
      },
    ]);

    render(
      <MemoryRouter>
        <SpacedHub />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Deadlocks Flashcards')).toBeInTheDocument();
      expect(screen.getByText('B+ Trees Flashcards')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Study All Due \(2\)/i })).toBeInTheDocument();
    });

    // Filter by DBMS subject tab
    fireEvent.click(screen.getByRole('tab', { name: /DBMS \(1\)/i }));
    expect(screen.queryByText('Deadlocks Flashcards')).not.toBeInTheDocument();
    expect(screen.getByText('B+ Trees Flashcards')).toBeInTheDocument();

    // Reset to All Subjects
    fireEvent.click(screen.getByRole('tab', { name: /All Subjects \(2\)/i }));
    expect(screen.getByText('Deadlocks Flashcards')).toBeInTheDocument();

    // Select both decks for combined session
    fireEvent.click(
      screen.getByRole('checkbox', { name: /Select Deadlocks Flashcards for combined session/i }),
    );
    fireEvent.click(
      screen.getByRole('checkbox', { name: /Select B\+ Trees Flashcards for combined session/i }),
    );

    expect(screen.getByText(/2 decks selected/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Study Selected Due \(2\)/i }));

    await waitFor(() => {
      expect(screen.getByText('1 / 2')).toBeInTheDocument();
    });
  });
});
