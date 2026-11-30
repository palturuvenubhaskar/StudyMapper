import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { db } from '../../data/db';
import {
  loadArcadePool,
  buildArcadeQuestions,
  getComboMultiplier,
  completeArcadeRun,
  getArcadeHighScores,
} from './arcadeEngine';

describe('Arcade Engine', () => {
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

  it('loads flashcards & question banks by scope and builds blitz questions with combo multipliers', async () => {
    await db.subjects.add({ id: 'sub-1', title: 'Networks' });
    await db.units.add({ id: 'u-1', subject_id: 'sub-1', title: 'TCP' });
    await db.topics.add({ id: 't-1', unit_id: 'u-1', title: 'Handshake' });
    await db.flashcard_decks.add({ id: 'd-1', topic_id: 't-1', title: 'TCP Cards' });
    await db.flashcards.bulkAdd([
      { id: 'c1', deck_id: 'd-1', front: 'SYN', back: 'Synchronize sequence number' },
      { id: 'c2', deck_id: 'd-1', front: 'ACK', back: 'Acknowledge receipt' },
      { id: 'c3', deck_id: 'd-1', front: 'FIN', back: 'Terminate connection' },
    ]);

    const pool = await loadArcadePool({ scopeType: 'subject', scopeId: 'sub-1' });
    expect(pool).toHaveLength(3);

    const questions = buildArcadeQuestions(pool, 'standard');
    expect(questions).toHaveLength(3);
    expect(getComboMultiplier(0)).toBe(1);
    expect(getComboMultiplier(2)).toBe(2);
    expect(getComboMultiplier(5)).toBe(3);
    expect(getComboMultiplier(8)).toBe(4);
  });

  it('persists personal best scores and awards XP and streak updates cleanly', async () => {
    const first = await completeArcadeRun({
      userId: 'guest',
      mode: 'blitz',
      scopeId: 'all:all',
      scopeTitle: 'All Study Library',
      score: 400,
      accuracy: 80,
      maxCombo: 4,
      itemsCompleted: 4,
    });
    expect(first.isNewBest).toBe(true);
    expect(first.xpEarned).toBeGreaterThan(0);

    const profile = await db.gamification_profiles.where('user_id').equals('guest').first();
    expect(profile.total_xp).toBe(first.xpEarned);
    expect(profile.streak_days).toBe(1);

    const second = await completeArcadeRun({
      userId: 'guest',
      mode: 'blitz',
      score: 250,
      accuracy: 60,
      maxCombo: 2,
      itemsCompleted: 2,
    });
    expect(second.isNewBest).toBe(false);

    const scores = await getArcadeHighScores();
    expect(scores.bestByMode.blitz).toBe(400);
  });
});
