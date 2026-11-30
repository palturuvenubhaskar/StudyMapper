import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Arcade from './Arcade';
import { ToastProvider } from '../../components/ToastProvider/ToastProvider';
import { db } from '../../data/db';

describe('Arcade page (/arcade)', () => {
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

  const seedArcade = async () => {
    await db.subjects.add({ id: 's1', title: 'Databases' });
    await db.question_banks.add({ id: 'b1', subject_id: 's1', title: 'SQL Basics' });
    await db.questions.bulkAdd([
      { id: 'q1', bank_id: 'b1', text: 'ACID Atomicity', answer: 'All or nothing transaction', marks: 2 },
      { id: 'q2', bank_id: 'b1', text: 'ACID Isolation', answer: 'Concurrent transactions appear serial', marks: 2 },
    ]);
  };

  const renderArcade = () =>
    render(
      <MemoryRouter>
        <ToastProvider>
          <Arcade />
        </ToastProvider>
      </MemoryRouter>
    );

  it('plays Term <-> Definition Match to completion and records XP and personal best', async () => {
    await seedArcade();
    renderArcade();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Play Match' })).not.toBeDisabled();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Play Match' }));
    expect(screen.getByTestId('arcade-arena-match')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'ACID Atomicity' }));
    fireEvent.click(screen.getByRole('button', { name: 'All or nothing transaction' }));

    fireEvent.click(screen.getByRole('button', { name: 'ACID Isolation' }));
    fireEvent.click(screen.getByRole('button', { name: 'Concurrent transactions appear serial' }));

    const summary = await screen.findByTestId('arcade-run-summary');
    expect(summary).toHaveTextContent(/New Personal Best!/i);
    expect(summary).toHaveTextContent(/100%/);
  });

  it('launches Survival Boss Rush and handles keyboard shortcuts (1-4)', async () => {
    await seedArcade();
    renderArcade();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Play Survival' })).not.toBeDisabled();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Play Survival' }));
    expect(screen.getByTestId('arcade-arena-survival')).toBeInTheDocument();

    // Press number keys '1' until summary finishes (2 questions, 3 lives -> completes in 2 presses)
    fireEvent.keyDown(window, { key: '1' });
    fireEvent.keyDown(window, { key: '1' });

    expect(await screen.findByTestId('arcade-run-summary')).toBeInTheDocument();
  });
});
