// The project as a thing you can take apart: a solid block that opens into its layers, one above the other, as an
// exploded drawing does. A light runs down the cable beside them, a layer can be pulled out, and closed it's what
// shows while a project is on its way.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

// a layer's own color, from the top down
export const TONE = ['var(--e5-1)', 'var(--e5-2)', 'var(--e5-3)', 'var(--e5-4)', 'var(--e5-5)'];

const W = 360;
const CX = 132; // the block's middle: room on the left for the way back up, and on the right for the names
const HW = 104;
const HH = 56;
const T = 17; // how thick a layer is
const TOP = 106; // the first layer's middle, under the person
const EDGE = HW * 0.906; // where a layer's rounded corner really ends
const GAP = { 2: 128, 3: 112, 4: 96, 5: 84 };

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** where everything is, for n layers */
export function shape(n) {
  const gap = GAP[n] || 84;
  const y = Array.from({ length: n }, (_, i) => TOP + i * gap);
  const h = y[n - 1] + HH + T + 30;
  // closed: the same layers with no air between them, in the middle
  const shut = y.map((_, i) => h / 2 - ((n - 1) * T) / 2 - T / 2 + i * T);
  const x = CX + EDGE;
  const legs = [
    `M${CX + 24} 26 C ${x + 26} 26, ${x + 34} ${y[0] - 34}, ${x} ${y[0] + T / 2}`,
    ...y.slice(1).map((to, i) => {
      const from = y[i] + T / 2;
      const end = to + T / 2;
      return `M${x} ${from} C ${x + 30} ${from + gap * 0.22}, ${x + 30} ${end - gap * 0.22}, ${x} ${end}`;
    }),
  ];
  const l = CX - EDGE;
  const low = y[n - 1] + T / 2;
  const back = `M${l} ${low} C ${l - 46} ${low - 30}, ${l - 46} 26, ${CX - 24} 26`;
  return { h, y, shut, legs, back };
}

const face = `matrix(${HW / 100} ${HH / 100} ${-HW / 100} ${HH / 100} 0 0)`;
const Plate = (props) => (
  <rect x="-50" y="-50" width="100" height="100" rx="16" transform={face} {...props} />
);

function Layer({ icon, lifted }) {
  return (
    <>
      {/* the side: the bottom's outline, and the band between it and the top */}
      <g className="e5-side">
        <Plate transform={`translate(0 ${T}) ${face}`} />
        <rect x={-EDGE} width={EDGE * 2} y="0" height={T} />
      </g>
      <g className="e5-side e5-side-r">
        <path d={`M0 ${HH - 5} L${EDGE} 0 V${T} L0 ${HH + T - 5} Z`} />
      </g>
      <Plate className="e5-top" />
      <Plate className="e5-sheen" />
      <rect className="e5-tray" x="-41" y="-41" width="82" height="82" rx="10" transform={face} />
      {lifted && <Plate className="e5-cast" />}
      {/* its drawing, standing a little off the surface */}
      {icon && (
        <g className="e5-icon">
          {[-1, 0, 1, 2, 3, 4, 5].map((up) => (
            <path key={up} d={icon} transform={`translate(-39 ${-21 - up}) scale(3.25 1.95)`} />
          ))}
          <path className="on" d={icon} transform="translate(-39 -27) scale(3.25 1.95)" />
        </g>
      )}
    </>
  );
}

/**
 * @param {{ parts: { name: string, icon?: string }[], open?: boolean, at?: number, lit?: number, out?: number | null,
 *   asleep?: boolean, done?: boolean, says?: string, onPick?: ((i: number) => void) | null, picks?: string,
 *   onLand?: () => void, busy?: string | null }} props
 *   at: how far the light has come (-1 not set off, 0…n-1 at a layer, n back with you); lit: the layer talked about;
 *   out: the layer pulled out; asleep: something is missing and nothing works; says: the person's words;
 *   busy: said under a closed block
 */
export default function Block({
  parts,
  open = true,
  at = -1,
  lit = -1,
  out = null,
  asleep = false,
  done = false,
  says = '',
  onPick = null,
  picks = '',
  busy = null,
}) {
  const n = parts.length;
  const { h, y, shut, legs, back } = shape(n);
  const [arrived, setArrived] = useState(at);
  const paths = useRef(/** @type {(SVGPathElement | null)[]} */ ([]));
  const lights = useRef(/** @type {(SVGPathElement | null)[]} */ ([]));
  const ball = useRef(/** @type {SVGGElement | null} */ (null));
  const was = useRef(at);

  // the light runs along the cable from where it was to where it's wanted, one leg at a time
  useLayoutEffect(() => {
    const from = was.current;
    was.current = at;
    const put = (leg, t) => {
      const path = paths.current[leg];
      const len = path.getTotalLength();
      const at = path.getPointAtLength(len * t);
      ball.current.setAttribute('transform', `translate(${at.x} ${at.y})`);
      lights.current[leg].style.strokeDashoffset = String(1 - t);
    };
    for (let leg = 0; leg <= n; leg++)
      lights.current[leg].style.strokeDashoffset = leg <= Math.min(from, at) ? '0' : '1';
    if (at < 0) {
      put(0, 0);
      setArrived(at);
      return undefined;
    }
    if (from === at || at < from || still()) {
      for (let leg = 0; leg <= at; leg++) put(leg, 1);
      setArrived(at);
      return undefined;
    }
    let leg = from + 1;
    let start = 0;
    let frame = 0;
    const run = (now) => {
      start ||= now;
      const ms = leg === n ? 1050 : 560;
      const t = Math.min(1, (now - start) / ms);
      put(leg, t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
      if (t >= 1) {
        setArrived(leg);
        if (leg === at) return;
        leg += 1;
        start = now;
      }
      frame = requestAnimationFrame(run);
    };
    frame = requestAnimationFrame(run);
    return () => cancelAnimationFrame(frame);
  }, [at, n]);

  // opening is worth seeing: it stays shut for a moment first
  const [apart, setApart] = useState(open && still());
  useEffect(() => {
    if (!open) return setApart(false);
    const t = setTimeout(() => setApart(true), still() ? 0 : 420);
    return () => clearTimeout(t);
  }, [open]);

  const state = (i) =>
    [
      'e5-layer',
      out === i && 'is-out',
      out != null && out !== i && i > out && 'is-dark',
      asleep && 'is-dark',
      lit >= 0 && lit !== i && 'is-dim',
      lit === i && arrived >= i && 'is-lit',
      done && 'is-done',
    ]
      .filter(Boolean)
      .join(' ');
  const pct = (v, of) => `${(v / of) * 100}%`;
  return (
    <div
      className={`e5-block ${apart ? 'is-apart' : 'is-shut'} ${onPick ? 'is-live' : ''}`}
      style={{ '--w': W, '--h': h, '--n': n, '--drop': `${shut[n - 1] - y[n - 1]}px` }}
    >
      <svg viewBox={`0 0 ${W} ${h}`} aria-hidden="true">
        <defs>
          <radialGradient id="e5-floor">
            <stop offset="0" stopColor="var(--e5-shade)" stopOpacity="0.34" />
            <stop offset="1" stopColor="var(--e5-shade)" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="e5-gloss" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.42" />
            <stop offset="0.55" stopColor="#fff" stopOpacity="0.05" />
            <stop offset="1" stopColor="#000" stopOpacity="0.08" />
          </linearGradient>
          <radialGradient id="e5-glow">
            <stop offset="0" stopColor="#fff" />
            <stop offset="0.35" stopColor="var(--e5-light)" stopOpacity="0.9" />
            <stop offset="1" stopColor="var(--e5-light)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse
          className="e5-floor"
          cx={CX}
          cy={y[n - 1] + HH + T}
          rx={HW * 1.05}
          ry="24"
          fill="url(#e5-floor)"
        />
        <g className="e5-cable">
          <path d={back} />
          {legs.map((d, i) => (
            <path key={d} d={d} ref={(el) => void (paths.current[i] = el)} />
          ))}
          <path d={back} ref={(el) => void (paths.current[n] = el)} />
        </g>
        {/* (the lowest first, so each one above covers what's behind it) */}
        {parts
          .map((x, i) => (
            <g
              key={i}
              className={state(i)}
              style={{
                '--tone': TONE[i % TONE.length],
                '--y': `${y[i]}px`,
                '--shut': `${shut[i]}px`,
                '--i': i,
              }}
              onClick={onPick ? () => onPick(i) : undefined}
            >
              <g className="e5-ghost">
                <Plate />
              </g>
              <g className="e5-solid">
                <Layer icon={x.icon} lifted={i > 0} />
                <Plate className="e5-ring" />
              </g>
            </g>
          ))
          .reverse()}
        <g className="e5-cable on">
          {legs.map((d, i) => (
            <path key={d} d={d} pathLength="1" ref={(el) => void (lights.current[i] = el)} />
          ))}
          <path d={back} pathLength="1" ref={(el) => void (lights.current[n] = el)} />
        </g>
        <g ref={ball} className={`e5-ball ${at >= 0 && out == null && !asleep ? 'on' : ''}`}>
          <circle r="17" fill="url(#e5-glow)" />
          <circle r="5" fill="#fff" />
        </g>
      </svg>
      <div
        className={`e5-you ${says ? 'says' : ''} ${arrived >= n ? 'got' : ''}`}
        style={{ left: pct(CX, W), top: pct(26, h) }}
      >
        <span>{says || 'You'}</span>
      </div>
      {parts.map((x, i) => {
        const body = (
          <>
            <i style={{ '--c': TONE[i % TONE.length] }} />
            <span>{x.name}</span>
          </>
        );
        const props = {
          className: `e5-name ${lit >= 0 && lit !== i ? 'is-dim' : ''} ${lit === i ? 'is-lit' : ''} ${out === i ? 'is-out' : ''}`,
          style: { left: pct(CX + EDGE + 24, W), top: pct(y[i] + T / 2, h), '--i': i },
        };
        return onPick ? (
          <button key={i} type="button" {...props} onClick={() => onPick(i)}>
            {picks && <span className="sr-only">{picks} </span>}
            {body}
          </button>
        ) : (
          <div key={i} {...props}>
            {body}
          </div>
        );
      })}
      {busy && <p className="e5-busy">{busy}</p>}
    </div>
  );
}
