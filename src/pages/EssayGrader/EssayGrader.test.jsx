import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import EssayGrader from './EssayGrader';
import { ToastProvider } from '../../components/ToastProvider/ToastProvider';
import { db } from '../../data/db';

vi.mock('../../core/api/aiService', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    callOpenRouter: vi.fn().mockRejectedValue(new Error('Offline test mode')),
  };
});

describe('EssayGrader page (/essay-grader)', () => {
  beforeEach(async () => {
    await db.essay_drafts.clear();
  });

  afterEach(async () => {
    await db.essay_drafts.clear();
  });

  const renderPage = () =>
    render(
      <MemoryRouter>
        <ToastProvider>
          <EssayGrader />
        </ToastProvider>
      </MemoryRouter>
    );

  it('evaluates a draft with mark allocation, displays 4 criteria, keeps user draft intact, and tracks revision score deltas', async () => {
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: '10m' }));
    fireEvent.change(screen.getByLabelText('Assignment title (optional)'), {
      target: { value: 'TCP Congestion Draft' },
    });
    fireEvent.change(screen.getByLabelText('Prompt or exam question'), {
      target: { value: 'Explain TCP slow start and congestion avoidance.' },
    });

    const originalDraft = 'Slow start grows cwnd exponentially until threshold.';
    const draftBox = screen.getByLabelText('Your draft answer');
    fireEvent.change(draftBox, { target: { value: originalDraft } });

    fireEvent.click(screen.getByRole('button', { name: /Evaluate draft/i }));

    const report = await screen.findByTestId('essay-evaluation-report');
    expect(report).toBeInTheDocument();
    expect(report).toHaveTextContent('Clarity');
    expect(report).toHaveTextContent('Structure');
    expect(report).toHaveTextContent('Technical Accuracy');
    expect(report).toHaveTextContent('Completeness');
    // Coaching style never overwrites the student's draft
    expect(draftBox.value).toBe(originalDraft);

    // Revise and re-evaluate to verify Rev 2 delta badge
    fireEvent.change(draftBox, {
      target: {
        value:
          'First, TCP slow start doubles cwnd each RTT until ssthresh is reached.\n\nHowever, once packet loss occurs during congestion avoidance, TCP switches to additive increase multiplicative decrease.',
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /Evaluate draft/i }));

    await waitFor(() => {
      expect(screen.getByTestId('essay-evaluation-report')).toHaveTextContent('Revision 2');
      expect(screen.getByTestId('essay-evaluation-report')).toHaveTextContent(/vs prev/i);
    });
  });
});
