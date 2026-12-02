import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import AIChatPanel from './AIChatPanel';
import { ToastProvider } from '../ToastProvider/ToastProvider';
import { db } from '../../data/db';
import * as aiService from '../../core/api/aiService';

beforeAll(() => {
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = vi.fn();
  }
});

function Harness({ initialMessages = [] }) {
  const [sessionId, setSessionId] = useState('new');
  const [messages, setMessages] = useState(initialMessages);
  return (
    <AIChatPanel
      sessionId={sessionId}
      setSessionId={setSessionId}
      messages={messages}
      setMessages={setMessages}
    />
  );
}

describe('AIChatPanel Tutor Me, Teaching Plugins & Message Chips', () => {
  beforeEach(async () => {
    localStorage.clear();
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

  it('persists Tutor Mode and Teaching Plugin selection and forwards them to callAIAssistantStream', async () => {
    const streamSpy = vi
      .spyOn(aiService, 'callAIAssistantStream')
      .mockResolvedValue('Think first: what condition breaks circular wait?');

    const renderPanel = () =>
      render(
        <ToastProvider>
          <MemoryRouter initialEntries={['/dashboard']}>
            <Harness />
          </MemoryRouter>
        </ToastProvider>,
      );

    const first = renderPanel();

    fireEvent.click(screen.getByRole('button', { name: /Tutor Me/i }));
    fireEvent.change(screen.getByRole('combobox', { name: /Teaching plugin/i }), {
      target: { value: 'mnemonic' },
    });

    // Unmount and remount to confirm persistence across sessions
    first.unmount();
    renderPanel();

    expect(screen.getByRole('button', { name: /Tutor Me/i })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('combobox', { name: /Teaching plugin/i })).toHaveValue('mnemonic');

    fireEvent.change(screen.getByPlaceholderText(/Message AI Assistant/i), {
      target: { value: 'Explain deadlock prevention' },
    });
    fireEvent.keyDown(screen.getByPlaceholderText(/Message AI Assistant/i), { key: 'Enter' });

    await waitFor(() => {
      expect(streamSpy).toHaveBeenCalledWith(
        expect.any(Array),
        expect.any(String),
        expect.any(Function),
        expect.objectContaining({
          tutorMode: 'socratic',
          pluginName: 'Mnemonic Maker',
          pluginInstruction: expect.stringContaining('mnemonic'),
        }),
      );
      expect(screen.getByText(/what condition breaks circular wait/i)).toBeInTheDocument();
    });
  });

  it('creates and deletes custom teaching plugins persisted in IndexedDB', async () => {
    const renderPanel = () =>
      render(
        <ToastProvider>
          <MemoryRouter initialEntries={['/dashboard']}>
            <Harness />
          </MemoryRouter>
        </ToastProvider>,
      );

    const first = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: /Manage custom teaching plugins/i }));

    fireEvent.change(screen.getByPlaceholderText(/New plugin name/i), {
      target: { value: 'Viva Examiner' },
    });
    fireEvent.change(screen.getByPlaceholderText(/System instruction/i), {
      target: { value: 'Ask crisp oral exam questions one at a time.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Custom Plugin/i }));

    await waitFor(async () => {
      const plugins = await db.ai_plugins.toArray();
      expect(plugins).toHaveLength(1);
      expect(plugins[0].name).toBe('Viva Examiner');
    });

    first.unmount();
    renderPanel();

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Viva Examiner' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Manage custom teaching plugins/i }));
    fireEvent.click(screen.getByRole('button', { name: /Delete plugin Viva Examiner/i }));

    await waitFor(async () => {
      expect(await db.ai_plugins.count()).toBe(0);
    });
  });

  it('handles Save as Note, Make Flashcard, and Quiz Me Next chips on assistant messages', async () => {
    await db.subjects.add({ id: 'sub-1', title: 'DBMS', created_at: '2026-01-01T00:00:00Z' });
    await db.units.add({ id: 'u-1', subject_id: 'sub-1', title: 'Indexing', order_index: 0 });
    await db.topics.add({ id: 't-bplus', unit_id: 'u-1', title: 'B+ Trees', order_index: 0 });

    vi.spyOn(aiService, 'callOpenRouter').mockResolvedValue(
      JSON.stringify([{ front: 'Where are records pointed to in a B+ Tree?', back: 'In leaf nodes.' }]),
    );
    const streamSpy = vi
      .spyOn(aiService, 'callAIAssistantStream')
      .mockResolvedValue('Q: Why do range queries prefer B+ trees?');

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/topic/t-bplus']}>
          <Routes>
            <Route
              path="/topic/:topicId"
              element={
                <Harness
                  initialMessages={[
                    { id: 'm-1', role: 'assistant', content: 'B+ trees keep all record pointers at leaf level.' },
                  ]}
                />
              }
            />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    // Save as Note
    fireEvent.click(screen.getByRole('button', { name: /Save as Note/i }));
    await waitFor(async () => {
      const notes = await db.notes.where('topic_id').equals('t-bplus').toArray();
      expect(notes).toHaveLength(1);
      expect(notes[0].content).toContain('leaf level');
    });

    // Make Flashcard
    fireEvent.click(screen.getByRole('button', { name: /Make Flashcard/i }));
    await waitFor(async () => {
      const cards = await db.flashcards.toArray();
      expect(cards).toHaveLength(1);
      expect(cards[0].front).toContain('B+ Tree');
    });

    // Quiz Me Next
    fireEvent.click(screen.getByRole('button', { name: /Quiz Me Next/i }));
    await waitFor(() => {
      expect(streamSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/Why do range queries prefer B\+ trees/i)).toBeInTheDocument();
    });
  });

  it('switches RAG scope and handles inline clickable [Source: Page N] citations', async () => {
    const jumpListener = vi.fn();
    window.addEventListener('studymapper:jump-source', jumpListener);

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/topic/t-vm']}>
          <Routes>
            <Route
              path="/topic/:topicId"
              element={
                <Harness
                  initialMessages={[
                    {
                      id: 'm-cite',
                      role: 'assistant',
                      content: 'The TLB speeds up address translation [Source: Page 4].',
                    },
                  ]}
                />
              }
            />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    const scopeSelect = screen.getByRole('combobox', { name: /Grounding scope/i });
    fireEvent.change(scopeSelect, { target: { value: 'all' } });
    expect(localStorage.getItem('studymapper_rag_scope')).toBe('all');

    const citeBtn = screen.getByRole('button', { name: /Source: Page 4/i });
    fireEvent.click(citeBtn);

    expect(jumpListener).toHaveBeenCalledTimes(1);
    expect(jumpListener.mock.calls[0][0].detail).toEqual({ page: 4, sourceName: '' });

    window.removeEventListener('studymapper:jump-source', jumpListener);
  });

  it('does not auto-scroll on empty chat state so the Sparky avatar stays unclipped', () => {
    const scrollSpy = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});
    scrollSpy.mockClear();

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/coding']}>
          <Harness initialMessages={[]} />
        </MemoryRouter>
      </ToastProvider>,
    );

    expect(scrollSpy).not.toHaveBeenCalled();
  });
});
