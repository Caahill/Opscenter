// Small line icons for navigation (24px grid, drawn with currentColor). Decorative only:
// every icon sits next to a text label, so they are aria-hidden.
import type { ReactNode } from 'react';

const PATHS: Record<string, ReactNode> = {
  home: <path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1v-7.5Z" />,
  tasks: (
    <>
      <path d="m4.5 7 1.8 1.8L9.5 5.5" />
      <path d="m4.5 15 1.8 1.8 3.2-3.3" />
      <path d="M12.5 7.5H20M12.5 15.5H20" />
    </>
  ),
  list: (
    <>
      <path d="M9 6.5h11M9 12h11M9 17.5h11" />
      <circle cx="5" cy="6.5" r="1" />
      <circle cx="5" cy="12" r="1" />
      <circle cx="5" cy="17.5" r="1" />
    </>
  ),
  // Daily Log: a page with a clock.
  log: (
    <>
      <path d="M14 20H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h9l3 3v4" />
      <path d="M8.5 9h6M8.5 12.5h3" />
      <circle cx="17" cy="17" r="3.5" />
      <path d="M17 15.5V17l1 1" />
    </>
  ),
  // Rankings: a line climbing to the top.
  rank: (
    <>
      <path d="M4 20h16" />
      <path d="m5 16 4.5-4.5 3 3L19 8" />
      <path d="M15 8h4v4" />
    </>
  ),
  // Team dashboard: bars of a chart.
  pulse: (
    <>
      <path d="M4 20h16" />
      <rect x="5.5" y="11" width="3" height="6.5" rx="0.5" />
      <rect x="10.5" y="6" width="3" height="11.5" rx="0.5" />
      <rect x="15.5" y="13.5" width="3" height="4" rx="0.5" />
    </>
  ),
  // Weekly Plan: a calendar with a tick.
  week: (
    <>
      <rect x="4" y="5.5" width="16" height="14" rx="1.5" />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
      <path d="m9 14.5 2 2 4-4" />
    </>
  ),
  // Team MIS: a sheet with rows.
  mis: (
    <>
      <rect x="4" y="5" width="16" height="14" rx="1" />
      <path d="M4 9.5h16M4 14h16M10 5v14" />
    </>
  ),
  chat: <path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" />,
  boards: (
    <>
      <rect x="4" y="5" width="4.5" height="14" rx="1" />
      <rect x="10.25" y="5" width="4.5" height="9" rx="1" />
      <rect x="16.5" y="5" width="3.5" height="11" rx="1" />
    </>
  ),
  inbox: (
    <>
      <path d="M4 13h4l2 3h4l2-3h4" />
      <path d="M5.5 6.5 4 13v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5l-1.5-6.5A2 2 0 0 0 16.6 5H7.4a2 2 0 0 0-1.9 1.5Z" />
    </>
  ),
  clients: (
    <>
      <path d="M5 20V7a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v13" />
      <path d="M14 10h4a1 1 0 0 1 1 1v9M3.5 20h17M8 9.5h3M8 13h3M8 16.5h3" />
    </>
  ),
  billing: (
    <>
      <rect x="3.5" y="6" width="17" height="12" rx="1.5" />
      <path d="M3.5 10h17M7 14.5h3" />
    </>
  ),
  planner: (
    <>
      <rect x="4" y="5.5" width="16" height="14" rx="1.5" />
      <path d="M4 10h16M8.5 3.5v3.5M15.5 3.5v3.5" />
    </>
  ),
  capacity: <path d="M4.5 19.5V13M9.5 19.5V9M14.5 19.5v-4M19.5 19.5V5.5" />,
  leave: (
    <>
      <path d="M12 4v1.5M12 18.5V20M4 12h1.5M18.5 12H20M6.3 6.3l1.1 1.1M16.6 16.6l1.1 1.1M6.3 17.7l1.1-1.1M16.6 7.4l1.1-1.1" />
      <circle cx="12" cy="12" r="3.5" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="m15.5 15.5 4 4" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="9" r="3.2" />
      <path d="M3.5 19c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5M15.5 6.2a3 3 0 0 1 0 5.6M17.5 14.8c1.6.6 2.6 2 3 4.2" />
    </>
  ),
  teams: (
    <>
      <circle cx="12" cy="7.5" r="2.5" />
      <circle cx="5.5" cy="16" r="2.2" />
      <circle cx="18.5" cy="16" r="2.2" />
      <path d="M12 10v3M12 13l-5 1.5M12 13l5 1.5" />
    </>
  ),
  pipelines: <path d="M4 7h6l2 5h8M4 17h6l2-5" />,
  packages: (
    <>
      <path d="m12 3.5 8 4v9l-8 4-8-4v-9l8-4Z" />
      <path d="m4 7.5 8 4 8-4M12 11.5v9" />
    </>
  ),
  mail: (
    <>
      <rect x="3.5" y="5.5" width="17" height="13" rx="1.5" />
      <path d="m4 7 8 6 8-6" />
    </>
  ),
  audit: (
    <>
      <path d="M12 3.5 19 6v5.5c0 4.2-3 7.5-7 9-4-1.5-7-4.8-7-9V6l7-2.5Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  alert: <path d="M12 4.5 3.5 19.5h17L12 4.5ZM12 10v4.5M12 17v.5" />,
  bell: <path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5l1.5-1.5ZM10 20.5h4" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M6 18l1.6-1.6M16.4 7.6 18 6" />
    </>
  ),
  // Notification settings: two sliders.
  sliders: <path d="M4 8h9M17 8h3M15 5.5v5M4 16h3M11 16h9M9 13.5v5" />,
  help: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  download: <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" />,
  upload: <path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 19.5h14" />,
  file: <path d="M6.5 3.5h7l4 4v12a1 1 0 0 1-1 1h-10a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1ZM13.5 3.5v4h4M9 13h6M9 16.5h4" />,
  logout: <path d="M9.5 8V5.5a1 1 0 0 1 1-1H18a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-7.5a1 1 0 0 1-1-1V16M8 15l-3-3 3-3M5 12h9.5" />,
  open: <path d="M7 17 17 7M8.5 7H17v8.5" />,
  up: <path d="M12 20V4.5M5 11l7-7 7 7" />,
  down: <path d="M12 4v15.5M5 13l7 7 7-7" />,
  send: <path d="m20.5 3.5-17 6.8 7 3.2 3.2 7 6.8-17ZM10.5 13.5l4-4" />,
  flag: <path d="M6 20.5v-16h12l-2.5 4 2.5 4H6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  tick: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  lock: <path d="M6.5 10.5h11a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1ZM8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3M12 14.5v2.5" />,
  calendar: (
    <>
      <rect x="4" y="5.5" width="16" height="14" rx="2" />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
    </>
  ),
  folder: <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7.5Z" />,
  tag: (
    <>
      <path d="M3.5 12.2V5a1.5 1.5 0 0 1 1.5-1.5h7.2l8.3 8.3a1.5 1.5 0 0 1 0 2.1l-6.3 6.3a1.5 1.5 0 0 1-2.1 0l-8.6-8Z" />
      <circle cx="8" cy="8" r="1.3" />
    </>
  ),
  box: (
    <>
      <path d="m12 3.5 8 4v9l-8 4-8-4v-9l8-4Z" />
      <path d="m4 7.5 8 4 8-4M12 11.5v9" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  hash: <path d="M9.5 4 8 20M16 4l-1.5 16M4.5 9h15M4 15h15" />,
  check: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m8.5 12.2 2.4 2.4 4.6-4.8" />
    </>
  ),
  note: (
    <>
      <path d="M14 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8L14 3.5Z" />
      <path d="M14 3.5V8h4.5M9 12.5h6M9 16h6" />
    </>
  ),
  trash: <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.5h6.4a1.5 1.5 0 0 0 1.5-1.5l.8-12M10 11v6M14 11v6" />,
  pencil: <path d="M4 20h4L19 9a2.1 2.1 0 0 0-4-4L4 16v4ZM13.5 6.5l4 4" />,
  chevron: <path d="m9 6 6 6-6 6" />,
  paperclip: <path d="m20 11.5-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8" />,
  progress: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5V12h8.5A8.5 8.5 0 0 0 12 3.5Z" fill="currentColor" />
    </>
  ),
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 19, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {PATHS[name]}
    </svg>
  );
}
