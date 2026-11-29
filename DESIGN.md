# StudyMapper Design System

This document captures the active StudyMapper visual design system, defining the warm editorial paper and charcoal workspace aesthetic.

---

## 1. Visual Philosophy & Surface Hierarchy

- **Warm Academic Canvas (Light Default)**: High-legibility warm paper canvas (`#f7f6ef`), crisp raised white cards (`#fdfdfb` / `#ffffff`), subtle hairline borders, and a high-contrast charcoal navigation rail (`#171717`).
- **Focused Charcoal Studio (Dark Mode)**: Deep charcoal canvas (`#191919`), elevated card surfaces (`#212020`), deeper navigation rail (`#111111`), and warm alabaster ink (`#f7f6ef`).
- **Tactile Paper Craft**: Solid bordered surfaces (`1px solid var(--border)`), zero decorative `backdrop-filter` blur overlays, zero gradient text clipping (`-webkit-background-clip: text`), and zero thick (`> 1px`) structural card accent stripes.

---

## 2. Typography

Defined in [index.html](index.html) and [src/index.css](src/index.css):

| Role | Token | Font Stack | Usage |
| :--- | :--- | :--- | :--- |
| Headings & Display | `--font-heading` | `Bitter`, Georgia, serif | Page titles, landing display headers, greeting banners, section headings |
| UI & Body Copy | `--font-sans` | `Geist`, `Inter`, system sans-serif | Navigation, forms, cards, body copy, labels |
| Code & Telemetry | `--font-mono` | `JetBrains Mono`, monospace | Timers, keyboard hints (`⌘K`), test counts, code blocks |

---

## 3. Core Color Tokens

Defined in [src/index.css](src/index.css) and synchronized in [src/context/ThemeProvider.jsx](src/context/ThemeProvider.jsx):

### Light Default (`:root`)
- `--background`: `#f7f6ef`
- `--card`: `#ffffff` / `--raised`: `#fdfdfb`
- `--foreground`: `#171717` / `--text-secondary`: `#4a4946` / `--muted-foreground`: `#6e6c67`
- `--primary`: `#191919` / `--primary-foreground`: `#ffffff`
- `--sidebar`: `#171717` / `--sidebar-foreground`: `#f7f6ef`

### Dark Mode (`[data-theme='dark']`)
- `--background`: `#191919`
- `--card`: `#212020` / `--raised`: `#242220`
- `--foreground`: `#f7f6ef`
- `--primary`: `#ffffff` / `--primary-foreground`: `#171717`
- `--sidebar`: `#111111`

---

## 4. StudyMapper Modality Color System

Each learning modality uses a dedicated semantic palette (`--modality-*-bg`, `--modality-*-surface`, `--modality-*-border`, `--modality-*-ink`) for visual categorization without heavy saturation:

| Modality | Palette | Base Accent | Primary Use |
| :--- | :--- | :--- | :--- |
| Tutor / AI Coach | StudyMapper Pink (`--brand-sf-pink-*`) | `#e56bb1` | AI Coach CTA, planner highlights, mastery badges |
| Notes / Subjects | StudyMapper Blue (`--brand-sf-blue-*`) | `#65a3ec` | Subject icons, analytics series, study guides |
| Assessments / QBs | StudyMapper Lemon (`--brand-sf-lemon-*`) | `#f9f284` | Brand mark, question banks, active editor cues, "Again" recall cue |
| Practice / Progress | StudyMapper Lime (`--brand-sf-lime-*`) | `#80d65c` | Completed steps, pass states, "Easy" spaced-repetition action |
| Flashcards / Streak | StudyMapper Peach (`--brand-sf-peach-*`) | `#fc7a59` | Flashcards surface cues, streak flame, warning highlights |

---

## 5. Layout & Component Rules

- **Navigation Rail**: Left `#171717` rail ([Sidebar.jsx](src/components/Sidebar/Sidebar.jsx)) with Lemon monogram + `Bitter` wordmark, integrated Quick Jump (`⌘K` / `Ctrl K`) trigger, modality-coded active rail item, Pink `Ask AI Coach` action, initials avatar, and Light/Dark theme toggle. Responsive mobile dock (`#171717` pill) and compact mobile header.
- **Buttons**: Pill controls (`border-radius: var(--radius-full)`). Primary CTAs always pair `--primary` with `--primary-foreground` so light and dark modes maintain accessible contrast. Destructive confirmations use `.btn-danger`.
- **On-Demand Heavy Modules**: PDF (`pdfjs-dist`), DOCX (`mammoth`), OCR (`tesseract.js`), and flowchart datasets (`roadmapData`) load asynchronously on demand, with React/Router, Firebase, Dexie, and Lucide isolated into dedicated build vendor groups in [vite.config.js](vite.config.js).
