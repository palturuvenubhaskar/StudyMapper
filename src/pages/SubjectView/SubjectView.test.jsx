import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import SubjectView from './SubjectView';
import { ToastProvider } from '../../components/ToastProvider/ToastProvider';
import { db } from '../../data/db';
import * as coachBridge from '../../components/AIAssistant/coachBridge';

function LocationEcho() {
  const loc = useLocation();
  return <div data-testid="route-location">{`${loc.pathname}${loc.search}`}</div>;
}

describe('SubjectView Course Tool Hub & Readiness Stats', () => {
  beforeEach(async () => {
    await db.transaction('rw', db.tables, async () => {
      for (const table of db.tables) {
        await table.clear();
      }
    });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await db.transaction('rw', db.tables, async () => {
      for (const table of db.tables) {
        await table.clear();
      }
    });
  });

  it('surfaces readiness stats and navigates Course Tool Hub entry points accurately', async () => {
    const today = new Date().toISOString().split('T')[0];

    await db.subjects.add({
      id: 'sub-1',
      title: 'Computer Networks',
      created_at: '2026-01-01T00:00:00Z',
    });
    await db.units.add({
      id: 'u-1',
      subject_id: 'sub-1',
      title: 'Transport Layer',
      order_index: 0,
    });
    await db.topics.bulkAdd([
      { id: 't-1', unit_id: 'u-1', title: 'TCP Congestion', order_index: 0, has_content: 1 },
      { id: 't-2', unit_id: 'u-1', title: 'UDP Header', order_index: 1, has_content: 0 },
    ]);
    await db.flashcard_decks.add({
      id: 'deck-1',
      topic_id: 't-1',
      title: 'TCP Cards',
      created_at: '2026-01-01T00:00:00Z',
    });
    await db.flashcards.bulkAdd([
      {
        id: 'fc-1',
        deck_id: 'deck-1',
        front: 'SYN?',
        back: 'Synchronize',
        interval: 0,
        repetitions: 0,
        easiness_factor: 2.5,
        next_review_date: today,
      },
      {
        id: 'fc-2',
        deck_id: 'deck-1',
        front: 'ACK?',
        back: 'Acknowledge',
        interval: 30,
        repetitions: 5,
        easiness_factor: 2.5,
        next_review_date: '2099-12-31',
      },
    ]);
    await db.question_banks.add({
      id: 'qb-1',
      subject_id: 'sub-1',
      title: 'CN Midterms',
      created_at: '2026-01-02T00:00:00Z',
    });
    await db.mock_exams.bulkAdd([
      { id: 1, bank_id: 'qb-1', duration_minutes: 30, total_questions: 10, score: 80, created_at: '2026-01-03T00:00:00Z' },
      { id: 2, bank_id: 'qb-1', duration_minutes: 30, total_questions: 10, score: 88, created_at: '2026-01-04T00:00:00Z' },
    ]);

    const coachSpy = vi.spyOn(coachBridge, 'openAICoach').mockImplementation(() => {});

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/subject/sub-1']}>
          <Routes>
            <Route path="/subject/:subjectId" element={<SubjectView />} />
            <Route path="*" element={<LocationEcho />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Computer Networks')).toBeInTheDocument();
    });

    // Readiness stats
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
    expect(screen.getByText('1 due today')).toBeInTheDocument();
    expect(screen.getByText('84%')).toBeInTheDocument();
    expect(screen.getByText(/50% mastered \(1\/2\)/i)).toBeInTheDocument();

    // Scoped AI Coach button
    fireEvent.click(screen.getByRole('button', { name: /AI Coach/i }));
    expect(coachSpy).toHaveBeenCalledWith(expect.stringContaining('Computer Networks'));

    // Upcoming Phase 3 pill shows info toast cleanly
    fireEvent.click(screen.getByRole('button', { name: /Audio Recap/i }));
    expect(screen.getByText(/Audio Recap is scheduled in Phase 3/i)).toBeInTheDocument();

    // Subject-scoped Flashcards navigation
    fireEvent.click(screen.getByRole('button', { name: /Flashcards/i }));
    await waitFor(() => {
      expect(screen.getByTestId('route-location')).toHaveTextContent('/flashcards?subject=sub-1');
    });
  });

  it('routes Mock Exam to bank creation when subject has no question banks yet', async () => {
    await db.subjects.add({
      id: 'sub-empty',
      title: 'Linear Algebra',
      created_at: '2026-01-01T00:00:00Z',
    });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/subject/sub-empty']}>
          <Routes>
            <Route path="/subject/:subjectId" element={<SubjectView />} />
            <Route path="*" element={<LocationEcho />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Linear Algebra')).toBeInTheDocument();
    });

    expect(screen.getByText('--')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Mock Exam/i }));
    await waitFor(() => {
      expect(screen.getByTestId('route-location')).toHaveTextContent('/subject/sub-empty/qb/create');
    });
  });
});
