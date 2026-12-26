// The web version's walkthrough: the real app, with everything but one thing blurred, and a card beside it saying what
// that thing is and what to do. It starts inside a small app made for it (web/demoApp.js), already open as one
// picture, and the first thing it asks for is a press: a part → its real code → ask about it (a lesson writes itself
// and runs) → change it → a rundown of what you just did. (It used to open with three cards to read first; two in
// three people left at the first.) Only the thing to press can be pressed: the rest is behind the blur. There's
// always a way out (Skip, or Esc), and a way back if the thing to look at goes away.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../i18n.js';
import { emptyLesson, applyBlock } from '../lesson.js';
import { DEMO_NAME, DEMO_ROOT, used } from '../web.js';
import { SHOW_BLOCKS, SHOW_ID, SHOW_Q, toggleSquare } from '../web/showLesson.js';
import { fragmentRepo } from '../atlas/githubLinks.js';
import { parseRepo } from './Explore.jsx';

const PART = 'The route finder';
const FILE = 'server/findWay.js';
const $ = (sel) => /** @type {HTMLElement | null} */ (document.querySelector(sel));
const all = (sel) => /** @type {HTMLElement[]} */ ([...document.querySelectorAll(sel)]);
const withText = (sel, text) => all(sel).find((el) => el.textContent.includes(text));
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// someone who has seen it starts on Explore instead
const SEEN = 'bento.web.seen';
export const firstVisit = () => {
  try {
    const ask = new URLSearchParams(location.search);
    return (
      !fragmentRepo(location.hash) &&
      ask.get('updates') !== '1' &&
      !['repo', 'challenge', 'code', 'error', 'daily', 'design', 'puzzle', 'idea', 'play'].some(
        (k) => ask.has(k),
      ) &&
      !localStorage.getItem(SEEN)
    );
  } catch {
    return true;
  }
};
// someone who chose what to do on their first visit (their own project, an example) isn't new any more
export const seenNow = () => {
  try {
    localStorage.setItem(SEEN, '1');
  } catch {}
};
// (and the app's own first-time tips, ui/Coach.jsx, would teach the same things again: they're seen too)
const saw = () => {
  try {
    [SEEN, 'bento.coach.atlas', 'bento.coach.lesson'].forEach((k) => localStorage.setItem(k, '1'));
  } catch {}
};

// the town's picture has finished playing, and shows the way (or that there isn't one)
const stage = () => $('.desk-stage')?.textContent || '';
const found = () => /the way there/.test(stage());
const part = () => withText('.fnode, .vf-node, .fx-n', PART);
const explain = () => $('.drawer[aria-label="File"] .dr-actions .btn');

// Each step: what to look at (spot), what the card says, and how you move on: a button in the card (next), or
// pressing the thing itself (press). A step with no spot is a card in the middle, over everything.
const STEPS = [
  {
    id: 'part',
    spot: part,
    press: part,
    title: 'This is a food delivery app',
    say: 'Each box is one part of it. Press “The route finder” to see what it does.',
  },
  {
    id: 'code',
    spot: () => $('.drawer[aria-label="File"]'),
    press: explain,
    title: 'Its real code',
    say: 'This is the actual code behind that part. You can ask Bento anything about it. Try:',
    ask: SHOW_Q,
  },
  {
    id: 'lesson',
    spot: () => $('.story') || $('.desk'),
    title: 'A lesson, written for you',
    say: 'Plain words on one side, the real code on the other, and it runs right here.',
    wait: 'Bento is writing it…',
    next: 'Next',
  },
  {
    id: 'change',
    spot: () => (found() ? $('.desk-stage .cgrid') : null),
    title: 'Now change it',
    say: 'Press an orange street to close it. Its code changes, and it runs again.',
  },
  {
    id: 'changed',
    // (the code it changed and the town; a phone has room for the town)
    spot: (phone) => (phone ? $('.desk-stage .cgrid') : $('.desk')),
    title: '',
    say: 'Close more streets, or open them again. Every press changes a line of code.',
    next: 'Next',
  },
  {
    id: 'rundown',
    title: 'That’s Bento',
    rundown: [
      ['Open any app', 'from Explore, or paste a GitHub link.'],
      ['Press a part', 'to see what it does, and its code.'],
      ['Ask anything', 'like “Where are orders saved?” or “How does login work?”'],
      ['Change it', 'and watch what happens.'],
    ],
    next: 'Start exploring',
  },
];
const at$ = (id) => STEPS.findIndex((s) => s.id === id);
const R = 14;
/** the screen, then the spot with rounded corners: drawn the other way round, so with evenodd it's a hole */
const outline = ({ left: l, top: t, right: r, bottom: b }) =>
  `M0 0H${innerWidth}V${innerHeight}H0Z ` +
  `M${l + R} ${t}H${r - R}A${R} ${R} 0 0 1 ${r} ${t + R}V${b - R}A${R} ${R} 0 0 1 ${r - R} ${b}` +
  `H${l + R}A${R} ${R} 0 0 1 ${l} ${b - R}V${t + R}A${R} ${R} 0 0 1 ${l + R} ${t}Z`;

/**
 * @param {{ desk: { current: any }, openLesson: (lesson: any) => void, setLessons: (f: (ls: any[]) => any[]) => void,
 *   openAtlas: (src: any) => void, openRepo?: (full: string) => void, setPane: (pane: string) => void, goHome: () => void, onDone: () => void,
 *   phone: boolean }} props
 */
export default function Showcase(props) {
  const { desk, openLesson, setLessons, openAtlas, openRepo, setPane, goHome, onDone, phone } =
    props;
  const [own, setOwn] = useState('');
  const [at, setAt] = useState(0);
  const [box, setBox] = useState(null); // where the spot is, or null: the card in the middle
  const [lost, setLost] = useState(false); // what to look at went away: a way back instead
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState(''); // of the rider: 'found' | 'blocked' | still looking
  const [onWay, setOnWay] = useState(true); // the square you closed was one it used
  const [place, setPlace] = useState(null); // the card's position
  const card = useRef(null);
  const timers = useRef([]);
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms));
  const stop = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  const step = STEPS[at];
  const patch = (f) => setLessons((ls) => ls.map((l) => (l.id === SHOW_ID ? f(l) : l)));
  const closeSheets = () => all('.drawer .dr-x').forEach((x) => x.click());

  const open = () => {
    stop();
    closeSheets();
    setBusy(false);
    document.body.classList.add('showing');
    openAtlas({ kind: 'local', root: DEMO_ROOT, name: DEMO_NAME });
    setAt(at$('part'));
  };
  const openFile = () => {
    let tries = 0;
    const look = () => {
      const row =
        $(`.psheet [data-p="${FILE}"]`) ||
        all('.dive .file-chip').find((el) => el.textContent.startsWith(FILE));
      if (row) {
        row.click();
        // (a phone's file opens on what it's for; its code is the next tab)
        if (phone) later(() => withText('.drawer[aria-label="File"] button', 'Code')?.click(), 60);
      } else if (tries++ < 20) later(look, 80);
    };
    later(look, phone ? 30 : 250);
    setAt(at$('code'));
  };
  // the lesson writes itself, in the real lesson screen, then runs
  const write = () => {
    stop();
    closeSheets();
    setBusy(true);
    setLessons((ls) => ls.filter((l) => l.id !== SHOW_ID));
    later(
      () =>
        openLesson({
          ...emptyLesson(SHOW_Q, { mode: 'explain', lang: 'javascript', level: 'student' }),
          id: SHOW_ID,
          builtin: true,
        }),
      0,
    );
    setPane('story');
    const gap = calm() ? 30 : 420;
    SHOW_BLOCKS.forEach((block, i) =>
      later(() => patch((l) => applyBlock(l, block)), 350 + i * gap),
    );
    later(
      () => {
        patch((l) => ({ ...l, status: 'done' }));
        setBusy(false);
      },
      450 + SHOW_BLOCKS.length * gap,
    );
    setAt(at$('lesson'));
  };
  const leave = () => {
    // (where people leave it, to see which step loses them; "tour2": the one that starts on a press, from 4 Dec 2026,
    // counted apart from the one before it so the two can be compared)
    used(step.id === 'rundown' ? 'tour2-done' : `tour2-left-${step.id}`);
    stop();
    saw();
    closeSheets();
    if (at >= at$('lesson')) patch((l) => (l.status === 'done' ? l : { ...l, status: 'done' }));
    goHome();
    onDone();
  };
  // most people arrive wanting to see their own project: from the first card, a link takes them straight there
  // (counted apart from leaving, so the two can be told apart)
  const ownRepo = parseRepo(own.trim());
  const openOwn = (e) => {
    e.preventDefault();
    if (!ownRepo) return;
    used('tour2-own');
    stop();
    saw();
    closeSheets();
    onDone();
    openRepo(ownRepo);
  };
  const next = () => {
    const id = step.id;
    if (id === 'lesson') {
      // (a phone shows the lesson's story or its code and town: the town, for the next step)
      if (phone) setPane('code');
      return setAt(at + 1);
    }
    if (id === 'rundown') return leave();
    return setAt(at + 1);
  };
  const back = () => {
    setLost(false);
    if (at >= at$('lesson')) return write();
    return open();
  };

  // pressing the thing in the spot does what the card says
  useEffect(() => {
    const click = (e) => {
      const el = /** @type {HTMLElement} */ (e.target);
      if (!el?.closest || el.closest('.guide-card, .guide-back')) return;
      if (step.id === 'part' && part()?.contains(el)) openFile();
      if (step.id === 'code' && explain()?.contains(el)) {
        e.preventDefault();
        e.stopPropagation();
        write();
      }
      if (at >= at$('change') && !busy && el.matches('.desk-stage .cgrid i')) {
        const n = [...el.parentElement.children].indexOf(el);
        // (the kitchen and the door stay open)
        if (n === 0 || n === 83) return;
        const code = toggleSquare(desk.current?.getCode() || '', Math.floor(n / 12), n % 12);
        if (!code) return;
        // (the door's square is the colour of the way)
        const door = /** @type {HTMLElement} */ (el.parentElement.lastElementChild);
        setOnWay(el.style.background === door.style.background);
        desk.current.setCode(code);
        later(() => desk.current?.run(), 30);
        // the line of code it changed lights up
        later(() => {
          const rows = all('.desk-main .cm-line').filter((x) => /"[03]{12}"/.test(x.textContent));
          rows[Math.floor(n / 12)]?.animate?.(
            [{ background: 'var(--accent)' }, { background: 'transparent' }],
            { duration: 1800, easing: 'ease-out' },
          );
        }, 60);
        if (step.id === 'change') {
          used('changed');
          saw();
          setAt(at + 1);
        }
      }
    };
    document.addEventListener('click', click, true);
    return () => document.removeEventListener('click', click, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follows the step
  }, [at, busy, phone]);

  useEffect(() => {
    // (it starts inside its own small app, wherever it was asked for)
    document.body.classList.add('guiding');
    open();
    const key = (e) => e.key === 'Escape' && leaveRef.current();
    addEventListener('keydown', key);
    return () => {
      stop();
      removeEventListener('keydown', key);
      document.body.classList.remove('guiding', 'showing');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it opens
  }, []);
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  useEffect(() => {
    used(`tour2-${step.id}`);
  }, [step.id]);

  // the spot follows what to look at
  useEffect(() => {
    let away = 0;
    const { spot, id } = STEPS[at];
    const look = () => {
      setState(found() ? 'found' : /no way through/.test(stage()) ? 'blocked' : '');
      const el = spot?.(phone);
      const r = el?.getBoundingClientRect();
      const seen = r && r.width > 0 && r.bottom > 0 && r.top < innerHeight;
      away = !spot || seen || busy ? 0 : away + 1;
      setLost(away > (id === 'change' ? 80 : 30));
      const pad = 8;
      const next = seen
        ? {
            left: Math.max(4, r.left - pad),
            top: Math.max(4, r.top - pad),
            right: Math.min(innerWidth - 4, r.right + pad),
            bottom: Math.min(innerHeight - 4, r.bottom + pad),
          }
        : null;
      setBox((b) =>
        b && next && Object.keys(next).every((k) => Math.abs(next[k] - b[k]) < 1) ? b : next,
      );
    };
    look();
    const timer = setInterval(look, 100);
    return () => clearInterval(timer);
  }, [at, busy, phone]);

  // the card sits beside the spot: under it, over it, or next to it, wherever it fits whole; on a phone, at the
  // bottom of the screen (or the top, when the spot is down there)
  useLayoutEffect(() => {
    const c = card.current;
    if (!c) return;
    // (the width it has beside a spot, whatever it had at the last step; then its height at that width)
    const w = Math.min(360, innerWidth - 28);
    const was = c.style.cssText;
    Object.assign(c.style, { width: `${w}px`, right: 'auto', translate: 'none' });
    const h = c.offsetHeight;
    c.style.cssText = was;
    const m = 14;
    if (!box) return setPlace({ center: true });
    const fits = (x, y) => x >= m && y >= m && x + w <= innerWidth - m && y + h <= innerHeight - m;
    const cx = Math.max(m, Math.min(innerWidth - w - m, (box.left + box.right) / 2 - w / 2));
    const cy = Math.max(m, Math.min(innerHeight - h - m, (box.top + box.bottom) / 2 - h / 2));
    const tries = phone
      ? []
      : [
          [cx, box.bottom + m],
          [cx, box.top - h - m],
          [box.right + m, cy],
          [box.left - w - m, cy],
        ];
    const hit = tries.find(([x, y]) => fits(x, y));
    if (hit) return setPlace({ left: hit[0], top: hit[1] });
    // nowhere beside it: at the bottom or the top of the screen, on whichever side the spot isn't
    const low = (box.top + box.bottom) / 2 > innerHeight / 2;
    return setPlace({ dock: low ? 'top' : 'bottom' });
  }, [box, at, busy, phone, state]);

  const waiting = busy && step.wait;
  const title =
    step.id === 'changed'
      ? state === 'blocked'
        ? t('No way through')
        : state !== 'found'
          ? t('It’s looking again…')
          : onWay
            ? t('It found another way')
            : t('It ran again')
      : t(step.title);
  // the blur covers the screen but for a rounded hole around the spot (the same corners as the ring)
  const hole = box ? `path(evenodd, "${outline(box)}")` : undefined;
  const pos = !place
    ? { visibility: /** @type {const} */ ('hidden') }
    : place.center
      ? {}
      : place.dock
        ? {}
        : { left: place.left, top: place.top };
  return createPortal(
    <>
      <div
        className={`guide-veil ${box ? '' : 'whole'}`}
        style={{ clipPath: hole, WebkitClipPath: hole }}
        aria-hidden="true"
      />
      {box && (
        <div
          className={`guide-ring ${step.press ? 'press' : ''}`}
          aria-hidden="true"
          style={{
            left: box.left,
            top: box.top,
            width: box.right - box.left,
            height: box.bottom - box.top,
          }}
        />
      )}
      {lost ? (
        <button className="guide-back" onClick={back}>
          {t('Back to the tour')}
        </button>
      ) : (
        <div
          ref={card}
          className={`guide-card ${place?.center ? 'center' : ''} ${place?.dock ? `dock-${place.dock}` : ''}`}
          role="dialog"
          aria-live="polite"
          aria-label={title}
          style={pos}
          key={step.id}
        >
          <div className="gc-top">
            <span className="gc-n">
              {at + 1} / {STEPS.length}
            </span>
            <span className="gc-bar" aria-hidden="true">
              <i style={{ width: `${((at + 1) / STEPS.length) * 100}%` }} />
            </span>
            {step.id !== 'rundown' && (
              <button className="gc-skip" onClick={leave}>
                {t('Skip')}
              </button>
            )}
          </div>
          {title && <h2 className="gc-h">{title}</h2>}
          {waiting ? (
            <p className="gc-say gc-wait">{t(step.wait)}</p>
          ) : (
            step.say && <p className="gc-say">{t(step.say)}</p>
          )}
          {step.rundown && (
            <ol className="gc-run">
              {step.rundown.map(([k, v], i) => (
                <li key={k}>
                  <i>{i + 1}</i>
                  <span>
                    <b>{t(k)}</b> {t(v)}
                  </span>
                </li>
              ))}
            </ol>
          )}
          {step.ask && (
            <button className="gc-ask" onClick={write}>
              <span>“{t(step.ask)}”</span>
              <em aria-hidden="true">↵</em>
            </button>
          )}
          {step.id === 'rundown' && (
            <p className="gc-fine">
              {t(
                'Here, asking uses a free AI you connect. The Mac app uses the one you already have.',
              )}
            </p>
          )}
          {step.press && !step.ask && (
            <p className="gc-hint" aria-hidden="true">
              {t('Press what’s lit')}
            </p>
          )}
          {step.id === 'part' && openRepo && (
            <form className="gc-own" onSubmit={openOwn}>
              <span>{t('Or open your own:')}</span>
              <input
                value={own}
                onChange={(e) => setOwn(e.target.value)}
                placeholder="github.com/you/app"
                aria-label={t('A GitHub link to your own project')}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="go"
              />
              <button disabled={!ownRepo}>{t('Open')}</button>
            </form>
          )}
          {step.next && !waiting && (
            <div className="gc-foot">
              <button className="gc-next" onClick={next}>
                {t(step.next)}
              </button>
            </div>
          )}
        </div>
      )}
    </>,
    document.body,
  );
}
