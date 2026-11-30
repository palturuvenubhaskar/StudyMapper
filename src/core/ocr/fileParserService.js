/**
 * Extract page-indexed text chunks ({ fullText, pages: [{ page, text }] })
 * from PDFs, images, or DOCX files so uploaded materials can be stored and
 * cited by page number.
 */
export const extractSourceFromFile = async (file) => {
  const type = file.type || '';
  const name = (file.name || '').toLowerCase();

  if (type.startsWith('image/')) {
    const { extractTextFromImage } = await import('./ocrService');
    const text = await extractTextFromImage(file);
    return {
      fullText: text,
      pages: [{ page: 1, text: text || '' }],
    };
  } else if (type === 'application/pdf' || name.endsWith('.pdf')) {
    const [pdfjsLib, { default: pdfWorker }] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]);
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument(arrayBuffer).promise;
    const pages = [];
    let fullText = '';

    for (let i = 1; i <= pdf.numPages; i++) {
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

    return { fullText, pages };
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
    throw new Error('Unsupported file type. Please upload an Image, PDF, DOCX, or text file.');
  }
};

export const extractTextFromFile = async (file) => {
  const { fullText } = await extractSourceFromFile(file);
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
