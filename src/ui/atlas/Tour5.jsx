// "Read it in 5 steps": a walk through a project with no AI (atlas/structure.js guidedTour). Each step is a file, lit
// on a small map of the walk with the path so far drawn, opened in the file drawer at the line that matters, and one
// line of words. Next and Back (on a phone, a swipe), and a link to the step to send someone.
import { useState } from 'react';
import { LAYER } from '../../atlas/analyze.js';
import { shareLink, used, WEB } from '../../web.js';
import { dailyAt } from '../../daily.js';
import { Remind } from '../Daily.jsx';

// what each kind of step is, as a picture: a door, a hand passing on, a hub, a gear, a store, a person using it
const GLYPH = {
  door: <path d="M7 21V4h10v17M4 21h16M14 13h.01" />,
  work: <path d="M5 12h12M13 7l5 5-5 5" />,
  hub: (
    <g>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v6M12 15v6M3 12h6M15 12h6" />
    </g>
  ),
  core: (
    <g>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" />
    </g>
  ),
  end: (
    <g>
      <ellipse cx="12" cy="6" rx="7" ry="3" />
      <path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" />
    </g>
  ),
  caller: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8c0-3.3 3.1-6 7-6s7 2.7 7 6" />,
};

/** @typedef {import('../../atlas/structure.js').TourStep} TourStep */

// a guide's steps, each in its own color, on its map and along the walk
const STEP_COLOR = ['var(--accent-big)', 'var(--violet)', 'var(--sky)', 'var(--mint)'];

/**
 * The walk as a picture: one dot per step, the path drawn as far as you've come, this step lit.
 * @param {{ steps: TourStep[], at?: number | null, facts: any, onGo?: (i: number) => void, big?: boolean }} props
 */
export function TourMap({ steps, at = null, facts, onGo, big = false }) {
  const gap = big ? 86 : 74;
  const w = gap * steps.length;
  const h = big ? 74 : 64;
  const y = 24;
  // (a guide's steps have a color each, the same as on its map; any other step has its file's part's)
  const color = (s, i) => (s.kind === 'guide' ? STEP_COLOR[i % 4] : colorOfFile(s.p));
  const colorOfFile = (p) =>
    LAYER[facts?.files?.find((f) => f.p === p)?.layer || 'logic']?.[3] || 'var(--violet)';
  const x = (i) => gap / 2 + i * gap;
  return (
    <svg
      className={`t5-map ${big ? 'big' : ''}`}
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={
        at == null ? `${steps.length} steps` : `Step ${at + 1} of ${steps.length}: ${steps[at]?.p}`
      }
    >
      {steps.slice(1).map((_, i) => (
        <line
          key={`l${i}`}
          x1={x(i) + 15}
          x2={x(i + 1) - 15}
          y1={y}
          y2={y}
          className={`t5-edge ${at != null && i < at ? 'on' : ''}`}
        />
      ))}
      {steps.map((s, i) => {
        const state = at == null ? 'all' : i < at ? 'past' : i === at ? 'now' : 'next';
        return (
          <g
            key={i}
            className={`t5-node ${state}`}
            style={{ '--c': color(s, i) }}
            transform={`translate(${x(i)} ${y})`}
            onClick={onGo ? () => onGo(i) : undefined}
            role={onGo ? 'button' : undefined}
            aria-label={onGo ? `Step ${i + 1}: ${s.p}` : undefined}
          >
            {onGo && <rect x={2 - gap / 2} y={-y} width={gap - 4} height={h} className="t5-hit" />}
            {state === 'now' && <circle r="21" className="t5-halo" />}
            <circle r="15" className="t5-dot" />
            <svg x="-9" y="-9" width="18" height="18" viewBox="0 0 24 24" className="t5-ic">
              {s.icon ? <path d={s.icon} /> : GLYPH[s.kind] || GLYPH.core}
            </svg>

            <text y={big ? 40 : 36} className="t5-name">
              {short(nameOf(s.p))}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
const short = (s) => (s.length > 13 ? `${s.slice(0, 12)}…` : s);
// a file's name under its dot: no folder, no ending (a Python package's own file is named after its folder)
const nameOf = (p) => {
  const parts = p.split('/');
  const base = (parts.pop() || '').replace(/\.[^.]+$/, '');
  return /^__(init|main)__$/.test(base) && parts.length ? parts.pop() : base;
};

/**
 * The step you're on, at the top of the file drawer: the map, one line, Back and Next, and its link.
 * @param {{ i: number, steps: TourStep[], go: (i: number) => void, facts: any, full?: string,
 *   here?: { from: number, text: string } | null, onQuestion?: (() => void) | null }} props
 *   onQuestion: a question about how it works, for the end of the walk
 */
export function TourCard({ i, steps, go, facts, full, here = null, onQuestion = null }) {
  const [link, setLink] = useState(/** @type {string | null} */ (null));
  // (on the web, the walk's end says so, with tomorrow's reason to come back: today's puzzle and a reminder)
  const [finished, setFinished] = useState(false);
  const step = steps[i];
  const last = i + 1 >= steps.length;
  // (a phone shares it the way it shares anything; elsewhere the link shows, ready to copy: never the clipboard)
  const share = async () => {
    const url = `${shareLink(full)}&step=${i + 1}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${full}, step ${i + 1}`, url });
        return;
      }
    } catch {
      return;
    }
    setLink(link ? null : url);
  };
  if (finished) {
    const today = dailyAt();
    return (
      <div className="t5-card t5-end" role="status">
        <TourMap steps={steps} at={steps.length - 1} facts={facts} onGo={go} />
        <p className="t5-end-t">
          <b>✓ You’ve read the {steps.length} parts that matter.</b>{' '}
          {onQuestion
            ? 'One question to see if it stuck?'
            : 'A new coding puzzle comes out every day.'}
        </p>
        <div className="t5-row">
          {onQuestion ? (
            <button
              className="btn tiny"
              onClick={() => {
                used('tour5-question');
                onQuestion();
              }}
            >
              Ask me →
            </button>
          ) : (
            <>
              <a className="btn tiny" href="?daily=today" onClick={() => used('tour5-daily')}>
                Today’s puzzle #{today.n} →
              </a>
              <Remind />
            </>
          )}
          <button className="btn ghost tiny t5-close" onClick={() => go(steps.length)}>
            Close
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="t5-card" key={i}>
      <TourMap steps={steps} at={i} facts={facts} onGo={go} />
      <div className="t5-say">
        <span className="t5-n">
          {i + 1}/{steps.length}
        </span>
        <span className="t5-w">
          {step?.name && <b className="t5-title">{step.name}</b>}
          {step?.why}
        </span>
      </div>
      {step?.real ? (
        <p className="t5-here t5-real">
          <span className="t5-line">Line {step.line}</span> {step.real}
        </p>
      ) : (
        here && (
          <p className="t5-here">
            <span className="t5-line">Line {here.from}</span> {here.text}
          </p>
        )
      )}
      <div className="t5-row">
        <button
          className="ib t5-back"
          aria-label="Back"
          disabled={i === 0}
          onClick={() => go(i - 1)}
        >
          ◀
        </button>
        {WEB && full && (
          <button className="btn ghost tiny t5-share" onClick={share}>
            Share this step
          </button>
        )}
        <button
          className="btn tiny t5-next"
          onClick={() => {
            if (!last) return go(i + 1);
            used('tour5-done');
            if (WEB) setFinished(true);
            else go(i + 1);
          }}
        >
          {last ? 'Done ✓' : `Next: ${steps[i + 1].name || short(nameOf(steps[i + 1].p))} →`}
        </button>
      </div>
      {link && (
        <input
          className="t5-link"
          readOnly
          value={link}
          aria-label="Link to this step"
          onFocus={(e) => e.currentTarget.select()}
          autoFocus
        />
      )}
    </div>
  );
}

/**
 * The one button that starts it, where "Walk me through it" would be without an AI.
 * @param {{ n: number, onStart: () => void, className?: string }} props
 */
export function FiveButton({ n, onStart, className = 'walk-btn' }) {
  return (
    <button className={`${className} t5-go`} onClick={onStart}>
      ▶ Read it in {n} steps
    </button>
  );
}

/**
 * Where a reading order would be (Study it, Learn from it) when there's no AI's: the walk as a picture, and Start.
 * @param {{ steps: TourStep[], facts: any, onStart: () => void, phone?: boolean, lit?: boolean }} props
 * (lit: where it starts is lit, the rest still to come)
 */
export function TourPreview({ steps, facts, onStart, phone = false, lit = false }) {
  return (
    <button className={`t5-pre ${phone ? 'phone' : ''}`} onClick={onStart}>
      <TourMap steps={steps} facts={facts} big at={lit ? 0 : null} />
      <span className="t5-pre-go">▶ Read it in {steps.length} steps</span>
    </button>
  );
}

/**
 * A famous project's picture (atlas/guides.js): the parts its guide reads, in order, each with a drawing of what it
 * does. Pressing one opens the walk there.
 * @param {{ steps: TourStep[], onGo: (i: number) => void, onStart?: () => void, phone?: boolean,
 *   moved?: Set<string> | null }} props   moved: the files that changed since you were last here
 */
export function GuideMap({ steps, onGo, onStart, phone = false, moved = null }) {
  const map = (
    <ol className={`guide-map ${phone ? 'phone' : ''}`} style={{ '--n': steps.length }}>
      {steps.map((s, i) => (
        <li key={i} style={{ '--c': STEP_COLOR[i % 4], '--i': i }}>
          <button className="gm-card" onClick={() => onGo(i)}>
            <span className="gm-ic" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d={s.icon} />
              </svg>
            </span>
            <span className="gm-t">
              <b>
                <span className="gm-n">{i + 1}</span> {s.name}
              </b>
              <span className="gm-say">{s.card}</span>
              <span className="gm-file">
                {s.p.split('/').pop()}
                {moved?.has(s.p) && <em>changed</em>}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
  if (phone) return map;
  return (
    <section className="bigpic">
      <div className="bp-head">
        <span className="mini-h">the {steps.length} parts that matter</span>
        <span className="bp-hint">
          click any part to read it
          {onStart && <FiveButton n={steps.length} onStart={onStart} />}
        </span>
      </div>
      {map}
    </section>
  );
}
