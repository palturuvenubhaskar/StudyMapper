import {
  BookOpen,
  Cpu,
  GraduationCap,
  Code2,
  User,
  AlertCircle,
} from 'lucide-react';

export const HELP_CATEGORIES = [
  {
    id: 'getting-started',
    name: 'Getting Started',
    description: 'Subjects, uploads, local storage, and navigation',
    tone: 'tone-notes',
    icon: BookOpen,
  },
  {
    id: 'ai-features',
    name: 'AI Features',
    description: 'Note generation, model fallback, and Tutor Me modes',
    tone: 'tone-tutor',
    icon: Cpu,
  },
  {
    id: 'study-tools',
    name: 'Study Tools',
    description: 'Planner schedules, Pomodoro timer, flashcards, and Arcade',
    tone: 'tone-practice',
    icon: GraduationCap,
  },
  {
    id: 'coding',
    name: 'Coding Practice',
    description: 'Code runner, learning tracks, and AI feedback',
    tone: 'tone-assess',
    icon: Code2,
  },
  {
    id: 'account',
    name: 'Account & Data',
    description: 'JSON backups, theme settings, and library portability',
    tone: 'tone-neutral',
    icon: User,
  },
  {
    id: 'troubleshooting',
    name: 'Troubleshooting',
    description: 'Storage errors, rate limits, and PDF parsing recovery',
    tone: 'tone-warm',
    icon: AlertCircle,
  },
];

const CATEGORY_MAP = new Map(HELP_CATEGORIES.map((cat) => [cat.id, cat]));

export function getCategoryMeta(categoryId) {
  return CATEGORY_MAP.get(categoryId) || HELP_CATEGORIES[0];
}
