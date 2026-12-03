import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import CreateQuestionBank from './CreateQuestionBank';
import { ToastProvider } from '../../components/ToastProvider/ToastProvider';
import * as fileParserService from '../../core/ocr/fileParserService';
import * as aiService from '../../core/api/aiService';

describe('CreateQuestionBank PDF extraction & error reporting', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('extracts questions from an uploaded PDF and renders them for review', async () => {
    vi.spyOn(fileParserService, 'extractTextFromFile').mockResolvedValueOnce(
      '1. Explain virtual memory (10M)\n2. Define deadlock (2M)',
    );
    vi.spyOn(aiService, 'extractQuestionsFromText').mockImplementation(async (_text, onChunk) => {
      const qs = [
        { text: 'Explain virtual memory', marks: '10M' },
        { text: 'Define deadlock', marks: '2M' },
      ];
      onChunk?.(qs);
      return qs;
    });

    const { container } = render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/subject/sub-1/create-qb']}>
          <Routes>
            <Route path="/subject/:subjectId/create-qb" element={<CreateQuestionBank />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    const input = container.querySelector('input[type="file"]');
    const pdf = new File(['%PDF-1.4'], 'midterm.pdf', { type: 'application/pdf' });
    fireEvent.change(input, { target: { files: [pdf] } });
    fireEvent.click(screen.getByRole('button', { name: /Extract Questions/i }));

    await waitFor(() => {
      expect(screen.getByDisplayValue('Explain virtual memory')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Define deadlock')).toBeInTheDocument();
    });
  });

  it('displays the specific AI failure reason in the UI instead of a generic error', async () => {
    vi.spyOn(fileParserService, 'extractTextFromFile').mockResolvedValueOnce(
      '1. What is paging? (5M)',
    );
    vi.spyOn(aiService, 'extractQuestionsFromText').mockRejectedValueOnce(
      Object.assign(
        new Error('API error (401): {"error":{"message":"No auth credentials found","code":401}}'),
        { status: 401 },
      ),
    );

    const { container } = render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/subject/sub-1/create-qb']}>
          <Routes>
            <Route path="/subject/:subjectId/create-qb" element={<CreateQuestionBank />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    const input = container.querySelector('input[type="file"]');
    const pdf = new File(['%PDF-1.4'], 'exam.pdf', { type: 'application/pdf' });
    fireEvent.change(input, { target: { files: [pdf] } });
    fireEvent.click(screen.getByRole('button', { name: /Extract Questions/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Authentication failed \(401\): No auth credentials found/i);
    });
  });

  it('shows a clear PDF error when no readable text is found without calling AI', async () => {
    vi.spyOn(fileParserService, 'extractTextFromFile').mockResolvedValueOnce('\n\n');
    const aiSpy = vi.spyOn(aiService, 'extractQuestionsFromText');

    const { container } = render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/subject/sub-1/create-qb']}>
          <Routes>
            <Route path="/subject/:subjectId/create-qb" element={<CreateQuestionBank />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    const input = container.querySelector('input[type="file"]');
    const pdf = new File(['%PDF-1.4'], 'scanned.pdf', { type: 'application/pdf' });
    fireEvent.change(input, { target: { files: [pdf] } });
    fireEvent.click(screen.getByRole('button', { name: /Extract Questions/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/No readable text could be found/i);
    });
    expect(aiSpy).not.toHaveBeenCalled();
  });
});
