import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import CodingPractice from './CodingPractice';
import CodingWorkspace from './CodingWorkspace';
import { ToastProvider } from '../../components/ToastProvider/ToastProvider';
import { db } from '../../data/db';

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// Mock Monaco editor so jsdom tests run fast without loading external CDN scripts.
vi.mock('@monaco-editor/react', () => ({
  default: ({ value, onChange }) => (
    <textarea
      data-testid="mock-monaco"
      value={value}
      onChange={(e) => onChange && onChange(e.target.value)}
    />
  ),
}));

// Mock Pyodide hook so CodingWorkspace doesn't append external CDN scripts in jsdom.
vi.mock('./hooks/usePyodide', () => ({
  usePyodide: () => ({
    pyodide: {},
    loading: false,
    error: null,
    runPython: vi.fn(async () => ({ stdout: '[0, 1]', stderr: '', error: null, success: true })),
  }),
}));

function renderHub(initialEntry = '/coding') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ToastProvider>
        <Routes>
          <Route path="/coding" element={<CodingPractice />} />
          <Route path="/coding/workspace/:problemId" element={<CodingWorkspace />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>
  );
}

describe('Coding Lab (/coding)', () => {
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

  it('renders the Coding Lab hub, starter challenges, and mode switch', async () => {
    renderHub();

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Coding Lab' })).toBeInTheDocument();
    });

    expect(screen.getByRole('tab', { name: /Practice studio/i })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Step-by-step learning/i })).toHaveAttribute('aria-selected', 'false');

    // Curated starter challenges are immediately accessible.
    expect(screen.getByText('Two Sum')).toBeInTheDocument();
    expect(screen.getByText('Valid Parentheses')).toBeInTheDocument();
    expect(screen.getByText('Maximum Subarray')).toBeInTheDocument();

    // Difficulty segmented radio group works.
    const hardRadio = screen.getByRole('radio', { name: /Hard/i });
    fireEvent.click(hardRadio);
    expect(hardRadio).toHaveAttribute('aria-checked', 'true');

    // Switching to Step-by-step learning shows the track roadmap.
    fireEvent.click(screen.getByRole('tab', { name: /Step-by-step learning/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Guided Python track/i })).toBeInTheDocument();
    });
    expect(screen.getByText('Hello World & Program Structure')).toBeInTheDocument();
  });

  it('reflects saved problems, stats, and filters from Dexie', async () => {
    await db.coding_problems.bulkAdd([
      {
        id: 'custom-1',
        profile_id: 'guest',
        language: 'Python',
        topic: 'Arrays',
        difficulty: 'Easy',
        title: 'Find Peak Element',
        statement: 'Find peak',
        status: 'solved',
        created_at: '2026-12-08T10:00:00Z',
      },
      {
        id: 'custom-2',
        profile_id: 'guest',
        language: 'JavaScript',
        topic: 'Strings',
        difficulty: 'Medium',
        title: 'Group Anagrams',
        statement: 'Group anagrams',
        status: 'unsolved',
        created_at: '2026-12-08T11:00:00Z',
      },
    ]);

    renderHub();

    await waitFor(() => {
      expect(screen.getByText('Find Peak Element')).toBeInTheDocument();
    }, { timeout: 4000 });
    expect(screen.getByText('Group Anagrams')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();

    // Filter to Solved only
    fireEvent.click(screen.getByRole('button', { name: 'Solved' }));
    expect(screen.getByText('Find Peak Element')).toBeInTheDocument();
    expect(screen.queryByText('Group Anagrams')).not.toBeInTheDocument();
  });

  it('renders CodingWorkspace for a starter challenge with tabs, hints, and reset confirm', async () => {
    renderHub('/coding/workspace/two-sum');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Two Sum' })).toBeInTheDocument();
    }, { timeout: 4000 });

    expect(screen.getByText('Python ready')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Description/i })).toHaveAttribute('aria-selected', 'true');

    // Switch to Cases tab inside the problem pane
    fireEvent.click(screen.getByRole('tab', { name: /Cases/i }));
    expect(screen.getByText('Visible test cases')).toBeInTheDocument();

    // Switch back to Description and verify reset opens ConfirmDialog
    fireEvent.click(screen.getByRole('tab', { name: /Description/i }));
    expect(screen.getByText(/Stuck\? Show hints/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reset code' }));
    expect(screen.getByText('Reset editor code?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByText('Reset editor code?')).not.toBeInTheDocument();
  });
});
