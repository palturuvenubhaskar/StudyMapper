# StudyMapper → StudyFetch Feature & UI Upgrade Plan

> **Primary Reverse-Engineering Benchmark:** `https://www.studyfetch.com`
> **Design & Product Guardrails:** Preserve StudyMapper's offline-first IndexedDB architecture (`src/data/db.js`), existing routes (`PRODUCT.md`), and Warm Paper / Charcoal Studio design tokens (`DESIGN.md`).

---

## Mandatory Pre-Task Protocol (Run Before Starting ANY Task)

Every time you start a new task below, follow this exact sequence:

1. **Reverse-Engineer StudyFetch First:** Inspect `https://www.studyfetch.com` and the task's specific reference URL(s) (layout hierarchy, interactive controls, empty/loading/error states, copy, and user flow) before designing or editing code.
2. **Check StudyMapper Baseline:** Read the listed target files in `src/` and `api/` so new UI and logic reuse existing tokens (`src/index.css`), Dexie tables (`src/data/db.js`), AI helpers (`src/core/api/aiService.js`), and gamification hooks (`src/core/gamification/`).
3. **Execute One Task at a Time:** Complete all sub-checkboxes in the active task, run `npm run lint`, `npm run test`, and `npm run build`, and only then mark the task `[x]` in the **Progress Tracker** and its section header.

---

## Progress Tracker

### Phase 1 — Quick Wins & Core UX Upgrades
- [x] **Task 1:** Full 4-Button SM-2 Grading & Unified Spaced Learning Hub (`/flashcards`)
- [x] **Task 2:** Course-Level Tool Hub & Sub-Navigation in `SubjectView`
- [x] **Task 3:** Notes Depth, Audience Level Controls & Contextual Selection Popover ("Turn Into…")
- [x] **Task 4:** AI Coach "Spark.E" Core Modes — Socratic *Tutor Me* & Teaching Plugins

### Phase 2 — Source Workspace & Multi-Source Ingestion
- [x] **Task 5:** Persistent Source Storage & Split-Screen Source ↔ Notes Workspace
- [x] **Task 6:** Grounded Document Q&A (Client-Side RAG with Source Citations)
- [x] **Task 7:** PPTX Parsing, YouTube Transcript Ingestion & Web Article Import
- [x] **Task 8:** Interactive Calendar Grid (Day / Week / Month) & Natural-Language Scheduling

### Phase 3 — Assessment, Multimodal & Gamified Study Suite
- [x] **Task 9:** Unified Multi-Type Quiz Engine ("QuizFetch") & Exam-Format Presets
- [x] **Task 10:** Chaptered Two-Host Audio Recap Player & Persistent Mini-Player
- [x] **Task 11:** Live Lecture Recorder & Real-Time Transcript-to-Notes Pipeline
- [x] **Task 12:** Study Arcade (`/arcade`) — Match, Speed Blitz & Survival Games
- [x] **Task 13:** Rubric-Based Essay & Long-Answer Grader
- [x] **Task 14:** Interactive Roleplay & Oral Viva Simulator (with Characters/Personas)
- [x] **Task 15:** Narrated Visual Explainer Slides ("Explainer Video" Web Alternative)

---

## Phase 1 — Quick Wins & Core UX Upgrades

### Task 1: Full 4-Button SM-2 Grading & Unified Spaced Learning Hub (`/flashcards`)
- **Status:** `[x]` Complete
- **Reverse-Engineer URLs:**
  - `https://www.studyfetch.com`
  - `https://www.studyfetch.com/features/flashcards`
- **Target Files:** `src/components/FlashcardsStudy/ReviewSession.jsx`, `src/pages/TopicStudy/FlashcardsStudy.jsx`, `src/core/flashcards/srs.js`, `src/data/repository.js`, `src/App.jsx`, `src/routes/routeLoaders.js`, `src/components/Sidebar/Sidebar.jsx`
- **Checklist:**
  - [x] Inspect `https://www.studyfetch.com/features/flashcards` and `https://www.studyfetch.com` for Spaced Learning Hub layout, deck filtering, due/new/mastered counters, and card rating controls.
  - [x] Upgrade `ReviewSession.jsx` from 2-way swipe (`2`/`4`) to full 4-button SM-2 rating (**Again**, **Hard**, **Good**, **Easy**) showing computed next-review interval previews and keyboard shortcuts (`Space` flip, `1`–`4` rate).
  - [x] Build a cross-subject **Spaced Learning Hub** page at `/flashcards` aggregating all decks from `db.flashcard_decks` and `db.flashcards`.
  - [x] Show global & per-deck counts: **New**, **Due Today**, **Mastered**, plus a **Combined Multi-Deck Study Session** selector.
  - [x] Link the Dashboard `Flashcards` quick action (`Dashboard.jsx`) and Sidebar rail to `/flashcards` when reviewing across subjects.
  - [x] Verify with unit/component tests and `npm run build`.

---

### Task 2: Course-Level Tool Hub & Sub-Navigation in `SubjectView`
- **Status:** `[x]` Complete
- **Reverse-Engineer URLs:**
  - `https://www.studyfetch.com`
  - `https://www.studyfetch.com/features/notes`
  - `https://www.studyfetch.com/features/study-plan`
- **Target Files:** `src/pages/SubjectView/SubjectView.jsx`, `src/pages/SubjectView/SubjectView.css`, `src/pages/SubjectView/SubjectViewNew.css`
- **Checklist:**
  - [x] Inspect `https://www.studyfetch.com` course workspace sub-navigation (*Notes, Chat, Tutor Me, Record Lecture, Flashcards, Quiz, Practice Test, Arcade, Audio/Video, Study Plan*).
  - [x] Add a modality-coded **Course Tool Hub** bar at the top of `SubjectView.jsx` so every subject has 1-click entry points to Subject Notes, Subject Flashcards, Subject Mock Exam / Question Bank, Live Lecture Capture, Audio Recap, Arcade, and AI Coach scoped to that subject.
  - [x] Surface subject-level readiness stats (topics studied, due flashcards across units, mock exam average) cleanly above the unit accordion.
  - [x] Ensure responsive wrapping on `375px` mobile and full Light/Dark parity.
  - [x] Verify navigation flows and `npm run build`.

---

### Task 3: Notes Depth, Audience Level Controls & Contextual Selection Popover ("Turn Into…")
- **Status:** `[x]` Complete
- **Reverse-Engineer URLs:**
  - `https://www.studyfetch.com`
  - `https://www.studyfetch.com/features/notes`
- **Target Files:** `src/pages/TopicStudy/TopicStudy.jsx`, `src/pages/TopicStudy/TopicStudy.css`, `src/core/api/aiService.js`, `src/components/AIAssistant/coachBridge.js`
- **Checklist:**
  - [x] Inspect `https://www.studyfetch.com/features/notes` and `https://www.studyfetch.com` for depth toggles (*Summarized / In-Depth / Comprehensive*), skill/audience level controls, and the "Turn Into" menu.
  - [x] Add **Depth** (*Summarized*, *In-Depth*, *Comprehensive*) and **Level** (*Beginner / High School*, *Undergrad*, *Exam / Pro*) pills to `TopicStudy.jsx` and wire them into `getTopicNotesPrompt()` in `aiService.js`.
  - [x] Implement a **Contextual Selection Popover** on text selection inside `.ts-page` with quick actions: **Ask AI Coach**, **Explain Simpler (ELI5)**, **Turn Into Flashcards**, and **Quiz Me on Selection**.
  - [x] Add a top-level **"Turn Into…"** dropdown in `TopicStudy.jsx` to generate Flashcards, Quick Quiz, Audio Recap, or Concept Web from any section or full topic.
  - [x] Verify streaming generation, selection cleanup, and `npm run build`.

---

### Task 4: AI Coach "Spark.E" Core Modes — Socratic *Tutor Me* & Teaching Plugins
- **Status:** `[x]` Complete
- **Reverse-Engineer URLs:**
  - `https://www.studyfetch.com`
  - `https://www.studyfetch.com/features/sparky`
  - `https://www.studyfetch.com/features/tutor-me`
  - `https://www.studyfetch.com/features/plugins`
- **Target Files:** `src/components/AIAssistant/AIAssistant.jsx`, `src/components/AIAssistant/AIChatPanel.jsx`, `src/core/api/aiService.js`, `src/core/api/aiContextHelper.js`, `src/data/db.js`
- **Checklist:**
  - [x] Inspect `https://www.studyfetch.com/features/sparky`, `https://www.studyfetch.com/features/tutor-me`, and `https://www.studyfetch.com/features/plugins` for tutor interaction patterns, Socratic prompting, and plugin switching.
  - [x] Add a **Tutor Mode** toggle in `AIChatPanel.jsx`: **Direct Answer** vs. **Tutor Me (Socratic)** where the AI guides step-by-step with hints and verification questions before revealing answers.
  - [x] Add **Teaching Plugins / Personas** selector (e.g., *Default Coach*, *Mnemonic Maker*, *Exam Mode*, *Deep Learner*, *Feynman ELI5*) plus user-editable custom instruction plugins persisted in IndexedDB.
  - [x] Support quick-action chips inside chat messages (e.g., *"Save as Note"*, *"Make Flashcard"*, *"Quiz Me Next"*).
  - [x] Verify persistence across sessions and `npm run build`.

---

## Phase 2 — Source Workspace & Multi-Source Ingestion

### Task 5: Persistent Source Storage & Split-Screen Source ↔ Notes Workspace
- **Status:** `[x]` Complete
- **Reverse-Engineer URLs:**
  - `https://www.studyfetch.com`
  - `https://www.studyfetch.com/features/notes`
- **Target Files:** `src/data/db.js`, `src/data/repository.js`, `src/pages/CreateSubject/CreateSubject.jsx`, `src/pages/TopicStudy/TopicStudy.jsx`, `src/pages/SubjectView/SubjectView.jsx`
- **Checklist:**
  - [x] Inspect `https://www.studyfetch.com` split-screen workspace (original PDF/slides on the left, AI notes/chat/tools on the right).
  - [x] Add a `subject_sources` Dexie table in `src/data/db.js` storing source metadata, original binary/Blob (PDF/image/audio), and page-indexed extracted text chunks (`[{ page, text }]`).
  - [x] Update `CreateSubject.jsx` and `SubjectView.jsx` ("Add Material") so uploaded files are saved rather than discarded after syllabus extraction.
  - [x] Build a resizable split-screen layout in `TopicStudy.jsx` using `react-resizable-panels` (`package.json`) with a **Show/Hide Source** toggle, PDF page viewer (`pdfjs-dist`), and synchronized page jumping.
  - [x] Fallback gracefully on mobile (`<= 768px`) to a **Notes | Source** segmented tab switch.
  - [x] Verify Dexie migration, PDF rendering performance, and `npm run build`.

---

### Task 6: Grounded Document Q&A (Client-Side RAG with Source Citations)
- **Status:** `[x]` Complete
- **Reverse-Engineer URLs:**
  - `https://www.studyfetch.com`
  - `https://www.studyfetch.com/features/sparky`
- **Target Files:** `src/core/api/aiContextHelper.js`, `src/components/AIAssistant/AIChatPanel.jsx`, `src/data/repository.js`
- **Checklist:**
  - [x] Inspect `https://www.studyfetch.com/features/sparky` to see how Spark.E grounds responses in uploaded coursework and cites source passages.
  - [x] Implement a lightweight, offline-capable chunking + BM25/TF-IDF retrieval utility in `src/core/api/aiContextHelper.js` over `subject_sources` and `topic_contents`.
  - [x] Add a **Scope Selector** in `AIChatPanel.jsx` (*Current Topic*, *Current Subject Sources*, *All Courses*).
  - [x] Instruct the model to emit inline clickable citations (e.g., `[Source: Page 4]`) that jump directly to that page/section in the split-screen Source Viewer.
  - [x] Add unit tests for chunking and retrieval ranking, and verify `npm run build`.

---

### Task 7: PPTX Parsing, YouTube Transcript Ingestion & Web Article Import
- **Status:** `[x]` Complete
- **Reverse-Engineer URLs:**
  - `https://www.studyfetch.com`
  - `https://www.studyfetch.com/features/notes`
- **Target Files:** `src/core/ocr/fileParserService.js`, `src/pages/CreateSubject/CreateSubject.jsx`, `src/components/YouTubeLinker/YouTubeLinker.jsx`, `api/ingest.js` (new serverless proxy), `vite.config.js`
- **Checklist:**
  - [x] Inspect `https://www.studyfetch.com` upload modal (*Drag & drop PDF/PPTX/DOCX, Paste YouTube URL, Paste Website URL, Paste Text*).
  - [x] Add **PPTX** slide text extraction in `fileParserService.js` (parsing `ppt/slides/slide*.xml` from `.pptx` zip archives, keeping slide numbers for citations).
  - [x] Add a serverless ingestion endpoint (`api/ingest.js` + Vite dev proxy) to fetch YouTube video captions/transcripts and clean webpage article text safely without CORS issues.
  - [x] Upgrade `CreateSubject.jsx` (and Dashboard hero composer upload trigger) with tabs for **Files (PDF/PPTX/DOCX/Images)**, **YouTube Link**, **Web URL**, and **Paste Text**.
  - [x] Verify error states for videos without captions or unreachable URLs, and run `npm run build`.

---

### Task 8: Interactive Calendar Grid (Day / Week / Month) & Natural-Language Scheduling
- **Status:** `[x]` Completed
- **Reverse-Engineer URLs:**
  - `https://www.studyfetch.com`
  - `https://www.studyfetch.com/features/calendar`
  - `https://www.studyfetch.com/features/study-plan`
- **Target Files:** `src/pages/StudyPlanner/StudyPlanner.jsx`, `src/pages/StudyPlanner/CalendarViews.jsx`, `src/pages/StudyPlanner/calendarUtils.js`, `src/pages/StudyPlanner/StudyPlanner.css`, `src/core/planner/adaptivePlanner.js`, `src/core/planner/icalExport.js`, `src/core/api/aiService.js`
- **Checklist:**
  - [x] Inspect `https://www.studyfetch.com/features/calendar` and `https://www.studyfetch.com/features/study-plan` for Day/Week/Month views, Events Sidebar, color-coded tags, and AI calendar commands.
  - [x] Add **Day / Week / Month** view switchers and an **Events Sidebar** (subject filters, exam milestones, manual task creation) to `StudyPlanner.jsx`.
  - [x] Make every scheduled study block interactive: click to view micro-plan & deep-link to `/topic/:topicId` or `/topic/:topicId/flashcards`, or mark complete.
  - [x] Add a **Natural-Language Planner Bar** (e.g., *"Move Friday's OS revision to Thursday evening"* or *"Add 3 cram blocks before Monday's exam"*) that updates `study_plans` via `adaptivePlanner.js`.
  - [x] Verify `.ics` export (`icalExport.js`) stays in sync and run `npm run test` + `npm run build`.

---

## Phase 3 — Assessment, Multimodal & Gamified Study Suite

### Task 9: Unified Multi-Type Quiz Engine ("QuizFetch") & Exam-Format Presets
- **Status:** `[x]` Completed
- **Reverse-Engineer URLs:**
  - `https://www.studyfetch.com`
  - `https://www.studyfetch.com/features/quizzes`
  - `https://www.studyfetch.com/features/practice-tests`
  - `https://www.studyfetch.com/features/exam-specific`
- **Target Files:** `src/core/quiz/quizEngine.js`, `src/components/QuizEngine/QuizEngine.jsx`, `src/pages/TopicStudy/TopicStudy.jsx`, `src/components/MockExamSimulator/`, `src/core/api/aiService.js`, `src/core/analytics/weaknessDetector.js`
- **Checklist:**
  - [x] Inspect `https://www.studyfetch.com/features/quizzes`, `https://www.studyfetch.com/features/practice-tests`, and `https://www.studyfetch.com/features/exam-specific` for quiz configurator, question formats, and wrong-answer AI explanations.
  - [x] Upgrade quiz generation to support configurable **Question Types**: Multiple Choice, True/False, Fill-in-the-Blank, Short Answer, and Free Response.
  - [x] Add **Exam Style Presets** (e.g., *University Semester Exam*, *GATE / Technical CS*, *Coding Interview*, *Rapid Drill*) controlling difficulty and marking rubrics.
  - [x] Add AI grading + tailored **"Why this is right/wrong"** explanations for every missed question, feeding mistakes into `weaknessDetector.js` and offering 1-click *"Turn missed questions into Flashcards"*.
  - [x] Verify scoring accuracy and `npm run build`.

---

### Task 10: Chaptered Two-Host Audio Recap Player & Persistent Mini-Player
- **Status:** `[x]` Completed
- **Reverse-Engineer URLs:**
  - `https://www.studyfetch.com`
  - `https://www.studyfetch.com/features/audio-recap`
- **Target Files:** `src/pages/TopicStudy/TopicStudy.jsx`, `src/core/api/aiService.js`, `src/core/audio/audioRecapEngine.js`, `src/data/db.js`, `src/data/repository.js`, `src/App.jsx`, `src/components/AudioRecapPlayer/`
- **Checklist:**
  - [x] Inspect `https://www.studyfetch.com/features/audio-recap` for player controls, transcript sync, chapter jumps, and recap formats (summary, podcast dialogue, lecture).
  - [x] Upgrade `generatePodcastScriptPrompt` in `aiService.js` to return structured JSON segments: `[{ id, sectionKey, speaker, text }]` and persist generated recaps in IndexedDB.
  - [x] Build a **Chaptered Audio Recap Player** using Web Speech Synthesis (`speechSynthesis`) with distinct host voice/pitch mapping, active segment highlighting, click-to-seek transcript, and `0.75x / 1x / 1.25x / 1.5x / 2x` speed controls.
  - [x] Add a collapsible **Persistent Mini-Player** so students can keep listening while switching to flashcards or other notes.
  - [x] Verify playback pause/resume/cleanup across route changes and `npm run build`.

---

### Task 11: Live Lecture Recorder & Real-Time Transcript-to-Notes Pipeline
- **Status:** `[x]` Completed
- **Reverse-Engineer URLs:**
  - `https://www.studyfetch.com`
  - `https://www.studyfetch.com/features/live-lecture`
- **Target Files:** `src/pages/LiveLecture/LiveLecture.jsx`, `src/pages/LiveLecture/LiveLecture.css`, `src/core/audio/liveLectureEngine.js`, `src/data/db.js`, `src/data/repository.js`, `src/core/api/aiService.js`, `src/App.jsx`, `src/routes/routeLoaders.js`, `src/components/Sidebar/Sidebar.jsx`
- **Checklist:**
  - [x] Inspect `https://www.studyfetch.com/features/live-lecture` for live recording controls, real-time transcript stream, bookmarking moments, and mid-lecture Q&A.
  - [x] Build a browser-native **Live Lecture Recorder** using `MediaRecorder` + `SpeechRecognition` (with clear browser-support fallback and manual audio file upload support).
  - [x] Include **Live Bookmark / "Flag Important"** buttons and a live **Ask AI About What Was Just Said** drawer using the rolling transcript buffer.
  - [x] On stop, store the audio/transcript in IndexedDB and stream it into StudyMapper's structured Topic Notes + Flashcards + Summary pipeline.
  - [x] Verify permissions handling, mic error states, and `npm run build`.

---

### Task 12: Study Arcade (`/arcade`) — Match, Speed Blitz & Survival Games
- **Status:** `[x]` Completed
- **Reverse-Engineer URLs:**
  - `https://www.studyfetch.com`
  - `https://www.studyfetch.com/features/arcade`
- **Target Files:** `src/pages/Arcade/Arcade.jsx`, `src/pages/Arcade/Arcade.css`, `src/core/arcade/arcadeEngine.js`, `src/App.jsx`, `src/routes/routeLoaders.js`, `src/components/Sidebar/Sidebar.jsx`, `src/core/gamification/xpEngine.js`, `src/data/db.js`
- **Checklist:**
  - [x] Inspect `https://www.studyfetch.com/features/arcade` for game selection cards, timers, combo multipliers, high scores, and mode selectors (*Speed Round, Deep Dive*, etc.).
  - [x] Create `/arcade` powered by any selected Subject, Unit, or Flashcard Deck (`db.flashcards` + `db.questions`).
  - [x] Implement 3 fast, tactile study games:
    1. **Term ↔ Definition Match** (timed pair-clearing board)
    2. **Speed Blitz** (60-second rapid-fire True/False & MCQ with streak multiplier)
    3. **Survival / Boss Rush** (3 lives, escalating difficulty)
  - [x] Persist personal best scores in IndexedDB and award XP / streak / daily quest progress via `xpEngine.js`, `dailyQuests.js`, and `streakTracker.js`.
  - [x] Verify keyboard accessibility, mobile responsiveness, and `npm run build`.

---

### Task 13: Rubric-Based Essay & Long-Answer Grader
- **Status:** `[x]` Completed
- **Reverse-Engineer URLs:**
  - `https://www.studyfetch.com`
  - `https://www.studyfetch.com/features/assignment-grader`
- **Target Files:** `src/pages/EssayGrader/EssayGrader.jsx`, `src/pages/EssayGrader/EssayGrader.css`, `src/core/quiz/essayGraderEngine.js`, `src/core/api/aiService.js`, `src/data/db.js`, `src/App.jsx`, `src/routes/routeLoaders.js`, `src/components/Sidebar/Sidebar.jsx`
- **Checklist:**
  - [x] Inspect `https://www.studyfetch.com/features/assignment-grader` for prompt/rubric input, inline feedback highlights, criterion breakdown, and non-rewriting coaching style.
  - [x] Build an **Essay & Exam Answer Grader** where students paste a prompt/question, optional rubric (or mark allocation like 5m / 10m / 15m), and their draft answer (or upload PDF/DOCX).
  - [x] Return structured criterion scores (Clarity, Structure, Technical Accuracy, Completeness), specific inline improvement suggestions, and actionable next-step edits without auto-writing the essay.
  - [x] Save graded drafts in IndexedDB for revision history and score comparison.
  - [x] Verify JSON parsing resilience and `npm run build`.

---

### Task 14: Interactive Roleplay & Oral Viva Simulator (with Characters/Personas)
- **Status:** `[x]` Completed
- **Reverse-Engineer URLs:**
  - `https://www.studyfetch.com`
  - `https://www.studyfetch.com/features/roleplay`
  - `https://www.studyfetch.com/features/characters`
  - `https://www.studyfetch.com/features/call-sparky`
- **Target Files:** `src/pages/Roleplay/Roleplay.jsx`, `src/pages/Roleplay/Roleplay.css`, `src/core/roleplay/roleplayEngine.js`, `src/core/api/aiService.js`, `src/data/db.js`, `src/App.jsx`, `src/routes/routeLoaders.js`, `src/components/Sidebar/Sidebar.jsx`
- **Checklist:**
  - [x] Inspect `https://www.studyfetch.com/features/roleplay`, `https://www.studyfetch.com/features/characters`, and `https://www.studyfetch.com/features/call-sparky` for scenario setup, persona selection, and voice-to-voice interaction.
  - [x] Build a **Subject Roleplay & Oral Viva Mode** grounded in the user's subject/topic notes with scenarios: *Oral Viva Examiner*, *Teach-Back (Feynman Student)*, *Case Study Defense*, and *Debate Challenger*.
  - [x] Support optional **Voice Input (`SpeechRecognition`) + Voice Output (`speechSynthesis`)** for hands-free call-style rehearsal.
  - [x] Generate an end-of-session **Performance Debrief** highlighting concepts explained well vs. gaps to review.
  - [x] Verify graceful fallback to text-only mode when mic/speech APIs are unavailable and run `npm run build`.

---

### Task 15: Narrated Visual Explainer Slides ("Explainer Video" Web Alternative)
- **Status:** `[x]` Completed
- **Reverse-Engineer URLs:**
  - `https://www.studyfetch.com`
  - `https://www.studyfetch.com/features/explainer-video`
  - `https://www.studyfetch.com/features/sparky-visuals`
- **Target Files:** `src/pages/TopicStudy/TopicStudy.jsx`, `src/components/AIAssistant/AIChatPanel.jsx`, `src/components/MarkdownRenderer/MermaidRenderer.jsx`, `src/core/api/aiService.js`, `src/core/audio/explainerEngine.js`, `src/components/ExplainerPlayer/`
- **Checklist:**
  - [x] Inspect `https://www.studyfetch.com/features/explainer-video` and `https://www.studyfetch.com/features/sparky-visuals` for visual lesson pacing, diagram callouts, and narration flow.
  - [x] Add an AI storyboard prompt in `aiService.js` generating 5–8 visual slides (`{ title, keyPoints, mermaidOrSvgVisual, narration, durationHint }`) from any topic or selection.
  - [x] Build an **Interactive Explainer Slide Player** synced to Web Speech TTS narration with auto-advance, timeline scrubbing, slide captions, and Mermaid/KaTeX rendering.
  - [x] Add an **"Explain Visually"** button in `TopicStudy.jsx` and `AIChatPanel.jsx` to generate on-demand visual diagrams + step-by-step breakdowns.
  - [x] Verify layout on desktop and mobile (`375px`) and run `npm run lint`, `npm run test`, and `npm run build`.
