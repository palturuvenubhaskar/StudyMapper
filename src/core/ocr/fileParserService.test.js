import { describe, it, expect, vi, beforeEach } from 'vitest';
import { extractPptxSlidesFromBuffer, extractSourceFromFile } from './fileParserService';

const mockGetDocument = vi.fn();
const mockExtractTextFromImage = vi.fn();

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: (...args) => mockGetDocument(...args),
}));

vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({
  default: '/mock-pdf-worker.mjs',
}));

vi.mock('./ocrService', () => ({
  extractTextFromImage: (...args) => mockExtractTextFromImage(...args),
}));

/**
 * Build a minimal valid uncompressed (STORE) ZIP buffer from `{ name, data }[]`
 * so we can test PPTX `ppt/slides/slide*.xml` extraction deterministically offline.
 */
function buildMockZipBuffer(entries) {
  const encoder = new TextEncoder();
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes = encoder.encode(entry.data);

    const lh = new Uint8Array(30 + nameBytes.length + dataBytes.length);
    const lhv = new DataView(lh.buffer);
    lhv.setUint32(0, 0x04034b50, true); // local file header sig
    lhv.setUint16(4, 20, true);
    lhv.setUint16(8, 0, true); // method = 0 (stored)
    lhv.setUint32(18, dataBytes.length, true);
    lhv.setUint32(22, dataBytes.length, true);
    lhv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);
    lh.set(dataBytes, 30 + nameBytes.length);
    localParts.push(lh);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cdv = new DataView(cd.buffer);
    cdv.setUint32(0, 0x02014b50, true); // central dir sig
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint16(10, 0, true); // method = 0
    cdv.setUint32(20, dataBytes.length, true);
    cdv.setUint32(24, dataBytes.length, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    cdParts.push(cd);

    offset += lh.length;
  }

  const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const totalLen = offset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of localParts) {
    out.set(part, pos);
    pos += part.length;
  }
  for (const part of cdParts) {
    out.set(part, pos);
    pos += part.length;
  }
  out.set(eocd, pos);
  return out.buffer;
}

describe('PPTX slide extraction in fileParserService', () => {
  it('extracts and sorts PPTX slides numerically while preserving XML entities & paragraphs', async () => {
    const zipBuffer = buildMockZipBuffer([
      {
        name: 'ppt/slides/slide10.xml',
        data: '<p:sld><a:p><a:r><a:t>Summary &amp; Takeaways</a:t></a:r></a:p></p:sld>',
      },
      {
        name: 'ppt/slides/slide2.xml',
        data: '<p:sld><a:p><a:r><a:t>CPU Scheduling</a:t></a:r></a:p><a:p><a:r><a:t>Round Robin quantum</a:t></a:r></a:p></p:sld>',
      },
      {
        name: 'ppt/slides/slide1.xml',
        data: '<p:sld><a:p><a:r><a:t>Operating Systems Intro</a:t></a:r></a:p></p:sld>',
      },
    ]);

    const pages = await extractPptxSlidesFromBuffer(zipBuffer);
    expect(pages).toEqual([
      { page: 1, text: 'Operating Systems Intro' },
      { page: 2, text: 'CPU Scheduling\nRound Robin quantum' },
      { page: 10, text: 'Summary & Takeaways' },
    ]);

    const mockFile = {
      name: 'lecture.pptx',
      type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      arrayBuffer: async () => zipBuffer,
    };
    const extracted = await extractSourceFromFile(mockFile);
    expect(extracted.pages).toHaveLength(3);
    expect(extracted.fullText).toContain('--- Slide 2 ---');
    expect(extracted.fullText).toContain('Round Robin quantum');
  });
});

describe('PDF extraction & scanned PDF OCR fallback in fileParserService', () => {
  beforeEach(() => {
    mockGetDocument.mockReset();
    mockExtractTextFromImage.mockReset();
  });

  it('extracts multi-page text from selectable PDFs in reading order', async () => {
    mockGetDocument.mockReturnValue({
      promise: Promise.resolve({
        numPages: 2,
        getPage: async (pageNum) => ({
          getTextContent: async () => ({
            items:
              pageNum === 1
                ? [
                    { str: 'Unit 1:', transform: [1, 0, 0, 12, 10, 700], width: 40, height: 12 },
                    { str: 'Operating Systems', transform: [1, 0, 0, 12, 55, 700], width: 100, height: 12 },
                  ]
                : [
                    { str: 'Q1. Explain Paging (10M)', transform: [1, 0, 0, 12, 10, 680], width: 120, height: 12 },
                  ],
          }),
        }),
        destroy: async () => {},
      }),
    });

    const pdfFile = {
      name: 'syllabus.pdf',
      type: 'application/pdf',
      arrayBuffer: async () => new ArrayBuffer(16),
    };

    const result = await extractSourceFromFile(pdfFile);
    expect(result.pages).toHaveLength(2);
    expect(result.pages[0].text).toContain('Unit 1: Operating Systems');
    expect(result.pages[1].text).toContain('Q1. Explain Paging (10M)');
    expect(result.fullText).toContain('Unit 1: Operating Systems');
    expect(mockExtractTextFromImage).not.toHaveBeenCalled();
  });

  it('falls back to OCR when a PDF has no embedded text layer (scanned PDF)', async () => {
    const originalCreateElement = document.createElement.bind(document);
    const createElementSpy = vi.spyOn(document, 'createElement').mockImplementation((tag) => {
      if (tag === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => ({}),
          toBlob: (cb) => cb(new Blob(['png-bytes'], { type: 'image/png' })),
        };
      }
      return originalCreateElement(tag);
    });

    mockGetDocument.mockReturnValue({
      promise: Promise.resolve({
        numPages: 1,
        getPage: async () => ({
          getTextContent: async () => ({ items: [] }),
          getViewport: () => ({ width: 400, height: 600 }),
          render: () => ({ promise: Promise.resolve() }),
        }),
        destroy: async () => {},
      }),
    });
    mockExtractTextFromImage.mockResolvedValueOnce('Unit 1: Scanned Syllabus Topic A, Topic B');

    try {
      const pdfFile = {
        name: 'scanned.pdf',
        type: 'application/pdf',
        arrayBuffer: async () => new ArrayBuffer(16),
      };

      const progressLabels = [];
      const result = await extractSourceFromFile(pdfFile, {
        onProgress: (_pct, label) => progressLabels.push(label),
      });

      expect(mockExtractTextFromImage).toHaveBeenCalledTimes(1);
      expect(result.fullText).toContain('Scanned Syllabus Topic A');
      expect(result.pages[0].text).toContain('Scanned Syllabus Topic A');
      expect(progressLabels.some((l) => /Scanned PDF detected/i.test(l))).toBe(true);
    } finally {
      createElementSpy.mockRestore();
    }
  });

  it('throws a clear message for password-protected PDFs', async () => {
    const pwErr = Object.assign(new Error('No password given'), { name: 'PasswordException' });
    mockGetDocument.mockReturnValue({
      promise: Promise.reject(pwErr),
    });

    const pdfFile = {
      name: 'locked.pdf',
      type: 'application/pdf',
      arrayBuffer: async () => new ArrayBuffer(8),
    };

    await expect(extractSourceFromFile(pdfFile)).rejects.toThrow(/password-protected/i);
  });
});
