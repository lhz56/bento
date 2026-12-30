// One small set of drawn icons (1.6px strokes, rounded) so the sidebar and buttons read as one family.
const PATHS = {
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 6.5V12l3.5 2.2" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M7.5 3v4M16.5 3v4M4 10h16M8 15l2.5 2.5 5-5" />
    </>
  ),
  learn: (
    <>
      <path d="M12 3.5l1.9 4.6 4.6 1.9-4.6 1.9L12 16.5l-1.9-4.6L5.5 10l4.6-1.9z" />
      <path d="M18.5 15.5l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z" />
    </>
  ),
  city: (
    <>
      <path d="M4 20V10.5h5V20M9 20V4.5h6V20M15 20v-6.5h5V20M2.5 20h19" />
      <path d="M12 8v.01M12 11.5v.01M12 15v.01" />
    </>
  ),
  explore: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M15.5 8.5l-2.2 4.8-4.8 2.2 2.2-4.8z" />
    </>
  ),
  practice: (
    <>
      <path d="M9 4.5h4.2v2.1a1.7 1.7 0 103.4 0V4.5h2.9v4.3h-2.1a1.7 1.7 0 100 3.4h2.1v7.3H4.5v-7.3h2.1a1.7 1.7 0 100-3.4H4.5V4.5z" />
    </>
  ),
  path: (
    <>
      <circle cx="6" cy="18" r="2" />
      <circle cx="18" cy="6" r="2" />
      <path d="M8 18h6.5a3.5 3.5 0 000-7h-5a3.5 3.5 0 010-7H16" />
    </>
  ),
  you: (
    <>
      <circle cx="7" cy="8" r="1.6" />
      <circle cx="17" cy="6.5" r="1.6" />
      <circle cx="12.5" cy="13" r="1.6" />
      <circle cx="6.5" cy="17.5" r="1.6" />
      <circle cx="18" cy="17" r="1.6" />
      <path d="M8.3 9l3.1 2.9M13.8 12l2.6-4.2M11.3 14.1l-3.6 2.4M13.9 13.8l2.8 2.4" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.2" />
      <path d="M15.6 15.6L20 20" />
    </>
  ),
  plus: <path d="M12 5.5v13M5.5 12h13" />,
  share: <path d="M12 15V3m-4 4 4-4 4 4M8 10H5v11h14V10h-3" />,
  tick: <path d="m5 12 4.5 4.5L19 7" />,
  refresh: <path d="M20 10a8 8 0 1 0-.7 6M20 4v6h-6" />,
  merge: (
    <>
      <circle cx="6" cy="5" r="2.25" />
      <circle cx="6" cy="19" r="2.25" />
      <circle cx="18" cy="12" r="2.25" />
      <path d="M6 7.25v9.5M6 7.25c0 4.75 5 4.75 9.75 4.75" />
    </>
  ),
  chevron: <path d="M9 6l6 6-6 6" />,
  down: <path d="M7 10l5 5 5-5" />,
  up: <path d="M7 14.5l5-5 5 5" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3.5v2.2M12 18.3v2.2M20.5 12h-2.2M5.7 12H3.5M18 6l-1.6 1.6M7.6 16.4L6 18M18 18l-1.6-1.6M7.6 7.6L6 6" />
    </>
  ),
  pull: (
    <>
      <circle cx="6" cy="5" r="2" />
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="19" r="2" />
      <path d="M6 7v10M18 17V9a4 4 0 0 0-4-4h-3m3-3-3 3 3 3" />
    </>
  ),
  folder: <path d="M3.5 7.5a2 2 0 012-2h4l2 2h7a2 2 0 012 2v7.5a2 2 0 01-2 2h-13a2 2 0 01-2-2z" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.6 2.7 2.6 14.3 0 17M12 3.5c-2.6 2.7-2.6 14.3 0 17" />
    </>
  ),
  close: <path d="M7 7l10 10M17 7L7 17" />,
  // where-to-change: something to press, its words, what runs, what it touches, and an end
  tap: (
    <>
      <path d="M9.5 11V5.8a1.6 1.6 0 013.2 0V11" />
      <path d="M12.7 10.2V9a1.6 1.6 0 013.2 0v2.2M15.9 10.6a1.6 1.6 0 013.1.4v3.1a6 6 0 01-6 6h-.6a6 6 0 01-4.9-2.6L5 14.2a1.6 1.6 0 012.5-2l2 2" />
    </>
  ),
  words: (
    <>
      <path d="M4 18l4.2-11h.6L13 18M5.6 14h6" />
      <path d="M16.5 11.5a2.5 2.5 0 112.2 3.9H20M20 11v7" />
    </>
  ),
  run: (
    <>
      <path d="M8.5 5.5l10 6.5-10 6.5z" />
    </>
  ),
  data: (
    <>
      <ellipse cx="12" cy="6.5" rx="6.5" ry="2.5" />
      <path d="M5.5 6.5v11c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5v-11M5.5 12c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5" />
    </>
  ),
  send: <path d="M4.5 12h11M11.5 6.5L17 12l-5.5 5.5M20 5v14" />,
  server: (
    <>
      <rect x="4.5" y="4.5" width="15" height="6" rx="2" />
      <rect x="4.5" y="13.5" width="15" height="6" rx="2" />
      <path d="M8 7.5h.01M8 16.5h.01" />
    </>
  ),
  stop: (
    <>
      <path d="M6 20V4.5M6 5h10.5l-2.2 3.7 2.2 3.8H6" />
    </>
  ),
  sidebar: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
      <path d="M9.5 4.5v15" />
    </>
  ),
};

export default function Icon({ name, size = 18, className = '' }) {
  return (
    <svg
      className={`icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name] || null}
    </svg>
  );
}
