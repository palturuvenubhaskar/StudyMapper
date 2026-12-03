import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  callOpenRouter,
  callOpenRouterStream,
  extractJson,
  parsePartialJsonObject,
} from './aiService';

const makeSseStream = (events, delayMs = 0) => {
  const encoder = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      for (const evt of events) {
        if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
        controller.enqueue(encoder.encode(`data: ${typeof evt === 'string' ? evt : JSON.stringify(evt)}\n\n`));
      }
      controller.close();
    },
  });
};

// Mock fetch
const originalFetch = global.fetch;

describe('AI Service Fallback Tests', () => {
  beforeEach(() => {
    global.fetch = vi.fn();
    // clear environment variables or set dummy keys if needed
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('falls back to the next model if the first one fails', async () => {
    // Mock the first fetch to fail (500 Error)
    global.fetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: async () => 'Internal Server Error'
    });

    // Mock the second fetch to succeed
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'Success from second model' } }]
      })
    });

    const response = await callOpenRouter([{ role: 'user', content: 'test' }]);
    
    // It should succeed and return the text from the second model
    expect(response).toBe('Success from second model');
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('falls back to the next model if a model is unavailable (404)', async () => {
    // Mock the first fetch to fail with 404 (model deprecated / unavailable for free)
    global.fetch.mockResolvedValueOnce({
      ok: false,
      status: 404,
      text: async () => '{"error":{"message":"This model is unavailable for free.","code":404}}'
    });

    // Mock the second fetch to succeed
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'Success after 404 fallback' } }]
      })
    });

    const response = await callOpenRouter([{ role: 'user', content: 'test' }]);
    expect(response).toBe('Success after 404 fallback');
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('falls back when a model returns an empty response', async () => {
    // A 200 with no text is a silent failure — it must not be returned as success.
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '   ' } }] })
    });

    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'Success after empty response' } }]
      })
    });

    const response = await callOpenRouter([{ role: 'user', content: 'test' }]);
    expect(response).toBe('Success after empty response');
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('throws an error if all models fail', async () => {
    // Mock all fetches to fail
    global.fetch.mockImplementation(() => Promise.resolve({
      ok: false,
      status: 500,
      text: async () => 'Internal Server Error'
    }));

    // Expect the promise to reject since we mocked all models to fail
    await expect(callOpenRouter([{ role: 'user', content: 'test' }])).rejects.toThrow(/All AI models failed/);
  });
});

describe('AI Service Streaming & JSON Parsing Tests', () => {
  beforeEach(() => {
    global.fetch = vi.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('preserves inner mermaid fences when extracting JSON wrapped in outer markdown fences', () => {
    const raw = [
      'Here are your notes:',
      '```json',
      JSON.stringify({
        introduction: 'Virtual memory overview',
        diagram: '```mermaid\nflowchart TD\n  A["Page"] --> B["Frame"]\n```',
        summary: ['Key takeaway'],
      }),
      '```',
    ].join('\n');

    const parsed = extractJson(raw);
    expect(parsed).not.toBeNull();
    expect(parsed.introduction).toBe('Virtual memory overview');
    expect(parsed.diagram).toContain('```mermaid');
    expect(parsed.diagram).toContain('A["Page"] --> B["Frame"]');
    expect(parsed.summary).toEqual(['Key takeaway']);
  });

  it('parses partial JSON wrapped in ```json fences and mid-mermaid block without wiping content', () => {
    const partial = '```json\n{"introduction": "Virtual memory", "diagram": "```mermaid\\nflowchart TD';
    const parsed = parsePartialJsonObject(partial);
    expect(parsed).not.toBeNull();
    expect(parsed.introduction).toBe('Virtual memory');
  });

  it('keeps stream alive across reasoning chunks before content arrives', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      body: makeSseStream([
        { choices: [{ delta: { reasoning: 'Thinking step 1...' } }] },
        { choices: [{ delta: { reasoning: 'Thinking step 2...' } }] },
        { choices: [{ delta: { content: '{"introduction":' } }] },
        { choices: [{ delta: { content: '"Done"}' } }] },
        '[DONE]',
      ], 15),
    });

    const chunks = [];
    const result = await callOpenRouterStream(
      [{ role: 'user', content: 'Explain paging' }],
      (text) => chunks.push(text),
      { connectTimeoutMs: 100, idleTimeoutMs: 100, firstContentTimeoutMs: 200 },
    );

    expect(result).toBe('{"introduction":"Done"}');
    expect(chunks.at(-1)).toBe('{"introduction":"Done"}');
  });

  it('falls back immediately when an SSE stream emits an error event before content', async () => {
    global.fetch
      .mockResolvedValueOnce({
        ok: true,
        body: makeSseStream([{ error: { message: 'Provider overloaded', code: 503 } }]),
      })
      .mockResolvedValueOnce({
        ok: true,
        body: makeSseStream([
          { choices: [{ delta: { content: 'Recovered output' } }] },
          '[DONE]',
        ]),
      });

    const result = await callOpenRouterStream([{ role: 'user', content: 'test' }], () => {});
    expect(result).toBe('Recovered output');
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });
});
