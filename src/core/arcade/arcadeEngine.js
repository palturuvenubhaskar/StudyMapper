import { v4 as uuidv4 } from 'uuid';
import { db } from '../../data/db';
import { awardXP } from '../gamification/xpEngine';
import { updateStreak } from '../gamification/streakTracker';
import { updateQuestProgress } from '../gamification/dailyQuests';

export const ARCADE_MODES = [
  {
    id: 'match',
    title: 'Term ↔ Definition Match',
    tagline: 'Pair every term with its definition cleanly to build a speed combo.',
    badge: 'Timed Match',
  },
  {
    id: 'blitz',
    title: 'Speed Blitz',
    tagline: '60 seconds of rapid-fire MCQ & True/False with escalating streak multipliers.',
    badge: '60s Blitz',
  },
  {
    id: 'survival',
    title: 'Survival / Boss Rush',
    tagline: '3 lives, rising challenge tiers every 5 streak. Survive to clear the deck.',
    badge: '3 Lives',
  },
];

export const shuffleArray = (items = []) => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

/**
 * Loads playable study items from Flashcard Decks and Question Banks filtered by scope.
 */
export const loadArcadeSources = async () => {
  const [subjects, decks, banks] = await Promise.all([
    db.subjects.toArray(),
    db.flashcard_decks.toArray(),
    db.question_banks.toArray(),
  ]);
  return { subjects, decks, banks };
};

export const loadArcadePool = async ({ scopeType = 'all', scopeId = 'all' } = {}) => {
  let cards = [];
  let questions = [];

  if (scopeType === 'deck' && scopeId) {
    cards = await db.flashcards.where('deck_id').equals(scopeId).toArray();
  } else if (scopeType === 'bank' && scopeId) {
    questions = await db.questions.where('bank_id').equals(scopeId).toArray();
  } else if (scopeType === 'subject' && scopeId) {
    const units = await db.units.where('subject_id').equals(scopeId).toArray();
    const unitIds = units.map((u) => u.id);
    const topics = unitIds.length ? await db.topics.where('unit_id').anyOf(unitIds).toArray() : [];
    const topicIds = topics.map((t) => t.id);
    const decks = topicIds.length
      ? await db.flashcard_decks.where('topic_id').anyOf(topicIds).toArray()
      : [];
    const deckIds = decks.map((d) => d.id);
    if (deckIds.length) {
      cards = await db.flashcards.where('deck_id').anyOf(deckIds).toArray();
    }
    const banks = await db.question_banks.where('subject_id').equals(scopeId).toArray();
    const bankIds = banks.map((b) => b.id);
    if (bankIds.length) {
      questions = await db.questions.where('bank_id').anyOf(bankIds).toArray();
    }
  } else {
    [cards, questions] = await Promise.all([db.flashcards.toArray(), db.questions.toArray()]);
  }

  const normalizedPairs = [];
  for (const card of cards) {
    const term = String(card.front || '').trim();
    const definition = String(card.back || '').split(/\n\nWhy:/i)[0].trim();
    if (term && definition) {
      normalizedPairs.push({ id: `fc-${card.id}`, term, definition, source: 'flashcard' });
    }
  }
  for (const q of questions) {
    const term = String(q.text || q.question || '').trim();
    const definition = String(q.answer || '').trim();
    if (term && definition) {
      normalizedPairs.push({ id: `qb-${q.id}`, term, definition, source: 'question' });
    }
  }

  return normalizedPairs;
};

/**
 * Converts study pairs into Speed Blitz / Survival MCQ & True/False challenges.
 */
export const buildArcadeQuestions = (pairItems = [], difficultyMode = 'standard') => {
  if (pairItems.length === 0) return [];
  const shuffled = shuffleArray(pairItems);

  return shuffled.map((item, idx) => {
    const shouldMakeTrueFalse =
      (difficultyMode === 'speed' || idx % 3 === 1) && shuffled.length >= 2;

    if (shouldMakeTrueFalse) {
      const showCorrectStatement = idx % 2 === 0;
      const decoy = shuffled[(idx + 1) % shuffled.length];
      const shownDef = showCorrectStatement ? item.definition : decoy.definition;
      return {
        id: `${item.id}-tf-${idx}`,
        kind: 'true_false',
        prompt: `True or False: "${item.term}" → ${shownDef}`,
        options: ['True', 'False'],
        correctAnswer: showCorrectStatement ? 'True' : 'False',
        tier: idx >= 5 ? 2 : 1,
      };
    }

    const distractors = shuffleArray(
      pairItems.filter((other) => other.id !== item.id && other.definition !== item.definition)
    )
      .slice(0, 3)
      .map((d) => d.definition);

    const options = shuffleArray([item.definition, ...distractors]);
    return {
      id: `${item.id}-mcq-${idx}`,
      kind: 'mcq',
      prompt: item.term,
      options: options.length > 0 ? options : [item.definition],
      correctAnswer: item.definition,
      tier: idx >= 8 ? 3 : idx >= 4 ? 2 : 1,
    };
  });
};

export const getComboMultiplier = (combo = 0) => {
  if (combo >= 8) return 4;
  if (combo >= 5) return 3;
  if (combo >= 2) return 2;
  return 1;
};

/**
 * Fetches personal best scores grouped by arcade mode plus recent leaderboard rows.
 */
export const getArcadeHighScores = async () => {
  const rows = await db.arcade_scores.orderBy('created_at').reverse().toArray();
  const bestByMode = { match: 0, blitz: 0, survival: 0 };
  for (const row of rows) {
    if (bestByMode[row.mode] !== undefined && row.score > bestByMode[row.mode]) {
      bestByMode[row.mode] = row.score;
    }
  }
  return { bestByMode, recent: rows.slice(0, 10) };
};

/**
 * Persists game score to IndexedDB and awards XP, streak & quest progress.
 */
export const completeArcadeRun = async ({
  userId = 'guest',
  mode,
  scopeId = 'all',
  scopeTitle = 'All Study Library',
  score = 0,
  accuracy = 100,
  maxCombo = 0,
  itemsCompleted = 0,
}) => {
  const { bestByMode } = await getArcadeHighScores();
  const previousBest = bestByMode[mode] || 0;
  const isNewBest = score > previousBest;

  const record = {
    id: uuidv4(),
    mode,
    scope_id: scopeId,
    scope_title: scopeTitle,
    score: Math.max(0, Math.round(score)),
    accuracy: Math.max(0, Math.min(100, Math.round(accuracy))),
    max_combo: maxCombo,
    created_at: new Date().toISOString(),
  };

  await db.arcade_scores.add(record);

  const xpEarned = Math.max(15, Math.min(120, Math.round(record.score / 25) + 15));
  await awardXP(userId, xpEarned, 'arcade_game', mode).catch(() => {});
  await updateStreak(userId).catch(() => {});
  if (itemsCompleted > 0) {
    await updateQuestProgress(userId, 'review_flashcard', itemsCompleted).catch(() => {});
  }

  return {
    record,
    isNewBest,
    previousBest,
    xpEarned,
  };
};
