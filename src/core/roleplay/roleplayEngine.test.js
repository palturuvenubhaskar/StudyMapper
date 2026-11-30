import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { db } from '../../data/db';
import {
  ROLEPLAY_PERSONAS,
  generateRoleplayReply,
  evaluateAndSaveRoleplayDebrief,
  getRoleplayHistory,
} from './roleplayEngine';

describe('Roleplay & Oral Viva Engine', () => {
  beforeEach(async () => {
    await db.roleplay_sessions.clear();
  });

  afterEach(async () => {
    await db.roleplay_sessions.clear();
  });

  it('defines all 4 required personas and generates character-consistent offline replies', async () => {
    expect(ROLEPLAY_PERSONAS.map((p) => p.id)).toEqual(['viva', 'feynman', 'case_study', 'debate']);

    const reply = await generateRoleplayReply({
      personaId: 'feynman',
      topicTitle: 'Consistent Hashing',
      userMessage: 'Keys map onto a ring using hash functions so scaling nodes moves minimal keys.',
      useAi: false,
    });
    expect(reply.length).toBeGreaterThan(15);
  });

  it('evaluates oral viva performance debrief and saves session to IndexedDB', async () => {
    const messages = [
      { role: 'assistant', speaker: 'Prof. Aris', text: 'Define deadlock conditions.' },
      {
        role: 'user',
        speaker: 'You',
        text: 'Deadlock requires mutual exclusion, hold and wait, no preemption, and circular wait.',
      },
    ];

    const { sessionRecord, debrief } = await evaluateAndSaveRoleplayDebrief({
      personaId: 'viva',
      topicId: 't-deadlock',
      topicTitle: 'Deadlocks',
      notesContext: 'Mutual exclusion hold preemption circular ordering semaphores',
      messages,
      useAi: false,
    });

    expect(sessionRecord.id).toBeDefined();
    expect(debrief.scorePct).toBeGreaterThan(0);
    expect(debrief.explainedWell.length).toBeGreaterThan(0);
    expect(debrief.gapsToReview.length).toBeGreaterThan(0);

    const history = await getRoleplayHistory();
    expect(history).toHaveLength(1);
    expect(history[0].topic_title).toBe('Deadlocks');
  });
});
