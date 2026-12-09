export { db } from './db';
import { db } from './db';
import { v4 as uuidv4 } from 'uuid';

// ========== SUBJECTS ==========
export const getAllSubjects = () => db.subjects.orderBy('created_at').reverse().toArray();

export const getSubjectById = (id) => db.subjects.get(id);

export const addSubject = (title) => {
  const subject = {
    id: uuidv4(),
    title,
    created_at: new Date().toISOString(),
    progress_percentage: 0,
  };
  return db.subjects.add(subject).then(() => subject);
};

export const updateSubject = (id, changes) => db.subjects.update(id, changes);

export const deleteSubject = async (id) => {
  const unitIds = await db.units.where('subject_id').equals(id).primaryKeys();
  const topicIds = await db.topics.where('unit_id').anyOf(unitIds).primaryKeys();

  await db.transaction('rw', [db.subjects, db.units, db.topics, db.topic_contents, db.subject_sources, db.bookmarks, db.notes, db.study_stats], async () => {
    await db.study_stats.where('topic_id').anyOf(topicIds).delete();
    await db.notes.where('topic_id').anyOf(topicIds).delete();
    await db.bookmarks.where('topic_id').anyOf(topicIds).delete();
    await db.topic_contents.where('topic_id').anyOf(topicIds).delete();
    await db.subject_sources.where('subject_id').equals(id).delete();
    await db.topics.where('unit_id').anyOf(unitIds).delete();
    await db.units.where('subject_id').equals(id).delete();
    await db.subjects.delete(id);
  });
};

// ========== UNITS ==========
export const getUnitsForSubject = (subjectId) =>
  db.units.where('subject_id').equals(subjectId).sortBy('order_index');

export const addUnit = (subjectId, title, orderIndex) => {
  const unit = {
    id: uuidv4(),
    subject_id: subjectId,
    title,
    order_index: orderIndex,
  };
  return db.units.add(unit).then(() => unit);
};

export const updateUnit = (id, changes) => db.units.update(id, changes);

export const deleteUnit = async (id) => {
  const topicIds = await db.topics.where('unit_id').equals(id).primaryKeys();

  await db.transaction('rw', [db.units, db.topics, db.topic_contents, db.bookmarks, db.notes, db.study_stats], async () => {
    await db.study_stats.where('topic_id').anyOf(topicIds).delete();
    await db.notes.where('topic_id').anyOf(topicIds).delete();
    await db.bookmarks.where('topic_id').anyOf(topicIds).delete();
    await db.topic_contents.where('topic_id').anyOf(topicIds).delete();
    await db.topics.where('unit_id').equals(id).delete();
    await db.units.delete(id);
  });
};

// ========== TOPICS ==========
export const getTopicsForUnit = (unitId) =>
  db.topics.where('unit_id').equals(unitId).sortBy('order_index');

export const getTopicsForUnits = (unitIds) =>
  db.topics.where('unit_id').anyOf(unitIds).toArray();

export const getTopicById = (id) => db.topics.get(id);

export const addTopic = (unitId, title, orderIndex) => {
  const topic = {
    id: uuidv4(),
    unit_id: unitId,
    title,
    order_index: orderIndex,
    has_content: 0,
  };
  return db.topics.add(topic).then(() => topic);
};

export const updateTopic = (id, changes) => db.topics.update(id, changes);

export const deleteTopic = async (id) => {
  await db.transaction('rw', [db.topics, db.topic_contents, db.bookmarks, db.notes, db.study_stats], async () => {
    await db.study_stats.where('topic_id').equals(id).delete();
    await db.notes.where('topic_id').equals(id).delete();
    await db.bookmarks.where('topic_id').equals(id).delete();
    await db.topic_contents.where('topic_id').equals(id).delete();
    await db.topics.delete(id);
  });
};

// ========== TOPIC CONTENT ==========
export const getLatestTopicContent = (topicId) =>
  db.topic_contents
    .where('topic_id').equals(topicId)
    .filter(c => c.is_latest === 1)
    .first();

export const saveTopicContent = async (topicId, generatedJson) => {
  const content = {
    id: uuidv4(),
    topic_id: topicId,
    generated_json: generatedJson,
    created_at: new Date().toISOString(),
    is_latest: 1,
  };
  await db.transaction('rw', [db.topic_contents, db.topics], async () => {
    await db.topic_contents.where('topic_id').equals(topicId).modify({ is_latest: 0 });
    await db.topic_contents.add(content);
    await db.topics.update(topicId, { has_content: 1 });
  });
  return content;
};

// ========== BOOKMARKS ==========
export const getBookmarksForTopic = (topicId) =>
  db.bookmarks.where('topic_id').equals(topicId).toArray();

export const getAllBookmarks = async () => {
  const bookmarks = await db.bookmarks.orderBy('created_at').reverse().toArray();
  const topics = await db.topics.bulkGet(bookmarks.map(bm => bm.topic_id));
  return bookmarks.map((bm, i) => ({ ...bm, topic_title: topics[i]?.title || 'Unknown' }));
};

export const addBookmark = (topicId, sectionId = null) => {
  const bookmark = {
    id: uuidv4(),
    topic_id: topicId,
    section_id: sectionId,
    created_at: new Date().toISOString(),
  };
  return db.bookmarks.add(bookmark).then(() => bookmark);
};

export const deleteBookmark = (id) => db.bookmarks.delete(id);

export const isTopicBookmarked = async (topicId) => {
  const count = await db.bookmarks.where('topic_id').equals(topicId).count();
  return count > 0;
};

// ========== NOTES ==========
export const getNotesForTopic = (topicId) =>
  db.notes.where('topic_id').equals(topicId).reverse().sortBy('updated_at');

export const addNote = (topicId, content) => {
  const note = {
    id: uuidv4(),
    topic_id: topicId,
    content,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  return db.notes.add(note).then(() => note);
};

export const updateNote = (id, content) =>
  db.notes.update(id, { content, updated_at: new Date().toISOString() });

export const deleteNote = (id) => db.notes.delete(id);

// ========== STUDY STATS ==========
export const recordTopicOpened = async (topicId) => {
  const existing = await db.study_stats.where('topic_id').equals(topicId).first();
  if (existing) {
    await db.study_stats.update(existing.id, {
      last_opened_at: new Date().toISOString(),
      open_count: (existing.open_count || 0) + 1,
    });
  } else {
    await db.study_stats.add({
      id: uuidv4(),
      topic_id: topicId,
      last_opened_at: new Date().toISOString(),
      open_count: 1,
    });
  }
};

export const getStudyStats = () => db.study_stats.toArray();

// ========== SEARCH ==========
export const searchAll = async (query) => {
  const q = query.toLowerCase();
  const results = [];

  const [subjects, units, topics, latestContents, notes, allQuestions] = await Promise.all([
    db.subjects.toArray(),
    db.units.toArray(),
    db.topics.toArray(),
    db.topic_contents.where('is_latest').equals(1).toArray(),
    db.notes.toArray(),
    db.questions.toArray(),
  ]);

  subjects.filter(s => s.title.toLowerCase().includes(q)).forEach(s => {
    results.push({ id: s.id, type: 'subject', title: s.title, snippet: `Subject: ${s.title}` });
  });

  const subjectById = new Map(subjects.map(s => [s.id, s]));

  units.forEach(u => {
    const subjectTitle = subjectById.get(u.subject_id)?.title || '';
    if (!u.title.toLowerCase().includes(q) && !subjectTitle.toLowerCase().includes(q)) return;
    results.push({ id: u.id, type: 'unit', title: u.title, snippet: `Unit: ${u.title}${subjectTitle ? ` (${subjectTitle})` : ''}`, parentId: u.subject_id });
  });

  const topicById = new Map(topics.map(t => [t.id, t]));
  topics.filter(t => t.title.toLowerCase().includes(q)).forEach(t => {
    results.push({ id: t.id, type: 'topic', title: t.title, snippet: `Topic: ${t.title}`, parentId: t.unit_id });
  });

  latestContents.forEach(c => {
    const raw = c.generated_json;
    const text = typeof raw === 'string' ? raw : JSON.stringify(raw || {});
    if (!text.toLowerCase().includes(q)) return;
    const topic = topicById.get(c.topic_id);
    if (!topic) return;
    results.push({ id: c.id, type: 'topic-content', title: `Content: ${topic.title}`, snippet: `Content from: ${topic.title}`, parentId: topic.id });
  });

  notes.forEach(n => {
    const content = n.content || '';
    if (!content.toLowerCase().includes(q)) return;
    const snippet = content.slice(0, 80).trim() + (content.length > 80 ? '…' : '');
    results.push({ id: n.id, type: 'note', title: 'Personal Note', snippet, parentId: n.topic_id });
  });

  allQuestions.forEach(n => {
    const text = n.text || '';
    if (!text.toLowerCase().includes(q)) return;
    const snippet = text.slice(0, 80).trim() + (text.length > 80 ? '…' : '');
    results.push({ id: n.id, type: 'question', title: 'Question', snippet, parentId: n.bank_id });
  });

  return results;
};

// ========== BULK IMPORT (for syllabus save) ==========
export const saveSyllabus = async (subject, units, topics) => {
  await db.transaction('rw', [db.subjects, db.units, db.topics], async () => {
    await db.subjects.add(subject);
    await db.units.bulkAdd(units);
    await db.topics.bulkAdd(topics);
  });
};

// ========== SUBJECT SOURCES (PDFs, slides, images, transcripts) ==========
export const saveSubjectSource = async (subjectId, { file, fileName, mimeType, pages = [] }) => {
  const resolvedName = fileName || file?.name || 'Untitled Source';
  const resolvedType = mimeType || file?.type || 'application/octet-stream';
  const cleanPages = Array.isArray(pages)
    ? pages.map((p, idx) => ({ page: p.page || idx + 1, text: String(p.text || '') }))
    : [];

  const source = {
    id: uuidv4(),
    subject_id: subjectId,
    file_name: resolvedName,
    mime_type: resolvedType,
    size_bytes: file?.size ?? 0,
    blob: file || null,
    pages_json: JSON.stringify(cleanPages),
    page_count: cleanPages.length || 1,
    created_at: new Date().toISOString(),
  };
  await db.subject_sources.add(source);
  return source;
};

export const getSourcesForSubject = async (subjectId) => {
  const list = await db.subject_sources.where('subject_id').equals(subjectId).toArray();
  return list.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
};

export const getSourceById = (sourceId) => db.subject_sources.get(sourceId);

export const getAllSubjectSources = async () => {
  const list = await db.subject_sources.toArray();
  return list.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
};

export const deleteSubjectSource = (sourceId) => db.subject_sources.delete(sourceId);

// ========== PROGRESS ==========
export const getSubjectsProgress = async (subjectIds) => {
  const progress = Object.fromEntries(subjectIds.map(id => [id, 0]));
  if (subjectIds.length === 0) return progress;

  const units = await db.units.where('subject_id').anyOf(subjectIds).toArray();
  const unitToSubject = new Map(units.map(u => [u.id, u.subject_id]));
  const topics = await db.topics.where('unit_id').anyOf([...unitToSubject.keys()]).toArray();

  const topicIdsBySubject = new Map();
  for (const t of topics) {
    const subjectId = unitToSubject.get(t.unit_id);
    if (!subjectId) continue;
    if (!topicIdsBySubject.has(subjectId)) topicIdsBySubject.set(subjectId, []);
    topicIdsBySubject.get(subjectId).push(t.id);
  }

  const studied = new Set(await db.topic_contents.where('topic_id').anyOf(topics.map(t => t.id)).uniqueKeys());
  for (const [subjectId, topicIds] of topicIdsBySubject) {
    progress[subjectId] = Math.round((topicIds.filter(id => studied.has(id)).length / topicIds.length) * 100);
  }
  return progress;
};

export const getSubjectProgress = async (subjectId) =>
  (await getSubjectsProgress([subjectId]))[subjectId] ?? 0;

// ========== QUESTION BANKS ==========
export const createQuestionBank = async (subjectId, title, questions) => {
  const bankId = uuidv4();
  await db.transaction('rw', [db.question_banks, db.questions], async () => {
    await db.question_banks.add({
      id: bankId,
      subject_id: subjectId || null,
      title,
      created_at: new Date().toISOString()
    });
    
    if (questions && questions.length > 0) {
      const qs = questions.map((q, idx) => ({
        id: uuidv4(),
        bank_id: bankId,
        text: q.text,
        marks: q.marks,
        answer: null, // to be generated later
        order_index: idx
      }));
      await db.questions.bulkAdd(qs);
    }
  });
  return bankId;
};

export const getQuestionBanksForSubject = (subjectId) => 
  db.question_banks.where('subject_id').equals(subjectId).reverse().sortBy('created_at');

export const getAllQuestionBanks = () => 
  db.question_banks.orderBy('created_at').reverse().toArray();

export const getQuestionBankById = (id) => db.question_banks.get(id);

export const getQuestionsForBank = (bankId) => 
  db.questions.where('bank_id').equals(bankId).sortBy('order_index');

export const updateQuestionBank = (id, changes) => 
  db.question_banks.update(id, changes);

export const deleteQuestionBank = async (bankId) => {
  await db.transaction('rw', [db.question_banks, db.questions], async () => {
    await db.questions.where('bank_id').equals(bankId).delete();
    await db.question_banks.delete(bankId);
  });
};

export const updateQuestionAnswer = (id, answerStr) => 
  db.questions.update(id, { answer: answerStr });

// ========== STUDENT PROFILES ==========
export const getStudentProfile = () => db.student_profiles.toCollection().first();

export const saveStudentProfile = async (profileData) => {
  const existing = await getStudentProfile();
  if (existing) {
    await db.student_profiles.update(existing.id, { ...profileData, updated_at: new Date().toISOString() });
    return existing.id;
  }
  const id = uuidv4();
  await db.student_profiles.add({ id, ...profileData, created_at: new Date().toISOString() });
  return id;
};

// ========== ROADMAPS ==========
export const getRoadmapForProfile = (profileId) =>
  db.roadmaps.where('profile_id').equals(profileId).first();

export const createRoadmap = async (profileId, title, careerGoal, skills) => {
  const roadmapId = uuidv4();
  await db.transaction('rw', [db.roadmaps, db.roadmap_skills], async () => {
    await db.roadmaps.add({ id: roadmapId, profile_id: profileId, title, career_goal: careerGoal, created_at: new Date().toISOString() });
    if (skills && skills.length > 0) {
      const items = skills.map((s, idx) => ({
        id: uuidv4(), roadmap_id: roadmapId, target_roadmap_id: s.roadmap_id || null, name: s.name, why_important: s.why_important || '',
        estimated_time: s.estimated_time || '', order_index: idx, status: 'pending', content: null
      }));
      await db.roadmap_skills.bulkAdd(items);
    }
  });
  return roadmapId;
};

export const getSkillsForRoadmap = (roadmapId) =>
  db.roadmap_skills.where('roadmap_id').equals(roadmapId).sortBy('order_index');

export const updateRoadmapSkill = (id, changes) => db.roadmap_skills.update(id, changes);

export const deleteRoadmapSkill = (id) => db.roadmap_skills.delete(id);

export const addRoadmapSkill = (roadmapId, name, orderIndex) => {
  const skill = { id: uuidv4(), roadmap_id: roadmapId, name, why_important: '', estimated_time: '', order_index: orderIndex, status: 'pending', content: null };
  return db.roadmap_skills.add(skill).then(() => skill);
};

export const deleteRoadmap = async (roadmapId) => {
  await db.transaction('rw', [db.roadmaps, db.roadmap_skills], async () => {
    await db.roadmap_skills.where('roadmap_id').equals(roadmapId).delete();
    await db.roadmaps.delete(roadmapId);
  });
};

// ========== PLACEMENT ==========
export const createPlacementSession = async (profileId, category) => {
  const id = uuidv4();
  await db.placement_sessions.add({ id, profile_id: profileId, category, created_at: new Date().toISOString() });
  return id;
};

export const savePlacementQuestions = async (sessionId, questions) => {
  const items = questions.map(q => ({
    id: uuidv4(), session_id: sessionId, category: q.category, subcategory: q.subcategory,
    question: q.question, options: q.options || null, correct_answer: q.correct_answer,
    explanation: q.explanation || '', difficulty: q.difficulty || 'Medium',
    user_answer: null, is_correct: null, time_taken: null, created_at: new Date().toISOString()
  }));
  await db.placement_questions.bulkAdd(items);
  return items;
};

export const getPlacementQuestions = (sessionId) =>
  db.placement_questions.where('session_id').equals(sessionId).toArray();

export const updatePlacementQuestion = (id, changes) => db.placement_questions.update(id, changes);

export const getPlacementStats = async (profileId) => {
  const sessions = await db.placement_sessions.where('profile_id').equals(profileId).toArray();
  const sessionIds = sessions.map(s => s.id);
  if (sessionIds.length === 0) return { aptitude: { total: 0, correct: 0 }, technical: { total: 0, practiced: 0 }, hr: { total: 0, answered: 0 } };

  const allQs = await db.placement_questions.where('session_id').anyOf(sessionIds).toArray();
  
  const aptQs = allQs.filter(q => q.category === 'aptitude' && q.user_answer !== null);
  const techQs = allQs.filter(q => q.category === 'technical');
  const hrQs = allQs.filter(q => q.category === 'hr');

  return {
    aptitude: { total: aptQs.length, correct: aptQs.filter(q => q.is_correct).length },
    technical: { total: techQs.length, practiced: techQs.filter(q => q.user_answer !== null).length },
    hr: { total: hrQs.length, answered: hrQs.filter(q => q.user_answer !== null).length }
  };
};

// ========== CODING PRACTICE ==========
export const saveCodingProblem = async (profileId, problemData) => {
  const id = uuidv4();
  const problem = {
    id, profile_id: profileId, language: problemData.language, topic: problemData.topic,
    difficulty: problemData.difficulty, title: problemData.title, statement: problemData.statement,
    constraints: problemData.constraints || '', sample_input: problemData.sample_input || '',
    sample_output: problemData.sample_output || '', explanation: problemData.explanation || '',
    hints: problemData.hints || '', test_cases: problemData.test_cases || '',
    user_code: null, ai_analysis: null, status: problemData.status || 'unsolved',
    created_at: new Date().toISOString()
  };
  await db.coding_problems.add(problem);
  return problem;
};

export const getCodingProblem = (id) => db.coding_problems.get(id);

export const updateCodingProblem = (id, changes) => db.coding_problems.update(id, changes);

export const upsertCodingProblem = async (id, profileId, problemData) => {
  const existing = await db.coding_problems.get(id);
  if (existing) {
    await db.coding_problems.update(id, problemData);
    return { ...existing, ...problemData };
  }
  const record = {
    id,
    profile_id: profileId || 'guest',
    language: problemData.language || 'Python',
    topic: problemData.topic || 'General',
    difficulty: problemData.difficulty || 'Easy',
    title: problemData.title || 'Coding Problem',
    statement: problemData.statement || '',
    constraints: problemData.constraints || '',
    sample_input: problemData.sample_input || '',
    sample_output: problemData.sample_output || '',
    explanation: problemData.explanation || '',
    hints: problemData.hints || '',
    test_cases: problemData.test_cases || '',
    user_code: problemData.user_code ?? null,
    ai_analysis: problemData.ai_analysis ?? null,
    status: problemData.status || 'unsolved',
    created_at: new Date().toISOString(),
  };
  await db.coding_problems.put(record);
  return record;
};

// Problems created before a student profile exists are stored under 'guest'.
// Always include those so a later profile never hides earlier work.
const getCodingOwnerIds = (profileId) =>
  !profileId || profileId === 'guest' ? ['guest'] : [profileId, 'guest'];

const byNewest = (a, b) =>
  String(b.created_at || '').localeCompare(String(a.created_at || ''));

export const getCodingProblems = async (profileId) => {
  const problems = await db.coding_problems
    .where('profile_id')
    .anyOf(getCodingOwnerIds(profileId))
    .toArray();
  return problems.sort(byNewest);
};

export const getCodingStats = async (profileId) => {
  const problems = await db.coding_problems
    .where('profile_id')
    .anyOf(getCodingOwnerIds(profileId))
    .toArray();
  const solved = problems.filter(p => p.status === 'solved');
  const topics = {};
  for (const p of problems) {
    if (!topics[p.topic]) topics[p.topic] = { total: 0, solved: 0 };
    topics[p.topic].total++;
    if (p.status === 'solved') topics[p.topic].solved++;
  }
  return { total: problems.length, solved: solved.length, topics };
};

// ========== AI ASSISTANT ==========
export const getAISessions = () => 
  db.ai_sessions.orderBy('updated_at').reverse().toArray();

export const createAISession = async (title = 'New Conversation') => {
  const id = uuidv4();
  const now = new Date().toISOString();
  await db.ai_sessions.add({ id, title, created_at: now, updated_at: now });
  return id;
};

export const updateAISession = (id, changes) => 
  db.ai_sessions.update(id, { ...changes, updated_at: new Date().toISOString() });

export const deleteAISession = async (sessionId) => {
  await db.transaction('rw', [db.ai_sessions, db.ai_messages], async () => {
    await db.ai_messages.where('session_id').equals(sessionId).delete();
    await db.ai_sessions.delete(sessionId);
  });
};

export const getAIMessages = (sessionId) => 
  db.ai_messages.where('session_id').equals(sessionId).sortBy('created_at');

export const addAIMessage = async (sessionId, role, content, contextMetadata = null) => {
  const message = {
    id: uuidv4(),
    session_id: sessionId,
    role,
    content,
    context_metadata: contextMetadata,
    created_at: new Date().toISOString()
  };
  
  await db.transaction('rw', [db.ai_sessions, db.ai_messages], async () => {
    await db.ai_messages.add(message);
    await db.ai_sessions.update(sessionId, { updated_at: new Date().toISOString() });
  });
  
  return message;
};

export const searchAIMessages = async (query) => {
  const q = query.toLowerCase();
  const allMessages = await db.ai_messages.toArray();
  const matched = allMessages.filter(m => m.content.toLowerCase().includes(q));
  
  // Get unique sessions for these matches
  const firstMatchBySession = new Map();
  for (const m of matched) {
    if (!firstMatchBySession.has(m.session_id)) firstMatchBySession.set(m.session_id, m);
  }

  const sessionIds = [...firstMatchBySession.keys()];
  const sessions = await db.ai_sessions.bulkGet(sessionIds);
  return sessionIds.flatMap((sessionId, i) => {
    const session = sessions[i];
    if (!session) return [];
    const m = firstMatchBySession.get(sessionId);
    return [{
      session,
      snippet: m.content.substring(0, 100) + '...',
      match_role: m.role
    }];
  });
};

// ========== AI TEACHING PLUGINS ==========
export const getAIPlugins = () =>
  db.ai_plugins.orderBy('created_at').toArray();

export const saveAIPlugin = async ({ id, name, description = '', instruction }) => {
  const trimmedName = String(name || '').trim();
  const trimmedInst = String(instruction || '').trim();
  if (!trimmedName || !trimmedInst) {
    throw new Error('Plugin name and instruction are required.');
  }

  const now = new Date().toISOString();
  if (id) {
    const existing = await db.ai_plugins.get(id);
    if (existing) {
      const updated = {
        ...existing,
        name: trimmedName,
        description: String(description || '').trim(),
        instruction: trimmedInst,
        updated_at: now,
      };
      await db.ai_plugins.put(updated);
      return updated;
    }
  }

  const plugin = {
    id: id || uuidv4(),
    name: trimmedName,
    description: String(description || '').trim(),
    instruction: trimmedInst,
    is_builtin: false,
    created_at: now,
    updated_at: now,
  };
  await db.ai_plugins.add(plugin);
  return plugin;
};

export const deleteAIPlugin = (id) => db.ai_plugins.delete(id);

// ========== LEARNING TRACKS ==========
export const getLearningTrack = async (profileId, language) => {
  return await db.learning_tracks.where({ profile_id: profileId, language }).first();
};

export const createLearningTrack = async (profileId, language) => {
  const track = {
    id: uuidv4(),
    profile_id: profileId,
    language,
    current_step: 0,
    updated_at: new Date().toISOString()
  };
  await db.learning_tracks.add(track);
  return track;
};

export const updateLearningTrack = async (trackId, changes) => {
  await db.learning_tracks.update(trackId, { ...changes, updated_at: new Date().toISOString() });
};

export const getLearningLesson = async (trackId, topic) => {
  return await db.learning_lessons.where({ track_id: trackId, topic }).first();
};

export const saveLearningLesson = async (trackId, language, topic, lessonData) => {
  const lesson = {
    id: uuidv4(),
    track_id: trackId,
    language,
    topic,
    status: 'attempted',
    created_at: new Date().toISOString(),
    ...lessonData
  };
  await db.learning_lessons.add(lesson);
  return lesson;
};

export const getLearningLessonById = async (lessonId) => {
  return await db.learning_lessons.get(lessonId);
};

export const updateLearningLesson = async (lessonId, changes) => {
  await db.learning_lessons.update(lessonId, changes);
};

// ========== STUDY PLANNER ==========
export const getStudyPlan = async (profileId) => {
  if (!profileId) return null;
  // A profile can accumulate several plan rows; always return the newest one
  // instead of whichever row Dexie happens to yield first.
  const plans = await db.study_plans.where({ profile_id: profileId }).toArray();
  if (plans.length === 0) return null;
  return plans.sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''))[0];
};

export const saveStudyPlan = async (profileId, planData) => {
  if (!profileId) return null;
  const plan_json = typeof planData === 'string' ? planData : JSON.stringify(planData);
  const existing = await getStudyPlan(profileId);
  const updated_at = new Date().toISOString();
  if (existing) {
    await db.study_plans.update(existing.id, { plan_json, updated_at });
    return { ...existing, plan_json, updated_at };
  }
  const newPlan = { id: uuidv4(), profile_id: profileId, plan_json, updated_at };
  await db.study_plans.add(newPlan);
  return newPlan;
};

export const exportUserData = async (profileId) => {
  if (!profileId) return null;
  
  const profile = await db.user_settings.where({ user_id: profileId }).first();
  const studyPlan = await getStudyPlan(profileId);
  const subjects = await db.subjects.where('created_at').reverse().toArray();
  const allQbanks = await db.question_banks.toArray();
  const allProgress = await getSubjectsProgress(subjects.map(s => s.id));

  const exportData = {
    profile,
    studyPlan,
    subjects,
    questionBanks: allQbanks,
    progress: allProgress,
    exported_at: new Date().toISOString()
  };
  
  return exportData;
};

// ========== FLASHCARDS ==========
export const getFlashcardDeckForTopic = async (topicId) => {
  return await db.flashcard_decks.where({ topic_id: topicId }).first();
};

export const createFlashcardDeck = async (topicId, title) => {
  const deck = {
    id: uuidv4(),
    topic_id: topicId,
    title,
    created_at: new Date().toISOString()
  };
  await db.flashcard_decks.add(deck);
  return deck;
};

export const deleteFlashcardDeck = async (deckId) => {
  await db.transaction('rw', [db.flashcard_decks, db.flashcards], async () => {
    await db.flashcards.where({ deck_id: deckId }).delete();
    await db.flashcard_decks.delete(deckId);
  });
};

export const saveFlashcards = async (deckId, flashcards) => {
  const today = new Date().toISOString().split('T')[0];
  const cardsToInsert = flashcards.map((card) => ({
    id: uuidv4(),
    deck_id: deckId,
    front: card.front,
    back: card.back,
    tag: card.tag || '',
    interval: card.interval ?? 0,
    repetitions: card.repetitions ?? 0,
    easiness_factor: card.easiness_factor ?? 2.5,
    next_review_date: card.next_review_date ?? today,
    last_review_date: card.last_review_date ?? null,
    created_at: new Date().toISOString(),
  }));
  await db.flashcards.bulkAdd(cardsToInsert);
  return cardsToInsert;
};

export const getFlashcardsForDeck = async (deckId) => {
  return await db.flashcards.where({ deck_id: deckId }).toArray();
};

/**
 * Aggregate all flashcard decks across subjects with SM-2 status counts
 * (New, Due Today, Learning, Mastered) for the unified Spaced Learning Hub.
 */
export const getSpacedLearningHubData = async () => {
  const [decks, allCards, topics, units, subjects] = await Promise.all([
    db.flashcard_decks.toArray(),
    db.flashcards.toArray(),
    db.topics.toArray(),
    db.units.toArray(),
    db.subjects.toArray(),
  ]);

  const today = new Date().toISOString().split('T')[0];
  const topicById = new Map(topics.map((t) => [t.id, t]));
  const unitById = new Map(units.map((u) => [u.id, u]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));

  const cardsByDeck = new Map();
  for (const card of allCards) {
    if (!cardsByDeck.has(card.deck_id)) cardsByDeck.set(card.deck_id, []);
    cardsByDeck.get(card.deck_id).push(card);
  }

  let totalCards = 0;
  let totalDue = 0;
  let totalNew = 0;
  let totalLearning = 0;
  let totalMastered = 0;

  const enrichedDecks = decks.map((deck) => {
    const cards = cardsByDeck.get(deck.id) || [];
    const topic = deck.topic_id ? topicById.get(deck.topic_id) : null;
    const unit = topic?.unit_id ? unitById.get(topic.unit_id) : null;
    const subject = unit?.subject_id ? subjectById.get(unit.subject_id) : null;

    let dueCount = 0;
    let newCount = 0;
    let learningCount = 0;
    let masteredCount = 0;

    for (const c of cards) {
      const interval = c.interval || 0;
      const isDue = !c.next_review_date || c.next_review_date <= today;
      if (isDue) dueCount += 1;

      if (interval === 0) {
        newCount += 1;
      } else if (interval >= 21) {
        masteredCount += 1;
      } else {
        learningCount += 1;
      }
    }

    totalCards += cards.length;
    totalDue += dueCount;
    totalNew += newCount;
    totalLearning += learningCount;
    totalMastered += masteredCount;

    const masteryPercent = cards.length > 0 ? Math.round((masteredCount / cards.length) * 100) : 0;

    return {
      ...deck,
      topicTitle: topic?.title || '',
      unitTitle: unit?.title || '',
      subjectId: subject?.id || null,
      subjectTitle: subject?.title || 'General',
      totalCount: cards.length,
      dueCount,
      newCount,
      learningCount,
      masteredCount,
      masteryPercent,
    };
  });

  // Sort decks with due cards first, then newest created
  enrichedDecks.sort((a, b) => {
    if (b.dueCount !== a.dueCount) return b.dueCount - a.dueCount;
    return (b.created_at || '').localeCompare(a.created_at || '');
  });

  const subjectList = Array.from(
    new Map(
      enrichedDecks
        .filter((d) => d.subjectId)
        .map((d) => [d.subjectId, { id: d.subjectId, title: d.subjectTitle }]),
    ).values(),
  );

  return {
    decks: enrichedDecks,
    subjects: subjectList,
    globalStats: {
      totalDecks: enrichedDecks.length,
      totalCards,
      dueToday: totalDue,
      newCards: totalNew,
      learningCards: totalLearning,
      masteredCards: totalMastered,
      masteryPercent: totalCards > 0 ? Math.round((totalMastered / totalCards) * 100) : 0,
    },
  };
};

/**
 * Compute subject-level readiness stats across all topics (flashcards due/mastered)
 * and question banks (mock exam average & attempts).
 */
export const getSubjectReadinessStats = async (topicIds = [], bankIds = []) => {
  const today = new Date().toISOString().split('T')[0];

  const decks =
    topicIds.length > 0
      ? await db.flashcard_decks.where('topic_id').anyOf(topicIds).toArray()
      : [];

  const deckIds = decks.map((d) => d.id);
  const cards =
    deckIds.length > 0
      ? await db.flashcards.where('deck_id').anyOf(deckIds).toArray()
      : [];

  let dueCards = 0;
  let masteredCards = 0;
  for (const c of cards) {
    if (!c.next_review_date || c.next_review_date <= today) dueCards += 1;
    if ((c.interval || 0) >= 21) masteredCards += 1;
  }

  const exams =
    bankIds.length > 0
      ? await db.mock_exams.where('bank_id').anyOf(bankIds).toArray()
      : [];

  const scoredExams = exams.filter((e) => typeof e.score === 'number');
  const mockAvg =
    scoredExams.length > 0
      ? Math.round(scoredExams.reduce((sum, e) => sum + e.score, 0) / scoredExams.length)
      : null;

  return {
    deckCount: decks.length,
    totalCards: cards.length,
    dueCards,
    masteredCards,
    examCount: exams.length,
    mockAvg,
  };
};

// ========== OFFLINE QUEUE ==========
export const offlineQueue = {
  queue: [],

  // Add an action to the queue
  enqueue: async (action, data) => {
    const entry = {
      id: uuidv4(),
      action,
      data,
      created_at: new Date().toISOString(),
      status: 'pending'
    };
    await db.xp_transactions.add({
      ...entry,
      source: 'offline_queue'
    });
    offlineQueue.queue.push(entry);
    return entry.id;
  },

  // Get all pending queued actions
  getPending: async () => {
    return await db.xp_transactions
      .where('source').equals('offline_queue')
      .orderBy('created_at')
      .toArray();
  },

  // Mark an action as synced
  markSynced: async (id) => {
    await db.xp_transactions.update(id, { status: 'synced', synced_at: new Date().toISOString() });
  },

  // Clear only synced actions
  clearSynced: async () => {
    const queued = await offlineQueue.getPending();
    const syncedIds = queued.filter(p => p.status === 'synced').map(p => p.id);
    if (syncedIds.length > 0) {
      await db.xp_transactions.bulkDelete(syncedIds);
    }
  }
};

// ========== AI ROADMAPS ==========
// NOTE: no `ai_roadmaps` table exists in the Dexie schema, so these helpers
// could never work (they threw on every call) and nothing imports them.

// ========== AUDIO RECAPS ==========
export const saveAudioRecap = async (topicId, format = 'podcast', title, chapters = [], segments = []) => {
  if (!topicId) return null;
  const existing = await db.audio_recaps
    .where({ topic_id: topicId })
    .filter((item) => item.format === format)
    .first();

  const record = {
    id: existing?.id || uuidv4(),
    topic_id: topicId,
    format,
    title: title || 'Audio Recap',
    chapters_json: JSON.stringify(chapters),
    segments_json: JSON.stringify(segments),
    created_at: new Date().toISOString(),
  };

  await db.audio_recaps.put(record);
  return {
    ...record,
    chapters,
    segments,
  };
};

export const getAudioRecapsForTopic = async (topicId) => {
  if (!topicId) return [];
  const rows = await db.audio_recaps.where({ topic_id: topicId }).toArray();
  return rows.map((row) => ({
    ...row,
    chapters: (() => { try { return JSON.parse(row.chapters_json || '[]'); } catch { return []; } })(),
    segments: (() => { try { return JSON.parse(row.segments_json || '[]'); } catch { return []; } })(),
  }));
};

// ========== LIVE LECTURES ==========
export const saveLiveLecture = async (lecture) => {
  const record = {
    id: lecture.id || uuidv4(),
    subject_id: lecture.subject_id || null,
    topic_id: lecture.topic_id || null,
    title: lecture.title || 'Live Lecture',
    transcript: lecture.transcript || '',
    segments_json: JSON.stringify(lecture.segments || []),
    bookmarks_json: JSON.stringify(lecture.bookmarks || []),
    summary_markdown: lecture.summary_markdown || '',
    duration_seconds: lecture.duration_seconds || 0,
    audio_blob: lecture.audio_blob || null,
    audio_mime: lecture.audio_mime || '',
    created_at: lecture.created_at || new Date().toISOString(),
  };
  await db.live_lectures.put(record);
  return {
    ...record,
    segments: lecture.segments || [],
    bookmarks: lecture.bookmarks || [],
  };
};

export const getAllLiveLectures = async () => {
  const rows = await db.live_lectures.orderBy('created_at').reverse().toArray();
  return rows.map((row) => ({
    ...row,
    segments: (() => { try { return JSON.parse(row.segments_json || '[]'); } catch { return []; } })(),
    bookmarks: (() => { try { return JSON.parse(row.bookmarks_json || '[]'); } catch { return []; } })(),
  }));
};

export const deleteLiveLecture = async (id) => {
  await db.live_lectures.delete(id);
};

