import { db } from '../../data/db';
import { v4 as uuidv4 } from 'uuid';
import {
  getFlashcardDeckForTopic,
  createFlashcardDeck,
  getFlashcardsForDeck,
  saveFlashcards,
} from '../../data/repository';
import { gradeQuizWithAI } from '../api/aiService';

export const QUESTION_TYPES = [
  { id: 'mcq', label: 'Multiple Choice', shortLabel: 'MCQ' },
  { id: 'true_false', label: 'True / False', shortLabel: 'T/F' },
  { id: 'fill_blank', label: 'Fill in the Blank', shortLabel: 'Fill Blank' },
  { id: 'short_answer', label: 'Short Answer', shortLabel: 'Short' },
  { id: 'free_response', label: 'Free Response', shortLabel: 'Free Response' },
];

export const EXAM_PRESETS = [
  {
    id: 'semester',
    label: 'University Semester Exam',
    description: 'Balanced core concepts, short definitions, and long-form derivations',
    defaultTypes: ['mcq', 'short_answer', 'free_response'],
    difficulty: 'medium',
    rubricNote: 'Reward accurate terminology, formulas, and structured step-by-step reasoning.',
  },
  {
    id: 'gate',
    label: 'GATE / Technical CS',
    description: 'Conceptual edge cases, numerical fill-blanks, and single-best MCQs',
    defaultTypes: ['mcq', 'fill_blank', 'true_false'],
    difficulty: 'hard',
    rubricNote: 'Strict accuracy on corner cases, complexity bounds, and exact numerical output.',
  },
  {
    id: 'interview',
    label: 'Coding Interview',
    description: 'System trade-offs, time/space complexity, and concise technical prompts',
    defaultTypes: ['mcq', 'short_answer', 'free_response'],
    difficulty: 'hard',
    rubricNote: 'Check complexity trade-offs, edge cases, and real-world bottlenecks.',
  },
  {
    id: 'rapid',
    label: 'Rapid Drill',
    description: 'High-speed active recall across MCQs, True/False, and Fill-in-the-Blank',
    defaultTypes: ['mcq', 'true_false', 'fill_blank'],
    difficulty: 'easy',
    rubricNote: 'Fast verification of foundational definitions and facts.',
  },
];

const STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'into', 'are', 'was', 'were', 'have',
  'has', 'had', 'not', 'but', 'can', 'will', 'all', 'any', 'one', 'two', 'when', 'where',
  'which', 'while', 'what', 'how', 'why', 'used', 'using', 'more', 'most', 'only', 'such',
]);

export const getExamPreset = (presetId) =>
  EXAM_PRESETS.find((preset) => preset.id === presetId) || EXAM_PRESETS[0];

export const inferQuestionType = (raw = {}) => {
  const validIds = new Set(QUESTION_TYPES.map((t) => t.id));
  if (raw.type && validIds.has(raw.type)) return raw.type;

  const opts = Array.isArray(raw.options) ? raw.options : [];
  if (opts.length === 2 && opts.every((o) => /^(true|false)$/i.test(String(o).trim()))) {
    return 'true_false';
  }
  if (opts.length > 0) return 'mcq';
  const promptText = raw.question || raw.text || '';
  if (/_{3,}/.test(promptText)) return 'fill_blank';
  if ((raw.marks || 0) >= 5) return 'free_response';
  return 'short_answer';
};

export const normalizeQuizQuestion = (raw = {}, index = 0) => {
  const type = inferQuestionType(raw);
  const questionText = (raw.question || raw.text || '').trim();
  const options =
    type === 'true_false'
      ? ['True', 'False']
      : Array.isArray(raw.options)
        ? raw.options.map((opt) => String(opt))
        : [];

  return {
    ...raw,
    id: raw.id ?? `q-${index}`,
    type,
    question: questionText,
    text: questionText,
    options,
    answer: raw.answer !== undefined && raw.answer !== null ? String(raw.answer).trim() : '',
    acceptableAnswers: Array.isArray(raw.acceptableAnswers)
      ? raw.acceptableAnswers.map((a) => String(a).trim())
      : [],
    keywords: Array.isArray(raw.keywords) ? raw.keywords.map((k) => String(k).trim()) : [],
    marks: Number(raw.marks) > 0 ? Number(raw.marks) : type === 'free_response' ? 5 : type === 'short_answer' ? 2 : 1,
    explanation: raw.explanation || '',
  };
};

const cleanShortText = (val = '') =>
  String(val)
    .trim()
    .toLowerCase()
    .replace(/[.,!?;:'"`]+$/g, '')
    .replace(/\s+/g, ' ');

const extractKeywords = (question) => {
  if (Array.isArray(question.keywords) && question.keywords.length > 0) {
    return question.keywords.map((k) => k.toLowerCase().trim()).filter(Boolean);
  }
  const source = `${question.answer || ''} ${question.explanation || ''}`;
  const tokens = source
    .toLowerCase()
    .split(/[^a-z0-9\-_+#]+/)
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w));
  return [...new Set(tokens)].slice(0, 6);
};

/**
 * Deterministically grades a single question across all 5 StudyMapper formats.
 */
export const gradeSingleQuestionOffline = (rawQuestion, rawUserAnswer, index = 0) => {
  const q = normalizeQuizQuestion(rawQuestion, index);
  const userAnswer = rawUserAnswer !== undefined && rawUserAnswer !== null ? String(rawUserAnswer).trim() : '';

  if (!userAnswer) {
    return {
      index,
      questionId: q.id,
      type: q.type,
      question: q.question,
      userAnswer: '',
      expectedAnswer: q.answer,
      marks: q.marks,
      earnedMarks: 0,
      isCorrect: false,
      status: 'unanswered',
      whyFeedback: q.answer
        ? `No answer provided. Expected: ${q.answer}.${q.explanation ? ` ${q.explanation}` : ''}`
        : 'No answer provided.',
    };
  }

  if (q.type === 'mcq' || q.type === 'true_false') {
    const isCorrect = cleanShortText(userAnswer) === cleanShortText(q.answer);
    const earnedMarks = isCorrect ? q.marks : 0;
    const whyFeedback = isCorrect
      ? `Correct (${q.answer}).${q.explanation ? ` ${q.explanation}` : ''}`
      : `You selected "${userAnswer}", which misses the key point. Correct answer: "${q.answer}".${
          q.explanation ? ` ${q.explanation}` : ''
        }`;

    return {
      index,
      questionId: q.id,
      type: q.type,
      question: q.question,
      userAnswer,
      expectedAnswer: q.answer,
      marks: q.marks,
      earnedMarks,
      isCorrect,
      status: isCorrect ? 'correct' : 'wrong',
      whyFeedback,
    };
  }

  if (q.type === 'fill_blank') {
    const validSet = [q.answer, ...(q.acceptableAnswers || [])]
      .filter(Boolean)
      .map(cleanShortText);
    const normalizedUser = cleanShortText(userAnswer);
    const isCorrect = validSet.includes(normalizedUser);
    const earnedMarks = isCorrect ? q.marks : 0;

    return {
      index,
      questionId: q.id,
      type: q.type,
      question: q.question,
      userAnswer,
      expectedAnswer: q.answer,
      marks: q.marks,
      earnedMarks,
      isCorrect,
      status: isCorrect ? 'correct' : 'wrong',
      whyFeedback: isCorrect
        ? `Exact match for the blank ("${q.answer}").${q.explanation ? ` ${q.explanation}` : ''}`
        : `You entered "${userAnswer}", whereas the expected term is "${q.answer}".${
            q.explanation ? ` ${q.explanation}` : ''
          }`,
    };
  }

  // short_answer / free_response keyword & concept coverage rubric
  const keywords = extractKeywords(q);
  const lowerUser = cleanShortText(userAnswer);

  // If question bank item has no stored expected answer/keywords, reward substantive effort cleanly
  if (!q.answer && keywords.length === 0) {
    const hasSubstantiveResponse = lowerUser.length >= 12;
    return {
      index,
      questionId: q.id,
      type: q.type,
      question: q.question,
      userAnswer,
      expectedAnswer: '',
      marks: q.marks,
      earnedMarks: hasSubstantiveResponse ? q.marks : 0,
      isCorrect: hasSubstantiveResponse,
      status: hasSubstantiveResponse ? 'correct' : 'wrong',
      whyFeedback: hasSubstantiveResponse
        ? 'Response recorded. Add a model answer or run AI grading for deeper feedback.'
        : 'Response is too brief to demonstrate concept mastery.',
    };
  }

  const matched = keywords.filter((kw) => lowerUser.includes(kw));
  const missing = keywords.filter((kw) => !lowerUser.includes(kw));
  const exactAnswerMatch = q.answer && cleanShortText(q.answer) === lowerUser;
  const coverage = exactAnswerMatch
    ? 1
    : keywords.length > 0
      ? matched.length / keywords.length
      : lowerUser.length >= 15
        ? 0.7
        : 0.2;

  let status = 'wrong';
  let earnedMarks = 0;
  let isCorrect = false;

  if (coverage >= 0.6) {
    status = 'correct';
    earnedMarks = q.marks;
    isCorrect = true;
  } else if (coverage >= 0.3) {
    status = 'partial';
    earnedMarks = Math.round(q.marks * 0.5 * 2) / 2;
    isCorrect = false;
  }

  const whyFeedback = isCorrect
    ? `Strong answer covering key concepts (${matched.join(', ') || 'core idea'}).${
        q.explanation ? ` ${q.explanation}` : ''
      }`
    : `${status === 'partial' ? 'Partially correct —' : 'Needs revision —'} missing key concepts: ${
        missing.slice(0, 4).join(', ') || 'expected definition'
      }. Model answer: ${q.answer}${q.explanation ? ` (${q.explanation})` : ''}`;

  return {
    index,
    questionId: q.id,
    type: q.type,
    question: q.question,
    userAnswer,
    expectedAnswer: q.answer,
    keywords,
    marks: q.marks,
    earnedMarks,
    isCorrect,
    status,
    whyFeedback,
  };
};

/**
 * Grades an entire quiz/exam session deterministically, and optionally enriches
 * subjective / missed answers using AI grading + "Why this is right/wrong" explanations.
 */
export const gradeQuizSession = async (
  rawQuestions = [],
  answersByIndexOrId = {},
  { presetId = 'semester', useAi = false } = {}
) => {
  const preset = getExamPreset(presetId);
  const normalizedQuestions = rawQuestions.map((q, i) => normalizeQuizQuestion(q, i));

  const results = normalizedQuestions.map((q, idx) => {
    const answerVal =
      answersByIndexOrId[idx] !== undefined
        ? answersByIndexOrId[idx]
        : answersByIndexOrId[q.id];
    return gradeSingleQuestionOffline(q, answerVal, idx);
  });

  if (useAi) {
    const toEnrich = results.filter(
      (r) => r.userAnswer && (!r.isCorrect || r.type === 'short_answer' || r.type === 'free_response')
    );
    if (toEnrich.length > 0) {
      try {
        const aiGrades = await gradeQuizWithAI(toEnrich, preset);
        if (Array.isArray(aiGrades)) {
          aiGrades.forEach((entry) => {
            const target = results.find((r) => r.index === entry.index);
            if (!target) return;
            if (typeof entry.isCorrect === 'boolean') target.isCorrect = entry.isCorrect;
            if (typeof entry.earnedMarks === 'number') {
              target.earnedMarks = Math.max(0, Math.min(target.marks, entry.earnedMarks));
              target.status = target.isCorrect
                ? 'correct'
                : target.earnedMarks > 0
                  ? 'partial'
                  : 'wrong';
            }
            if (entry.whyFeedback) {
              target.whyFeedback = entry.whyFeedback;
            }
          });
        }
      } catch {
        // Offline or missing API key: keep deterministic offline grading intact
      }
    }
  }

  const totalMarks = results.reduce((sum, r) => sum + r.marks, 0);
  const earnedMarks = results.reduce((sum, r) => sum + r.earnedMarks, 0);
  const correctCount = results.filter((r) => r.isCorrect).length;
  const accuracyPct = totalMarks > 0 ? Math.round((earnedMarks / totalMarks) * 100) : 0;
  const missedItems = results.filter((r) => !r.isCorrect);

  return {
    preset,
    totalMarks,
    earnedMarks,
    correctCount,
    totalQuestions: results.length,
    accuracyPct,
    results,
    missedItems,
  };
};

/**
 * Converts missed quiz/exam questions into spaced-repetition flashcards
 * inside the target topic's deck (creating a deck if none exists), avoiding duplicates.
 */
export const convertMissedQuestionsToFlashcards = async ({
  topicId,
  topicTitle = 'Quiz Review',
  missedItems = [],
}) => {
  const cleanMissed = missedItems.filter((item) => item && item.question);
  if (cleanMissed.length === 0) return { deckId: null, createdCount: 0 };

  const targetTopicId = topicId || 'general_quiz_review';
  let deck = await getFlashcardDeckForTopic(targetTopicId);
  if (!deck) {
    deck = await createFlashcardDeck(targetTopicId, `${topicTitle} · Missed Quiz Cards`);
  }

  const existingCards = await getFlashcardsForDeck(deck.id);
  const existingFronts = new Set(existingCards.map((c) => cleanShortText(c.front)));

  const freshCards = [];
  for (const item of cleanMissed) {
    const front = item.question.trim();
    if (existingFronts.has(cleanShortText(front))) continue;
    existingFronts.add(cleanShortText(front));

    const backParts = [];
    if (item.expectedAnswer) backParts.push(item.expectedAnswer);
    if (item.whyFeedback) backParts.push(`Why: ${item.whyFeedback}`);
    freshCards.push({
      id: uuidv4(),
      front,
      back: backParts.join('\n\n') || 'Review topic notes for full explanation.',
      tag: 'Missed Quiz',
    });
  }

  if (freshCards.length > 0) {
    await saveFlashcards(deck.id, freshCards);
  }

  return {
    deckId: deck.id,
    createdCount: freshCards.length,
    deckTitle: deck.title,
  };
};

// Re-export db just in case callers inspect decks in tests
export { db };
