// The rest of the interview loop (src/loop.js), on Practice: stories for the behavioral round, a deep dive on your own
// project, a mock loop of all four rounds, and a plan from a job posting. Each opens as a full screen with one thing
// to do. The picture comes first: a story is four boxes you fill, a loop is four stations on a line.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  STORIES,
  DIVE,
  STATIONS,
  RATES,
  boxesOf,
  storyChecks,
  storyReady,
  storyText,
  diveAbout,
  diveReady,
  secondsToSay,
  wordsIn,
  clockOf,
  newMock,
  mockAt,
  mockReport,
  planFor,
  readiness,
} from '../loop.js';
import { roundById } from '../rounds.js';
import { DESIGNS } from '../designs.js';
import { DesignStudio } from './Designs.jsx';
import Md from './Md.jsx';
import { used } from '../web.js';

const pct = (x) => `${Math.round(Math.max(0, Math.min(1, x)) * 100)}%`;

// the two rounds you answer out loud: their questions, and where your answers are kept in your progress
const TALKS = {
  story: {
    list: STORIES,
    key: 'stories',
    label: 'Behavioral stories',
    title: 'Behavioral',
    sub: 'one story answers several questions',
    ready: storyReady,
  },
  dive: {
    list: DIVE,
    key: 'dive',
    label: 'Deep dive',
    title: 'Deep dive',
    sub: 'your own project, questioned',
    ready: (q, rec) => diveReady(rec),
  },
};
const readyCount = (kind, progress) => {
  const { list, key, ready } = TALKS[kind];
  return list.filter((q) => ready(q, progress[key]?.[q.id])).length;
};

// ─────────────────────────────────────────────── on the Practice page
/**
 * @param {{ progress?: Record<string, any>, setProgress: (fn: (p: any) => any) => void, projects?: any[],
 *   atlases?: Record<string, any>, onRound: (round: any) => void, onMockRound: (round: any) => void,
 *   onPuzzle: (puzzle: any) => void, onIdea?: (idea: any) => void, onDesignDone?: (id: string) => void,
 *   onLearn?: Function }} props
 */
export function LoopShelf({
  progress = {},
  setProgress,
  projects = [],
  atlases = {},
  onRound,
  onMockRound,
  onPuzzle,
  onIdea,
  onDesignDone,
  onLearn,
}) {
  const mock = progress.mock;
  // back from the coding round of a mock loop: the loop is waiting where you left it
  const [open, setOpen] = useState(
    /** @returns {any} */ () => (mock?.away && mockAt(mock) ? { kind: 'mock' } : null),
  );
  const [design, setDesign] = useState(null);
  const ready = readiness(progress);
  const at = mock && mockAt(mock);
  const stories = readyCount('story', progress);
  const dives = readyCount('dive', progress);
  const show = (kind, more = {}) => {
    used(`loop-${kind}`);
    setOpen({ kind, ...more });
  };
  const startMock = (want) => {
    setProgress((p) => ({ ...p, mock: newMock(p, { want }) }));
    show('mock');
  };
  // leave this shelf's screen for something elsewhere in the app
  const leave = (then) => (what) => {
    setOpen(null);
    then?.(what);
  };
  // one of the report's "work on next" links
  const go = (item) => {
    if (item.kind === 'round') leave(onRound)(roundById(item.id));
    else if (item.kind === 'design') leave(setDesign)(DESIGNS.find((d) => d.id === item.id));
    else setOpen({ kind: item.kind, id: item.id });
  };
  return (
    <section className="lp-shelf" aria-label="The whole loop">
      <div className="rd-shelf-h">
        <b>The whole loop</b>
        <span>The rounds where you talk instead of type, and a practice run of all four.</span>
      </div>
      <div className="rd-cards">
        <button
          className="rd-card lp-card main"
          onClick={() => (mock ? show('mock') : startMock())}
        >
          <Track ready={ready} at={at?.id} done={mock?.done} />
          <b>Mock loop</b>
          <i>All four rounds in a row, picked for where you are. A report at the end.</i>
          <span className="rd-dots">
            <small>
              {!mock
                ? 'about 2½ hours, or one station at a time'
                : at
                  ? `in progress · next: ${at.name}`
                  : '✓ done · see the report'}
            </small>
          </span>
        </button>
        <button className="rd-card lp-card" onClick={() => show('dive')}>
          <span className="lp-pic dive" aria-hidden="true">
            {DIVE.slice(0, 5).map((q, i) => (
              <em key={q.id} style={{ width: `${46 + i * 13}%` }} />
            ))}
          </span>
          <b>Deep dive</b>
          <i>Something you built, questioned the way an interviewer would.</i>
          <span className="rd-dots">
            <small>
              {dives ? `${dives} of ${DIVE.length} answers ready` : `${DIVE.length} questions`}
            </small>
          </span>
        </button>
        <button className="rd-card lp-card" onClick={() => show('story')}>
          <span className="lp-pic star" aria-hidden="true">
            {['S', 'T', 'A', 'R'].map((x) => (
              <em key={x}>{x}</em>
            ))}
          </span>
          <b>Behavioral</b>
          <i>Stories in four boxes. Bento times them and says what’s missing.</i>
          <span className="rd-dots">
            <small>
              {stories
                ? `${stories} of ${STORIES.length} stories ready`
                : `${STORIES.length} stories`}
            </small>
          </span>
        </button>
        <button className="rd-card lp-card" onClick={() => show('brief')}>
          <span className="lp-pic brief" aria-hidden="true">
            <em />
            <em />
            <em />
            <i>→</i>
            <b>⌨️</b>
            <b>🧩</b>
            <b>💬</b>
          </span>
          <b>From a job posting</b>
          <i>Paste one. Get the rounds, puzzles and stories that fit it.</i>
          <span className="rd-dots">
            <small>no AI, nothing leaves this device</small>
          </span>
        </button>
      </div>
      {(open?.kind === 'story' || open?.kind === 'dive') && (
        <Talk
          kind={open.kind}
          first={open.id}
          progress={progress}
          setProgress={setProgress}
          projects={projects}
          atlases={atlases}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === 'mock' && mock && (
        <Mock
          progress={progress}
          setProgress={setProgress}
          onClose={() => setOpen(null)}
          onMockRound={onMockRound}
          onRound={onRound}
          onDesignDone={onDesignDone}
          onLearn={onLearn}
          onNext={go}
          onAgain={() => startMock()}
        />
      )}
      {open?.kind === 'brief' && (
        <Brief
          progress={progress}
          onClose={() => setOpen(null)}
          onRound={leave(onRound)}
          onDesign={leave(setDesign)}
          onPuzzle={leave(onPuzzle)}
          onIdea={leave(onIdea)}
          onTalk={(kind, id) => setOpen({ kind, id })}
          onMock={startMock}
        />
      )}
      {design && (
        <DesignStudio
          design={design}
          onClose={() => setDesign(null)}
          onDone={onDesignDone}
          onIdea={(idea) => {
            setDesign(null);
            onIdea?.(idea);
          }}
          onLearn={onLearn}
        />
      )}
    </section>
  );
}

// the four stations on a line: how ready you are for each (the fill), where a mock loop is (the ring)
/** @param {any} props */
function Track({ ready = {}, at, done = {}, big }) {
  return (
    <span className={`lp-track ${big ? 'big' : ''}`} aria-hidden="true">
      {STATIONS.map((s) => (
        <span key={s.id} className={`${at === s.id ? 'now' : ''} ${done[s.id] ? 'done' : ''}`}>
          <i>{done[s.id] ? '✓' : s.icon}</i>
          {big ? <b>{s.name}</b> : <em style={{ '--fill': pct(ready[s.id] || 0) }} />}
        </span>
      ))}
    </span>
  );
}

// a full screen of its own (the look is the system design studio's: 65-designs.css)
/** @param {any} props */
function Studio({ label, title, sub, steps, onClose, children }) {
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return createPortal(
    <div className="ds lpx" role="dialog" aria-modal="true" aria-label={label}>
      <header className="ds-top">
        <button className="ib" aria-label="Close" onClick={onClose}>
          ✕
        </button>
        <div className="ds-title">
          <b>{title}</b>
          <span>{sub}</span>
        </div>
        {steps}
      </header>
      {children}
    </div>,
    document.body,
  );
}

// ─────────────────────────────────────────────── saying it out loud
// The question, a clock, and nothing else: your notes stay hidden unless you peek. When you stop, the follow-up
// questions appear, and you say how it went. Nobody is listening: the microphone is never used.
/** @param {any} props */
function Aloud({ kick, ask, notes, aim = 120, next = [], onRate, onBack }) {
  const [t0] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [stopped, setStopped] = useState(null);
  const [peek, setPeek] = useState(false);
  useEffect(() => {
    if (stopped != null) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [stopped]);
  const secs = stopped ?? (now - t0) / 1000;
  const over = secs > aim * 1.25;
  const R = 44;
  const round = 2 * Math.PI * R;
  return (
    <div className="lp-aloud fade-in">
      <div className="rd2-kick">{kick}</div>
      <h2>{ask}</h2>
      <div
        className={`lp-clock ${over ? 'over' : ''} ${stopped != null ? 'stopped' : ''}`}
        role="timer"
        aria-label={`${clockOf(secs)} of about ${clockOf(aim)}`}
      >
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r={R} />
          <circle
            cx="50"
            cy="50"
            r={R}
            className="go"
            strokeDasharray={round}
            strokeDashoffset={round * (1 - Math.min(1, secs / aim))}
          />
        </svg>
        <b>{clockOf(secs)}</b>
        <span>aim for {clockOf(aim)}</span>
      </div>
      {stopped == null ? (
        <>
          <button className="rd2-big" onClick={() => setStopped(secs)}>
            I’m done talking
          </button>
          <div className="rd2-links">
            {notes && (
              <button onClick={() => setPeek(!peek)}>{peek ? 'Hide' : 'Peek at'} my notes</button>
            )}
            {onBack && <button onClick={onBack}>Back</button>}
          </div>
          {peek && <p className="lp-notes">{notes}</p>}
        </>
      ) : (
        <>
          {next.length > 0 && (
            <div className="lp-next">
              <span>They’d ask next</span>
              {next.map((q) => (
                <b key={q}>{q}</b>
              ))}
            </div>
          )}
          <div className="lp-rate" role="group" aria-label="How did it go?">
            {RATES.map(([id, name]) => (
              <button
                key={id}
                className={`lp-rate-${id}`}
                onClick={() => onRate(id, Math.round(secs))}
              >
                {name}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────── stories, and the deep dive
// One question at a time. A story is four boxes; a deep-dive answer is one. The card beside it says how long it
// takes to say and what's missing, with one big button: say it out loud.
/** @param {any} props */
function Talk({ kind, first, progress, setProgress, projects = [], atlases = {}, onClose }) {
  const story = kind === 'story';
  const { list, key, label, title, sub: under, ready } = TALKS[kind];
  const recs = progress[key] || {};
  const isReady = (q) => ready(q, recs[q.id]);
  const [id, setId] = useState(() => first || (list.find((q) => !isReady(q)) || list[0]).id);
  const [aloud, setAloud] = useState(false);
  const [more, setMore] = useState(false);
  /** @type {any} */
  const q = list.find((x) => x.id === id) || list[0];
  const rec = recs[q.id] || {};
  const i = list.indexOf(q);
  // change what's saved for this question (`change` gets the answer as it is, and returns the fields to set)
  const save = (change) =>
    setProgress((p) => {
      const was = p[key]?.[q.id] || {};
      return { ...p, [key]: { ...(p[key] || {}), [q.id]: { ...was, ...change(was) } } };
    });
  const write = (field, value) => save(() => ({ [field]: value, at: Date.now() }));
  const pick = (next) => {
    setId(next);
    setAloud(false);
    setMore(false);
  };
  // the deep dive is about one project: one Bento has taken apart (its real parts get named), or any you name
  const on = progress.diveOn || {};
  const about = story ? {} : diveAbout(atlases[on.key]);
  const setOn = (value) => setProgress((p) => ({ ...p, diveOn: value }));

  const text = story ? storyText(rec) : rec.x || '';
  const secs = secondsToSay(text);
  const aim = story ? 120 : q.aim;
  const checks = story
    ? storyChecks(q, rec)
    : [
        {
          id: 'time',
          ok: secs >= aim * 0.5 && secs <= aim * 1.3,
          label: `About ${clockOf(aim)} to say`,
          tip:
            secs < aim * 0.5
              ? 'A little thin. Add one real detail.'
              : 'Too long for this one. Cut to the point.',
        },
      ];
  const miss = wordsIn(text) ? checks.find((c) => !c.ok) : null;
  const boxes = boxesOf(q);
  const total = boxes.reduce((s, b) => s + wordsIn(rec[b.id]), 0);

  return (
    <Studio
      label={label}
      title={title}
      sub={under}
      onClose={onClose}
      steps={
        <div className="lp-steps" role="tablist" aria-label="Questions">
          {list.map((x) => (
            <button
              key={x.id}
              role="tab"
              aria-selected={x.id === q.id}
              aria-label={x.title}
              title={x.title}
              className={`${x.id === q.id ? 'now' : ''} ${isReady(x) ? 'on' : ''}`}
              onClick={() => pick(x.id)}
            >
              {x.icon}
            </button>
          ))}
        </div>
      }
    >
      <div className="ds-body lp-body">
        <div className="ds-stage lp-stage">
          {aloud ? (
            <Aloud
              kick={`${q.icon} ${q.title} · out loud`}
              ask={q.ask}
              notes={text}
              aim={aim}
              next={q.next}
              onBack={() => setAloud(false)}
              onRate={(rate) => {
                save((was) => ({ rate, said: (was.said || 0) + 1 }));
                setAloud(false);
              }}
            />
          ) : (
            <>
              {!story && (
                <label className="lp-on">
                  <span>About</span>
                  <select
                    value={on.key || (on.name != null ? '·other' : '')}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === '·other') return setOn({ name: on.name || '' });
                      const p = projects.find((x) => x.key === v);
                      setOn(p ? { key: p.key, name: p.name } : null);
                    }}
                  >
                    <option value="">a project of mine</option>
                    {projects
                      .filter((p) => p.kind === 'github' || p.kind === 'local')
                      .map((p) => (
                        <option key={p.key} value={p.key}>
                          {p.name}
                        </option>
                      ))}
                    <option value="·other">something else…</option>
                  </select>
                  {on.name != null && !on.key && (
                    <input
                      value={on.name}
                      placeholder="its name"
                      aria-label="The project’s name"
                      onChange={(e) => setOn({ name: e.target.value })}
                    />
                  )}
                </label>
              )}
              <div className="lp-q">
                <div className="rd2-kick">
                  {q.icon} {q.title} · {i + 1} of {list.length}
                </div>
                <h2>{q.ask}</h2>
                {story ? (
                  <p className="lp-also">Also answers: {q.also.join(' · ')}</p>
                ) : (
                  <p className="lp-also">
                    <Md text={about[q.id] || q.tip} />
                  </p>
                )}
              </div>
              {story ? (
                <div className="lp-boxes">
                  {boxes.map((b) => {
                    const n = wordsIn(rec[b.id]);
                    return (
                      <label key={b.id} className={`lp-box ${n >= 3 ? 'on' : ''}`}>
                        <span>
                          <b>{b.name}</b>
                          <em>{b.ask}</em>
                        </span>
                        <textarea
                          value={rec[b.id] || ''}
                          rows={b.id === 'a' ? 4 : 2}
                          onChange={(e) => write(b.id, e.target.value)}
                        />
                        <i aria-hidden="true">
                          <u style={{ width: pct(total ? n / total : 0) }} />
                          <s style={{ left: pct(b.share) }} />
                        </i>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <label className="lp-box lp-one on">
                  <span>
                    <b>Your answer</b>
                    <em>{about[q.id] ? q.tip : 'Notes are fine. You’ll say it, not read it.'}</em>
                  </span>
                  <textarea
                    value={rec.x || ''}
                    rows={7}
                    onChange={(e) => write('x', e.target.value)}
                  />
                </label>
              )}
            </>
          )}
        </div>
        <div className={`rd2-card ds-cardx lp-side ${checks.every((c) => c.ok) ? 'ok' : ''}`}>
          <div className="rd2-kick">Out loud, this takes</div>
          <div className={`lp-meter ${secs > aim * 1.3 ? 'over' : ''}`}>
            <b>{clockOf(secs)}</b>
            <span>aim for {story ? '1:00 to 2:30' : `about ${clockOf(aim)}`}</span>
          </div>
          <ul className="lp-checks">
            {checks.map((c) => (
              <li key={c.id} className={c.ok ? 'ok' : ''}>
                {c.label}
              </li>
            ))}
          </ul>
          {miss && <p className="rd2-nudge">{miss.tip}</p>}
          <button
            className="rd2-big"
            disabled={aloud}
            onClick={() => {
              used('loop-aloud');
              setAloud(true);
            }}
          >
            Say it out loud
          </button>
          <div className="rd2-links">
            <button onClick={() => setMore(!more)}>What they’re listening for</button>
            {i < list.length - 1 && (
              <button onClick={() => pick(list[i + 1].id)}>Next question →</button>
            )}
          </div>
          {more && (
            <div className="lp-hear fade-in">
              {q.hear && <p>{q.hear}</p>}
              <span>They’ll ask next</span>
              {q.next.map((x) => (
                <b key={x}>{x}</b>
              ))}
            </div>
          )}
        </div>
      </div>
    </Studio>
  );
}

// ─────────────────────────────────────────────── the mock loop
/** @param {any} props */
function Mock({
  progress,
  setProgress,
  onClose,
  onMockRound,
  onRound,
  onDesignDone,
  onLearn,
  onNext,
  onAgain,
}) {
  const mock = progress.mock;
  const at = mockAt(mock);
  const [run, setRun] = useState(/** @type {any} */ (null)); // the station being done now: { id, i, rates } | { id: 'design', wrong }
  const wrong = useRef(0);
  const round = roundById(mock.picks.round);
  const design = DESIGNS.find((d) => d.id === mock.picks.design);
  const rec = progress.rounds?.[round.id];
  const patchMock = (change) =>
    setProgress((p) => ({ ...p, mock: { ...p.mock, ...change(p.mock) } }));
  const finish = (id, result) =>
    patchMock((m) => ({
      away: false,
      done: { ...(m.done || {}), [id]: { ...result, at: Date.now() } },
    }));
  useEffect(() => {
    if (!at) used('loop-mock-done');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the last station is done
  }, [!at]);

  // the coding round runs in the editor: its record says how it's going
  const codeParts = round.parts.filter((_, k) => rec?.by?.solo?.[k]).length;
  const codeSecs = Math.round(
    (rec?.clock?.banked || 0) + (rec?.clock?.at ? (Date.now() - rec.clock.at) / 1000 : 0),
  );
  const codeResult = { parts: codeParts, secs: codeSecs };
  const n = at ? STATIONS.indexOf(at) + 1 : STATIONS.length;
  const talk = TALKS[at?.id] ? at.id : null; // a station you answer out loud
  const skip = () =>
    finish(
      at.id,
      at.id === 'code' ? codeResult : at.id === 'design' ? { fixed: false } : { rates: {} },
    );

  let card;
  if (!at) {
    const report = mockReport(mock);
    card = (
      <div className="rd2-card ds-cardx ok lp-report">
        <div className="rd2-kick ok">✓ Loop done</div>
        <h2>How it went</h2>
        <div className="lp-bars">
          {STATIONS.map((s) => {
            const line = report.lines.find((l) => l.id === s.id);
            return (
              <div key={s.id}>
                <span>
                  {s.icon} {s.name}
                </span>
                <i>
                  <u style={{ width: pct(line?.score || 0) }} />
                </i>
                <em>{line?.line || 'Skipped'}</em>
              </div>
            );
          })}
        </div>
        {report.next.length > 0 && (
          <div className="lp-work">
            <span>Work on next</span>
            {report.next.map((x) => (
              <button key={x.kind + x.id} onClick={() => onNext(x)}>
                ↻ {x.label}
              </button>
            ))}
          </div>
        )}
        <button className="rd2-big" onClick={onAgain}>
          Run another loop
        </button>
        <div className="rd2-links">
          <button onClick={onClose}>Back to Practice</button>
        </div>
      </div>
    );
  } else if (talk && run?.id === talk) {
    const ids = mock.picks[talk];
    const q = TALKS[talk].list.find((x) => x.id === ids[run.i]);
    const mine = progress[TALKS[talk].key]?.[q.id];
    card = (
      <div className="rd2-card ds-cardx lp-wide">
        <Aloud
          key={q.id}
          kick={`${at.icon} ${at.name} · question ${run.i + 1} of ${ids.length}`}
          ask={q.ask}
          notes={talk === 'dive' ? mine?.x : storyText(mine).trim()}
          aim={talk === 'dive' ? q.aim : 120}
          next={q.next}
          onRate={(rate) => {
            const rates = { ...run.rates, [q.id]: rate };
            if (run.i + 1 < ids.length) return setRun({ ...run, i: run.i + 1, rates });
            setRun(null);
            finish(talk, { rates });
          }}
        />
      </div>
    );
  } else {
    const picked =
      at.id === 'code'
        ? round.title
        : at.id === 'design'
          ? `Design: ${design.title}`
          : `${mock.picks[at.id].length} questions, out loud`;
    card = (
      <div className="rd2-card ds-cardx lp-wide">
        <div className="rd2-kick">
          Station {n} of {STATIONS.length} · {at.icon} {at.name} · {at.mins} min
        </div>
        <h2>{picked}</h2>
        <p>{at.what}</p>
        {at.id === 'code' && mock.codeAt ? (
          <>
            <div className="lp-meter">
              <b>
                {codeParts} of {round.parts.length}
              </b>
              <span>parts passed on your own · {clockOf(codeSecs)} on the clock</span>
            </div>
            <button className="rd2-big" onClick={() => finish('code', codeResult)}>
              Done with coding →
            </button>
            <div className="rd2-links">
              <button
                onClick={() => {
                  patchMock(() => ({ away: true }));
                  onRound(round);
                }}
              >
                Back to the code
              </button>
            </div>
          </>
        ) : (
          <>
            <button
              className="rd2-big"
              onClick={() => {
                if (at.id === 'code') {
                  patchMock(() => ({ away: true, codeAt: Date.now() }));
                  return onMockRound(round);
                }
                if (at.id === 'design') {
                  wrong.current = 0;
                  return setRun({ id: 'design' });
                }
                setRun({ id: at.id, i: 0, rates: {} });
              }}
            >
              Start {at.name.toLowerCase()}
            </button>
            <div className="rd2-links">
              <button onClick={skip}>Skip this station</button>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <Studio
      label="Mock loop"
      title="Mock loop"
      sub={at ? `station ${n} of ${STATIONS.length}` : 'done'}
      onClose={onClose}
    >
      <div className="lp-mock">
        <Track big at={at?.id} done={mock.done} />
        {card}
      </div>
      {run?.id === 'design' && (
        <DesignStudio
          design={design}
          onClose={() => setRun(null)}
          onDone={(id) => {
            onDesignDone?.(id);
            finish('design', { fixed: true, wrong: wrong.current });
          }}
          onLearn={onLearn}
          onWrong={() => (wrong.current += 1)}
        />
      )}
    </Studio>
  );
}

// ─────────────────────────────────────────────── a plan from a job posting
/** @param {any} props */
function Row({ icon, name, what, onClick }) {
  return (
    <button className="lp-row" onClick={onClick}>
      <i aria-hidden="true">{icon}</i>
      <span>
        <b>{name}</b>
        <em>{what}</em>
      </span>
      <u aria-hidden="true">→</u>
    </button>
  );
}

/** @param {any} props */
function Brief({ progress, onClose, onRound, onDesign, onPuzzle, onIdea, onTalk, onMock }) {
  const [text, setText] = useState('');
  const plan = planFor(text, progress);
  return (
    <Studio
      label="A plan from a job posting"
      title="From a job posting"
      sub="matched by its words, on this device"
      onClose={onClose}
    >
      <div className="ds-body lp-body">
        <div className="ds-stage lp-stage">
          <label className="lp-box lp-one lp-paste on">
            <span>
              <b>The job posting</b>
              <em>Paste the whole thing. It isn’t saved or sent anywhere.</em>
            </span>
            <textarea
              value={text}
              rows={12}
              placeholder="We’re looking for an engineer who…"
              onChange={(e) => setText(e.target.value)}
            />
          </label>
        </div>
        <div className={`rd2-card ds-cardx lp-side ${plan ? 'ok' : ''}`}>
          {!plan ? (
            <>
              <div className="rd2-kick">Your plan</div>
              <h2>Paste a posting to get a plan</h2>
              <p>
                Bento reads what it asks for and lines up the rounds, puzzles and stories that
                practise it.
              </p>
            </>
          ) : (
            <>
              <div className="rd2-kick ok">It asks for</div>
              <div className="lp-found">
                {plan.found.length ? (
                  plan.found.map((f) => <span key={f}>{f}</span>)
                ) : (
                  <span>a general loop</span>
                )}
              </div>
              <button
                className="rd2-big"
                onClick={() => {
                  used('loop-brief-mock');
                  onMock({
                    round: plan.round.id,
                    design: plan.design.id,
                    story: plan.stories.map((s) => s.id),
                  });
                }}
              >
                Run a mock loop made for it
              </button>
              <div className="lp-rows">
                <Row
                  icon="⌨️"
                  name={plan.round.title}
                  what="coding round"
                  onClick={() => onRound(plan.round)}
                />
                <Row
                  icon="🧩"
                  name={`Design: ${plan.design.title}`}
                  what="system design"
                  onClick={() => onDesign(plan.design)}
                />
                {plan.puzzles.map((p) => (
                  <Row
                    key={p.id}
                    icon="🧠"
                    name={p.title}
                    what="puzzle"
                    onClick={() => onPuzzle(p)}
                  />
                ))}
                {plan.ideas.map((x) => (
                  <Row
                    key={x.id}
                    icon="💡"
                    name={x.title}
                    what="a clever idea to know"
                    onClick={() => onIdea(x)}
                  />
                ))}
                <Row
                  icon="🔍"
                  name="Deep dive"
                  what="your project, questioned"
                  onClick={() => onTalk('dive', 'pitch')}
                />
                {plan.stories.map((s) => (
                  <Row
                    key={s.id}
                    icon={s.icon}
                    name={s.title}
                    what="a story to have ready"
                    onClick={() => onTalk('story', s.id)}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </Studio>
  );
}
