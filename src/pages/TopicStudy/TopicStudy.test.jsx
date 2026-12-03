import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import TopicStudy from './TopicStudy';
import { ToastProvider } from '../../components/ToastProvider/ToastProvider';
import { db } from '../../data/db';
import * as aiService from '../../core/api/aiService';
import * as coachBridge from '../../components/AIAssistant/coachBridge';

const SAMPLE_NOTES = {
  topic_header: { topic_name: 'Virtual Memory', subject: 'Operating Systems' },
  introduction: 'Virtual memory maps virtual addresses to physical frames using page tables.',
  core_concepts: 'Paging divides physical memory into fixed-size frames and logical memory into pages.',
  key_points: ['Reduces external fragmentation', 'Enables processes larger than RAM'],
};

describe('TopicStudy Depth/Level, Turn Into, and Selection Popover', () => {
  beforeEach(async () => {
    localStorage.clear();
    await db.transaction('rw', db.tables, async () => {
      for (const table of db.tables) {
        await table.clear();
      }
    });
    await db.subjects.add({ id: 'sub-os', title: 'Operating Systems', created_at: '2026-01-01T00:00:00Z' });
    await db.units.add({ id: 'u-1', subject_id: 'sub-os', title: 'Memory', order_index: 0 });
    await db.topics.add({ id: 't-vm', unit_id: 'u-1', title: 'Virtual Memory', order_index: 0, has_content: 0 });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await db.transaction('rw', db.tables, async () => {
      for (const table of db.tables) {
        await table.clear();
      }
    });
  });

  it('passes selected Depth & Level pills to getTopicNotesPrompt on generation', async () => {
    const promptSpy = vi.spyOn(aiService, 'getTopicNotesPrompt');
    const jsonPayload = JSON.stringify(SAMPLE_NOTES);
    vi.spyOn(aiService, 'callOpenRouterStream').mockImplementation(async (_msgs, onChunk) => {
      onChunk?.(jsonPayload);
      return jsonPayload;
    });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/topic/t-vm']}>
          <Routes>
            <Route path="/topic/:topicId" element={<TopicStudy />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Virtual Memory')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Comprehensive' }));
    fireEvent.click(screen.getByRole('button', { name: 'Exam / Pro' }));
    fireEvent.click(screen.getByRole('button', { name: /Generate notes/i }));

    await waitFor(() => {
      expect(promptSpy).toHaveBeenCalledWith('Virtual Memory', 'Operating Systems', {
        depth: 'comprehensive',
        level: 'pro',
      });
      expect(screen.getByText(/maps virtual addresses to physical frames/i)).toBeInTheDocument();
    });
  });

  it('renders Turn Into dropdown with section scope and generates flashcards into Dexie', async () => {
    await db.topic_contents.add({
      id: 'tc-1',
      topic_id: 't-vm',
      is_latest: 1,
      generated_json: JSON.stringify(SAMPLE_NOTES),
    });

    const flashcardsJson = JSON.stringify([
      { front: 'What is a page frame?', back: 'A fixed-size block of physical memory.', tag: 'Memory' },
    ]);
    const aiSpy = vi.spyOn(aiService, 'callOpenRouter').mockResolvedValue(flashcardsJson);

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/topic/t-vm']}>
          <Routes>
            <Route path="/topic/:topicId" element={<TopicStudy />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Turn Into/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Turn Into/i }));
    const scopeSelect = screen.getByLabelText(/Source scope/i);
    fireEvent.change(scopeSelect, { target: { value: 'introduction' } });

    fireEvent.click(screen.getByRole('menuitem', { name: /Flashcards/i }));

    await waitFor(async () => {
      expect(aiSpy).toHaveBeenCalledTimes(1);
      const savedCards = await db.flashcards.toArray();
      expect(savedCards).toHaveLength(1);
      expect(savedCards[0].front).toBe('What is a page frame?');
    });
  });

  it('shows Contextual Selection Popover on text selection and triggers AI Coach & ELI5 + Escape cleanup', async () => {
    await db.topic_contents.add({
      id: 'tc-1',
      topic_id: 't-vm',
      is_latest: 1,
      generated_json: JSON.stringify(SAMPLE_NOTES),
    });

    const coachSpy = vi.spyOn(coachBridge, 'openAICoach').mockImplementation(() => {});

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/topic/t-vm']}>
          <Routes>
            <Route path="/topic/:topicId" element={<TopicStudy />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    const introParagraph = await screen.findByText(/maps virtual addresses to physical frames/i);

    const fakeRange = {
      getBoundingClientRect: () => ({ top: 180, bottom: 200, left: 100, right: 320, width: 220, height: 20 }),
    };
    const removeAllRanges = vi.fn();
    vi.spyOn(window, 'getSelection').mockReturnValue({
      isCollapsed: false,
      rangeCount: 1,
      anchorNode: introParagraph,
      focusNode: introParagraph,
      toString: () => 'Virtual memory maps virtual addresses to physical frames',
      getRangeAt: () => fakeRange,
      removeAllRanges,
    });

    fireEvent.mouseUp(introParagraph);

    await waitFor(() => {
      expect(screen.getByRole('toolbar', { name: /Actions for selected text/i })).toBeInTheDocument();
    });

    // Click Explain Simpler (ELI5)
    fireEvent.click(screen.getByRole('button', { name: /Explain Simpler \(ELI5\)/i }));
    expect(coachSpy).toHaveBeenCalledWith(expect.stringContaining('ELI5'));
    expect(removeAllRanges).toHaveBeenCalled();
    expect(screen.queryByRole('toolbar', { name: /Actions for selected text/i })).not.toBeInTheDocument();

    // Open again and verify Escape dismisses cleanly
    fireEvent.mouseUp(introParagraph);
    await waitFor(() => {
      expect(screen.getByRole('toolbar', { name: /Actions for selected text/i })).toBeInTheDocument();
    });
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('toolbar', { name: /Actions for selected text/i })).not.toBeInTheDocument();
    });
  });

  it('parses and saves topic notes wrapped in ```json fences with embedded mermaid diagrams', async () => {
    const fencedNotes = [
      '```json',
      JSON.stringify({
        topic_header: { topic_name: 'Virtual Memory', subject: 'Operating Systems' },
        introduction: 'Virtual memory decouples logical addresses from physical RAM.',
        diagram: '```mermaid\nflowchart TD\n  A["CPU"] --> B["MMU"]\n```',
        summary: ['Enables isolation and larger address spaces'],
      }),
      '```',
    ].join('\n');

    vi.spyOn(aiService, 'callOpenRouterStream').mockImplementation(async (_msgs, onChunk) => {
      onChunk?.(fencedNotes);
      return fencedNotes;
    });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/topic/t-vm']}>
          <Routes>
            <Route path="/topic/:topicId" element={<TopicStudy />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Virtual Memory')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Generate notes/i }));

    await waitFor(() => {
      expect(screen.getByText(/Turn these notes into practice/i)).toBeInTheDocument();
    }, { timeout: 5000 });

    expect(screen.getByText(/decouples logical addresses from physical RAM/i)).toBeInTheDocument();
    const stored = await db.topic_contents.where('topic_id').equals('t-vm').first();
    expect(stored).toBeTruthy();
    const parsed = JSON.parse(stored.generated_json);
    expect(parsed.diagram).toContain('```mermaid');
  });
});
