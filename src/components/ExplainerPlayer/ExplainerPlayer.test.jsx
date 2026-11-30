import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThemeProvider } from '../../context/ThemeProvider';
import ExplainerPlayer from './ExplainerPlayer';

vi.mock('../MarkdownRenderer/MermaidRenderer', () => ({
  default: ({ chart }) => <pre data-testid="mock-mermaid">{chart}</pre>,
}));

const SAMPLE_SLIDES = [
  {
    id: 's1',
    title: 'Slide One: Intuition',
    keyPoints: ['Core idea', 'Primary goal'],
    mermaidOrSvgVisual: 'flowchart LR\n  A["Start"] --> B["End"]',
    visualKind: 'mermaid',
    narration: 'First narration line.',
    durationHint: 5,
  },
  {
    id: 's2',
    title: 'Slide Two: Formula',
    keyPoints: ['Equation check'],
    mermaidOrSvgVisual: 'Complexity is $O(n \\log n)$.',
    visualKind: 'markdown',
    narration: 'Second narration line.',
    durationHint: 5,
  },
];

describe('ExplainerPlayer component', () => {
  let utterances = [];

  beforeEach(() => {
    utterances = [];
    globalThis.SpeechSynthesisUtterance = class MockUtterance {
      constructor(text) {
        this.text = text;
        this.rate = 1;
        this.onend = null;
        this.onerror = null;
      }
    };
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      writable: true,
      value: {
        speak: vi.fn((utt) => utterances.push(utt)),
        cancel: vi.fn(),
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('navigates slides, scrubs timeline, toggles captions, and plays TTS narration', () => {
    render(
      <ThemeProvider>
        <ExplainerPlayer slides={SAMPLE_SLIDES} topicTitle="Merge Sort" />
      </ThemeProvider>
    );

    expect(screen.getByTestId('explainer-player')).toBeInTheDocument();
    expect(screen.getByText('Slide One: Intuition')).toBeInTheDocument();
    expect(screen.getByTestId('mock-mermaid')).toHaveTextContent('flowchart LR');
    expect(screen.getByTestId('explainer-captions')).toHaveTextContent('First narration line.');

    // Play narration -> speaks Slide 1
    fireEvent.click(screen.getByRole('button', { name: 'Play narration' }));
    expect(utterances).toHaveLength(1);
    expect(utterances[0].text).toBe('First narration line.');

    // Timeline scrubber jumps to Slide 2 while playing -> speaks Slide 2
    fireEvent.change(screen.getByLabelText('Timeline scrubber'), { target: { value: '1' } });
    expect(screen.getByText('Slide Two: Formula')).toBeInTheDocument();
    expect(utterances).toHaveLength(2);
    expect(utterances[1].text).toBe('Second narration line.');

    // Toggle captions off
    fireEvent.click(screen.getByRole('button', { name: 'Captions' }));
    expect(screen.queryByTestId('explainer-captions')).not.toBeInTheDocument();
  });
});
