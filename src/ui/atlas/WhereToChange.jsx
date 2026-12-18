// “Where would I change this?” on the project map: name a button or action, see the path
// from what someone presses to the code that decides what happens and what it touches,
// then open each step at its exact lines. Everything stays in this view: the question,
// the paths and the code are never saved, counted, put in a link or sent to an AI.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Icon from '../Icons.jsx';
import '../../styles/app/where-to-change.css';

const base = (p) => p.split('/').pop();
const ICON = {
  control: 'tap',
  lookup: 'search',
  link: 'chevron',
  handler: 'run',
  step: 'run',
  effect: 'data',
  server: 'server',
};
const effectIcon = (s) =>
  s.kind === 'request' || s.kind === 'emit' || s.kind === 'outside' ? 'send' : 'data';
const BY = {
  name: 'Matched by name',
  id: 'Same id',
  form: 'Inside its form',
};

function Place({ p, line }) {
  return (
    <span className="wc-place">
      <bdi>{base(p)}</bdi> · line {line}
    </span>
  );
}

function Path({ option, onStep, onProof, onLine, back }) {
  const behavior = option.steps[option.behavior];
  const steps = option.steps;
  return (
    <div className="wc-path">
      {back}
      <div className="wc-edit" role="group" aria-label="Where to edit">
        <button
          type="button"
          className="wc-tile wc-words"
          disabled={!option.wording?.proof}
          onClick={() => option.wording?.proof && onProof(option.wording.proof)}
        >
          <span className="wc-ic" aria-hidden="true">
            <Icon name="words" size={20} />
          </span>
          <span>
            <b>Change the words</b>
            {option.wording ? (
              <Place p={option.wording.p} line={option.wording.line} />
            ) : (
              <span className="wc-place">{option.wordingNote || 'No written label here'}</span>
            )}
          </span>
        </button>
        <button
          type="button"
          className="wc-tile wc-does"
          disabled={!behavior}
          onClick={() =>
            option.does?.proof ? onProof(option.does.proof) : behavior && onStep(option.behavior)
          }
        >
          <span className="wc-ic" aria-hidden="true">
            <Icon name="run" size={20} />
          </span>
          <span>
            <b>Change what it does</b>
            {behavior ? (
              <Place p={(option.does || behavior).p} line={(option.does || behavior).line} />
            ) : (
              <span className="wc-place">Not found in the code read</span>
            )}
          </span>
        </button>
      </div>
      <ol className="wc-rail" aria-label={`Path for ${option.label}`}>
        {steps.map((s, i) => (
          <li
            key={`${s.p}:${s.line}:${i}`}
            className={`wc-node wc-r-${s.role}${s.evidence === 'name' ? ' wc-by-name' : ''}`}
            style={{ '--i': i }}
          >
            {BY[s.evidence] && i > 0 && <span className="wc-by">{BY[s.evidence]}</span>}
            <button type="button" onClick={() => onStep(i)}>
              <span className="sr-only">Step {i + 1}: </span>
              <span className="wc-dot" aria-hidden="true">
                <Icon name={s.role === 'effect' ? effectIcon(s) : ICON[s.role]} size={17} />
              </span>
              <span className="wc-text">
                <b>{s.title}</b>
                <Place p={s.p} line={s.line} />
              </span>
              {option.wording && i === 0 && <span className="wc-tag wc-words">Words</span>}
              {i === option.behavior && <span className="wc-tag wc-does">Behavior</span>}
              <Icon name="chevron" size={15} />
            </button>
          </li>
        ))}
        {option.stops.map((stop, k) => (
          <li key={'stop' + k} className="wc-node wc-r-stop">
            <div className="wc-stop">
              <span className="wc-dot" aria-hidden="true">
                <Icon name="stop" size={17} />
              </span>
              <span className="wc-text">
                <b>{stop.text}</b>
                {!!stop.places.length && (
                  <span className="wc-places">
                    {stop.places.map((x) => (
                      <button
                        type="button"
                        key={x.p + x.line}
                        className="link"
                        onClick={() => onLine(x.p, x.line)}
                      >
                        {base(x.p)} · {x.line}
                      </button>
                    ))}
                  </span>
                )}
              </span>
            </div>
          </li>
        ))}
      </ol>
      {(!!option.impact.length || !!option.checks.length) && (
        <div className="wc-after">
          {!!option.impact.length && (
            <section aria-labelledby="wc-proven">
              <h3 id="wc-proven">Also connected</h3>
              <ul>
                {option.impact.map((item, k) => (
                  <li key={k}>
                    <span>{item.text}</span>
                    {item.p && (
                      <button
                        type="button"
                        className="link"
                        onClick={() => onLine(item.p, item.line)}
                      >
                        {base(item.p)} · {item.line}
                      </button>
                    )}
                    {item.files?.map((p) => (
                      <button type="button" key={p} className="link" onClick={() => onLine(p)}>
                        <bdi>{base(p)}</bdi>
                      </button>
                    ))}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!!option.checks.length && (
            <section aria-labelledby="wc-try">
              <h3 id="wc-try">Try afterwards</h3>
              <ul className="wc-checks">
                {option.checks.map((c) => (
                  <li key={c}>
                    <Icon name="tick" size={15} />
                    {c}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function summary(result) {
  const { status, subject, options } = result;
  if (status === 'path')
    return `From “${options[0].label.replace(/^“|”$/g, '')}” to what it changes, in ${options[0].steps.length} step${options[0].steps.length === 1 ? '' : 's'}.`;
  if (status === 'choices')
    return `${options.length}${result.more ? '+' : ''} places match “${subject}”. Pick the one you mean.`;
  if (status === 'matches')
    return `“${subject}” is mentioned here, but not connected to a button Bento could follow.`;
  if (status === 'unreadable')
    return 'Bento couldn’t read this project’s files. Reopen it and try again.';
  return `Nothing here is labelled “${subject}”. Try the words on the button.`;
}

/**
 * @param {{ atlas: any, readFile: (p: string) => Promise<string>, search?: (w: string[]) => Promise<any[]>,
 *   open: boolean, setOpen: (o: boolean) => void, asked: { q: string, at: number } | null,
 *   onStep: (steps: any[], i: number) => void, onProof: (proof: any) => void,
 *   onLine: (p: string, line?: number) => void, onAsk?: ((q: string) => void) | null }} props
 */
export default function WhereToChange({
  atlas,
  readFile,
  search,
  open,
  setOpen,
  asked,
  onStep,
  onProof,
  onLine,
  onAsk,
}) {
  const ready = !!atlas.src?.root;
  const failed = !ready && !!atlas.fetchError;
  const [draft, setDraft] = useState('');
  const [result, setResult] = useState(/** @type {any} */ (null));
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [waiting, setWaiting] = useState(/** @type {string | null} */ (null));
  const [picked, setPicked] = useState(/** @type {number | null} */ (null));
  const [examples, setExamples] = useState(/** @type {string[] | null} */ (null));
  const job = useRef(/** @type {AbortController | null} */ (null));
  const root = useRef(/** @type {HTMLElement | null} */ (null));
  const input = useRef(/** @type {HTMLInputElement | null} */ (null));
  const heading = useRef(/** @type {HTMLParagraphElement | null} */ (null));
  const facts = atlas.facts;
  const stop = () => {
    job.current?.abort();
    job.current = null;
    setBusy(false);
    setSlow(false);
  };
  const run = async (question) => {
    const q = String(question || '')
      .trim()
      .slice(0, 240);
    if (!q) return;
    stop();
    setPicked(null);
    if (!ready) {
      setWaiting(q);
      return;
    }
    setWaiting(null);
    const mine = new AbortController();
    job.current = mine;
    setBusy(true);
    const timer = setTimeout(() => !mine.signal.aborted && setSlow(true), 2500);
    try {
      const { whereToChange } = await import('../../atlas/whereToChange.js');
      const plan = await whereToChange({
        facts,
        question: q,
        search,
        readFile,
        signal: mine.signal,
      });
      // a newer question, a cancel or a closed panel: this answer is no longer wanted
      if (job.current !== mine || mine.signal.aborted) return;
      setResult(plan);
    } catch {
      if (job.current !== mine || mine.signal.aborted) return;
      setResult({ status: 'unreadable', subject: q, options: [], matches: [], more: 0 });
    } finally {
      clearTimeout(timer);
      if (job.current === mine) {
        job.current = null;
        setBusy(false);
        setSlow(false);
      }
    }
  };
  // A question routed from the ask box.
  useEffect(() => {
    if (!asked?.q) return;
    setOpen(true);
    setDraft(asked.q);
    run(asked.q);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- each routed question runs once, when it arrives
  }, [asked?.at]);
  // The code arrived after the question was asked.
  useEffect(() => {
    if (ready && waiting) run(waiting);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs the waiting question once the code is here
  }, [ready]);
  // A few real controls from this project, once the panel opens and the code is here.
  useEffect(() => {
    if (!open || !ready || examples) return undefined;
    const mine = new AbortController();
    import('../../atlas/whereToChange.js')
      .then(({ changeSuggestions }) => changeSuggestions({ facts, readFile, signal: mine.signal }))
      .then((rows) => !mine.signal.aborted && setExamples(rows))
      .catch(() => !mine.signal.aborted && setExamples([]));
    return () => mine.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once per opened project
  }, [open, ready]);
  useEffect(() => () => job.current?.abort(), []);
  // Opening the panel from the map puts the cursor in the box; a routed question brings it into view.
  const opened = useRef(false);
  useLayoutEffect(() => {
    if (!open) {
      opened.current = false;
      return;
    }
    if (opened.current) return;
    opened.current = true;
    root.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    if (!asked?.q) input.current?.focus({ preventScroll: true });
  }, [open, asked?.q]);
  const shown = result && (result.status === 'choices' && picked == null ? null : result);
  const option = result?.options?.[picked ?? 0];
  // a picked choice or a new answer: move to its first line for keyboard and screen reader users
  const announced = useRef(/** @type {any} */ (null));
  const announcedKey = useRef('');
  useLayoutEffect(() => {
    const key = result && `${picked}`;
    if (!result || (announced.current === result && announcedKey.current === key)) return;
    announced.current = result;
    announcedKey.current = key;
    const el = heading.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    // the answer starts near the top, clear of the ask box at the bottom
    const top = el.getBoundingClientRect().top;
    if (top > innerHeight * 0.45 || top < 56) {
      el.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }, [result, picked]);
  const choose = (q) => {
    setDraft(q);
    run(q);
  };
  return (
    <section ref={root} className={`where-change${open ? ' open' : ''}`} aria-labelledby="wc-title">
      <button
        type="button"
        className="wc-head"
        aria-expanded={open}
        onClick={() => {
          if (open) stop();
          setOpen(!open);
        }}
      >
        <span className="wc-ic" aria-hidden="true">
          <Icon name="path" size={21} />
        </span>
        <span className="wc-head-text">
          <b id="wc-title">Where would I change…?</b>
          <small>From a button to the code behind it</small>
        </span>
        <Icon name="down" size={16} />
      </button>
      {open && (
        <div className="wc-body">
          <form
            className="wc-ask"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              run(draft);
            }}
          >
            <input
              ref={input}
              value={draft}
              maxLength={240}
              enterKeyHint="search"
              autoComplete="off"
              spellCheck={false}
              aria-label="What do you want to change?"
              placeholder={
                examples?.[0] ? `e.g. the ${examples[0]} button` : 'e.g. the Save button'
              }
              onChange={(e) => {
                // a new question replaces one still being read: its answer never arrives late
                if (busy) stop();
                setDraft(e.target.value);
              }}
            />
            <button className="btn" disabled={!draft.trim()}>
              Find
            </button>
          </form>
          {!result && !busy && !waiting && !failed && (
            <div className="wc-try">
              {examples == null ? (
                ready ? (
                  <span className="wc-muted">Finding buttons to try…</span>
                ) : (
                  <span className="wc-muted">Waiting for the code to download…</span>
                )
              ) : examples.length ? (
                <>
                  <span className="wc-muted">Try</span>
                  {examples.map((label) => (
                    <button
                      type="button"
                      key={label}
                      className="wc-chip"
                      onClick={() => choose(`“${label}”`)}
                    >
                      {label}
                    </button>
                  ))}
                </>
              ) : (
                <span className="wc-muted">Type the words on a button, or a function’s name.</span>
              )}
            </div>
          )}
          {failed && (
            <p className="wc-note" role="status">
              The code couldn’t be downloaded, so there’s nothing to follow yet.
            </p>
          )}
          {waiting && !failed && (
            <p className="wc-note" role="status">
              <span className="wc-spin" aria-hidden="true" /> Waiting for the code to download…
            </p>
          )}
          {busy && (
            <p className="wc-note" role="status">
              <span className="wc-spin" aria-hidden="true" />
              {slow ? 'Still reading this project’s files…' : 'Following the code…'}
              {slow && (
                <button type="button" className="link" onClick={stop}>
                  Stop
                </button>
              )}
            </p>
          )}
          {result && (
            <div className="wc-result" aria-busy={busy || undefined}>
              <p ref={heading} tabIndex={-1} className="wc-summary" role="status">
                {summary(result)}
              </p>
              {result.status === 'choices' && picked == null && (
                <div className="wc-choices" role="group" aria-label="Matching places">
                  {result.options.map((o, i) => (
                    <button
                      type="button"
                      key={o.key}
                      className="wc-choice"
                      onClick={() => setPicked(i)}
                    >
                      <span className="wc-dot" aria-hidden="true">
                        <Icon name="tap" size={17} />
                      </span>
                      <span className="wc-text">
                        <b>{o.label}</b>
                        <Place p={o.where} line={o.line} />
                      </span>
                      <span className="wc-mini" aria-label={`${o.steps.length} steps`}>
                        {o.steps.slice(0, 6).map((s, k) => (
                          <i key={k} className={`wc-r-${s.role}`} />
                        ))}
                      </span>
                      <Icon name="chevron" size={15} />
                    </button>
                  ))}
                </div>
              )}
              {shown && option && (
                <Path
                  key={option.key}
                  option={option}
                  onStep={(i) => onStep(option.steps, i)}
                  onProof={onProof}
                  onLine={onLine}
                  back={
                    result.status === 'choices' ? (
                      <button
                        type="button"
                        className="wc-back link"
                        onClick={() => setPicked(null)}
                      >
                        ← All {result.options.length} matches
                      </button>
                    ) : null
                  }
                />
              )}
              {!result.options.length && !!result.matches?.length && (
                <ul className="wc-mentions" aria-label="Lines that mention it">
                  {result.matches.map((m) => (
                    <li key={m.p + m.line}>
                      <button type="button" onClick={() => onLine(m.p, m.line)}>
                        <Place p={m.p} line={m.line} />
                        <code dir="ltr">{m.code}</code>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {!result.options.length && (
                <div className="wc-try">
                  {examples?.map((label) => (
                    <button
                      type="button"
                      key={label}
                      className="wc-chip"
                      onClick={() => choose(`“${label}”`)}
                    >
                      {label}
                    </button>
                  ))}
                  {onAsk && result.status !== 'unreadable' && (
                    <button
                      type="button"
                      className="wc-chip wc-ask-instead"
                      onClick={() => onAsk(draft || result.subject)}
                    >
                      Ask it as a question
                    </button>
                  )}
                </div>
              )}
              {result.partial && (
                <p className="wc-note">
                  {result.unread === 1 ? 'One file' : `${result.unread} files`} couldn’t be read, so
                  this may be incomplete.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
