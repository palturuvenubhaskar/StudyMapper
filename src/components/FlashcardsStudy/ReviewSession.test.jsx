import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ReviewSession from './ReviewSession';
import { previewInterval } from '../../core/flashcards/srs';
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

describe('ReviewSession 4-button SM-2 grading', () => {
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

  it('computes preview intervals accurately from card SM-2 state', () => {
    const newCard = { interval: 0, repetitions: 0, easiness_factor: 2.5 };
    expect(previewInterval(1, newCard)).toBe('1d');
    expect(previewInterval(3, newCard)).toBe('1d');

    const secondReviewCard = { interval: 1, repetitions: 1, easiness_factor: 2.5 };
    expect(previewInterval(3, secondReviewCard)).toBe('6d');
    expect(previewInterval(1, secondReviewCard)).toBe('1d');

    const matureCard = { interval: 20, repetitions: 4, easiness_factor: 2.5 };
    expect(previewInterval(4, matureCard)).toBe('2mo');
  });

  it('keeps rating bar hidden until card is flipped, then grades and updates Dexie', async () => {
    const today = new Date().toISOString().split('T')[0];
    await db.flashcard_decks.add({
      id: 'deck-1',
      topic_id: 'topic-1',
      title: 'OS Concepts',
      created_at: new Date().toISOString(),
    });
    await db.flashcards.add({
      id: 'card-1',
      deck_id: 'deck-1',
      front: 'What is thrashing?',
      back: 'Excessive paging that degrades system throughput.',
      tag: 'Memory',
      interval: 1,
      repetitions: 1,
      easiness_factor: 2.5,
      next_review_date: today,
      created_at: new Date().toISOString(),
    });

    const onFinish = vi.fn();
    render(<ReviewSession deckId="deck-1" onFinish={onFinish} />);

    await waitFor(() => {
      expect(screen.getByText('What is thrashing?')).toBeInTheDocument();
    });

    // Rating bar must not be shown before flip
    expect(screen.queryByRole('button', { name: /Again/i })).not.toBeInTheDocument();

    // Flip via Space shortcut
    fireEvent.keyDown(window, { key: ' ' });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Again/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Hard/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Good/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Easy/i })).toBeInTheDocument();
    });

    // Grade Good via keyboard shortcut '3'
    fireEvent.keyDown(window, { key: '3' });

    await waitFor(
      async () => {
        const updated = await db.flashcards.get('card-1');
        expect(updated.interval).toBe(6);
        expect(updated.repetitions).toBe(2);
      },
      { timeout: 2000 },
    );

    await waitFor(
      () => {
        expect(screen.getByText(/Session complete!/i)).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
  });

  it('aggregates due cards across multiple decks when deckIds prop is passed', async () => {
    const today = new Date().toISOString().split('T')[0];
    const future = '2099-12-31';

    await db.flashcards.bulkAdd([
      {
        id: 'c1',
        deck_id: 'd1',
        front: 'Card from Deck 1',
        back: 'Answer 1',
        interval: 0,
        repetitions: 0,
        easiness_factor: 2.5,
        next_review_date: today,
      },
      {
        id: 'c2',
        deck_id: 'd2',
        front: 'Card from Deck 2',
        back: 'Answer 2',
        interval: 0,
        repetitions: 0,
        easiness_factor: 2.5,
        next_review_date: today,
      },
      {
        id: 'c3',
        deck_id: 'd2',
        front: 'Future Card',
        back: 'Future Answer',
        interval: 21,
        repetitions: 4,
        easiness_factor: 2.5,
        next_review_date: future,
      },
    ]);

    render(<ReviewSession deckIds={['d1', 'd2']} onFinish={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('1 / 2')).toBeInTheDocument();
    });
  });
});
