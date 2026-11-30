import { v4 as uuidv4 } from 'uuid';
import { db } from '../../data/db';
import {
  callOpenRouter,
  extractJson,
  buildRoleplayTurnPrompt,
  buildRoleplayDebriefPrompt,
} from '../api/aiService';

export const ROLEPLAY_PERSONAS = [
  {
    id: 'viva',
    title: 'Oral Viva Examiner',
    characterName: 'Prof. Aris',
    role: 'Strict Viva Committee Chair',
    pitch: 0.92,
    style: 'Probes definitions, boundary cases, and foundational proofs rigorously.',
    opener: (topic) =>
      `Good morning. Welcome to your oral viva on "${topic}". Define the core mechanism in your own words, and state one critical assumption it relies on.`,
  },
  {
    id: 'feynman',
    title: 'Teach-Back (Feynman Student)',
    characterName: 'Maya',
    role: 'Curious Undergraduate Peer',
    pitch: 1.12,
    style: 'Asks intuitive "why" questions and flags heavy jargon until ideas click simply.',
    opener: (topic) =>
      `Hey! I keep getting confused by "${topic}". Could you teach it to me from scratch like I'm seeing it for the first time?`,
  },
  {
    id: 'case_study',
    title: 'Case Study Defense',
    characterName: 'Dr. Patel',
    role: 'Principal Systems Reviewer',
    pitch: 0.96,
    style: 'Throws real-world trade-offs, bottlenecks, and failure scenarios at your design.',
    opener: (topic) =>
      `Walk me through applying "${topic}" in production: when would it break under scale or latency constraints, and how would you defend your design choice?`,
  },
  {
    id: 'debate',
    title: 'Debate Challenger',
    characterName: 'Alex',
    role: "Sharp Devil's Advocate",
    pitch: 1.02,
    style: 'Argues the counter-position sharply to stress-test your justification and evidence.',
    opener: (topic) =>
      `I think "${topic}" is often over-engineered compared to simpler alternatives. Make your strongest argument defending why it is essential.`,
  },
];

export const getRoleplayPersona = (personaId) =>
  ROLEPLAY_PERSONAS.find((p) => p.id === personaId) || ROLEPLAY_PERSONAS[0];

export const getRoleplayVoiceCapabilities = () => {
  const SpeechRecognitionCtor =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition || null
      : null;
  const canSpeak =
    typeof window !== 'undefined' &&
    Boolean(window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined');

  return {
    canRecognize: Boolean(SpeechRecognitionCtor),
    canSpeak,
    SpeechRecognitionCtor,
  };
};

export const buildOfflineRoleplayTurn = ({ persona, topicTitle, userMessage, turnNumber = 1 }) => {
  const words = String(userMessage || '').trim().split(/\s+/).filter(Boolean);
  const shortResponse = words.length < 10;

  if (persona.id === 'feynman') {
    return shortResponse
      ? `Wait, that was super fast! What actually causes that step in ${topicTitle}, and could you give an everyday analogy?`
      : `Ooh, that helps! Just to check—what happens if one of the conditions fails mid-way?`;
  }
  if (persona.id === 'case_study') {
    return turnNumber % 2 === 1
      ? `Okay, suppose latency doubles or inputs spike 10x. Which bottleneck hits ${topicTitle} first, and what trade-off do you accept?`
      : `Good trade-off call. How would you verify or monitor that failure mode before it impacts users?`;
  }
  if (persona.id === 'debate') {
    return `Interesting defense, but critics argue simpler heuristics work cleanly in 80% of cases. How do you refute that limitation in ${topicTitle}?`;
  }
  // Oral viva examiner
  return shortResponse
    ? `Be more precise about the mechanism in ${topicTitle}. Walk through step-by-step how state changes and identify one edge case.`
    : `Acceptable framing. Now justify why that approach holds under edge conditions and contrast it against an alternative.`;
};

export const generateRoleplayReply = async ({
  personaId,
  customPersonaName = '',
  customPersonaRole = '',
  topicTitle,
  notesContext = '',
  history = [],
  userMessage,
  useAi = true,
}) => {
  const basePersona = getRoleplayPersona(personaId);
  const personaName = customPersonaName.trim() || basePersona.characterName;
  const personaRole = customPersonaRole.trim() || basePersona.role;

  if (useAi) {
    try {
      const prompt = buildRoleplayTurnPrompt({
        personaName,
        personaRole,
        personaStyle: basePersona.style,
        topicTitle,
        notesContext,
        history,
        userMessage,
      });
      const reply = await callOpenRouter(prompt);
      if (reply && String(reply).trim()) return String(reply).trim();
    } catch {
      // Offline / API unconfigured -> character-matched offline reply
    }
  }

  return buildOfflineRoleplayTurn({
    persona: basePersona,
    topicTitle,
    userMessage,
    turnNumber: history.filter((m) => m.role === 'user').length + 1,
  });
};

export const buildOfflineDebrief = ({ topicTitle, notesContext = '', messages = [] }) => {
  const userTurns = messages.filter((m) => m.role === 'user');
  const combinedUserText = userTurns.map((m) => m.text).join(' ');
  const userWords = combinedUserText.trim().split(/\s+/).filter(Boolean).length;

  const refKeywords = [
    ...new Set(
      `${topicTitle} ${notesContext}`
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 5)
    ),
  ].slice(0, 12);

  const lowerUser = combinedUserText.toLowerCase();
  const covered = refKeywords.filter((k) => lowerUser.includes(k));
  const missed = refKeywords.filter((k) => !lowerUser.includes(k));

  const depthScore = Math.min(50, userTurns.length * 14 + Math.min(20, Math.floor(userWords / 4)));
  const conceptScore =
    refKeywords.length > 0
      ? Math.round((covered.length / refKeywords.length) * 50)
      : userWords >= 20
        ? 35
        : 20;
  const scorePct = Math.max(20, Math.min(98, depthScore + conceptScore));

  return {
    scorePct,
    summary: `Completed ${userTurns.length} response turn${
      userTurns.length === 1 ? '' : 's'
    } (~${userWords} words) discussing "${topicTitle}".`,
    explainedWell:
      covered.length > 0
        ? [`Demonstrated familiarity with: ${covered.slice(0, 5).join(', ')}`]
        : userWords >= 12
          ? ['Engaged clearly with the scenario prompt']
          : ['Brief initial response recorded'],
    gapsToReview:
      missed.length > 0
        ? [`Explicitly address deeper terms: ${missed.slice(0, 4).join(', ')}`]
        : ['Challenge yourself with harder edge-case scenarios next round'],
    nextReviewPrompt: `Revisit core trade-offs and concrete examples inside ${topicTitle}.`,
  };
};

export const evaluateAndSaveRoleplayDebrief = async ({
  personaId,
  topicId = null,
  topicTitle,
  notesContext = '',
  messages = [],
  useAi = true,
}) => {
  const persona = getRoleplayPersona(personaId);
  const transcriptText = messages
    .map((m) => `${m.role === 'user' ? 'Student' : persona.characterName}: ${m.text}`)
    .join('\n');

  let debrief = null;
  if (useAi && messages.length > 0) {
    try {
      const prompt = buildRoleplayDebriefPrompt({
        personaName: persona.characterName,
        topicTitle,
        notesContext,
        transcriptText,
      });
      const raw = await callOpenRouter(prompt);
      const parsed = extractJson(raw);
      if (parsed && typeof parsed.scorePct === 'number') {
        debrief = {
          scorePct: Math.max(0, Math.min(100, Math.round(parsed.scorePct))),
          summary: String(parsed.summary || '').trim(),
          explainedWell: Array.isArray(parsed.explainedWell) ? parsed.explainedWell : [],
          gapsToReview: Array.isArray(parsed.gapsToReview) ? parsed.gapsToReview : [],
          nextReviewPrompt: String(parsed.nextReviewPrompt || '').trim(),
        };
      }
    } catch {
      // Offline / API error fallback
    }
  }

  if (!debrief) {
    debrief = buildOfflineDebrief({ topicTitle, notesContext, messages });
  }

  const sessionRecord = {
    id: uuidv4(),
    persona_id: personaId,
    topic_id: topicId,
    topic_title: topicTitle,
    score_pct: debrief.scorePct,
    messages_json: JSON.stringify(messages),
    debrief_json: JSON.stringify(debrief),
    created_at: new Date().toISOString(),
  };

  await db.roleplay_sessions.add(sessionRecord);
  return { sessionRecord, debrief };
};

export const getRoleplayHistory = async () => {
  const rows = await db.roleplay_sessions.orderBy('created_at').reverse().toArray();
  return rows.map((row) => ({
    ...row,
    debrief: (() => { try { return JSON.parse(row.debrief_json || '{}'); } catch { return {}; } })(),
  }));
};
