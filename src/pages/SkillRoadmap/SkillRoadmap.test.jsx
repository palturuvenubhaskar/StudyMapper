import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import SkillRoadmap from './SkillRoadmap';
import { ToastProvider } from '../../components/ToastProvider/ToastProvider';

vi.mock('../../data/repository', () => ({
  getStudentProfile: vi.fn().mockResolvedValue(null),
  saveStudentProfile: vi.fn().mockResolvedValue('profile-1'),
  getRoadmapForProfile: vi.fn().mockResolvedValue(null),
  createRoadmap: vi.fn().mockResolvedValue('rm-1'),
  getSkillsForRoadmap: vi.fn().mockResolvedValue([]),
  updateRoadmapSkill: vi.fn().mockResolvedValue(1),
  deleteRoadmapSkill: vi.fn().mockResolvedValue(1),
  addRoadmapSkill: vi.fn().mockResolvedValue({ id: 'sk-new', name: 'Testing', status: 'pending' }),
  deleteRoadmap: vi.fn().mockResolvedValue(1),
}));

const renderRoadmap = (initialPath = '/roadmap') =>
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/roadmap" element={<SkillRoadmap />} />
          <Route path="/roadmap/:roadmapId" element={<SkillRoadmap />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );

describe('SkillRoadmap redesigned views', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders browser overview, filters by search and bookmark, and navigates into detail', async () => {
    renderRoadmap('/roadmap');

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Skill Roadmaps');
    expect(screen.getByText('Recommended starting points')).toBeInTheDocument();

    const searchInput = screen.getByLabelText('Search roadmaps');
    fireEvent.change(searchInput, { target: { value: 'AI Agents' } });

    expect(screen.getByText('Results for “AI Agents”')).toBeInTheDocument();
    const saveBtn = screen.getByRole('button', { name: 'Save AI Agents' });
    fireEvent.click(saveBtn);
    expect(screen.getByRole('button', { name: 'Remove AI Agents from saved roadmaps' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    fireEvent.click(screen.getByRole('button', { name: /^Saved\s*1$/i }));
    expect(screen.getByText('Saved roadmaps')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /AI Agents/i })[0]);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'AI Agents' })).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Start roadmap/i })).toBeInTheDocument();
  });

  it('tracks step progress and opens inspector checklist on linear roadmaps', async () => {
    renderRoadmap('/roadmap/ai-agents');

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'AI Agents' })).toBeInTheDocument();
    });

    const toggleBtn = screen.getByRole('button', {
      name: /Basic Backend Development: Not started\. Change status\./i,
    });
    fireEvent.click(toggleBtn);
    expect(screen.getByText('1 active')).toBeInTheDocument();

    fireEvent.click(toggleBtn);
    expect(screen.getByText('1 done')).toBeInTheDocument();

    // Open topic with subtopics in the inspector drawer
    fireEvent.click(screen.getByRole('button', { name: /^Transformer Models and LLMs$/i }));
    expect(screen.getByRole('complementary', { name: /Details for Transformer Models and LLMs/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ask AI Coach about this topic/i })).toBeInTheDocument();
  });

  it('opens Custom AI Roadmap setup and pre-fills goal from quick presets', async () => {
    renderRoadmap('/roadmap');

    fireEvent.click(screen.getByRole('button', { name: /Custom AI roadmap/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Custom AI Roadmap');
    });

    const presetBtn = screen.getByRole('button', { name: 'AI & Machine Learning Engineer' });
    fireEvent.click(presetBtn);

    const textarea = screen.getByLabelText('Target role or learning goal');
    expect(textarea).toHaveValue('AI & Machine Learning Engineer');
    expect(screen.getByRole('button', { name: /Generate my roadmap/i })).not.toBeDisabled();
  });
});
