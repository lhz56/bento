// The first thing you see for any repo: the whole system as one living picture.
// Left to right: who starts things → the parts of this code → where things end up.
// Every station has a plain name, what it does, and the real technical word for it. Click to go deeper.
import { tap } from '../platform.js';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BY_ID } from '../atlas/catalog.js';
import { LAYER, areaOf } from '../atlas/analyze.js';
import { fallbackFlow } from '../atlas/flow.js';
import { used } from '../web.js';

export { fallbackFlow };
import Brand from './Brand.jsx';
import Md from './Md.jsx';
import { ChangedFile } from './atlas/Changed.jsx';
import { FiveButton } from './atlas/Tour5.jsx';

/**
 * the box a file is in: the one that names it, else its layer's, else its folder's
 * @param {{ nodes: any[] }} flow @param {string | null} p @param {any} facts
 */
export const nodeOf = (flow, p, facts) => {
  if (!p) return null;
  const layer = facts?.files?.find((f) => f.p === p)?.layer;
  return (
    flow.nodes.find((n) => (n.files || []).includes(p)) ||
    flow.nodes.find((n) => n.id === `a-${areaOf(p)}`) ||
    flow.nodes.find((n) => layer && n.id === layer) ||
    null
  )?.id;
};

const KIND = {
  person: [
    'var(--accent)',
    <path key="p" d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8c0-3.3 3.1-6 7-6s7 2.7 7 6" />,
  ],
  part: ['var(--violet)', <path key="c" d="M8 7 3 12l5 5M16 7l5 5-5 5" />],
  store: [
    'var(--mint)',
    <g key="s">
      <ellipse cx="12" cy="6" rx="7" ry="3" />
      <path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" />
    </g>,
  ],
  outside: [
    'var(--sky)',
    <g key="o">
      <circle cx="12" cy="12" r="8" />
      <path d="M4 12h16M12 4c2.5 2.5 2.5 13.5 0 16M12 4c-2.5 2.5-2.5 13.5 0 16" />
    </g>,
  ],
};

function layout(flow, width) {
  const nodes = flow.nodes.slice(0, 10);
  const ids = new Set(nodes.map((n) => n.id));
  const edges = (flow.edges || []).filter(
    (e) => ids.has(e.from) && ids.has(e.to) && e.from !== e.to,
  );
  const depth = Object.fromEntries(nodes.map((n) => [n.id, 0]));
  for (let k = 0; k < nodes.length; k++)
    for (const e of edges)
      if (depth[e.to] < depth[e.from] + 1 && depth[e.from] + 1 < nodes.length)
        depth[e.to] = depth[e.from] + 1;
  const cols = [];
  nodes.forEach((n) => {
    (cols[depth[n.id]] ||= []).push(n);
  });
  const columns = cols.filter(Boolean);
  const nc = columns.length;
  const pad = 8,
    colW = (width - pad * 2) / Math.max(1, nc),
    nw = Math.min(196, colW - 34);
  const tall = 136,
    small = 64,
    gap = 14;
  const heights = columns.map((col) => (col.length > 3 ? small : tall));
  const totals = columns.map((col, i) => col.length * heights[i] + (col.length - 1) * gap);
  const height = Math.max(...totals, tall) + 24;
  const pos = {};
  columns.forEach((col, ci) => {
    const h = heights[ci];
    let y = (height - totals[ci]) / 2;
    col.forEach((n) => {
      pos[n.id] = { x: pad + ci * colW + (colW - nw) / 2, y, w: nw, h, compact: h === small };
      y += h + gap;
    });
  });
  return { nodes: columns.flat(), edges, pos, H: height, roomy: colW - nw > 120 };
}

function MakePathBtn({ go }) {
  const [st, setSt] = useState(null);
  return (
    <button
      className="tk-path"
      disabled={st === 'busy'}
      onClick={async () => {
        setSt('busy');
        try {
          await go();
          setSt(null);
        } catch (e) {
          setSt(String(e.message || e));
        }
      }}
    >
      {st === 'busy' ? 'Designing your path…' : st ? st : '⤳ Turn these into my learning path'}
    </button>
  );
}

/**
 * @param {{ appName?: string, onMakePath?: (goal: string) => void, build?: any, onBuild?: (mini: string) => void,
 *   flow: any, terms?: any[], tools: any[], pathIdx: Map<string, number>, onOpen: (path: string) => void,
 *   onAsk?: (question: string, focus?: string) => void, narrating?: boolean, role: (path: string) => string,
 *   five?: number, onFive?: () => void, lit?: string | null, facts?: any,
 *   changed?: Record<string, any[]> | null, since?: string }} props
 */
export default function BigPicture({
  appName,
  onMakePath,
  build,
  onBuild,
  flow,
  terms = [],
  tools,
  pathIdx,
  onOpen,
  onAsk,
  narrating,
  role,
  five = 0,
  onFive,
  lit = null,
  facts = null,
  changed = null,
  since = '',
}) {
  const box = useRef(null);
  // (the box where it starts, lit until you pick another: with no AI, where to begin is the first thing to see)
  const litId = useMemo(
    () => (flow.fallback ? nodeOf(flow, lit, facts) : null),
    [flow, lit, facts],
  );
  const [w, setW] = useState(900);
  const [sel, setSel] = useState(null);
  const [word, setWord] = useState(null);
  // guided walk: each part in order, opened and read aloud (Mac voice), advancing when the voice finishes
  const [walk, setWalk] = useState(null);
  const plain = (t) =>
    String(t || '')
      .replace(/\[\[[^|\]]+\|([^\]]+)\]\]/g, '$1')
      .replace(/\*\*|`/g, '');
  useEffect(() => {
    if (walk == null) return;
    const nodes = flowLayout.nodes;
    if (walk >= nodes.length) {
      setWalk(null);
      setSel(null);
      return;
    }
    const node = nodes[walk];
    setSel(node.id);
    let done = false;
    const next = () => {
      if (!done) {
        done = true;
        setWalk((w) => (w == null ? null : w + 1));
      }
    };
    const sy = window.speechSynthesis;
    let timer;
    if (sy) {
      sy.cancel();
      const text = `${node.label}. ${plain(node.more || node.does)}${node.term ? `. The technical word for this is ${node.term}.` : ''}`;
      const utterance = new SpeechSynthesisUtterance(text);
      const lg = document.documentElement.lang || 'en';
      utterance.lang = lg;
      const vs = sy.getVoices().filter((x) => x.lang.toLowerCase().startsWith(lg));
      const voice =
        vs.find((x) => /Samantha|Daniel|Ava|Serena|Premium|Enhanced/i.test(x.name)) || vs[0];
      if (voice) utterance.voice = voice;
      utterance.rate = 1.03;
      utterance.onend = () => (timer = setTimeout(next, 500));
      sy.speak(utterance);
      timer = setTimeout(next, Math.max(4500, text.split(/\s+/).length * 400 + 1200)); // in case the voice never reports finishing
    } else timer = setTimeout(next, 4500);
    return () => {
      done = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a walkthrough follows the picture it started on
  }, [walk]);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);
  const stopWalk = () => {
    setWalk(null);
    window.speechSynthesis?.cancel();
  };
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const flowLayout = useMemo(() => layout(flow, w), [flow, w]);
  const narrow = Math.min(999, ...Object.values(flowLayout.pos).map((q) => q.w)) < 120; // cards too thin to read → go vertical
  const node = flowLayout.nodes.find((n) => n.id === sel);
  useEffect(() => {
    if (!narrow || !sel) return undefined;
    const timer = setTimeout(
      () =>
        box.current
          ?.querySelector(walk != null ? '.vf-node.on' : '.dive.open')
          ?.scrollIntoView({ behavior: 'smooth', block: walk != null ? 'start' : 'nearest' }),
      80,
    );
    return () => clearTimeout(timer);
  }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps -- scrolls to a part when you pick one; walk and narrow are read as they are then
  // (coming back: a box that changed since carries how many of its files did; picking it lists them)
  const moved = (id) => changed?.[id]?.length || 0;
  const pickBox = (id) => {
    if (sel !== id && moved(id)) used('changes-box');
    setSel(sel === id ? null : id);
  };
  const badge = (id) =>
    moved(id) > 0 && (
      <span className="fn-chg" aria-label={`${moved(id)} changed`}>
        {moved(id)}
      </span>
    );
  const toolFor = (n) =>
    (n.stack && (tools.find((t) => t.id === n.stack) || BY_ID[n.stack])) || null;
  const termDef = (term) => {
    const key = String(term || '').toLowerCase();
    if (!key) return null;
    return (
      terms.find((x) => String(x.term).toLowerCase() === key) ||
      terms.find((x) => {
        const y = String(x.term).toLowerCase();
        return y.length > 2 && (key.includes(y) || y.includes(key));
      })
    );
  };

  // where a line leaves one part and reaches another: out of the right side and into the left, and the other way
  // round for a part that's further back, so a line never crosses the parts it joins
  const ends = (e) => {
    const from = flowLayout.pos[e.from],
      to = flowLayout.pos[e.to];
    const back = to.x < from.x;
    return {
      x1: back ? from.x : from.x + from.w,
      y1: from.y + from.h / 2,
      x2: back || to.x === from.x ? to.x + to.w : to.x,
      y2: to.y + to.h / 2,
      out: back ? -1 : 1,
      into: back || to.x === from.x ? -1 : 1,
    };
  };
  const path = (e) => {
    const { x1, y1, x2, y2, out, into } = ends(e);
    const dx = Math.max(30, Math.abs(x2 - x1) * 0.5);
    return `M${x1},${y1} C${x1 + dx * out},${y1} ${x2 - dx * into},${y2} ${x2},${y2}`;
  };

  // what the part you picked does: under the picture, or (on a phone) right under the part itself
  const dive = (
    <div className={`dive ${node ? 'open' : ''}`}>
      {node && (
        <div className="dive-in" key={node.id}>
          <div className="dive-main">
            <div className="dive-k">
              {node.kind === 'person'
                ? 'who starts it'
                : node.kind === 'outside'
                  ? 'outside help'
                  : node.kind === 'store'
                    ? 'where things are kept'
                    : 'part of this code'}
            </div>
            <h3>{node.label}</h3>
            {moved(node.id) > 0 && (
              <div className="dive-chg">
                <span className="mini-h">changed since {since}</span>
                {changed[node.id].map((f) => (
                  <ChangedFile key={f.p} f={f} onOpen={onOpen} />
                ))}
              </div>
            )}
            <p>{node.more ? <Md text={node.more} /> : node.does}</p>
            {(node.files || []).filter((f) => pathIdx.has(f)).length > 0 && (
              <div className="dive-files">
                {node.files
                  .filter((f) => pathIdx.has(f))
                  .map((f) => (
                    <button key={f} className="file-chip" onClick={() => onOpen(f)}>
                      {f}
                      {role(f) && <span>{role(f)}</span>}
                    </button>
                  ))}
              </div>
            )}
          </div>
          <div className="dive-side">
            {node.term && (
              <div className="dive-term">
                <span className="tc-k2">the real word</span>
                <b>{node.term}</b>
                <span>
                  {termDef(node.term)?.plain ||
                    'Ask below and Bento will explain it with an example.'}
                </span>
                {termDef(node.term)?.like && <i>≈ {termDef(node.term).like}</i>}
              </div>
            )}
            <button
              className="btn"
              onClick={() =>
                onAsk(
                  `How does “${node.label}” (${node.term || node.kind}) work in this project?`,
                  (node.files || []).find((f) => pathIdx.has(f)),
                )
              }
            >
              Show me in the code →
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <section className="bigpic">
      <div className="bp-head">
        <span className="mini-h">the big picture</span>
        <span className="bp-hint">
          {flow.fallback && narrating ? (
            <>
              <span className="lens-spin" />
              drawing the real picture…
            </>
          ) : (
            <>
              {tap('click any part to go deeper')}
              {flow.fallback && five > 0 && onFive && <FiveButton n={five} onStart={onFive} />}
              {!flow.fallback && (
                <button
                  className={`walk-btn ${walk != null ? 'on' : ''}`}
                  onClick={() => (walk != null ? stopWalk() : setWalk(0))}
                >
                  {walk != null
                    ? `■ Stop (${walk + 1}/${flowLayout.nodes.length})`
                    : '▶ Walk me through it'}
                </button>
              )}
            </>
          )}
        </span>
      </div>
      {narrow ? (
        <div className={`vflow ${flow.fallback ? 'is-fallback' : ''}`} ref={box}>
          {flowLayout.nodes.map((node, i) => {
            const tool = toolFor(node);
            const [color, glyph] = KIND[node.kind] || KIND.part;
            const into = flowLayout.edges.find((e) => e.to === node.id);
            return (
              <div key={node.id}>
                {i > 0 && (
                  <div className="vf-edge">
                    <i />
                    {into?.label && <span>{into.label}</span>}
                  </div>
                )}
                <button
                  className={`vf-node ${sel === node.id ? 'on' : ''} ${!sel && litId === node.id ? 'lit' : ''} ${moved(node.id) ? 'chgd' : ''}`}
                  style={{ '--c': node.layer ? LAYER[node.layer][3] : color }}
                  onClick={() => pickBox(node.id)}
                >
                  {badge(node.id)}
                  {tool ? (
                    <Brand slug={tool.slug} name={tool.name} color={tool.color} size={28} />
                  ) : (
                    <span className="fn-glyph" style={{ width: 28, height: 28 }}>
                      <svg viewBox="0 0 24 24" width={16} height={16}>
                        {glyph}
                      </svg>
                    </span>
                  )}
                  <span className="vf-t">
                    <b>{node.label}</b>
                    {node.does && <span className="vf-does">{node.does}</span>}
                  </span>
                  {!sel && litId === node.id ? (
                    <span className="fn-start">starts here</span>
                  ) : (
                    node.term && <span className="fn-term">{node.term}</span>
                  )}
                </button>
                {sel === node.id && dive}
              </div>
            );
          })}
        </div>
      ) : (
        <div
          className={`flow ${flow.fallback ? 'is-fallback' : ''}`}
          ref={box}
          style={{ height: flowLayout.H }}
        >
          <svg className="flow-svg" width={w} height={flowLayout.H}>
            {flowLayout.edges.map((e, i) => {
              const pathD = path(e);
              const on = sel && (e.from === sel || e.to === sel);
              return (
                <g key={i} className={`fe ${on ? 'on' : ''} ${sel && !on ? 'dim' : ''}`}>
                  <path d={pathD} className="fe-line" />
                  <circle r="3.6" className="fe-pkt">
                    <animateMotion
                      dur={`${2.2 + (i % 3) * 0.4}s`}
                      repeatCount="indefinite"
                      begin={`${(i * 0.37) % 2}s`}
                      path={pathD}
                    />
                  </circle>
                </g>
              );
            })}
          </svg>
          {flowLayout.edges
            .filter(
              (e) =>
                e.label &&
                ((flowLayout.roomy && flowLayout.edges.length <= 9) ||
                  (sel && (e.from === sel || e.to === sel))),
            )
            .map((e, i) => {
              const { x1, y1, x2, y2 } = ends(e);
              return (
                <span
                  key={`l${i}`}
                  className={`fe-label ${sel && e.from !== sel && e.to !== sel ? 'dim' : ''}`}
                  style={{
                    left: (x1 + x2) / 2,
                    top: (y1 + y2) / 2,
                  }}
                >
                  {e.label}
                </span>
              );
            })}
          {flowLayout.nodes.map((node, i) => {
            const pos = flowLayout.pos[node.id];
            const tool = toolFor(node);
            const [color, glyph] = KIND[node.kind] || KIND.part;
            return (
              <button
                key={node.id}
                className={`fnode k-${node.kind} ${pos.compact ? 'compact' : ''} ${sel === node.id ? 'on' : ''} ${sel && sel !== node.id ? 'dim' : ''} ${!sel && litId === node.id ? 'lit' : ''} ${moved(node.id) ? 'chgd' : ''}`}
                style={{
                  left: pos.x,
                  top: pos.y,
                  width: pos.w,
                  height: pos.h,
                  '--c': node.layer ? LAYER[node.layer][3] : color,
                  animationDelay: `${i * 70}ms`,
                }}
                onClick={() => {
                  stopWalk();
                  pickBox(node.id);
                }}
              >
                {badge(node.id)}
                <span className="fn-ic">
                  {tool ? (
                    <Brand
                      slug={tool.slug}
                      name={tool.name}
                      color={tool.color}
                      size={pos.compact ? 30 : 40}
                    />
                  ) : (
                    <span
                      className="fn-glyph"
                      style={{ width: pos.compact ? 30 : 40, height: pos.compact ? 30 : 40 }}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        width={pos.compact ? 17 : 22}
                        height={pos.compact ? 17 : 22}
                      >
                        {glyph}
                      </svg>
                    </span>
                  )}
                </span>
                {!sel && litId === node.id && <span className="fn-start">starts here</span>}
                <span className="fn-body">
                  <b className="fn-label">{node.label}</b>
                  {!pos.compact && node.does && <span className="fn-does">{node.does}</span>}
                  {node.term && <span className="fn-term">{node.term}</span>}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {!narrow && dive}

      {build && (
        <div className="takes">
          <div className="tk-l">
            <span className="mini-h">what it takes to build this</span>
            <div className="tk-skills">
              {(build.skills || []).map((x, i) => (
                <span key={i}>
                  <i>{i + 1}</i>
                  {x}
                </span>
              ))}
            </div>
            {onMakePath && build.skills?.length > 0 && (
              <MakePathBtn
                go={() =>
                  onMakePath(
                    `be able to build something like ${appName || 'this app'}. It takes: ${build.skills.join(', ')}. ${build.mini ? `A first small version: ${build.mini}` : ''}`,
                  )
                }
              />
            )}
          </div>
          <div className="tk-time">
            <span className="mini-h">for a beginner</span>
            <b>{build.time}</b>
          </div>
          {build.mini && onBuild && (
            <button className="tk-go" onClick={() => onBuild(build.mini)}>
              <span className="tk-k">build a mini version with me</span>
              <span className="tk-m">{build.mini}</span>
              <span className="tk-arrow">→</span>
            </button>
          )}
        </div>
      )}
      {terms.length > 0 && (
        <div className="bp-words">
          <span className="mini-h">words you’ll meet</span>
          {terms.map((term) => (
            <button
              key={term.term}
              className={`wchip ${word === term.term ? 'on' : ''}`}
              onClick={() => setWord(word === term.term ? null : term.term)}
            >
              {term.term}
            </button>
          ))}
          {word &&
            (() => {
              const def = termDef(word);
              return (
                def && (
                  <div className="wdef" key={word}>
                    <b>{def.term}</b> {def.plain}
                    {def.like && <i> ≈ {def.like}</i>}
                  </div>
                )
              );
            })()}
        </div>
      )}
    </section>
  );
}
