import { describe, it, expect, vi, afterEach } from 'vitest';
import handler, {
  isSafePublicHttpUrl,
  extractYouTubeVideoId,
  parseYouTubeCaptions,
  extractReadableArticleFromHtml,
} from '../../../api/ingest.js';
import { ingestExternalUrl } from './ingestService';

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) {
      this.headers[k] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    end(str) {
      this.body = str ? JSON.parse(str) : null;
    },
  };
}

describe('Ingestion Proxy (/api/ingest) & Helpers', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('validates public HTTP(S) URLs and extracts YouTube video IDs', () => {
    expect(isSafePublicHttpUrl('https://example.com/notes').ok).toBe(true);
    expect(isSafePublicHttpUrl('http://localhost:5173/admin').ok).toBe(false);
    expect(isSafePublicHttpUrl('http://127.0.0.1/test').ok).toBe(false);
    expect(isSafePublicHttpUrl('http://192.168.1.5/test').ok).toBe(false);
    expect(isSafePublicHttpUrl('file:///etc/passwd').ok).toBe(false);

    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=30')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/shorts/abc123XYZ_-')).toBe('abc123XYZ_-');
    expect(extractYouTubeVideoId('https://example.com/article')).toBeNull();
  });

  it('parses YouTube JSON3 / XML captions and readable HTML articles cleanly', () => {
    const json3Segs = parseYouTubeCaptions({
      events: [{ tStartMs: 65000, segs: [{ utf8: 'Deadlock ' }, { utf8: 'basics' }] }],
    });
    expect(json3Segs).toEqual([{ startSec: 65, text: 'Deadlock basics' }]);

    const xmlSegs = parseYouTubeCaptions('<transcript><text start="12.5" dur="2">Hello &amp; world</text></transcript>');
    expect(xmlSegs).toEqual([{ startSec: 12, text: 'Hello & world' }]);

    const article = extractReadableArticleFromHtml(
      '<html><head><title>Ignored</title><meta property="og:title" content="B-Tree Indexing"/></head><body><nav>Home Login</nav><article><p>Balanced search trees optimize disk reads.</p><script>alert(1)</script></article></body></html>',
    );
    expect(article.title).toBe('B-Tree Indexing');
    expect(article.fullText).toContain('Balanced search trees optimize disk reads.');
    expect(article.fullText).not.toContain('Home Login');
    expect(article.fullText).not.toContain('alert(1)');
  });

  it('returns clear 422 errors when YouTube video has no captions or web URL is unreachable', async () => {
    // 1. YouTube video without captionTracks
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      text: async () =>
        '<html><script>var ytInitialPlayerResponse = {"playabilityStatus":{"status":"OK"},"videoDetails":{"title":"Silent Video"}};</script></html>',
    });

    const ytRes = createMockRes();
    await handler(
      { method: 'POST', body: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } },
      ytRes,
    );
    expect(ytRes.statusCode).toBe(422);
    expect(ytRes.body.error).toMatch(/captions/i);

    // 2. Unreachable web URL
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 404,
      headers: { get: () => 'text/html' },
    });

    const webRes = createMockRes();
    await handler(
      { method: 'POST', body: { url: 'https://example.com/missing-page' } },
      webRes,
    );
    expect(webRes.statusCode).toBe(422);
    expect(webRes.body.error).toMatch(/HTTP 404/i);
  });

  it('surfaces backend ingestion errors cleanly from ingestExternalUrl', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 422,
      headers: { get: () => 'application/json' },
      json: async () => ({ error: 'This YouTube video does not have captions or transcripts available.' }),
    });

    await expect(
      ingestExternalUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    ).rejects.toThrow(/captions/i);
  });
});
