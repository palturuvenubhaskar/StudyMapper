import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { db } from '../../data/db';
import {
  parseEssayGradeResponse,
  evaluateAndSaveEssayDraft,
  getSavedEssayDrafts,
} from './essayGraderEngine';

describe('Essay Grader Engine', () => {
  beforeEach(async () => {
    await db.essay_drafts.clear();
  });

  afterEach(async () => {
    await db.essay_drafts.clear();
  });

  it('parses malformed or scaled JSON safely into 4 normalized criteria', () => {
    const raw = JSON.stringify({
      overallSummary: 'Good structure but needs concrete CAP examples.',
      criteria: [
        { id: 'clarity', score: 9, maxScore: 10, feedback: 'Clear.' },
        { id: 'structure', score: 3, maxScore: 5, feedback: 'Ok.' },
      ],
      inlineSuggestions: [{ quote: 'CAP states consistency', issue: 'Depth', suggestion: 'Add partition handling.' }],
      nextSteps: ['Add Dynamo example'],
    });

    const parsed = parseEssayGradeResponse(raw, 20);
    expect(parsed.criteria).toHaveLength(4);
    expect(parsed.maxScore).toBe(20);
    expect(parsed.criteria[0].score).toBe(4.5); // 9/10 scaled cleanly to 5-mark bucket
    expect(parsed.inlineSuggestions).toHaveLength(1);
    expect(parsed.nextSteps).toEqual(['Add Dynamo example']);

    expect(parseEssayGradeResponse('not json at all', 10)).toBeNull();
  });

  it('tracks revision numbers and score deltas in IndexedDB while preserving draft text', async () => {
    const rev1 = await evaluateAndSaveEssayDraft({
      promptId: 'prompt-cap',
      title: 'CAP Essay',
      prompt: 'Explain the CAP theorem and contrast CP vs AP distributed systems.',
      rubric: 'Mention consistency, availability, partition tolerance, and real examples.',
      maxMarks: 10,
      draftText: 'CAP theorem is about databases.',
      useAi: false,
    });
    expect(rev1.record.revision_number).toBe(1);
    expect(rev1.scoreDelta).toBeNull();

    const rev2 = await evaluateAndSaveEssayDraft({
      promptId: 'prompt-cap',
      title: 'CAP Essay',
      prompt: 'Explain the CAP theorem and contrast CP vs AP distributed systems.',
      rubric: 'Mention consistency, availability, partition tolerance, and real examples.',
      maxMarks: 10,
      draftText:
        'First, the CAP theorem proves distributed systems face a trade-off between consistency and availability during network partition tolerance.\n\nHowever, CP systems reject writes on partitions, whereas AP systems like Dynamo prioritize availability.',
      useAi: false,
    });

    expect(rev2.record.revision_number).toBe(2);
    expect(rev2.scoreDelta).toBeGreaterThan(0);

    const saved = await getSavedEssayDrafts();
    expect(saved).toHaveLength(2);
  });
});
