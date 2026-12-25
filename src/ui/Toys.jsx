// Three things people have wondered about, each to take apart with one press: on the web's first screen and on the
// desktop app's Explore. Their stories are in atlas/eli5.js.
import { t } from '../i18n.js';
import '../styles/app/eli5.css';

// [project, what it is to you, the question, its drawing]
const KNOWN = [
  [
    'xai-org/x-algorithm',
    'Your X feed',
    'who picks the posts?',
    'M6 4.5h12a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-6.5L7 20v-4H6a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2ZM8.5 10.3h.01M12 10.3h.01M15.5 10.3h.01',
  ],
  [
    'CompVis/stable-diffusion',
    'AI that draws',
    'how, exactly?',
    'M20.5 3.5 10.5 13M8 13.5a3 3 0 0 1 3 3c0 2.5-2 4-7.5 4 1.8-1.2 1.5-2 1.5-4a3 3 0 0 1 3-3Z',
  ],
  [
    'signalapp/libsignal',
    'Private messages',
    'who can read them?',
    'M6 11h12v9H6ZM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 14.5v2',
  ],
];

/** @param {{ onOpen: (full: string) => void, not?: string[] }} props not: ones you've opened before */
export default function Toys({ onOpen, not = [] }) {
  return (
    <div className="wst-known wst-toys">
      {KNOWN.filter(([full]) => !not.includes(full)).map(([full, name, what, icon], i) => (
        <button key={full} type="button" onClick={() => onOpen(full)}>
          <i style={{ '--c': `var(--e5-${i + 1})` }}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d={icon} />
            </svg>
          </i>
          <b>{t(name)}</b>
          <span>{t(what)}</span>
        </button>
      ))}
    </div>
  );
}
