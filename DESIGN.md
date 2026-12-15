# StudyMapper Design System

This document captures the active StudyMapper visual design system, defining the warm editorial paper and charcoal workspace aesthetic.

---

## 1. Visual Philosophy & Surface Hierarchy

- **Crisp Editorial Slate (Light Default)**: High-legibility cool off-white paper canvas (`#f6f8fb`), crisp raised white cards (`#fafbfd` / `#ffffff`), cool hairline borders (`#dde4ee`), and a high-contrast Neutral Graphite navigation rail (`#14161b` / `#1d2027`).
- **Focused Midnight Slate (Dark Mode)**: Deep midnight slate canvas (`#0b1120`), elevated card surfaces (`#151f34`), deeper Neutral Graphite rail (`#0e1014`), and crisp cool alabaster ink (`#f1f5f9`).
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
- `--background`: `#f6f8fb`
- `--card`: `#ffffff` / `--raised`: `#fafbfd`
- `--foreground`: `#0f172a` / `--text-secondary`: `#334155` / `--muted-foreground`: `#64748b`
- `--primary`: `#0f172a` / `--primary-foreground`: `#f8fafc`
- `--sidebar`: `#14161b` / `--sidebar-foreground`: `#9ca3af`

### Dark Mode (`[data-theme='dark']`)
- `--background`: `#0b1120`
- `--card`: `#151f34` / `--raised`: `#11192c`
- `--foreground`: `#f1f5f9`
- `--primary`: `#e2e8f0` / `--primary-foreground`: `#0f172a`
- `--sidebar`: `#0e1014`

---

## 4. StudyModality Color System

Each learning modality uses a dedicated semantic palette (`--modality-*-bg`, `--modality-*-surface`, `--modality-*-ink`) for visual categorization without heavy saturation:

| Modality | Palette | Base Face (`-500`) | Primary Use |
| :--- | :--- | :--- | :--- |
| Tutor / AI Coach | Indigo / Periwinkle (`--brand-sf-pink-*`) | `#c7d2fe` | AI Coach CTA, planner highlights, mastery badges |
| Assessments / QBs | Cobalt / Cerulean (`--brand-sf-blue-*`) | `#93c5fd` | Question banks, analytics series, mock exams |
| Notes / Capture | Warm Amber / Gold (`--brand-sf-lemon-*`) | `#f7d060` | Brand mark, notes, active editor cues, "Again" recall cue |
| Practice / Progress | Emerald / Mint (`--brand-sf-lime-*`) | `#6ee7b7` | Flashcards, coding practice, pass states, "Easy" spaced-repetition action |
| Highlights / Warnings | Coral / Terracotta (`--brand-sf-peach-*`) | `#fca58a` | Editorial highlights, "Hard" SRS action, warning cues |

---

## 5. Layout & Component Rules

- **Navigation Rail**: Left `#14161b` rail ([Sidebar.jsx](src/components/Sidebar/Sidebar.jsx)) with Amber monogram + `Bitter` wordmark, integrated Quick Jump (`⌘K` / `Ctrl K`) trigger, modality-coded active rail item, Amber-accented `Study Plan` active state, initials avatar, and Light/Dark theme toggle. Responsive mobile dock (`#14161b` pill) and compact mobile header.
- **Buttons**: Pill controls (`border-radius: var(--radius-full)`). Primary CTAs always pair `--primary` with `--primary-foreground` so light and dark modes maintain accessible contrast. Destructive confirmations use `.btn-danger`.
- **On-Demand Heavy Modules**: PDF (`pdfjs-dist`), DOCX (`mammoth`), OCR (`tesseract.js`), and flowchart datasets (`roadmapData`) load asynchronously on demand, with React/Router, Firebase, Dexie, and Lucide isolated into dedicated build vendor groups in [vite.config.js](vite.config.js).
