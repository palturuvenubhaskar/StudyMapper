# Product

<!-- uizze:product-schema 1 -->

## Platform

web

## Users

College, university, and technical exam students (plus job-seeking CS/engineering graduates) preparing for semester exams, daily study sessions, spaced-repetition recall, coding interviews, and placement rounds.

## Product Purpose

StudyMapper turns raw syllabi, PDFs, DOCX files, and topic prompts into structured AI study maps, deep notes with diagrams/math/audio recaps, SM-2 spaced-repetition flashcards, mark-weighted question banks, timed mock exams, adaptive study schedules, career skill roadmaps, placement prep, and an in-browser Python coding workspace—while keeping all user study data offline-first in IndexedDB.

## Positioning

Offline-first, local-storage-guaranteed study and placement suite combining structured curriculum mapping, adaptive cram/weekly scheduling, and hands-on coding/interview rehearsal without requiring an account to start.

## Operating Context

- Desktop and mobile browsers (with PWA manifest, offline support, and keyboard shortcuts such as `Cmd/Ctrl+K`).
- Long-horizon study sessions: reading structured notes, reviewing flashcards, taking timed mock exams, running Pomodoro timers, and writing Python code against test cases.
- Local-first persistence via Dexie/IndexedDB (`src/data/db.js`) with optional Firebase authentication and proxied AI generation (`api/`).

## Capabilities and Constraints

- Routes and features to preserve across redesign: Landing (`/`), Dashboard (`/dashboard`), Login/Auth (`/login`, `/forgot-password`, `/reset-password`), Subject Creation & View (`/create`, `/subject/:subjectId`), Topic Study Notes & Podcast/Quiz/Concept Web (`/topic/:topicId`), SM-2 Flashcards (`/topic/:topicId/flashcards`), Question Banks & Mock Exams (`/qb/*`, `/mock-exam/*`), Adaptive Study Planner (`/planner`), Skill Roadmaps (`/roadmap/*`), Placement Prep (`/placement/*`), Coding Practice & Pyodide Workspace (`/coding/*`), Search (`/search`), Bookmarks (`/bookmarks`), AI Coach Panel (`AIAssistant`), Pomodoro Timer, Settings (`/settings/*`), Help/Support (`/help`, `/support`), Legal pages, and Error states.
- No fabricated metrics, fake live telemetry, or broken navigation.
- Light default: Warm Off-White (`#f7f6ef`) canvas with High-Contrast Dark Charcoal (`#171717`) app rail, plus full Dark Mode (`#191919`) toggle.

## Brand Commitments

- Name: **StudyMapper**
- Design benchmark & visual world: Reverse-engineered from StudyFetch (`https://www.studyfetch.com/`, REA Evidence `ev_a887276be4c8f405f60d9be87a55280b480cdadef09a4c7c7e51c658cf579e4d`):
  - Warm off-white paper canvas (`#f7f6ef`) and deep charcoal workspace rail (`#171717`)
  - Editorial `Bitter` display headings with italic emphasis + `Geist` / `Inter` UI + `JetBrains Mono` code/metrics
  - Five modality color accents (Pink `#f5d5ff`, Lemon `#f9f284`, Teal `#bbeef0`, Lime `#bcf887`, Peach `#ffca98`)

## Product Principles

1. **Clarity over chrome**: Crisp 1px borders and warm paper/charcoal surface contrast replace heavy blurs and gradient clutter.
2. **Modality-coded wayfinding**: Notes/capture, practice/play, assessment/tests, and planning/tutoring share consistent, recognizable color accents across marketing and workspace surfaces.
3. **Zero-friction study flow**: Every route remains keyboard-accessible, responsive down to 375px mobile, and fast to scan during multi-hour study sessions.
4. **Honest states**: Loading skeletons, empty states, inline errors, and offline indicators remain explicit and actionable.
