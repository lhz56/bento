// ELI5: a project you can play with, for someone who has never seen code. It comes apart in front of you, you press
// something and follow it down through the layers and back, then break it, then mend it. The words are in
// atlas/eli5.js; the block is Block.jsx.
import { useEffect, useMemo, useRef, useState } from 'react';
import { missing } from '../../../atlas/eli5.js';
import { STEP_ICONS } from '../../../atlas/stepIcons.js';
import { after } from '../../../atlas/toys.js';
import { used, usedOnce } from '../../../web.js';
import Block, { TONE } from './Block.jsx';
import Lines, { LinesLink } from './Lines.jsx';
import Sense from './Sense.jsx';
import '../../../styles/app/eli5.css';

/** ELI5 or everything: the one switch, on both pages @param {{ on: boolean, set: (on: boolean) => void }} props */
export function ModeSwitch({ on, set }) {
  return (
    <div className="e5-mode" role="group" aria-label="How much to show">
      <button type="button" aria-pressed={on} onClick={() => on || set(true)}>
        ELI5
      </button>
      <button type="button" aria-pressed={!on} onClick={() => on && set(false)}>
        Full details
      </button>
    </div>
  );
}

/**
 * @param {{ story: import('../../../atlas/eli5.js').Story, name: string, full?: string | null, avatar?: string | null,
 *   headline: string, like?: string | null, onMode: (on: boolean) => void, onCode: (part: any) => void,
 *   onOpenRepo?: (full: string) => void, countKey: string, extra?: any, top?: any,
 *   countAs?: string, auto?: boolean, begin?: boolean }} props
 *   begin: its button was pressed before the app was there to answer
 *   auto: it sets off by itself, down and back up once, until you press anything
 *   top: what goes over the headline instead of the project's name and the switch
 */
export default function Eli5({
  story: told,
  name,
  full,
  avatar,
  headline,
  like,
  onMode,
  onCode,
  onOpenRepo,
  countKey,
  extra = null,
  top = null,
  countAs = 'eli5',
  auto = false,
  begin = false,
}) {
  // look → follow → break → mend → done
  const [phase, setPhase] = useState('look');
  const [at, setAt] = useState(-1);
  const [out, setOut] = useState(/** @type {number | null} */ (null));
  const [pulled, setPulled] = useState(/** @type {number[]} */ ([]));
  const [lost, setLost] = useState(/** @type {number | null} */ (null));
  const [wrong, setWrong] = useState(/** @type {number | null} */ (null));
  const turn = useRef(0);
  const [real, setReal] = useState(false);
  const [playing, setPlaying] = useState(
    () => auto && !matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  // (the words on the button can arrive a moment late, but a story never changes once it has begun)
  const kept = useRef(told);
  if (phase === 'look') kept.current = told;
  const story = kept.current;
  const n = story.parts.length;
  const parts = useMemo(
    () =>
      story.parts.map((x) => ({
        ...x,
        icon: /^M/.test(x.icon) ? x.icon : STEP_ICONS[x.icon] || STEP_ICONS.gear,
      })),
    [story],
  );
  const card = useRef(/** @type {HTMLDivElement | null} */ (null));
  const say = (what) => usedOnce(`${countAs}-${what}`, countKey);
  useEffect(() => {
    say('open');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- counted once, when it's first shown
  }, []);
  // each new thing said takes the focus, so a keyboard or a screen reader carries on from there
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    // (never while it plays by itself: that would pull you away from what you're doing)
    if (playing) return;
    card.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- taking over isn't something new being said
  }, [phase, at, out, wrong]);

  const go = (i) => {
    // (the code made it longer, and may have been scrolled to)
    if (real) card.current?.closest('.wst')?.scrollTo({ top: 0 });
    setReal(false);
    setAt(i);
    if (i === n) say('end');
  };
  const press = () => {
    say('press');
    setPhase('follow');
    go(0);
  };
  useEffect(() => {
    if (begin) press();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  }, []);
  // by itself: a moment to read each stop, and it waits at the end for you
  const stopping = useRef(false);
  const pause = (i) => 1700 + parts[i].say.length * 46;
  useEffect(() => {
    if (!playing) return undefined;
    if (phase === 'follow' && at >= n) {
      say('auto-end');
      setPlaying(false);
      return undefined;
    }
    let timer = 0;
    const on = () => {
      clearTimeout(timer);
      if (document.hidden) return;
      const wait = phase === 'look' ? 2600 : pause(at);
      timer = window.setTimeout(() => {
        if (stopping.current) return;
        setPhase('follow');
        setAt(at + 1);
      }, wait);
    };
    on();
    document.addEventListener('visibilitychange', on);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', on);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one step at a time
  }, [playing, phase, at]);
  const take = () => {
    if (!playing) return;
    stopping.current = true;
    say('take');
    setPlaying(false);
  };
  const toBreak = () => {
    say('break');
    setPhase('break');
    setOut(null);
    setAt(-1);
  };
  const pull = (i) => {
    if (out === i) return setOut(null);
    say('pull');
    setOut(i);
    setPulled((was) => (was.includes(i) ? was : [...was, i]));
  };
  const toMend = () => {
    say('mend');
    setOut(null);
    setWrong(null);
    setLost(missing(story, pulled, turn.current));
    setPhase('mend');
  };
  const mend = (i) => {
    if (i !== lost) return setWrong(i);
    say('done');
    turn.current += 1;
    setWrong(null);
    setPhase('done');
    setAt(n);
  };
  const again = () => {
    setPhase('look');
    setAt(-1);
    setOut(null);
    setPulled([]);
    setLost(null);
    setWrong(null);
  };
  const back = () => (at > 0 ? go(at - 1) : again());
  useEffect(() => {
    if (phase !== 'follow') return undefined;
    const keys = (e) => {
      if (e.target.closest?.('input, textarea, .drawer') || document.querySelector('.drawer'))
        return;
      if (e.key === 'ArrowRight' && at < n) go(at + 1);
      else if (e.key === 'ArrowLeft') back();
    };
    addEventListener('keydown', keys);
    return () => removeEventListener('keydown', keys);
  });

  const part = at >= 0 && at < n ? parts[at] : null;
  const tone = (i) => ({ '--c': TONE[i % TONE.length] });
  const STAGES = ['follow', 'break', 'mend'];
  const stage = STAGES.indexOf(phase === 'done' ? 'mend' : phase);

  let body;
  if (phase === 'look')
    body = (
      <>
        <button type="button" className="e5-go" onClick={press}>
          <span aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20">
              <path d={STEP_ICONS.tap} />
            </svg>
          </span>
          {story.press}
        </button>
        <p className="e5-hint">and follow what happens inside</p>
      </>
    );
  else if (part)
    body = (
      <>
        <p className="e5-k" style={tone(at)}>
          Stop {at + 1} of {n}
        </p>
        <h2>{part.name}</h2>
        <p className="e5-say">{part.say}</p>
        {part.real && (
          <div className="e5-real">
            <button
              type="button"
              className="link"
              aria-expanded={real}
              onClick={() => {
                if (!real && part.code) say('code');
                setReal(!real);
              }}
            >
              {real ? 'Hide the real words' : 'What programmers call it'}
            </button>
            {real && part.code && <LinesLink code={part.code} />}
            {real && (
              <p>
                {part.real}{' '}
                {part.p && (
                  <button
                    type="button"
                    className="link"
                    onClick={() => {
                      say('code');
                      onCode(part);
                    }}
                  >
                    See its code
                  </button>
                )}
              </p>
            )}
            {real && part.code && <Lines code={part.code} />}
          </div>
        )}
        <div className="e5-acts">
          <button type="button" className="e5-back" aria-label="Back" onClick={back}>
            ←
          </button>
          <button
            type="button"
            className="btn e5-next"
            style={/** @type {any} */ ({ '--wait': `${pause(at)}ms` })}
            onClick={() => go(at + 1)}
          >
            {at + 1 === n ? 'And back up to you' : 'Then what?'}
          </button>
          {playing && (
            <button type="button" className="e5-pause" aria-label="Pause" onClick={take}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path d="M9 6v12M15 6v12" />
              </svg>
            </button>
          )}
        </div>
      </>
    );
  else if (phase === 'follow')
    body = (
      <>
        <p className="e5-k">Back with you</p>
        <h2>{story.end}</h2>
        <p className="e5-say">
          One trip: {n} layers down, and back up to you. Now see why each one is there.
        </p>
        <div className="e5-acts">
          <button type="button" className="e5-back" aria-label="Back" onClick={back}>
            ←
          </button>
          <button type="button" className="btn e5-next" onClick={toBreak}>
            Break it
          </button>
        </div>
      </>
    );
  else if (phase === 'break')
    body =
      out == null ? (
        <>
          <p className="e5-k">Break it</p>
          <h2>{pulled.length ? 'Good as new. Pull out another?' : 'Pull out any layer.'}</h2>
          <p className="e5-say">
            {pulled.length
              ? 'Or see if you can fix one yourself.'
              : 'Tap one, and see what stops working.'}
          </p>
          {pulled.length > 0 && (
            <div className="e5-acts">
              <button type="button" className="btn e5-next" onClick={toMend}>
                Let me fix one
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="e5-k" style={tone(out)}>
            Without “{parts[out].name}”
          </p>
          <h2>{parts[out].off}</h2>
          <div className="e5-acts">
            <button type="button" className="btn ghost" onClick={() => setOut(null)}>
              Put it back
            </button>
            <button type="button" className="btn e5-next" onClick={toMend}>
              Let me fix one
            </button>
          </div>
        </>
      );
  else if (phase === 'mend' && lost != null)
    body = (
      <>
        <p className="e5-k">Your turn: something’s missing</p>
        <h2>{parts[lost].off}</h2>
        {wrong == null ? (
          <p className="e5-say">Tap the layer that would fix it.</p>
        ) : (
          <p className="e5-say e5-no" key={wrong}>
            Not “{parts[wrong].name}”. {parts[wrong].say} Try another.
          </p>
        )}
      </>
    );
  else
    body = (
      <>
        <p className="e5-k e5-yes">You fixed it</p>
        <h2>{lost != null ? `It was “${parts[lost].name}”.` : 'It works again.'}</h2>
        <p className="e5-say">
          You took {name} apart, broke it and put it back together. That’s how software is built:
          layers, each with one job.
        </p>
        <Sense />
        {onOpenRepo && (
          <div className="e5-more">
            <b>Take apart another</b>
            {after(full, 3).map(({ full: repo, tab, icon }, i) => (
              <button
                key={repo}
                type="button"
                onClick={() => {
                  used('eli5-next');
                  onOpenRepo(repo);
                }}
              >
                <i style={tone(i)}>
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                    <path d={STEP_ICONS[icon]} />
                  </svg>
                </i>
                {tab}
              </button>
            ))}
          </div>
        )}
        <div className="e5-acts">
          <button type="button" className="btn ghost" onClick={again}>
            Play it again
          </button>
          <button type="button" className="btn ghost" onClick={() => onMode(false)}>
            See everything
          </button>
        </div>
      </>
    );

  return (
    <section
      className={`e5 at-${phase} ${playing ? 'is-auto' : ''}`}
      aria-label={`${name}, explained simply`}
      onClickCapture={take}
      onKeyDownCapture={take}
    >
      <header className="e5-head">
        {top || (
          <div className="e5-id">
            {avatar && <img src={avatar} alt="" />}
            <b>{name}</b>
            {extra}
            <ModeSwitch on set={onMode} />
          </div>
        )}
        <h1 className={headline.length > 64 ? 'long' : ''}>{headline}</h1>
        {like && <p className="e5-like">{like}</p>}
      </header>
      <div className="e5-room">
        <Block
          parts={parts}
          at={phase === 'break' || phase === 'mend' ? -1 : at}
          lit={phase === 'follow' && part ? at : phase === 'break' && out != null ? out : -1}
          out={phase === 'break' ? out : null}
          asleep={phase === 'mend'}
          done={phase === 'done'}
          says={phase === 'follow' && at < n ? story.press : ''}
          onPick={phase === 'break' ? pull : phase === 'mend' ? mend : null}
          picks={phase === 'break' ? 'Pull out' : phase === 'mend' ? 'Put back' : ''}
        />
      </div>
      <div
        className={`e5-card ${real ? 'is-real' : ''}`}
        ref={card}
        tabIndex={-1}
        role="group"
        aria-live={playing ? 'off' : 'polite'}
      >
        {phase !== 'look' && phase !== 'done' && (
          <ol className="e5-stages" aria-hidden="true">
            {['Follow it', 'Break it', 'Fix it'].map((x, i) => (
              <li key={x} className={i < stage ? 'past' : i === stage ? 'now' : ''}>
                {x}
              </li>
            ))}
          </ol>
        )}
        <div className="e5-body" key={`${phase}${at}${out}`}>
          {body}
        </div>
      </div>
      {story.guess && phase === 'look' && (
        <p className="e5-guess">Worked out from the project’s files and how they connect. No AI.</p>
      )}
    </section>
  );
}
