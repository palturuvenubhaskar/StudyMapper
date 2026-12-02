import { describe, it, expect, vi, beforeEach } from 'vitest';
import { formatMirageTextLines } from './mirageService';

const { recognizeMock } = vi.hoisted(() => ({
  recognizeMock: vi.fn(),
}));

vi.mock('tesseract.js', () => ({
  default: {
    recognize: recognizeMock,
  },
}));

describe('mirageService - formatMirageTextLines', () => {
  it('deduplicates overlapping boxes by score and sorts in natural reading order', () => {
    const items = [
      { string: 'Topic 2: Trees', bbox: [100, 300, 420, 340], score: 0.9 },
      { string: 'Unit I:', bbox: [100, 120, 220, 160], score: 0.95 },
      { string: 'Data Structures', bbox: [240, 124, 520, 164], score: 0.92 },
      // Overlapping lower-confidence duplicate of "Data Structures"
      { string: 'Data Struct', bbox: [245, 126, 510, 162], score: 0.41 },
      { string: 'Topic 1: Arrays', bbox: [100, 210, 400, 250], score: 0.91 },
      { string: '   ', bbox: [0, 0, 10, 10], score: 0.5 },
    ];

    expect(formatMirageTextLines(items)).toBe(
      'Unit I: Data Structures\nTopic 1: Arrays\nTopic 2: Trees',
    );
  });

  it('returns empty string for empty or invalid input', () => {
    expect(formatMirageTextLines([])).toBe('');
    expect(formatMirageTextLines(null)).toBe('');
  });
});

describe('ocrService - Tesseract primary + Mirage fallback', () => {
  beforeEach(() => {
    vi.resetModules();
    recognizeMock.mockReset();
  });

  it('uses Tesseract first for dense document OCR when available', async () => {
    const mirageMock = vi.fn().mockResolvedValue('Mirage fallback');
    vi.doMock('./mirageService', () => ({
      isMirageSupported: () => true,
      extractTextWithMirage: mirageMock,
      formatMirageTextLines,
    }));
    recognizeMock.mockResolvedValue({ data: { text: 'Unit 1: Operating Systems' } });

    const { extractTextFromImage } = await import('./ocrService');
    const text = await extractTextFromImage(new Blob(['img'], { type: 'image/png' }));

    expect(text).toBe('Unit 1: Operating Systems');
    expect(recognizeMock).toHaveBeenCalledTimes(1);
    expect(mirageMock).not.toHaveBeenCalled();
  });

  it('falls back to Mirage when Tesseract fails or returns empty text', async () => {
    const mirageMock = vi.fn().mockResolvedValue('Mirage OCR fallback text');
    vi.doMock('./mirageService', () => ({
      isMirageSupported: () => true,
      extractTextWithMirage: mirageMock,
      formatMirageTextLines,
    }));
    recognizeMock.mockResolvedValue({ data: { text: '   ' } });

    const { extractTextFromImage } = await import('./ocrService');
    const text = await extractTextFromImage(new Blob(['img'], { type: 'image/png' }));

    expect(text).toBe('Mirage OCR fallback text');
    expect(mirageMock).toHaveBeenCalledTimes(1);
  });

  it('uses Mirage directly when preferMirage is set', async () => {
    const mirageMock = vi.fn().mockResolvedValue('Mirage direct OCR');
    vi.doMock('./mirageService', () => ({
      isMirageSupported: () => true,
      extractTextWithMirage: mirageMock,
      formatMirageTextLines,
    }));

    const { extractTextFromImage } = await import('./ocrService');
    const text = await extractTextFromImage(
      new Blob(['img'], { type: 'image/png' }),
      undefined,
      { preferMirage: true },
    );

    expect(text).toBe('Mirage direct OCR');
    expect(recognizeMock).not.toHaveBeenCalled();
  });
});
