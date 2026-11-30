import { v4 as uuidv4 } from 'uuid';
import { db } from '../../data/db';
import { callOpenRouter, extractJson, gradeEssayDraftPrompt } from '../api/aiService';

export const MARK_ALLOCATIONS = [5, 10, 15, 20, 100];

export const CRITERION_DEFS = [
  { id: 'clarity', label: 'Clarity' },
  { id: 'structure', label: 'Structure' },
  { id: 'accuracy', label: 'Technical Accuracy' },
  { id: 'completeness', label: 'Completeness' },
];

const STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'into', 'are', 'was', 'were',
  'have', 'has', 'had', 'not', 'but', 'can', 'will', 'all', 'any', 'what', 'how', 'why',
  'when', 'where', 'which', 'about', 'using', 'explain', 'compare', 'discuss', 'define',
]);

const splitCriteriaMaxMarks = (totalMax) => {
  const base = Math.floor((totalMax / 4) * 10) / 10;
  const remainder = Math.round((totalMax - base * 4) * 10) / 10;
  return CRITERION_DEFS.map((def, idx) => ({
    ...def,
    maxScore: idx === 3 ? Math.round((base + remainder) * 10) / 10 : base,
  }));
};

/**
 * Safely normalizes AI JSON responses (even partial or differently keyed objects)
 * into a guaranteed 4-criterion coaching evaluation bounded to maxMarks.
 */
export const parseEssayGradeResponse = (raw, maxMarks = 20) => {
  const parsed = typeof raw === 'object' ? raw : extractJson(String(raw || ''));
  if (!parsed || typeof parsed !== 'object') return null;

  const targetBuckets = splitCriteriaMaxMarks(maxMarks);
  const rawCriteria = Array.isArray(parsed.criteria) ? parsed.criteria : [];

  const criteria = targetBuckets.map((bucket, idx) => {
    const match =
      rawCriteria.find(
        (c) =>
          c &&
          (String(c.id || '').toLowerCase() === bucket.id ||
            String(c.label || '').toLowerCase().includes(bucket.label.toLowerCase()))
      ) || rawCriteria[idx];

    const rawMax = Number(match?.maxScore) > 0 ? Number(match.maxScore) : bucket.maxScore;
    const rawScore = Number.isFinite(Number(match?.score)) ? Number(match.score) : rawMax * 0.7;
    const normalizedScore = Math.max(
      0,
      Math.min(bucket.maxScore, Math.round((rawScore / rawMax) * bucket.maxScore * 10) / 10)
    );

    return {
      id: bucket.id,
      label: bucket.label,
      score: normalizedScore,
      maxScore: bucket.maxScore,
      feedback: String(match?.feedback || 'Solid start; verify concrete supporting details.').trim(),
    };
  });

  const totalScore = Math.round(criteria.reduce((sum, c) => sum + c.score, 0) * 10) / 10;
  const overallPct = maxMarks > 0 ? Math.round((totalScore / maxMarks) * 100) : 0;

  const inlineSuggestions = Array.isArray(parsed.inlineSuggestions)
    ? parsed.inlineSuggestions
        .filter((s) => s && (s.quote || s.suggestion))
        .map((s, idx) => ({
          id: `sug-${idx + 1}`,
          quote: String(s.quote || '').trim(),
          issue: String(s.issue || 'Coach note').trim(),
          suggestion: String(s.suggestion || '').trim(),
        }))
    : [];

  const nextSteps = Array.isArray(parsed.nextSteps)
    ? parsed.nextSteps.map((s) => String(s).trim()).filter(Boolean)
    : [];

  return {
    totalScore,
    maxScore: maxMarks,
    overallPct,
    overallSummary: String(parsed.overallSummary || 'Review the itemized criteria below to refine your draft.').trim(),
    criteria,
    inlineSuggestions,
    nextSteps:
      nextSteps.length > 0
        ? nextSteps
        : ['Tighten topic sentences and add specific technical examples for full credit.'],
  };
};

/**
 * Deterministic offline coaching evaluation (zero auto-rewriting).
 */
export const gradeEssayOfflineHeuristic = ({ prompt = '', rubric = '', maxMarks = 20, draftText = '' }) => {
  const trimmed = String(draftText || '').trim();
  const words = trimmed.split(/\s+/).filter(Boolean);
  const sentences = trimmed
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const paragraphs = trimmed.split(/\n\s*\n/).filter((p) => p.trim().length > 0);

  const buckets = splitCriteriaMaxMarks(maxMarks);
  const targetWordFloor = Math.max(40, maxMarks * 8);

  // 1. Clarity: average sentence length in ideal 10-26 word band
  const avgSentenceLen = sentences.length > 0 ? words.length / sentences.length : words.length;
  const clarityRatio =
    words.length < 15
      ? 0.4
      : avgSentenceLen >= 8 && avgSentenceLen <= 28
        ? 0.85
        : 0.65;

  // 2. Structure: paragraphing and discourse transitions
  const hasTransitions = /\b(first|second|however|therefore|because|furthermore|consequently|finally|in contrast)\b/i.test(
    trimmed
  );
  const structureRatio =
    (paragraphs.length >= 2 ? 0.55 : 0.35) + (hasTransitions ? 0.35 : 0.2);

  // 3. Technical Accuracy: term alignment with prompt and rubric
  const refTokens = [...new Set(
    `${prompt} ${rubric}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !STOPWORDS.has(w))
  )];
  const lowerDraft = trimmed.toLowerCase();
  const matchedTerms = refTokens.filter((t) => lowerDraft.includes(t));
  const missingTerms = refTokens.filter((t) => !lowerDraft.includes(t));
  const accuracyRatio =
    refTokens.length > 0
      ? Math.min(0.95, 0.35 + (matchedTerms.length / refTokens.length) * 0.6)
      : words.length >= 25
        ? 0.75
        : 0.45;

  // 4. Completeness: length & multi-sentence coverage scaled by mark allocation
  const completenessRatio = Math.min(0.95, 0.25 + (words.length / targetWordFloor) * 0.7);

  const ratios = [clarityRatio, structureRatio, accuracyRatio, completenessRatio];
  const feedbackMap = {
    clarity:
      avgSentenceLen > 28
        ? 'Some sentences run long; split dense claims into shorter, direct statements.'
        : 'Readable phrasing. Define specialized terms on first mention for maximum clarity.',
    structure:
      paragraphs.length < 2
        ? 'Break your draft into distinct paragraphs (claim, mechanism/evidence, takeaway).'
        : 'Clear paragraph separation. Use explicit signposts (e.g. "However", "Therefore") between points.',
    accuracy:
      missingTerms.length > 0
        ? `Address missing concepts from the prompt/rubric: ${missingTerms.slice(0, 4).join(', ')}.`
        : 'Good terminology alignment with the question prompt.',
    completeness:
      words.length < targetWordFloor
        ? `Draft is ~${words.length} words; expand with worked examples or trade-offs to justify ${maxMarks} marks.`
        : 'Substantive coverage depth appropriate for the mark weight.',
  };

  const criteria = buckets.map((bucket, idx) => ({
    id: bucket.id,
    label: bucket.label,
    score: Math.round(bucket.maxScore * ratios[idx] * 10) / 10,
    maxScore: bucket.maxScore,
    feedback: feedbackMap[bucket.id],
  }));

  const totalScore = Math.round(criteria.reduce((sum, c) => sum + c.score, 0) * 10) / 10;
  const overallPct = maxMarks > 0 ? Math.round((totalScore / maxMarks) * 100) : 0;

  const inlineSuggestions = [];
  if (sentences.length > 0) {
    inlineSuggestions.push({
      id: 'sug-1',
      quote: sentences[0].slice(0, 140),
      issue: 'Opening claim',
      suggestion: 'Verify your opening sentence states your central thesis or definition directly before elaborating.',
    });
  }
  const longestSentence = [...sentences].sort((a, b) => b.length - a.length)[0];
  if (longestSentence && longestSentence !== sentences[0]) {
    inlineSuggestions.push({
      id: 'sug-2',
      quote: longestSentence.slice(0, 140),
      issue: 'Depth & Evidence',
      suggestion: 'Attach a concrete example, complexity figure, or mechanism detail right after this sentence.',
    });
  }

  const nextSteps = [];
  if (missingTerms.length > 0) {
    nextSteps.push(`Explicitly incorporate prompt concepts: ${missingTerms.slice(0, 4).join(', ')}.`);
  }
  if (paragraphs.length < 2) {
    nextSteps.push('Separate introduction, body analysis, and conclusion into dedicated paragraphs.');
  }
  if (words.length < targetWordFloor) {
    nextSteps.push(`Add 1–2 concrete supporting examples to meet ${maxMarks}-mark depth expectations.`);
  }
  if (nextSteps.length === 0) {
    nextSteps.push('Proofread transitions between paragraphs and verify edge-case counterarguments.');
  }

  return {
    totalScore,
    maxScore: maxMarks,
    overallPct,
    overallSummary: `Evaluated ${words.length} words across 4 rubric criteria. Use the targeted feedback below to strengthen weak sections yourself.`,
    criteria,
    inlineSuggestions,
    nextSteps,
  };
};

export const evaluateAndSaveEssayDraft = async ({
  promptId,
  title,
  prompt,
  rubric = '',
  maxMarks = 20,
  draftText,
  useAi = true,
}) => {
  const cleanPrompt = String(prompt || '').trim();
  const cleanDraft = String(draftText || '').trim();
  if (!cleanPrompt) throw new Error('Enter a prompt or essay question.');
  if (!cleanDraft) throw new Error('Enter or upload your draft answer.');

  const resolvedPromptId = promptId || uuidv4();
  const existingRevisions = await db.essay_drafts
    .where('prompt_id')
    .equals(resolvedPromptId)
    .toArray();
  existingRevisions.sort((a, b) => (b.revision_number || 0) - (a.revision_number || 0));
  const previousDraft = existingRevisions[0] || null;
  const revisionNumber = (previousDraft?.revision_number || 0) + 1;

  let evaluation = null;
  if (useAi) {
    try {
      const messages = gradeEssayDraftPrompt({
        prompt: cleanPrompt,
        rubric,
        maxMarks,
        draftText: cleanDraft,
      });
      const response = await callOpenRouter(messages);
      evaluation = parseEssayGradeResponse(response, maxMarks);
    } catch {
      // Offline or unconfigured API -> deterministic heuristic coaching fallback
    }
  }

  if (!evaluation) {
    evaluation = gradeEssayOfflineHeuristic({
      prompt: cleanPrompt,
      rubric,
      maxMarks,
      draftText: cleanDraft,
    });
  }

  const record = {
    id: uuidv4(),
    prompt_id: resolvedPromptId,
    title: String(title || '').trim() || cleanPrompt.slice(0, 60),
    prompt: cleanPrompt,
    rubric: String(rubric || '').trim(),
    max_marks: maxMarks,
    draft_text: cleanDraft,
    revision_number: revisionNumber,
    total_score: evaluation.totalScore,
    max_score: evaluation.maxScore,
    overall_pct: evaluation.overallPct,
    criteria_json: JSON.stringify(evaluation.criteria),
    inline_suggestions_json: JSON.stringify(evaluation.inlineSuggestions),
    next_steps_json: JSON.stringify(evaluation.nextSteps),
    coach_summary: evaluation.overallSummary,
    created_at: new Date().toISOString(),
  };

  await db.essay_drafts.add(record);

  const scoreDelta = previousDraft
    ? Math.round((record.total_score - previousDraft.total_score) * 10) / 10
    : null;

  return {
    record: {
      ...record,
      ...evaluation,
    },
    previousDraft,
    scoreDelta,
  };
};

export const getSavedEssayDrafts = async () => {
  const rows = await db.essay_drafts.orderBy('created_at').reverse().toArray();
  return rows.map((row) => ({
    ...row,
    criteria: (() => { try { return JSON.parse(row.criteria_json || '[]'); } catch { return []; } })(),
    inlineSuggestions: (() => { try { return JSON.parse(row.inline_suggestions_json || '[]'); } catch { return []; } })(),
    nextSteps: (() => { try { return JSON.parse(row.next_steps_json || '[]'); } catch { return []; } })(),
    overallSummary: row.coach_summary || '',
  }));
};

export const deleteEssayDraft = async (id) => {
  await db.essay_drafts.delete(id);
};
