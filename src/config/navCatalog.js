import {
  LayoutDashboard,
  Layers,
  MapPin,
  TrendingUp,
  Code2,
  Calendar,
  Mic,
  Gamepad2,
  FileText,
  MessageSquare,
  Bookmark,
  Settings,
  BookOpen,
  ClipboardCheck,
  PlusCircle,
} from 'lucide-react';

export const NAV_CATEGORIES = [
  {
    id: 'workspace',
    label: 'Workspace',
    railTitle: 'Workspace & Plan',
    icon: LayoutDashboard,
    items: [
      { name: 'Home', path: '/dashboard', icon: LayoutDashboard, tone: 'lemon' },
      { name: 'Study Plan', path: '/planner', icon: Calendar, tone: 'pink', isPlan: true },
      { name: 'Bookmarks', path: '/bookmarks', icon: Bookmark, tone: 'peach' },
    ],
  },
  {
    id: 'study',
    label: 'Capture & Study',
    railTitle: 'Capture & Study',
    icon: BookOpen,
    items: [
      { name: 'New Subject', path: '/create', icon: PlusCircle, tone: 'lemon' },
      { name: 'Live Lecture', path: '/live-lecture', icon: Mic, tone: 'teal' },
      { name: 'Flashcards', path: '/flashcards', icon: Layers, tone: 'lime' },
    ],
  },
  {
    id: 'practice',
    label: 'Practice & Exams',
    railTitle: 'Practice & Exams',
    icon: ClipboardCheck,
    items: [
      { name: 'Question Banks', path: '/qb/create', icon: ClipboardCheck, tone: 'teal' },
      { name: 'Study Arcade', path: '/arcade', icon: Gamepad2, tone: 'pink' },
      { name: 'Essay Grader', path: '/essay-grader', icon: FileText, tone: 'lime' },
      { name: 'Oral Viva', path: '/roleplay', icon: MessageSquare, tone: 'teal' },
    ],
  },
  {
    id: 'career',
    label: 'Career & Code',
    railTitle: 'Career & Code',
    icon: Code2,
    items: [
      { name: 'Skill Roadmap', path: '/roadmap', icon: MapPin, tone: 'teal' },
      { name: 'Placement Prep', path: '/placement', icon: TrendingUp, tone: 'peach' },
      { name: 'Coding Lab', path: '/coding', icon: Code2, tone: 'lime' },
      { name: 'Settings', path: '/settings', icon: Settings, tone: 'neutral' },
    ],
  },
];

export function isNavPathActive(itemPath, currentPath) {
  if (itemPath === '/dashboard') {
    return currentPath === '/dashboard';
  }
  if (itemPath === '/qb/create') {
    return (
      currentPath === '/qb/create' ||
      currentPath.startsWith('/qb/') ||
      currentPath.startsWith('/mock-exam')
    );
  }
  return currentPath === itemPath || currentPath.startsWith(itemPath + '/');
}
