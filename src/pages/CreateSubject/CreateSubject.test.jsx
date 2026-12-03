import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import CreateSubject from './CreateSubject';
import { ToastProvider } from '../../components/ToastProvider/ToastProvider';
import { db } from '../../data/db';
import * as ingestService from '../../core/api/ingestService';
import * as aiService from '../../core/api/aiService';
import * as fileParserService from '../../core/ocr/fileParserService';

describe('CreateSubject Multi-Source Import Tabs', () => {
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

  it('switches import tabs and shows error when YouTube transcript ingestion fails', async () => {
    vi.spyOn(ingestService, 'ingestExternalUrl').mockRejectedValueOnce(
      new Error('This YouTube video does not have captions or transcripts available.'),
    );

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/create?tab=youtube']}>
          <Routes>
            <Route path="/create" element={<CreateSubject />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    const ytInput = screen.getByLabelText(/YouTube Video URL/i);
    fireEvent.change(ytInput, { target: { value: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } });
    fireEvent.click(screen.getByRole('button', { name: /Import Transcript/i }));

    await waitFor(() => {
      expect(screen.getByText(/does not have captions/i)).toBeInTheDocument();
    });
  });

  it('ingests Web URL text, parses syllabus, and saves persisted subject_source', async () => {
    vi.spyOn(ingestService, 'ingestExternalUrl').mockResolvedValueOnce({
      kind: 'web',
      title: 'Distributed Systems Notes',
      sourceUrl: 'https://example.com/ds',
      fullText: 'Consensus and Raft algorithm basics.',
      pages: [{ page: 1, text: 'Consensus and Raft algorithm basics.' }],
    });

    vi.spyOn(aiService, 'extractSyllabusFromText').mockImplementation(async (_text, onChunk) => {
      const parsed = {
        subject: 'Distributed Systems',
        units: [{ title: 'Consensus', topics: [{ title: 'Raft Algorithm' }] }],
      };
      onChunk?.(parsed);
      return parsed;
    });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/create']}>
          <Routes>
            <Route path="/create" element={<CreateSubject />} />
            <Route path="/dashboard" element={<div>Dashboard Mock</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole('tab', { name: /Web URL/i }));
    fireEvent.change(screen.getByLabelText(/Website or Documentation URL/i), {
      target: { value: 'https://example.com/ds' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Import Article/i }));

    await waitFor(() => {
      expect(screen.getByDisplayValue('Distributed Systems')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Save Subject/i }));

    await waitFor(async () => {
      const subjects = await db.subjects.toArray();
      const sources = await db.subject_sources.toArray();
      expect(subjects).toHaveLength(1);
      expect(sources).toHaveLength(1);
      expect(sources[0].file_name).toContain('Distributed Systems Notes');
    });
  });

  it('extracts topics from an uploaded PDF and displays exact AI failure reasons in the UI', async () => {
    vi.spyOn(fileParserService, 'extractSourceFromFile').mockResolvedValueOnce({
      fullText: 'Unit 1: Process Scheduling, Deadlocks',
      pages: [{ page: 1, text: 'Unit 1: Process Scheduling, Deadlocks' }],
    });
    vi.spyOn(aiService, 'extractSyllabusFromText').mockRejectedValueOnce(
      Object.assign(
        new Error('All AI models failed to stream: Rate limited (429): Free models are rate-limited.'),
        { status: 429 },
      ),
    );

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/create']}>
          <Routes>
            <Route path="/create" element={<CreateSubject />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    const fileInput = document.getElementById('file-upload');
    const pdfFile = new File(['%PDF-1.4 sample'], 'syllabus.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Rate limited \(429\): Free models are rate-limited/i);
    });
  });

  it('shows a clear message when an uploaded PDF contains no readable text', async () => {
    vi.spyOn(fileParserService, 'extractSourceFromFile').mockResolvedValueOnce({
      fullText: '\n\n',
      pages: [{ page: 1, text: '' }],
    });
    const aiSpy = vi.spyOn(aiService, 'extractSyllabusFromText');

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/create']}>
          <Routes>
            <Route path="/create" element={<CreateSubject />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    const fileInput = document.getElementById('file-upload');
    const pdfFile = new File(['%PDF-1.4 scan'], 'scan.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/No readable text could be found/i);
    });
    expect(aiSpy).not.toHaveBeenCalled();
  });
});
