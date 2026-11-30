import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { db } from '../../data/db';
import {
  EXAM_PRESETS,
  QUESTION_TYPES,
  gradeQuizSession,
  convertMissedQuestionsToFlashcards,
} from './quizEngine';
import { recordQuizPerformance } from '../analytics/weaknessDetector';
import { generateQuickQuizPrompt } from '../api/aiService';

describe('Unified Quiz Engine (QuizFetch)', () => {
  beforeEach(async () => {
    await db.transaction('rw', db.tables, async () => {
      for (const table of db.tables) {
        await table.clear();
      }
    });
  });

  afterEach(async () => {
    await db.transaction('rw', db.tables, async () => {
      for (const table of db.tables) {
        await table.clear();
      }
    });
  });

  it('exposes all 5 question types and exam style presets, and builds customized AI prompts', () => {
    expect(QUESTION_TYPES.map((t) => t.id)).toEqual([
      'mcq',
      'true_false',
      'fill_blank',
      'short_answer',
      'free_response',
    ]);
    expect(EXAM_PRESETS.map((p) => p.id)).toEqual(['semester', 'gate', 'interview', 'rapid']);

    const msgs = generateQuickQuizPrompt('Virtual Memory', 'TLB and page tables', {
      count: 4,
      types: ['mcq', 'fill_blank', 'true_false'],
      presetLabel: 'GATE / Technical CS',
      difficulty: 'hard',
    });
    expect(msgs[0].content).toContain('exactly 4 questions');
    expect(msgs[0].content).toContain('GATE / Technical CS');
    expect(msgs[0].content).toContain('mcq, fill_blank, true_false');
  });

  it('grades all 5 question types deterministically with tailored why-right/why-wrong explanations', async () => {
    const questions = [
      {
        id: 'q1',
        type: 'mcq',
        question: 'Which structure speeds up virtual-to-physical translation?',
        options: ['TLB', 'ALU', 'ROM', 'DMA'],
        answer: 'TLB',
        explanation: 'The Translation Lookaside Buffer caches recent page table entries.',
        marks: 1,
      },
      {
        id: 'q2',
        type: 'true_false',
        question: 'Paging suffers from external fragmentation.',
        options: ['True', 'False'],
        answer: 'False',
        explanation: 'Paging eliminates external fragmentation and only has internal fragmentation.',
        marks: 1,
      },
      {
        id: 'q3',
        type: 'fill_blank',
        question: 'Accessing a page not currently in RAM triggers a ______.',
        answer: 'page fault',
        acceptableAnswers: ['page-fault'],
        explanation: 'The OS handles a page fault by loading the page from disk.',
        marks: 2,
      },
      {
        id: 'q4',
        type: 'short_answer',
        question: 'Explain thrashing.',
        answer: 'Excessive paging where the CPU spends more time swapping pages than executing.',
        keywords: ['paging', 'swapping', 'executing'],
        marks: 2,
      },
      {
        id: 'q5',
        type: 'free_response',
        question: 'Compare FIFO and LRU page replacement algorithms.',
        answer: 'LRU evicts least recently used pages avoiding Belady anomaly while FIFO can suffer Belady anomaly.',
        keywords: ['belady', 'anomaly', 'recently', 'fifo'],
        marks: 4,
      },
    ];

    const answers = {
      0: 'TLB', // exact right
      1: 'True', // wrong
      2: 'Page Fault.', // right after normalization
      3: 'Excessive paging and swapping slows execution', // covers keywords
      4: 'FIFO is a queue.', // misses core keywords
    };

    const summary = await gradeQuizSession(questions, answers, {
      presetId: 'gate',
      useAi: false,
    });

    expect(summary.totalMarks).toBe(10);
    expect(summary.earnedMarks).toBe(5);
    expect(summary.accuracyPct).toBe(50);
    expect(summary.correctCount).toBe(3);
    expect(summary.missedItems).toHaveLength(2);
    expect(summary.results[0].whyFeedback).toContain('TLB');
    expect(summary.results[1].whyFeedback).toContain('False');
    expect(summary.results[4].whyFeedback).toContain('missing key concepts');
  });

  it('logs quiz mistakes into weaknessDetector and converts missed questions into deduplicated flashcards', async () => {
    await recordQuizPerformance('guest', 'topic-os-1', 35, 120);
    const weakness = await db.study_weaknesses.where('topic_id').equals('topic-os-1').first();
    expect(weakness).toBeDefined();
    expect(weakness.weakness_score).toBeGreaterThanOrEqual(30);

    const missed = [
      {
        question: 'What is Belady anomaly?',
        expectedAnswer: 'More frames can cause more page faults in FIFO.',
        whyFeedback: 'FIFO does not satisfy the stack property.',
      },
    ];

    const first = await convertMissedQuestionsToFlashcards({
      topicId: 'topic-os-1',
      topicTitle: 'Page Replacement',
      missedItems: missed,
    });
    expect(first.createdCount).toBe(1);

    const second = await convertMissedQuestionsToFlashcards({
      topicId: 'topic-os-1',
      topicTitle: 'Page Replacement',
      missedItems: missed,
    });
    expect(second.createdCount).toBe(0);

    const cards = await db.flashcards.where({ deck_id: first.deckId }).toArray();
    expect(cards).toHaveLength(1);
    expect(cards[0].front).toBe('What is Belady anomaly?');
    expect(cards[0].back).toContain('Why: FIFO does not satisfy the stack property.');
  });
});
