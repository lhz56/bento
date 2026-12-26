// The first thing someone new sees on the web version: not a list of things to pick, but one already here to play with.
// A few to switch between (atlas/toys.js), told without fetching anything. WebStart.jsx puts the box for your own under it.
import { useEffect, useRef, useState } from 'react';
import { GUIDES } from '../atlas/guides.js';
import { STEP_ICONS } from '../atlas/stepIcons.js';
import { TOY_CODE } from '../atlas/toyCode.js';
import { after, TOYS as ALL, toyOf, toyStory } from '../atlas/toys.js';
import { t } from '../i18n.js';
import { showAll } from '../web.js';
import Eli5 from './atlas/eli5/Eli5.jsx';

// (as many as fit in a row)
const ROW = 5;
const STORY = new Map(
  ALL.map((x) => {
    const story = toyStory(x, GUIDES, STEP_ICONS);
    const { sha, steps } = TOY_CODE[x.full];
    const parts = story?.parts.map((part, i) => {
      const [path, from, to] = steps[i];
      return { ...part, code: { full: x.full, sha, path, from, to } };
    });
    return [x.full, { ...story, parts }];
  }),
);

/** @param {{ onOpenRepo: (full: string) => void, onPlay: (full: string) => void, onOpen?: any,
 *   start?: string | null, onBack?: () => void, first?: boolean }} props
 *   start: the one to begin with; onBack: to where it was picked; first: on a first visit
 *   onPlay: they've begun; onOpen: for the three to pick, when this couldn't load (WebStart.jsx) */
export default function FirstPlay({
  onOpenRepo,
  onPlay,
  start = null,
  onBack = undefined,
  first = true,
}) {
  const [TOYS] = useState(() => {
    const at = toyOf(start);
    return at ? [at, ...after(start, ROW - 1)] : ALL.slice(0, ROW);
  });
  // (what was pressed on the page's own copy of this screen, before the app was here: public/first.js)
  const [early] = useState(() => {
    const { go, tab } = document.documentElement.dataset;
    return { go: first && !!go, tab: first ? Math.min(Number(tab) || 0, ROW - 1) : 0 };
  });
  useEffect(() => {
    if (early.go || early.tab) onPlay(TOYS[early.tab].full);
    const gone = requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        document.getElementById('first')?.remove();
      }),
    );
    return () => cancelAnimationFrame(gone);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the app takes over
  }, []);
  const [on, setOn] = useState(early.tab);
  const room = useRef(/** @type {HTMLDivElement | null} */ (null));
  const toy = TOYS[on];
  // (the first one plays by itself; one you chose waits for you)
  const [touched, setTouched] = useState(early.go || !!early.tab);
  // (its own address while it's open, so it can be sent to someone; the one that only plays by itself has none)
  const named = !first || touched ? toy.id : null;
  useEffect(() => {
    if (!named) return undefined;
    history.replaceState(history.state, '', `${location.pathname}?play=${named}`);
    return () => {
      if (/^\?play=/.test(location.search))
        history.replaceState(history.state, '', location.pathname);
    };
  }, [named]);
  const pick = (i) => {
    setTouched(true);
    onPlay(TOYS[i].full);
    setOn(i);
  };
  const tabs = (
    <div className="fp-tabs" role="group" aria-label={t('What to take apart')}>
      {onBack && (
        <button type="button" className="fp-back" aria-label={t('Back')} onClick={onBack}>
          ←
        </button>
      )}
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
      onClickCapture={(e) =>
        /** @type {Element} */ (e.target).closest('.e5-go, .e5-next') &&
        (setTouched(true), onPlay(toy.full))
      }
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
        countAs={first ? 'eli5-first' : 'eli5'}
        countKey={toy.full}
        auto={first && !touched}
        begin={early.go}
        onCode={() => {}}
        onMode={() => {
          showAll(toy.full);
          onOpenRepo(toy.full);
        }}
        onOpenRepo={(full) => {
          const i = TOYS.findIndex((x) => x.full === full);
          if (i < 0) return onOpenRepo(full);
          onPlay(full);
          setTouched(true);
          setOn(i);
          /** @type {HTMLElement | null | undefined} */ (
            room.current?.querySelector('[aria-pressed]')
          )?.focus({ preventScroll: true });
        }}
      />
    </div>
  );
}
