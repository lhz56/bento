// The first thing someone new sees on the web version: not a list of things to pick, but one already here to play with.
// Three to switch between (atlas/toys.js), told without fetching anything. WebStart.jsx puts the box for your own under it.
import { useRef, useState } from 'react';
import { GUIDES } from '../atlas/guides.js';
import { STEP_ICONS } from '../atlas/stepIcons.js';
import { TOYS, toyStory } from '../atlas/toys.js';
import { t } from '../i18n.js';
import { showAll } from '../web.js';
import Eli5 from './atlas/eli5/Eli5.jsx';

const STORY = new Map(TOYS.map((x) => [x.full, toyStory(x, GUIDES, STEP_ICONS)]));

/** @param {{ onOpenRepo: (full: string) => void, onPlay: () => void, onOpen?: any }} props
 *   onPlay: they've begun; onOpen: for the three to pick, when this couldn't load (WebStart.jsx) */
export default function FirstPlay({ onOpenRepo, onPlay }) {
  const [on, setOn] = useState(0);
  const room = useRef(/** @type {HTMLDivElement | null} */ (null));
  const toy = TOYS[on];
  const pick = (i) => {
    onPlay();
    setOn(i);
  };
  const tabs = (
    <div className="fp-tabs" role="group" aria-label={t('What to take apart')}>
      {TOYS.map((x, i) => (
        <button
          key={x.full}
          type="button"
          aria-pressed={i === on}
          style={{ '--c': `var(--e5-${i + 1})` }}
          onClick={() => pick(i)}
        >
          <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
            <path d={STEP_ICONS[x.icon]} />
          </svg>
          {t(x.tab)}
        </button>
      ))}
    </div>
  );
  return (
    <div
      className="fp"
      ref={room}
      onClickCapture={(e) => /** @type {Element} */ (e.target).closest('.e5-go') && onPlay()}
    >
      {tabs}
      <Eli5
        key={toy.full}
        story={/** @type {any} */ (STORY.get(toy.full))}
        name={toy.name}
        full={toy.full}
        headline={toy.head}
        like={toy.more}
        top={<></>}
        countAs="eli5-first"
        countKey={toy.full}
        onCode={() => {}}
        onMode={() => {
          showAll(toy.full);
          onOpenRepo(toy.full);
        }}
        onOpenRepo={(full) => {
          const i = TOYS.findIndex((x) => x.full === full);
          if (i < 0) return onOpenRepo(full);
          setOn(i);
          room.current?.querySelector('button')?.focus({ preventScroll: true });
        }}
      />
    </div>
  );
}
