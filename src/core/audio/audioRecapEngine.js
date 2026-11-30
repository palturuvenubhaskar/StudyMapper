import { extractJson } from '../api/aiService';

export const AUDIO_RECAP_FORMATS = [
  { id: 'podcast', label: 'Two-Host Podcast', shortLabel: 'Podcast' },
  { id: 'summary', label: 'Quick Summary', shortLabel: 'Summary' },
  { id: 'lecture', label: 'Structured Lecture', shortLabel: 'Lecture' },
];

export const AUDIO_SPEEDS = [0.75, 1, 1.25, 1.5, 2];

export const SPEAKER_VOICE_PROFILES = {
  Host: { pitch: 1.08, rateBias: 1.0, badgeColor: 'host' },
  Expert: { pitch: 0.9, rateBias: 0.97, badgeColor: 'expert' },
  Professor: { pitch: 0.94, rateBias: 0.94, badgeColor: 'professor' },
};

export const getSpeakerProfile = (speaker = 'Host') => {
  const key = Object.keys(SPEAKER_VOICE_PROFILES).find(
    (name) => name.toLowerCase() === String(speaker).trim().toLowerCase()
  );
  return SPEAKER_VOICE_PROFILES[key || 'Host'];
};

const humanizeSectionKey = (key = '') =>
  String(key)
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim() || 'Overview';

/**
 * Parses either structured JSON ({ chapters, segments } or [{ id, sectionKey, speaker, text }])
 * or legacy Markdown speaker transcripts (**Host**: ...) into normalized chaptered segments.
 */
export const parseAudioRecapPayload = (rawText, fallbackTitle = 'Audio Recap') => {
  const result = {
    title: fallbackTitle,
    chapters: [],
    segments: [],
  };

  if (!rawText) return result;

  let parsedJson = typeof rawText === 'object' ? rawText : extractJson(String(rawText));

  if (Array.isArray(parsedJson)) {
    parsedJson = { segments: parsedJson };
  }

  if (parsedJson && Array.isArray(parsedJson.segments)) {
    result.title = parsedJson.title || fallbackTitle;
    result.segments = parsedJson.segments
      .filter((seg) => seg && String(seg.text || '').trim().length > 0)
      .map((seg, idx) => ({
        id: seg.id || `seg-${idx + 1}`,
        sectionKey: seg.sectionKey || 'overview',
        speaker: seg.speaker || 'Host',
        text: String(seg.text).trim(),
      }));

    if (Array.isArray(parsedJson.chapters) && parsedJson.chapters.length > 0) {
      result.chapters = parsedJson.chapters.map((ch) => ({
        sectionKey: ch.sectionKey || 'overview',
        title: ch.title || humanizeSectionKey(ch.sectionKey),
      }));
    } else {
      const seenKeys = new Set();
      for (const seg of result.segments) {
        if (!seenKeys.has(seg.sectionKey)) {
          seenKeys.add(seg.sectionKey);
          result.chapters.push({
            sectionKey: seg.sectionKey,
            title: humanizeSectionKey(seg.sectionKey),
          });
        }
      }
    }
    return result;
  }

  // Legacy Markdown line fallback: **Host**: ... or Expert: ...
  const lines = String(rawText)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const segments = [];
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^\*{0,2}(Host|Expert|Professor)\*{0,2}\s*:\s*(.+)$/i);
    if (match) {
      const speaker = match[1].charAt(0).toUpperCase() + match[1].slice(1).toLowerCase();
      segments.push({
        id: `seg-${segments.length + 1}`,
        sectionKey: segments.length < 2 ? 'intro' : 'core_concepts',
        speaker,
        text: match[2].replace(/\*\*/g, '').trim(),
      });
    }
  }

  result.segments = segments;
  const seen = new Set();
  result.chapters = segments
    .filter((seg) => {
      if (seen.has(seg.sectionKey)) return false;
      seen.add(seg.sectionKey);
      return true;
    })
    .map((seg) => ({
      sectionKey: seg.sectionKey,
      title: humanizeSectionKey(seg.sectionKey),
    }));

  return result;
};

/**
 * Generates clean offline chaptered segments directly from already-saved topic notes
 * so playback works reliably even without live streaming responses.
 */
export const buildOfflineAudioRecap = (topicTitle, displayData = {}, format = 'podcast') => {
  const title = topicTitle || 'Topic Recap';
  const segments = [];
  const chapters = [];

  const pushChapter = (sectionKey, chapterTitle, lines) => {
    const valid = lines.filter((l) => l && l.text && l.text.trim().length > 0);
    if (valid.length === 0) return;
    chapters.push({ sectionKey, title: chapterTitle });
    for (const item of valid) {
      segments.push({
        id: `seg-${segments.length + 1}`,
        sectionKey,
        speaker: item.speaker,
        text: item.text.replace(/[#*`]/g, '').trim(),
      });
    }
  };

  if (displayData?.simple_explanation) {
    pushChapter('intro', 'Core Intuition', [
      {
        speaker: format === 'lecture' ? 'Professor' : 'Host',
        text: `Welcome back! Today we're recapping ${title}. ${displayData.simple_explanation}`,
      },
      ...(format === 'podcast'
        ? [
            {
              speaker: 'Expert',
              text: displayData.real_life_analogy
                ? `A great intuition is: ${displayData.real_life_analogy}`
                : `Exactly — anchoring ${title} around its core problem makes every step click.`,
            },
          ]
        : []),
    ]);
  }

  if (displayData?.how_it_works) {
    pushChapter('mechanics', 'How It Works', [
      {
        speaker: format === 'summary' ? 'Host' : format === 'lecture' ? 'Professor' : 'Expert',
        text: String(displayData.how_it_works).slice(0, 420),
      },
    ]);
  }

  if (displayData?.exam_tips) {
    pushChapter('exam_tips', 'Exam Takeaways', [
      {
        speaker: 'Host',
        text: `For exams, watch out for these key takeaways: ${String(displayData.exam_tips).slice(0, 320)}`,
      },
    ]);
  }

  if (segments.length === 0) {
    pushChapter('overview', 'Topic Overview', [
      {
        speaker: 'Host',
        text: `Here is your quick audio review of ${title}. Generate full topic notes to unlock deeper chapters.`,
      },
    ]);
  }

  return { title, chapters, segments };
};
