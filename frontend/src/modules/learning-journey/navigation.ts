export const LEARNING_NAV = [
  {
    label: 'Learn',
    links: [
      { label: 'My Journey', path: '/journey', icon: 'MapIcon' },
      { label: 'Daily Learning', path: '/daily-session?tab=session', icon: 'CalendarDaysIcon' },
      { label: 'Learning Library', path: '/journey?tab=library', icon: 'BookOpenIcon' },
      { label: 'Practice Arena', path: '/journey?tab=practice', icon: 'CommandLineIcon' },
    ],
  },
  {
    label: 'Prepare',
    links: [
      {
        label: 'Mock Interviews',
        path: '/journey?tab=practice&mode=interview',
        icon: 'MicrophoneIcon',
      },
      { label: 'Interview Readiness', path: '/journey?tab=readiness', icon: 'ChartBarIcon' },
      { label: 'Smart Revision', path: '/journey?tab=revision', icon: 'ArrowPathIcon' },
    ],
  },
  {
    label: 'Personal',
    links: [
      { label: 'Mistake Notebook', path: '/journey?tab=mistakes', icon: 'PencilSquareIcon' },
      { label: 'Saved Concepts', path: '/journey?tab=saved', icon: 'BookmarkIcon' },
      { label: 'My Progress', path: '/daily-session?tab=progress', icon: 'ChartBarSquareIcon' },
      { label: 'Settings', path: '/config', icon: 'Cog6ToothIcon' },
    ],
  },
] as const;

export const OPEN_JOURNEY_SEARCH = 'labninja:search';
