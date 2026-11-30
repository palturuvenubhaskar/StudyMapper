import { matchPath } from 'react-router-dom';
import {
  db,
  getSubjectById,
  getTopicById,
  getLatestTopicContent,
  getQuestionBankById,
  getCodingProblem,
  getStudentProfile,
  getRoadmapForProfile,
  getSourcesForSubject,
  getAllSubjectSources,
  getUnitsForSubject,
  getTopicsForUnits,
} from '../../data/repository';

const STOP_WORDS = new Set([
  'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'a', 'an', 'of',
  'to', 'in', 'and', 'or', 'for', 'with', 'that', 'this', 'these', 'those',
  'it', 'its', 'on', 'as', 'by', 'from', 'at', 'which', 'what', 'when',
  'where', 'who', 'whom', 'why', 'how', 'can', 'could', 'would', 'should',
  'may', 'might', 'will', 'do', 'does', 'did', 'have', 'has', 'had', 'not',
  'but', 'if', 'into', 'than', 'then', 'about', 'there', 'their', 'they',
]);

/**
 * Normalize and tokenize text for offline BM25 retrieval.
 */
export const tokenize = (text) => {
  if (!text) return [];
  return String(text)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok));
};

/**
 * Split one page or passage into overlapping chunks (~600 chars, ~100 char overlap)
 * while preserving page number and source attribution.
 */
export const chunkTextWithOverlap = (text, { chunkSize = 600, overlap = 100 } = {}) => {
  const clean = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  if (clean.length <= chunkSize) return [clean];

  const chunks = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(clean.length, start + chunkSize);
    if (end < clean.length) {
      // Prefer breaking on whitespace so words are not split in half
      const lastSpace = clean.lastIndexOf(' ', end);
      if (lastSpace > start + Math.floor(chunkSize * 0.5)) {
        end = lastSpace;
      }
    }
    const piece = clean.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= clean.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks;
};

/**
 * Build page-indexed retrieval chunks from a `subject_sources` Dexie row.
 */
export const chunkDocumentPages = (source) => {
  if (!source) return [];
  let pages = [];
  if (source.pages_json) {
    try {
      const parsed = JSON.parse(source.pages_json);
      if (Array.isArray(parsed)) pages = parsed;
    } catch {
      pages = [];
    }
  }

  const chunks = [];
  pages.forEach((p, idx) => {
    const pageNum = p.page || idx + 1;
    const pieces = chunkTextWithOverlap(p.text || '');
    pieces.forEach((piece, cIdx) => {
      chunks.push({
        id: `src-${source.id}-p${pageNum}-${cIdx}`,
        kind: 'source',
        sourceId: source.id,
        subjectId: source.subject_id,
        title: source.file_name || 'Uploaded Source',
        page: pageNum,
        text: piece,
      });
    });
  });
  return chunks;
};

/**
 * Build section-indexed retrieval chunks from a topic and its `topic_contents` row.
 */
export const chunkTopicContent = (topic, contentRecord, subjectId = null) => {
  if (!topic || !contentRecord?.generated_json) return [];
  let parsed = null;
  try {
    parsed =
      typeof contentRecord.generated_json === 'string'
        ? JSON.parse(contentRecord.generated_json)
        : contentRecord.generated_json;
  } catch {
    return [];
  }
  if (!parsed || typeof parsed !== 'object') return [];

  const chunks = [];
  for (const [section, value] of Object.entries(parsed)) {
    if (section === 'topic_header' || section === 'video_queries' || !value) continue;
    let rawText = '';
    if (typeof value === 'string') {
      rawText = value;
    } else if (Array.isArray(value)) {
      rawText = value
        .map((item) => {
          if (typeof item === 'string') return item;
          if (item?.term) return `${item.term}: ${item.definition || ''}`;
          return JSON.stringify(item);
        })
        .join('\n');
    } else {
      continue;
    }

    const pieces = chunkTextWithOverlap(rawText);
    pieces.forEach((piece, cIdx) => {
      chunks.push({
        id: `topic-${topic.id}-${section}-${cIdx}`,
        kind: 'topic',
        topicId: topic.id,
        subjectId,
        title: topic.title || 'Topic Notes',
        section,
        text: piece,
      });
    });
  }
  return chunks;
};

/**
 * Rank retrieval chunks against `query` using Okapi BM25.
 * Returns up to `topK` chunks with positive relevance scores, ordered descending.
 */
export const rankChunksBM25 = (query, chunks = [], { topK = 5, k1 = 1.5, b = 0.75 } = {}) => {
  const queryTokens = tokenize(query);
  if (queryTokens.length === 0 || !Array.isArray(chunks) || chunks.length === 0) {
    return [];
  }

  const N = chunks.length;
  const docTokensList = chunks.map((c) => tokenize(`${c.title || ''} ${c.text || ''}`));
  const avgdl = docTokensList.reduce((sum, toks) => sum + toks.length, 0) / Math.max(1, N);

  const uniqueQueryTokens = Array.from(new Set(queryTokens));
  const docFreq = new Map();
  for (const qTok of uniqueQueryTokens) {
    let df = 0;
    for (const toks of docTokensList) {
      if (toks.includes(qTok)) df += 1;
    }
    docFreq.set(qTok, df);
  }

  const scored = [];
  for (let i = 0; i < N; i++) {
    const toks = docTokensList[i];
    const dl = toks.length || 1;
    const tfMap = new Map();
    for (const t of toks) {
      tfMap.set(t, (tfMap.get(t) || 0) + 1);
    }

    let score = 0;
    for (const qTok of uniqueQueryTokens) {
      const tf = tfMap.get(qTok) || 0;
      if (tf === 0) continue;
      const df = docFreq.get(qTok) || 0;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      const num = tf * (k1 + 1);
      const den = tf + k1 * (1 - b + b * (dl / avgdl));
      score += idf * (num / den);
    }

    if (score > 0) {
      scored.push({ ...chunks[i], score });
    }
  }

  scored.sort((aItem, bItem) => bItem.score - aItem.score);
  return scored.slice(0, topK);
};

/**
 * Retrieve relevant source and/or topic note chunks for a query within the given scope:
 * - 'topic': current topic's notes (+ fallback to subject sources if topic has no notes yet)
 * - 'subject': uploaded sources & topic notes across the current subject
 * - 'all': all uploaded sources & topic notes across every course
 */
export const retrieveGroundedPassages = async ({
  query,
  scope = 'subject',
  location,
  topK = 5,
} = {}) => {
  if (!query || !String(query).trim()) return [];
  const path = location?.pathname || '/';

  let activeTopic = null;
  let activeSubjectId = null;

  const topicMatch = matchPath('/topic/:topicId', path) || matchPath('/topic/:topicId/*', path);
  if (topicMatch?.params?.topicId) {
    activeTopic = await getTopicById(topicMatch.params.topicId);
    if (activeTopic?.unit_id) {
      const unit = await db.units.get(activeTopic.unit_id);
      activeSubjectId = unit?.subject_id || null;
    }
  } else {
    const subMatch = matchPath('/subject/:subjectId', path) || matchPath('/subject/:subjectId/*', path);
    if (subMatch?.params?.subjectId) {
      activeSubjectId = subMatch.params.subjectId;
    }
  }

  let candidateChunks = [];

  if (scope === 'topic' && activeTopic) {
    const content = await getLatestTopicContent(activeTopic.id);
    if (content) {
      candidateChunks = chunkTopicContent(activeTopic, content, activeSubjectId);
    }
    if (candidateChunks.length === 0 && activeSubjectId) {
      const sources = await getSourcesForSubject(activeSubjectId);
      candidateChunks = sources.flatMap(chunkDocumentPages);
    }
  } else if (scope === 'subject' && activeSubjectId) {
    const [sources, units] = await Promise.all([
      getSourcesForSubject(activeSubjectId),
      getUnitsForSubject(activeSubjectId),
    ]);
    candidateChunks.push(...sources.flatMap(chunkDocumentPages));

    if (units.length > 0) {
      const topics = await getTopicsForUnits(units.map((u) => u.id));
      const contents = await Promise.all(topics.map((t) => getLatestTopicContent(t.id)));
      topics.forEach((t, idx) => {
        if (contents[idx]) {
          candidateChunks.push(...chunkTopicContent(t, contents[idx], activeSubjectId));
        }
      });
    }
  } else {
    // 'all' scope or fallback when not inside a specific topic/subject
    const [allSources, allTopics, allContents] = await Promise.all([
      getAllSubjectSources(),
      db.topics.toArray(),
      db.topic_contents.where('is_latest').equals(1).toArray(),
    ]);
    candidateChunks.push(...allSources.flatMap(chunkDocumentPages));

    const topicById = new Map(allTopics.map((t) => [t.id, t]));
    for (const c of allContents) {
      const t = topicById.get(c.topic_id);
      if (t) candidateChunks.push(...chunkTopicContent(t, c));
    }
  }

  return rankChunksBM25(query, candidateChunks, { topK });
};

export const buildGroundedAIContext = async (location, { query = '', scope = 'subject' } = {}) => {
  const path = location?.pathname || '/';
  let context = "The student is currently browsing StudyMapper.\n";

  try {
    const profile = await getStudentProfile();
    if (profile) {
      context += `Student Profile: ${profile.branch} branch, Year ${profile.year}, Semester ${profile.semester}. Career Goal: ${profile.career_goal} (${profile.preferred_role}).\n`;
    }

    if (path === '/' || path === '/dashboard') {
      context += "They are on the main Dashboard.\n";
    } else if (path.startsWith('/flashcards')) {
      context += "They are in the Spaced Learning Hub reviewing SM-2 flashcards.\n";
    } else if (path === '/planner') {
      context += "They are viewing their Study Plan & Calendar.\n";
    } else if (path.startsWith('/subject/')) {
      const match = matchPath('/subject/:subjectId', path);
      if (match) {
        const subject = await getSubjectById(match.params.subjectId);
        if (subject) {
          context += `They are viewing the subject: ${subject.title}.\n`;
        }
      }
    } else if (path.startsWith('/topic/')) {
      const match = matchPath('/topic/:topicId', path);
      if (match) {
        const topic = await getTopicById(match.params.topicId);
        if (topic) {
          context += `They are studying a specific topic: "${topic.title}".\n`;
          try {
            const unit = await db.units.get(topic.unit_id);
            if (unit) {
              context += `This topic belongs to Unit: "${unit.title}".\n`;
            }
          } catch {
            // ignore unit lookup error
          }

          const content = await getLatestTopicContent(topic.id);
          if (content && content.generated_json) {
            context += `Here is the current topic content summary:\n${JSON.stringify(content.generated_json, null, 2).substring(0, 1200)}...\n`;
          }
        }
      }
    } else if (path.startsWith('/coding/workspace/')) {
      const match = matchPath('/coding/workspace/:problemId', path);
      if (match) {
        const problem = await getCodingProblem(match.params.problemId);
        if (problem) {
          context += `They are practicing coding. Topic: ${problem.topic}, Language: ${problem.language}, Difficulty: ${problem.difficulty}.\n`;
          context += `Problem: ${problem.title}\nStatement: ${problem.statement}\n`;
          context += `Their current code:\n\`\`\`${problem.language}\n${problem.user_code || '// No code written yet'}\n\`\`\`\n`;
        }
      }
    } else if (path.startsWith('/roadmap')) {
      context += "They are viewing their Skill Roadmap.\n";
      if (profile) {
        const roadmap = await getRoadmapForProfile(profile.id);
        if (roadmap) {
          context += `Their current roadmap is for: ${roadmap.career_goal}.\n`;
        }
      }
    } else if (path.startsWith('/placement')) {
      context += "They are in the Placement Preparation section.\n";
      if (path.includes('aptitude')) context += "Practicing Aptitude questions.\n";
      if (path.includes('technical')) context += "Practicing Technical Interview questions.\n";
      if (path.includes('hr')) context += "Practicing HR Interview questions.\n";
    } else if (path.startsWith('/qb/')) {
      const match = matchPath('/qb/:bankId', path);
      if (match) {
        const qb = await getQuestionBankById(match.params.bankId);
        if (qb) context += `They are viewing the Question Bank: ${qb.title}.\n`;
      }
    }

    const retrievedPassages = query
      ? await retrieveGroundedPassages({ query, scope, location, topK: 5 })
      : [];

    if (retrievedPassages.length > 0) {
      context += `\nGROUNDED COURSE PASSAGES (scope: ${scope}):\n`;
      context += `CITATION RULE: When your answer uses facts from these passages, cite them inline verbatim using [Source: Page N] for uploaded files (or [Source: <FileName>, Page N]) so the student can click the citation to open that page.\n`;
      retrievedPassages.forEach((p, idx) => {
        if (p.kind === 'source') {
          context += `\n[${idx + 1}] [Source: ${p.title}, Page ${p.page}]:\n${p.text}\n`;
        } else {
          context += `\n[${idx + 1}] [Topic: ${p.title} — ${p.section}]:\n${p.text}\n`;
        }
      });
    }

    return { contextText: context, retrievedPassages };
  } catch (err) {
    console.error('Error building AI context:', err);
    return { contextText: context, retrievedPassages: [] };
  }
};

export const buildAIContext = async (location, options = {}) => {
  const { contextText } = await buildGroundedAIContext(location, options);
  return contextText;
};
