export const LEARNING_NAV = [
  {
    label: 'Learn',
    links: [
      { label: 'My Journey', path: '/journey', icon: 'MapIcon', tint: 'indigo' },
      { label: 'Daily Learning', path: '/daily-session?tab=session', icon: 'CalendarDaysIcon', tint: 'blue' },
      { label: 'Learning Library', path: '/journey?tab=library', icon: 'BookOpenIcon', tint: 'teal' },
      { label: 'Practice Arena', path: '/journey?tab=practice', icon: 'CommandLineIcon', tint: 'purple' },
    ],
  },
  {
    label: 'Prepare',
    links: [
      {
        label: 'Mock Interviews',
        path: '/journey?tab=practice&mode=interview',
        icon: 'MicrophoneIcon',
        tint: 'pink',
      },
      { label: 'Interview Readiness', path: '/journey?tab=readiness', icon: 'ChartBarIcon', tint: 'green' },
      { label: 'Smart Revision', path: '/journey?tab=revision', icon: 'ArrowPathIcon', tint: 'orange' },
    ],
  },
  {
    label: 'Personal',
    links: [
      { label: 'Mistake Notebook', path: '/journey?tab=mistakes', icon: 'PencilSquareIcon', tint: 'cyan' },
      { label: 'Saved Concepts', path: '/journey?tab=saved', icon: 'BookmarkIcon', tint: 'orange' },
      { label: 'My Progress', path: '/daily-session?tab=progress', icon: 'ChartBarSquareIcon', tint: 'green' },
      { label: 'Settings', path: '/config', icon: 'Cog6ToothIcon', tint: 'gray' },
    ],
  },
] as const;

export const OPEN_JOURNEY_SEARCH = 'labninja:search';
