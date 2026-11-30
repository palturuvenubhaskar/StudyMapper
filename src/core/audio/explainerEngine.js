import {
  callOpenRouter,
  extractJson,
  generateExplainerStoryboardPrompt,
} from '../api/aiService';

const cleanMermaidString = (raw = '') =>
  String(raw || '')
    .replace(/^```(?:mermaid)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

export const isMermaidVisual = (visual = '') =>
  /^(flowchart|graph|sequenceDiagram|mindmap|classDiagram|stateDiagram|erDiagram)\b/i.test(
    cleanMermaidString(visual)
  );

/**
 * Normalizes raw JSON or text into an array of validated visual explainer slides.
 */
export const parseExplainerStoryboard = (rawText, fallbackTitle = 'Concept Overview') => {
  let parsed = null;
  if (typeof rawText === 'object' && rawText !== null) {
    parsed = rawText;
  } else {
    const trimmed = String(rawText || '').trim();
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        parsed = extractJson(trimmed);
      }
    } else {
      parsed = extractJson(trimmed);
    }
  }
  if (parsed && !Array.isArray(parsed) && Array.isArray(parsed.slides)) {
    parsed = parsed.slides;
  }
  if (!Array.isArray(parsed) || parsed.length === 0) return [];

  return parsed.slice(0, 8).map((item, idx) => {
    const title = String(item?.title || `${fallbackTitle} · Step ${idx + 1}`).trim();
    const keyPoints = Array.isArray(item?.keyPoints)
      ? item.keyPoints.map((k) => String(k).trim()).filter(Boolean).slice(0, 4)
      : [];
    const visual = cleanMermaidString(item?.mermaidOrSvgVisual || '');
    const narration =
      String(item?.narration || keyPoints.join('. ') || title).trim();
    const durationHint = Math.max(4, Math.min(30, Number(item?.durationHint) || 8));

    return {
      id: `slide-${idx + 1}`,
      title,
      keyPoints,
      mermaidOrSvgVisual: visual,
      visualKind: isMermaidVisual(visual) ? 'mermaid' : 'markdown',
      narration,
      durationHint,
    };
  });
};

const safeNodeLabel = (text = '', fallback = 'Step') =>
  String(text || fallback)
    .replace(/["()[\]{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 34) || fallback;

/**
 * Generates a 5-slide visual storyboard offline from structured notes or plain snippets.
 */
export const buildOfflineExplainerSlides = (topicTitle = 'Topic', sourceData = {}) => {
  const safeTitle = safeNodeLabel(topicTitle, 'Topic');
  const dataObj =
    typeof sourceData === 'string'
      ? (() => {
          try {
            return JSON.parse(sourceData);
          } catch {
            return { simple_explanation: sourceData };
          }
        })()
      : sourceData || {};

  const summary =
    dataObj.simple_explanation ||
    'Break this concept into intuition, core mechanism, trade-offs, and exam recall.';
  const mechanism =
    dataObj.how_it_works ||
    'Identify inputs, internal transformation steps, and verifiable outputs.';
  const analogy =
    dataObj.real_life_analogy ||
    `Map ${topicTitle} to a concrete real-world bottleneck or workflow.`;
  const tips =
    dataObj.exam_tips ||
    `Focus on core invariants, boundary cases, and common pitfalls in ${topicTitle}.`;

  return [
    {
      id: 'slide-1',
      title: `1. Core Intuition: ${topicTitle}`,
      keyPoints: [String(summary).slice(0, 140), 'Anchor the core problem before memorizing syntax'],
      mermaidOrSvgVisual: `flowchart LR\n  A["Problem"] --> B["${safeTitle}"]\n  B --> C["Key Outcome"]`,
      visualKind: 'mermaid',
      narration: `Welcome to this visual walkthrough of ${topicTitle}. ${String(summary).slice(0, 220)}`,
      durationHint: 8,
    },
    {
      id: 'slide-2',
      title: '2. Step-by-Step Mechanism',
      keyPoints: [String(mechanism).slice(0, 140), 'Trace data and state across each transition'],
      mermaidOrSvgVisual: `flowchart TD\n  S1["1. Input State"] --> S2["2. Core Rule"]\n  S2 --> S3["3. Updated State"]`,
      visualKind: 'mermaid',
      narration: `Next, let's trace how ${topicTitle} works step by step. ${String(mechanism).slice(0, 220)}`,
      durationHint: 9,
    },
    {
      id: 'slide-3',
      title: '3. Everyday Mental Model',
      keyPoints: [String(analogy).slice(0, 140), 'Connect abstract rules to concrete behavior'],
      mermaidOrSvgVisual: `flowchart LR\n  M1["Mental Model"] --> M2["${safeTitle}"]\n  M2 --> M3["Faster Recall"]`,
      visualKind: 'mermaid',
      narration: `Here is a mental model to lock in the concept: ${String(analogy).slice(0, 220)}`,
      durationHint: 7,
    },
    {
      id: 'slide-4',
      title: '4. Edge Cases & Trade-Offs',
      keyPoints: [
        'Verify boundary inputs and resource constraints',
        'Check worst-case complexity or failure handling',
      ],
      mermaidOrSvgVisual: `flowchart TD\n  Check["Edge Condition?"] -->|Normal| Fast["Standard Path"]\n  Check -->|Limit Hit| Guard["Safe Fallback"]`,
      visualKind: 'mermaid',
      narration: `In practice and exams, pay close attention to boundary conditions where the standard path switches to a fallback.`,
      durationHint: 8,
    },
    {
      id: 'slide-5',
      title: '5. Exam & Recall Checklist',
      keyPoints: [String(tips).slice(0, 140), 'Summarize key steps aloud from memory'],
      mermaidOrSvgVisual: `flowchart LR\n  R1["Define Core"] --> R2["Trace Example"]\n  R2 --> R3["Check Edge Cases"]`,
      visualKind: 'mermaid',
      narration: `To wrap up ${topicTitle}, remember these exam takeaways: ${String(tips).slice(0, 220)}`,
      durationHint: 8,
    },
  ];
};

export const generateExplainerDeck = async ({
  topicTitle = 'Visual Explainer',
  contentString = '',
  parsedData = null,
  useAi = true,
}) => {
  const contextCopy =
    contentString || (parsedData ? JSON.stringify(parsedData) : topicTitle);

  if (useAi && contextCopy) {
    try {
      const prompt = generateExplainerStoryboardPrompt(topicTitle, contextCopy);
      const raw = await callOpenRouter(prompt);
      const slides = parseExplainerStoryboard(raw, topicTitle);
      if (slides.length >= 3) {
        return { slides, source: 'ai' };
      }
    } catch {
      // Offline / unconfigured API -> fallback to offline visual deck
    }
  }

  return {
    slides: buildOfflineExplainerSlides(topicTitle, parsedData || contentString),
    source: 'offline',
  };
};
