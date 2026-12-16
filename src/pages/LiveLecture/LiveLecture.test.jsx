import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LiveLecture from './LiveLecture';
import { ToastProvider } from '../../components/ToastProvider/ToastProvider';
import { db } from '../../data/db';

vi.mock('../../core/api/aiService', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    callOpenRouter: vi.fn().mockRejectedValue(new Error('Offline test mode')),
  };
});

describe('LiveLecture page', () => {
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

  const renderPage = () =>
    render(
      <MemoryRouter>
        <ToastProvider>
          <LiveLecture />
        </ToastProvider>
      </MemoryRouter>
    );

  it('shows a clear mic error banner when microphone permission is denied', async () => {
    const err = new Error('Permission denied');
    err.name = 'NotAllowedError';

    globalThis.MediaRecorder = class {};
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockRejectedValue(err),
      },
    });

    renderPage();

    fireEvent.click(screen.getByRole('button', { name: /Start recording/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Microphone permission was denied/i);
    });
  });

  it('adds transcript lines, flags moments, answers rolling Q&A, and pipelines to Topic Notes + Flashcards', async () => {
    await db.subjects.add({ id: 's-net', title: 'Computer Networks' });

    renderPage();

    fireEvent.change(screen.getByLabelText('Lecture title'), {
      target: { value: 'TCP Congestion Control' },
    });

    fireEvent.change(screen.getByLabelText('Add transcript line manually'), {
      target: { value: 'Slow start doubles cwnd every round-trip time.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add line' }));

    expect(screen.getByText(/Slow start doubles cwnd/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Bookmark note'), {
      target: { value: 'Exponential growth during slow start' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Flag important/i }));
    expect(screen.getByText(/Flagged moments \(1\)/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Ask Buddy about recent lecture'), {
      target: { value: 'What happens to cwnd in slow start?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send live question' }));

    await waitFor(() => {
      expect(screen.getByTestId('lecture-qa-messages')).toHaveTextContent(/Slow start doubles cwnd/i);
    });

    fireEvent.click(screen.getByRole('button', { name: /Turn into Topic Notes & Flashcards/i }));

    const pipelineCard = await screen.findByTestId('lecture-pipeline-result');
    expect(pipelineCard).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open Topic Notes/i })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/topic\//)
    );
    expect(screen.getByRole('link', { name: /Study Flashcards/i })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/flashcards$/)
    );
  });
});
