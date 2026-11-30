import { v4 as uuidv4 } from 'uuid';
import { db } from '../../data/db';
import {
  addTopic,
  saveTopicContent,
  createFlashcardDeck,
  saveFlashcards,
  saveLiveLecture,
} from '../../data/repository';
import {
  callOpenRouter,
  extractJson,
  askLiveLecturePrompt,
  buildLectureNotesPrompt,
} from '../api/aiService';

export const formatElapsed = (totalSeconds = 0) => {
  const secs = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
};

export const getLiveCapabilities = () => {
  const hasMediaDevices = Boolean(
    typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia
  );
  const hasMediaRecorder = typeof MediaRecorder !== 'undefined';
  const SpeechRecognitionCtor =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition || null
      : null;

  return {
    canRecordAudio: hasMediaDevices && hasMediaRecorder,
    canTranscribeLive: Boolean(SpeechRecognitionCtor),
    SpeechRecognitionCtor,
  };
};

export const buildTranscriptString = (segments = []) =>
  segments
    .filter((s) => s && s.text)
    .map((s) => `[${s.timeLabel || formatElapsed(s.seconds || 0)}] ${s.text.trim()}`)
    .join('\n');

export const buildRollingTranscriptBuffer = (segments = [], maxSegments = 18, maxChars = 4000) => {
  const tail = segments.slice(-maxSegments);
  const joined = buildTranscriptString(tail);
  return joined.length > maxChars ? joined.slice(-maxChars) : joined;
};

/**
 * Offline fallback Q&A answer grounded cleanly in matching lines of the rolling transcript.
 */
const answerFromTranscriptOffline = (question, rollingTranscript) => {
  const terms = String(question || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
  const lines = String(rollingTranscript || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return 'No transcript text captured yet. Start speaking, paste notes, or upload a transcript first.';
  }

  const scored = lines
    .map((line) => {
      const lower = line.toLowerCase();
      const hits = terms.filter((t) => lower.includes(t)).length;
      return { line, hits };
    })
    .sort((a, b) => b.hits - a.hits);

  const top = scored[0]?.hits > 0 ? scored.slice(0, 2).map((s) => s.line) : lines.slice(-2);
  return `From your recent transcript:\n${top.join('\n')}`;
};

export const askAboutLiveLecture = async ({
  question,
  segments = [],
  transcriptText = '',
  lectureTitle = 'Live Lecture',
  useAi = true,
}) => {
  const rolling =
    segments.length > 0 ? buildRollingTranscriptBuffer(segments) : String(transcriptText || '').slice(-4000);

  if (!rolling.trim()) {
    return 'There is no transcript yet to answer from. Record or add transcript lines first.';
  }

  if (useAi) {
    try {
      const prompt = askLiveLecturePrompt(question, rolling, lectureTitle);
      const reply = await callOpenRouter(prompt);
      if (reply && String(reply).trim()) return String(reply).trim();
    } catch {
      // Offline or unconfigured API -> fall through to grounded transcript excerpt
    }
  }

  return answerFromTranscriptOffline(question, rolling);
};

export const buildOfflineLecturePackage = (lectureTitle, transcript, bookmarks = []) => {
  const lines = String(transcript || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const summary =
    lines.slice(0, 3).join(' ') || `Recorded notes for ${lectureTitle}.`;
  const breakdown =
    lines.length > 0
      ? lines.map((l, idx) => `${idx + 1}. ${l}`).join('\n')
      : `Review the audio/transcript recorded during ${lectureTitle}.`;

  const flaggedCopy =
    bookmarks.length > 0
      ? bookmarks
          .map((b) => `- **[${b.timeLabel || formatElapsed(b.seconds || 0)}]** ${b.note || b.excerpt || 'Key moment'}`)
          .join('\n')
      : '- Review core definitions and worked examples from this lecture.';

  const flashcards = [];
  if (bookmarks.length > 0) {
    bookmarks.slice(0, 5).forEach((b, i) => {
      flashcards.push({
        front: `${lectureTitle} — Key moment at ${b.timeLabel || formatElapsed(b.seconds || 0)} (${i + 1})`,
        back: b.note || b.excerpt || summary,
      });
    });
  } else if (lines.length > 0) {
    flashcards.push({
      front: `What were the main takeaways from ${lectureTitle}?`,
      back: summary,
    });
  }

  return {
    simple_explanation: summary,
    how_it_works: breakdown,
    real_life_analogy: `Lecture capture from ${lectureTitle}`,
    exam_tips: flaggedCopy,
    flashcards,
  };
};

/**
 * Streams/converts a recorded lecture transcript + bookmarks into structured StudyMapper
 * Topic Notes and a linked Flashcard Deck inside IndexedDB.
 */
export const convertLectureToNotesAndFlashcards = async ({
  lectureId,
  subjectId,
  title,
  transcript,
  segments = [],
  bookmarks = [],
  durationSeconds = 0,
  audioBlob = null,
  audioMime = '',
  useAi = true,
}) => {
  const safeTitle = (title || '').trim() || 'Live Lecture Notes';
  const rawTranscript =
    (transcript || '').trim() || buildTranscriptString(segments);

  if (!rawTranscript && !audioBlob) {
    throw new Error('Capture or upload a lecture transcript before generating notes.');
  }

  let pkg = null;
  if (useAi && rawTranscript) {
    try {
      const prompt = buildLectureNotesPrompt(safeTitle, rawTranscript, bookmarks);
      const raw = await callOpenRouter(prompt);
      const parsed = extractJson(raw);
      if (parsed && parsed.simple_explanation) {
        pkg = parsed;
      }
    } catch {
      // Offline / API unconfigured -> clean local fallback
    }
  }

  if (!pkg) {
    pkg = buildOfflineLecturePackage(safeTitle, rawTranscript, bookmarks);
  }

  // Ensure target subject and unit exist
  let resolvedSubjectId = subjectId;
  if (!resolvedSubjectId) {
    const existingSubject = await db.subjects.where('title').equals('Live Lectures').first();
    if (existingSubject) {
      resolvedSubjectId = existingSubject.id;
    } else {
      resolvedSubjectId = uuidv4();
      await db.subjects.add({
        id: resolvedSubjectId,
        title: 'Live Lectures',
        created_at: new Date().toISOString(),
      });
    }
  }

  let unit = await db.units
    .where('subject_id')
    .equals(resolvedSubjectId)
    .filter((u) => u.title === 'Recorded Lectures')
    .first();

  if (!unit) {
    const existingUnits = await db.units.where('subject_id').equals(resolvedSubjectId).toArray();
    unit = {
      id: uuidv4(),
      subject_id: resolvedSubjectId,
      title: 'Recorded Lectures',
      order_index: existingUnits.length,
    };
    await db.units.add(unit);
  }

  const existingTopics = await db.topics.where('unit_id').equals(unit.id).toArray();
  const topic = await addTopic(unit.id, safeTitle, existingTopics.length);

  const notesPayload = {
    simple_explanation: pkg.simple_explanation || '',
    how_it_works: pkg.how_it_works || '',
    real_life_analogy: pkg.real_life_analogy || '',
    exam_tips: pkg.exam_tips || '',
  };
  await saveTopicContent(topic.id, JSON.stringify(notesPayload));

  let deckId = null;
  let cardCount = 0;
  if (Array.isArray(pkg.flashcards) && pkg.flashcards.length > 0) {
    const deck = await createFlashcardDeck(topic.id, `${safeTitle} · Lecture Cards`);
    deckId = deck.id;
    await saveFlashcards(
      deck.id,
      pkg.flashcards.map((c) => ({
        front: c.front,
        back: c.back,
        tag: 'Live Lecture',
      }))
    );
    cardCount = pkg.flashcards.length;
  }

  const savedLecture = await saveLiveLecture({
    id: lectureId,
    subject_id: resolvedSubjectId,
    topic_id: topic.id,
    title: safeTitle,
    transcript: rawTranscript,
    segments,
    bookmarks,
    summary_markdown: notesPayload.simple_explanation,
    duration_seconds: durationSeconds,
    audio_blob: audioBlob,
    audio_mime: audioMime,
  });

  return {
    lecture: savedLecture,
    subjectId: resolvedSubjectId,
    topicId: topic.id,
    deckId,
    cardCount,
  };
};
