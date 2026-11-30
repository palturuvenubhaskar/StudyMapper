import { describe, it, expect } from 'vitest';
import {
  parseExplainerStoryboard,
  buildOfflineExplainerSlides,
  generateExplainerDeck,
  isMermaidVisual,
} from './explainerEngine';
import { generateExplainerStoryboardPrompt } from '../api/aiService';

describe('Explainer Storyboard Engine', () => {
  it('parses AI storyboard slides and detects Mermaid diagrams accurately', () => {
    const raw = JSON.stringify([
      {
        title: 'TCP Handshake Overview',
        keyPoints: ['Client sends SYN', 'Server replies SYN-ACK'],
        mermaidOrSvgVisual: '```mermaid\nflowchart LR\n  C["Client"] -->|SYN| S["Server"]\n```',
        narration: 'The client starts with a SYN packet.',
        durationHint: 7,
      },
      {
        title: 'Formula Breakdown',
        keyPoints: ['RTT measurement'],
        mermaidOrSvgVisual: 'Congestion window doubles every $RTT$.',
        narration: 'Each round-trip doubles cwnd.',
        durationHint: 6,
      },
    ]);

    const slides = parseExplainerStoryboard(raw, 'TCP');
    expect(slides).toHaveLength(2);
    expect(slides[0].visualKind).toBe('mermaid');
    expect(slides[0].mermaidOrSvgVisual).toContain('flowchart LR');
    expect(slides[1].visualKind).toBe('markdown');
    expect(isMermaidVisual('sequenceDiagram\n  A->>B: Ping')).toBe(true);
  });

  it('builds 5 visual slides offline from topic notes cleanly', async () => {
    const prompt = generateExplainerStoryboardPrompt('Consistent Hashing', 'Ring partitioning');
    expect(prompt[0].content).toContain('5 to 7 sequential visual slides');

    const offline = buildOfflineExplainerSlides('Consistent Hashing', {
      simple_explanation: 'Maps nodes and keys onto a circular hash space.',
      how_it_works: 'Walk clockwise on the ring to find the owner node.',
      real_life_analogy: 'Assigning guests to seats around a round table.',
      exam_tips: 'Use virtual nodes to balance uneven hash intervals.',
    });
    expect(offline).toHaveLength(5);
    expect(offline.every((s) => s.visualKind === 'mermaid' && s.narration.length > 10)).toBe(true);

    const deck = await generateExplainerDeck({
      topicTitle: 'Consistent Hashing',
      contentString: 'Maps nodes onto a ring.',
      useAi: false,
    });
    expect(deck.source).toBe('offline');
    expect(deck.slides).toHaveLength(5);
  });
});
