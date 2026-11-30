import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { db } from '../../data/db';
import { saveAudioRecap, getAudioRecapsForTopic } from '../../data/repository';
import { parseAudioRecapPayload, buildOfflineAudioRecap } from './audioRecapEngine';
import { generatePodcastScriptPrompt } from '../api/aiService';

describe('Audio Recap Engine', () => {
  beforeEach(async () => {
    await db.audio_recaps.clear();
  });

  afterEach(async () => {
    await db.audio_recaps.clear();
  });

  it('parses structured JSON, array, and legacy Markdown scripts into chaptered segments', () => {
    const jsonPayload = JSON.stringify({
      title: 'Binary Trees Recap',
      chapters: [
        { sectionKey: 'intro', title: 'Basics' },
        { sectionKey: 'traversals', title: 'Traversals' },
      ],
      segments: [
        { id: 's1', sectionKey: 'intro', speaker: 'Host', text: 'Let us explore binary trees.' },
        { id: 's2', sectionKey: 'traversals', speaker: 'Expert', text: 'Inorder traversal yields sorted BST keys.' },
      ],
    });

    const parsed = parseAudioRecapPayload(jsonPayload);
    expect(parsed.title).toBe('Binary Trees Recap');
    expect(parsed.chapters).toHaveLength(2);
    expect(parsed.segments).toHaveLength(2);
    expect(parsed.segments[1].speaker).toBe('Expert');

    const mdFallback = parseAudioRecapPayload('**Host**: Welcome!\n**Expert**: Great to be here.');
    expect(mdFallback.segments).toHaveLength(2);
    expect(mdFallback.segments[0].speaker).toBe('Host');
    expect(mdFallback.segments[1].speaker).toBe('Expert');
  });

  it('builds offline chaptered recaps and persists recaps to IndexedDB', async () => {
    const offline = buildOfflineAudioRecap(
      'Semaphore',
      {
        simple_explanation: 'A synchronization primitive controlling access.',
        real_life_analogy: 'Like keys to a shared locker.',
        how_it_works: 'Wait decrements and signal increments the counter.',
        exam_tips: 'Differentiate binary vs counting semaphores.',
      },
      'podcast'
    );

    expect(offline.chapters.length).toBeGreaterThanOrEqual(3);
    expect(offline.segments.length).toBeGreaterThanOrEqual(4);

    const saved = await saveAudioRecap('t-sem', 'podcast', offline.title, offline.chapters, offline.segments);
    expect(saved.id).toBeDefined();

    const loaded = await getAudioRecapsForTopic('t-sem');
    expect(loaded).toHaveLength(1);
    expect(loaded[0].segments).toHaveLength(offline.segments.length);

    const prompt = generatePodcastScriptPrompt('Semaphore', 'Wait and signal', 'lecture');
    expect(prompt[0].content).toContain('mini-lecture');
  });
});
