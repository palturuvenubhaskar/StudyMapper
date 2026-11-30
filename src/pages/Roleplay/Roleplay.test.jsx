import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Roleplay from './Roleplay';
import { ToastProvider } from '../../components/ToastProvider/ToastProvider';
import { db } from '../../data/db';

vi.mock('../../core/api/aiService', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    callOpenRouter: vi.fn().mockRejectedValue(new Error('Offline test mode')),
  };
});

describe('Roleplay page (/roleplay)', () => {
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

  const renderPage = () =>
    render(
      <MemoryRouter>
        <ToastProvider>
          <Roleplay />
        </ToastProvider>
      </MemoryRouter>
    );

  it('falls back cleanly to text-only mode and runs an oral viva rehearsal with debrief', async () => {
    await db.subjects.add({ id: 'sub-1', title: 'Operating Systems' });
    await db.units.add({ id: 'u-1', subject_id: 'sub-1', title: 'Synchronization' });
    await db.topics.add({ id: 't-1', unit_id: 'u-1', title: 'Semaphores' });
    await db.topic_contents.add({
      id: 'tc-1',
      topic_id: 't-1',
      is_latest: 1,
      generated_json: JSON.stringify({ simple_explanation: 'Semaphores signal counters between threads.' }),
    });

    renderPage();

    expect(screen.getByText('Text-only mode active')).toBeInTheDocument();

    // Select Feynman Teach-Back persona
    fireEvent.click(screen.getByRole('button', { name: /Teach-Back \(Feynman Student\)/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/Topic notes/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Topic notes/i), { target: { value: 't-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start oral session' }));

    const stage = await screen.findByTestId('roleplay-chat-stage');
    expect(stage).toHaveTextContent('Maya');

    fireEvent.change(screen.getByLabelText('Your spoken or typed response'), {
      target: { value: 'Semaphores signal counters so threads synchronize safely without race conditions.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send response' }));

    await waitFor(() => {
      expect(stage).toHaveTextContent(/Semaphores signal counters/i);
      expect(screen.getByRole('button', { name: /End & get debrief/i })).not.toBeDisabled();
    });

    fireEvent.click(screen.getByRole('button', { name: /End & get debrief/i }));

    const debrief = await screen.findByTestId('roleplay-debrief');
    expect(debrief).toBeInTheDocument();
    expect(debrief).toHaveTextContent('Explained well');
    expect(debrief).toHaveTextContent('Gaps to review');
  });
});
