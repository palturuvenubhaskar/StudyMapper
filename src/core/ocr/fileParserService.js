const decodeXmlEntities = (str) =>
  String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));

const inflateDeflateRaw = async (compressedBytes) => {
  if (typeof DecompressionStream !== 'undefined') {
    const stream = new Blob([compressedBytes])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'));
    const buffer = await new Response(stream).arrayBuffer();
    return new Uint8Array(buffer);
  }
  throw new Error('Deflate decompression is not supported in this browser environment.');
};

const extractSlideTextFromXml = (xml) => {
  const paragraphs = String(xml || '').match(/<a:p\b[\s\S]*?<\/a:p>/g) || [];
  if (paragraphs.length === 0) {
    const runs = [...String(xml || '').matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g)]
      .map((m) => decodeXmlEntities(m[1]))
      .filter(Boolean);
    return runs.join(' ').trim();
  }

  return paragraphs
    .map((p) => {
      const runs = [...p.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g)]
        .map((m) => decodeXmlEntities(m[1]))
        .join('');
      return runs.trim();
    })
    .filter(Boolean)
    .join('\n');
};

/**
 * Extract slide-indexed text from a `.pptx` zip ArrayBuffer (`ppt/slides/slide*.xml`).
 * Uses native ZIP Central Directory + DecompressionStream('deflate-raw') with no extra deps.
 */
export const extractPptxSlidesFromBuffer = async (arrayBuffer) => {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Locate End of Central Directory signature (0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid PPTX archive: missing ZIP directory.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');
  const slideEntries = [];

  for (let idx = 0; idx < totalEntries; idx++) {
    if (cdOffset + 46 > bytes.length || view.getUint32(cdOffset, true) !== 0x02014b50) break;

    const method = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const fileName = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    const match = /^ppt\/slides\/slide(\d+)\.xml$/i.exec(fileName);
    if (!match) continue;

    slideEntries.push({
      slideNumber: parseInt(match[1], 10),
      method,
      compressedSize,
      localHeaderOffset,
    });
  }

  slideEntries.sort((a, b) => a.slideNumber - b.slideNumber);
  if (slideEntries.length === 0) {
    throw new Error('No slides found inside this PPTX file.');
  }

  const pages = [];
  for (const entry of slideEntries) {
    const lh = entry.localHeaderOffset;
    if (lh + 30 > bytes.length || view.getUint32(lh, true) !== 0x04034b50) continue;
    const lhNameLen = view.getUint16(lh + 26, true);
    const lhExtraLen = view.getUint16(lh + 28, true);
    const dataStart = lh + 30 + lhNameLen + lhExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + entry.compressedSize);

    let xmlBytes;
    if (entry.method === 0) {
      xmlBytes = rawSlice;
    } else if (entry.method === 8) {
      xmlBytes = await inflateDeflateRaw(rawSlice);
    } else {
      throw new Error(`Unsupported PPTX compression method (${entry.method}).`);
    }

    const xml = decoder.decode(xmlBytes);
    const slideText = extractSlideTextFromXml(xml);
    pages.push({ page: entry.slideNumber, text: slideText });
  }

  return pages;
};

const renderPdfPageToBlob = async (page) => {
  if (typeof document === 'undefined') return null;
  const viewport = page.getViewport({ scale: 2.0 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  try {
    await page.render({ canvasContext: ctx, viewport }).promise;
    return await new Promise((resolve) => {
      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob((blob) => resolve(blob), 'image/png');
      } else {
        resolve(null);
      }
    });
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
};

const extractPdfSource = async (file, onProgress) => {
  const [pdfjsLib, { default: pdfWorker }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

  const arrayBuffer = await file.arrayBuffer();
  let pdf;
  try {
    pdf = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
  } catch (err) {
    if (err?.name === 'PasswordException' || /password/i.test(err?.message || '')) {
      throw new Error('This PDF is password-protected. Please unlock it before uploading.');
    }
    if (err?.name === 'InvalidPDFException' || /invalid pdf/i.test(err?.message || '')) {
      throw new Error('This PDF file appears to be corrupted or invalid.');
    }
    throw new Error(`Could not read PDF file: ${err?.message || 'Unknown PDF parsing error'}`);
  }

  try {
    const pages = [];
    let fullText = '';

    for (let i = 1; i <= pdf.numPages; i++) {
      onProgress?.(
        Math.round((i / Math.max(1, pdf.numPages)) * 100),
        `Reading PDF page ${i} of ${pdf.numPages}...`,
      );
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();

      if (textContent.items.length === 0) {
        pages.push({ page: i, text: '' });
        fullText += '\n\n';
        continue;
      }

      const items = textContent.items
        .filter((item) => item.str && item.str.length > 0)
        .map((item) => ({
          str: item.str,
          x: item.transform[4],
          y: item.transform[5],
          width: item.width || 0,
          height: item.height || Math.abs(item.transform[3]) || 12,
          hasEOL: item.hasEOL,
        }));

      if (items.length === 0) {
        pages.push({ page: i, text: '' });
        fullText += '\n\n';
        continue;
      }

      const lineThreshold =
        (items.reduce((s, it) => s + it.height, 0) / items.length) * 0.4;

      items.sort((a, b) => {
        const yDiff = b.y - a.y;
        if (Math.abs(yDiff) > lineThreshold) return yDiff;
        return a.x - b.x;
      });

      const lines = [];
      let currentLine = [items[0]];
      for (let j = 1; j < items.length; j++) {
        const refY = currentLine[0].y;
        const curY = items[j].y;
        if (Math.abs(curY - refY) <= lineThreshold) {
          currentLine.push(items[j]);
        } else {
          lines.push(currentLine);
          currentLine = [items[j]];
        }
      }
      lines.push(currentLine);

      const avgLineHeight = items.reduce((s, it) => s + it.height, 0) / items.length;
      let pageText = '';
      let prevLineY = null;

      for (const line of lines) {
        line.sort((a, b) => a.x - b.x);
        const lineY = line[0].y;

        if (prevLineY !== null) {
          const gap = prevLineY - lineY;
          pageText += gap > avgLineHeight * 1.8 ? '\n\n' : '\n';
        }

        let lineText = '';
        for (let k = 0; k < line.length; k++) {
          if (k > 0 && line[k - 1].width > 0) {
            const prevEnd = line[k - 1].x + line[k - 1].width;
            const gap = line[k].x - prevEnd;
            if (gap > avgLineHeight * 0.2 && !lineText.endsWith(' ')) {
              lineText += ' ';
            }
          }
          lineText += line[k].str;
        }

        pageText += lineText;
        prevLineY = lineY;
      }

      pages.push({ page: i, text: pageText });
      fullText += pageText + '\n\n';
    }

    // Scanned / image-based PDFs have no embedded text layer; render pages and run OCR.
    if (fullText.trim().length < 20 && pdf.numPages > 0 && typeof document !== 'undefined') {
      const { extractTextFromImage } = await import('./ocrService');
      const maxOcrPages = Math.min(pdf.numPages, 12);
      let ocrFullText = '';

      for (let i = 1; i <= maxOcrPages; i++) {
        onProgress?.(
          Math.round((i / maxOcrPages) * 100),
          `Scanned PDF detected — running OCR on page ${i} of ${maxOcrPages}...`,
        );
        try {
          const page = await pdf.getPage(i);
          const blob = await renderPdfPageToBlob(page);
          if (!blob) continue;
          const ocrText = (await extractTextFromImage(blob)) || '';
          if (ocrText.trim()) {
            pages[i - 1] = { page: i, text: ocrText };
            ocrFullText += ocrText + '\n\n';
          }
        } catch (ocrErr) {
          console.warn(`OCR fallback failed on PDF page ${i}:`, ocrErr);
        }
      }

      if (ocrFullText.trim().length > fullText.trim().length) {
        fullText = ocrFullText;
      }
    }

    return { fullText, pages };
  } finally {
    pdf?.destroy?.().catch?.(() => {});
  }
};

/**
 * Extract page-indexed text chunks ({ fullText, pages: [{ page, text }] })
 * from PDFs, PPTX slide decks, images, DOCX, or text files.
 */
export const extractSourceFromFile = async (file, { onProgress } = {}) => {
  const type = file.type || '';
  const name = (file.name || '').toLowerCase();

  if (type.startsWith('image/')) {
    const { extractTextFromImage } = await import('./ocrService');
    const text = await extractTextFromImage(file, onProgress);
    return {
      fullText: text,
      pages: [{ page: 1, text: text || '' }],
    };
  } else if (
    type === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
    name.endsWith('.pptx')
  ) {
    const arrayBuffer = await file.arrayBuffer();
    const pages = await extractPptxSlidesFromBuffer(arrayBuffer);
    const fullText = pages
      .map((p) => `--- Slide ${p.page} ---\n${p.text}`)
      .join('\n\n');
    return { fullText, pages };
  } else if (type === 'application/pdf' || name.endsWith('.pdf')) {
    return extractPdfSource(file, onProgress);
  } else if (
    type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    name.endsWith('.docx')
  ) {
    const { default: mammoth } = await import('mammoth');
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer });
    const raw = result.value || '';
    return {
      fullText: raw,
      pages: [{ page: 1, text: raw }],
    };
  } else if (type.startsWith('text/') || name.endsWith('.txt') || name.endsWith('.md')) {
    const raw = await file.text();
    return {
      fullText: raw,
      pages: [{ page: 1, text: raw }],
    };
  } else {
    throw new Error('Unsupported file type. Please upload an Image, PDF, PPTX, DOCX, or text file.');
  }
};

export const extractTextFromFile = async (file, options = {}) => {
  const { fullText } = await extractSourceFromFile(file, options);
  return fullText;
};

/**
 * Find the page number (1-indexed) inside extracted page chunks whose text
 * best matches a topic title or section heading.
 */
export const findBestMatchingPage = (pages = [], query = '') => {
  if (!Array.isArray(pages) || pages.length === 0) return 1;
  const normalizedQuery = String(query || '').toLowerCase().trim();
  if (!normalizedQuery) return 1;

  const stopWords = new Set(['the', 'and', 'for', 'with', 'from', 'into', 'how', 'what', 'why']);
  const tokens = normalizedQuery
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !stopWords.has(t));

  if (tokens.length === 0) return 1;

  let bestPage = pages[0]?.page || 1;
  let bestScore = -1;

  for (const p of pages) {
    const text = String(p.text || '').toLowerCase();
    if (!text) continue;
    let score = text.includes(normalizedQuery) ? 10 : 0;
    for (const tok of tokens) {
      if (text.includes(tok)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestPage = p.page || 1;
    }
  }

  return bestPage;
};
