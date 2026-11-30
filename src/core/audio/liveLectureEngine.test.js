import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { db } from '../../data/db';
import {
  formatElapsed,
  buildRollingTranscriptBuffer,
  askAboutLiveLecture,
  convertLectureToNotesAndFlashcards,
} from './liveLectureEngine';

describe('Live Lecture Engine', () => {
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

  it('formats elapsed time and answers mid-lecture questions offline from rolling buffer', async () => {
    expect(formatElapsed(65)).toBe('01:05');
    expect(formatElapsed(3661)).toBe('1:01:01');

    const segments = [
      { id: '1', seconds: 10, timeLabel: '00:10', text: 'Paging splits memory into fixed frames.' },
      { id: '2', seconds: 25, timeLabel: '00:25', text: 'The TLB caches recent virtual to physical mappings.' },
    ];

    const buffer = buildRollingTranscriptBuffer(segments);
    expect(buffer).toContain('[00:25] The TLB caches');

    const reply = await askAboutLiveLecture({
      question: 'What does the TLB cache?',
      segments,
      lectureTitle: 'Virtual Memory',
      useAi: false,
    });
    expect(reply).toContain('TLB caches recent virtual to physical mappings');
  });

  it('converts a recorded transcript and flagged moments into structured Topic Notes and Flashcards', async () => {
    const subId = 'sub-os';
    await db.subjects.add({ id: subId, title: 'Operating Systems' });

    const segments = [
      { id: '1', seconds: 12, timeLabel: '00:12', text: 'Circular wait occurs when processes form a resource cycle.' },
      { id: '2', seconds: 45, timeLabel: '00:45', text: 'Numbering resources strictly breaks circular wait.' },
    ];
    const bookmarks = [
      { id: 'b1', seconds: 45, timeLabel: '00:45', note: 'Strict resource ordering breaks circular wait' },
    ];

    const result = await convertLectureToNotesAndFlashcards({
      lectureId: 'lec-1',
      subjectId: subId,
      title: 'Deadlock Prevention',
      segments,
      bookmarks,
      durationSeconds: 90,
      useAi: false,
    });

    expect(result.topicId).toBeDefined();
    expect(result.cardCount).toBe(1);

    const savedContent = await db.topic_contents.where({ topic_id: result.topicId }).first();
    expect(savedContent).toBeDefined();
    const parsedNotes = JSON.parse(savedContent.generated_json);
    expect(parsedNotes.exam_tips).toContain('Strict resource ordering');

    const cards = await db.flashcards.where({ deck_id: result.deckId }).toArray();
    expect(cards).toHaveLength(1);

    const savedLecture = await db.live_lectures.get('lec-1');
    expect(savedLecture).toBeDefined();
    expect(savedLecture.topic_id).toBe(result.topicId);
  });
});
