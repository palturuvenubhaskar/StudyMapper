import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Placement from './Placement';
import { PlacementStateProvider } from '../../context/PlacementStateContext';
import { db } from '../../data/db';

function renderPlacement() {
  return render(
    <MemoryRouter>
      <PlacementStateProvider>
        <Placement />
      </PlacementStateProvider>
    </MemoryRouter>
  );
}

describe('Placement Prep (/placement)', () => {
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

  it('renders the pipeline readiness, default Aptitude workbench, and empty states', async () => {
    renderPlacement();

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Placement Prep' })).toBeInTheDocument();
    });

    expect(screen.getByRole('tab', { name: /Aptitude Practice/i })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Technical Interview/i })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tab', { name: /HR & Behavioral/i })).toHaveAttribute('aria-selected', 'false');

    expect(screen.getByRole('link', { name: /Start with Aptitude/i })).toHaveAttribute(
      'href',
      '/placement/aptitude/learn'
    );
    expect(screen.getByText('/34')).toBeInTheDocument();
    expect(screen.getByText(/No tests taken yet/i)).toBeInTheDocument();
    expect(screen.getByText(/Bookmark any concept guide/i)).toBeInTheDocument();
  });

  it('switches interview rounds and filters topics inside the workbench', async () => {
    renderPlacement();

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Aptitude Practice' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('tab', { name: /Technical Interview/i }));

    expect(screen.getByRole('heading', { name: 'Technical Interview' })).toBeInTheDocument();
    expect(screen.getByText('Arrays & Strings')).toBeInTheDocument();
    expect(screen.getByText('System Design')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Learned' }));
    expect(screen.getByText(/No topics completed in this round yet/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Show all 12 topics/i }));
    expect(screen.getByText('Arrays & Strings')).toBeInTheDocument();
  });

  it('reflects completed topics, test scores, career goal, and saved guides from Dexie', async () => {
    await db.student_profiles.add({
      id: 'profile-1',
      branch: 'CSE',
      career_goal: 'Backend Engineer',
      created_at: '2026-12-01T10:00:00Z',
    });

    await db.placement_learning_progress.bulkAdd([
      {
        id: 'aptitude-profit-loss',
        topic_id: 'aptitude-profit-loss',
        status: 'completed',
        completion_percentage: 100,
        last_studied_at: '2026-12-08T10:00:00Z',
      },
      {
        id: 'aptitude-time-work',
        topic_id: 'aptitude-time-work',
        status: 'in_progress',
        completion_percentage: 40,
        last_studied_at: '2026-12-08T11:00:00Z',
      },
    ]);

    await db.placement_test_results.add({
      id: 'res-1',
      user_id: 'guest',
      category: 'aptitude',
      subcategory: 'Quantitative Aptitude',
      score: 4,
      total_questions: 5,
      correct_answers: 4,
      created_at: '2026-12-08T12:00:00Z',
    });

    await db.placement_bookmarks.add({
      id: 'bm-1',
      topic_id: 'technical-arrays-strings',
      section_type: 'topic',
      note: 'Arrays & Strings',
      created_at: '2026-12-08T13:00:00Z',
    });

    renderPlacement();

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /Continue: Time & Work/i })).toBeInTheDocument();
    });

    expect(screen.getByRole('link', { name: /Target role: Backend Engineer/i })).toHaveAttribute(
      'href',
      '/roadmap'
    );
    expect(screen.getByText(/Quantitative Aptitude/i, { selector: '.activity-test-name' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Arrays & Strings/i })).toHaveAttribute(
      'href',
      '/placement/technical/learn/arrays-strings'
    );

    const timeWorkLinks = screen.getAllByRole('link', { name: /Time & Work/i });
    expect(timeWorkLinks.length).toBeGreaterThanOrEqual(2);
    timeWorkLinks.forEach((link) => {
      expect(link).toHaveAttribute('href', '/placement/aptitude/learn/time-work');
    });
  });
});
