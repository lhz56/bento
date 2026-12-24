// A file opened from the Atlas: its code, what it does, and the ripple (what uses it, and what that touches).
import { useState, useMemo, useEffect, useRef } from 'react';
import { displayName, LAYER, langColor } from '../../atlas/analyze.js';
import { defLine, firstCode } from '../../atlas/structure.js';
import { walkFile } from '../../atlas/walk.js';
import { used } from '../../web.js';
import Brand from '../Brand.jsx';
import { useDialog } from '../a11y.js';
import Editor from '../EditorLazy.jsx';
import { sameLines } from '../../atlas/sourceMatch.js';
import Md from '../Md.jsx';
import { TourCard } from './Tour5.jsx';

const edLang = (l) =>
  l === 'Python' ? 'python' : l === 'TypeScript' ? 'typescript' : 'javascript';

// Ripple: change this file, and who could feel it? Rings = how many hops away (direct users, their users, …).
const revCache = new WeakMap();

function reverseOf(facts) {
  let rev = revCache.get(facts);
  if (rev) return rev;
  rev = facts.files.map(() => []);
  facts.files.forEach((g, j) => g.imp.forEach((i) => rev[i]?.push(j)));
  revCache.set(facts, rev);
  return rev;
}

function Ripple({ facts, idx, onOpen }) {
  const [hov, setHov] = useState(null);
  const rings = useMemo(() => {
    const rev = reverseOf(facts);
    const seen = new Set([idx]);
    /** @type {number[][] & { more?: number }} */
    const out = [];
    let front = [idx];
    for (let depth = 0; depth < 3 && front.length; depth++) {
      const next = [];
      for (const i of front)
        for (const j of rev[i])
          if (!seen.has(j)) {
            seen.add(j);
            next.push(j);
          }
      if (next.length) out.push(next);
      front = next;
    }
    if (front.length) {
      let more = 0;
      const queue = [...front];
      while (queue.length) {
        const i = queue.pop();
        for (const j of rev[i])
          if (!seen.has(j)) {
            seen.add(j);
            more++;
            queue.push(j);
          }
      }
      if (more) out.more = more;
    }
    return out;
  }, [facts, idx]);
  // (a big project: files outside the map's sample that use this one directly, counted by atlas-core)
  const outside = facts.files[idx]?.more || 0;
  const total = rings.reduce((a, r) => a + r.length, 0) + (rings.more || 0) + outside;
  if (!total) return null;
  const whole = facts.files.length + (facts.followedOf || 0);
  const pct = Math.max(1, Math.round((total / whole) * 100));
  const width = 260,
    center = width / 2,
    radius = [44, 78, 112];
  return (
    <div className="ripple">
      <svg viewBox={`0 0 ${width} ${width}`} width={width} height={width} aria-hidden="true">
        {rings.map((_, depth) => (
          <circle
            key={depth}
            cx={center}
            cy={center}
            r={radius[depth]}
            className="rp-ring"
            style={{ animationDelay: `${depth * 0.25}s` }}
          />
        ))}
        {rings.map((ring, depth) =>
          ring.slice(0, Math.floor(radius[depth] / 1.6)).map((j, k, arr) => {
            const dr = Math.max(
              2.2,
              Math.min(5.5, ((Math.PI * radius[depth]) / arr.length) * 0.55),
            );
            const angle = (k / arr.length) * Math.PI * 2 - Math.PI / 2 + depth * 0.4;
            const file = facts.files[j];
            return (
              <circle
                key={j}
                cx={center + Math.cos(angle) * radius[depth]}
                cy={center + Math.sin(angle) * radius[depth]}
                r={hov === j ? dr + 2.5 : dr}
                fill={LAYER[file.layer]?.[3] || 'var(--ink-3)'}
                className="rp-dot"
                style={{ animationDelay: `${0.15 + depth * 0.25 + k * 0.01}s` }}
                onMouseEnter={() => setHov(j)}
                onMouseLeave={() => setHov(null)}
                onClick={() => onOpen(file.p)}
              />
            );
          }),
        )}
        <circle cx={center} cy={center} r={13} className="rp-core" />
      </svg>
      <div className="rp-text">
        <div className="mini-h">if this file changes</div>
        <div className="rp-big">
          <b>{total}</b> file{total === 1 ? '' : 's'} could feel it
        </div>
        <div className="rp-sub">
          {hov != null ? (
            <>
              <b>{displayName(facts.files[hov].p)}</b> · {facts.files[hov].p}
            </>
          ) : (
            <>
              That’s {pct}% of the project.{' '}
              {!rings.length && outside > 0 && (
                <span className="rp-hop">
                  use it directly: <b>{outside}</b>
                </span>
              )}
              {rings.map((ring, depth) => (
                <span key={depth} className="rp-hop">
                  {depth === 0 ? 'use it directly' : `${depth + 1} steps away`}:{' '}
                  <b>
                    {ring.length + (depth === 0 ? outside : 0)}
                    {depth === rings.length - 1 && rings.more ? `+${rings.more}` : ''}
                  </b>
                </span>
              ))}
            </>
          )}
        </div>
        <div className="rp-term">
          The word for this is <b>coupling</b>. The ring of files a change can reach is its{' '}
          <b>blast radius</b>.{' '}
          {total / whole > 0.25 || total >= 40
            ? 'This one is wide, so change it carefully and test a lot.'
            : 'This one is contained, so it’s fairly safe to change.'}
        </div>
      </div>
    </div>
  );
}

// =====================================================================================================
const EXT_LANG = {
  ts: 'TypeScript',
  tsx: 'TypeScript',
  js: 'JavaScript',
  jsx: 'JavaScript',
  mjs: 'JavaScript',
  cjs: 'JavaScript',
  py: 'Python',
  go: 'Go',
  rs: 'Rust',
  rb: 'Ruby',
  java: 'Java',
  kt: 'Kotlin',
  swift: 'Swift',
  c: 'C',
  cpp: 'C++',
  cs: 'C#',
  php: 'PHP',
  vue: 'Vue',
  svelte: 'Svelte',
  css: 'CSS',
  html: 'HTML',
  sql: 'SQL',
  sh: 'Shell',
};

export function Drawer({
  onOthers,
  tour,
  p,
  line: asked,
  proof = null,
  find,
  full,
  facts,
  pathIdx,
  role,
  stack,
  onClose,
  onOpen,
  readFile,
  onExplain,
  onAsk,
  canWalk,
  onNeedAI,
  phone,
}) {
  const [text, setText] = useState(null);
  // (a file that couldn't be read shows why instead of its code: that's never evidence a line moved)
  const [unread, setUnread] = useState(false);
  // A reopened project can have a saved map and newer file contents. Never
  // light up an unrelated line as evidence for the saved question.
  const fromQuestion = proof && proof.p === p && proof.line === asked;
  const dialog = useDialog(onClose);
  const splitTabs = phone || fromQuestion;
  // Which file the text on hand is from. Moving to another file (a next step) keeps the
  // last file's text for a moment: never judge the new lines against it.
  const [textFor, setTextFor] = useState(/** @type {string | null} */ (null));
  const mine = textFor === p;
  const stale = useMemo(() => {
    if (!fromQuestion || text == null || unread || !mine) return false;
    return !sameLines(text, asked, proof.code);
  }, [fromQuestion, asked, text, unread, proof, mine]);
  // the line to open at: the one asked for, or (a step of the 5-step walk) the one its code says matters
  const line = useMemo(
    () =>
      stale || unread
        ? null
        : asked || (find && text ? defLine(text, p, find) || firstCode(text, true) : null),
    [stale, unread, asked, find, text, p],
  );
  const five = !!tour?.five;
  // a step of a “Where would I change…?” path: its sentence, and the steps before and after
  const tracing = !!tour?.trace;
  // with no AI (the web version before one is connected), "Explain it line by line" pins notes read from the code
  // itself to its lines (atlas/walk.js), and offers an AI for the rest
  const [walking, setWalking] = useState(false);
  const [noteAt, setNoteAt] = useState(/** @type {number | null} */ (null)); // the line of the note being read
  useEffect(() => {
    setWalking(false);
    setNoteAt(null);
  }, [p]);
  // a phone: what the file is about, or its code, one at a time (as a code app shows a file)
  // (a file nothing uses and that uses nothing opens on its code: there'd be nothing to say about it)
  const first = () => {
    const i = pathIdx.get(p);
    return i != null &&
      (facts.files[i].imp.length > 0 || facts.files.some((g) => g.imp.includes(i)))
      ? 'about'
      : 'code';
  };
  // (opened at a line an answer named: on a phone, straight to the code)
  const [tab, setTab] = useState(() => (asked || find ? 'code' : first()));
  useEffect(() => setTab(asked || find ? 'code' : first()), [p, asked, find]); // eslint-disable-line react-hooks/exhaustive-deps -- a newly opened file starts on its first tab
  // a phone, on the 5-step walk: a swipe sideways is the next step or the last one (not on the code: it scrolls)
  const swipe = useRef(/** @type {{ x: number, y: number } | null} */ (null));
  const swipeProps =
    phone && five
      ? {
          onTouchStart: (e) => {
            const t = e.touches[0];
            swipe.current = e.target.closest?.('.dr-code') ? null : { x: t.clientX, y: t.clientY };
          },
          onTouchEnd: (e) => {
            const from = swipe.current;
            swipe.current = null;
            const t = e.changedTouches[0];
            if (!from || !t) return;
            const dx = t.clientX - from.x;
            if (Math.abs(dx) > 60 && Math.abs(t.clientY - from.y) < 45)
              tour.go(tour.i + (dx < 0 ? 1 : -1));
          },
        }
      : {};
  // the line an answer pointed at: scrolled to the middle and lit, once the code is in (the editor loads late)
  const editor = useRef(/** @type {any} */ (null));
  // the editor that's on screen now (it can arrive seconds after the file's text) and the file that text is from
  const [shown, setShown] = useState(/** @type {any} */ (null));
  const textOf = useRef(/** @type {string | null} */ (null));
  // A question's evidence can span a few lines: mark the whole statement, with
  // its first line as the step.
  const span = fromQuestion && line ? proof.code.split('\n').length : 1;
  // (and where it's too tall for the view, the lines that matter most come into view first)
  const focus = fromQuestion && line ? proof.focus : undefined;
  const lineMarks = useMemo(
    () =>
      line ? { step: line, ...(span > 1 ? { link: [line, line + span - 1] } : {}) } : undefined,
    [line, span],
  );
  // Shown when the editor showing this file's text is there, however late it came; let go when the line, the
  // file, the tab or the editor changes, or the drawer closes.
  useEffect(() => {
    if (!line || text == null || !shown || textOf.current !== p) return undefined;
    if (editor.current?.view?.() !== shown) return undefined;
    return editor.current.revealLines(line, line + span - 1, focus);
  }, [line, span, focus, text, tab, shown, p]);
  // a file outside the analysed sample: what we know from its name and its text
  const file = facts.files[pathIdx.get(p)] || {
    p,
    lang: EXT_LANG[(/\.([^./]+)$/.exec(p)?.[1] || '').toLowerCase()] || null,
    lines: text ? text.split('\n').length : 0,
    layer: Object.keys(LAYER).includes('logic') ? 'logic' : Object.keys(LAYER)[0],
    imp: [],
    ext: [],
    used: 0,
  };
  const [query, setQuery] = useState('');
  const [others, setOthers] = useState(null);
  useEffect(() => {
    let on = true;
    setText(null);
    setUnread(false);
    readFile(p)
      .then((t) => {
        if (!on) return;
        textOf.current = p;
        setTextFor(p);
        setText(t);
      })
      .catch((e) => {
        if (!on) return;
        textOf.current = p;
        setTextFor(p);
        setUnread(true);
        setText(`// ${e.message}`);
      });
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reads the file when another one is opened; readFile is new each render but reads the same project
  }, [p]);
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose();
    addEventListener('keydown', h);
    return () => removeEventListener('keydown', h);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Escape closes the drawer; onClose is new each render but always does the same
  }, []);
  const walkNotes = useMemo(
    () => (walking && text ? walkFile(text.slice(0, 60000), file?.lang) : []),
    [walking, text, file?.lang],
  );
  const reading = walkNotes.find((n) => n.from === noteAt) || null;
  // on a step of the 5-step walk, what the line it opens at makes, read from the code (no AI): the note on that
  // line, else one just above or below it
  const here = useMemo(() => {
    if (!five || !text || !line) return null;
    const notes = walkFile(text.slice(0, 60000), file?.lang).filter((n) => n.label !== 'Brings in');
    const near = (d) => notes.find((n) => n.from === line + d);
    return near(0) || near(-1) || near(1) || near(-2) || near(2) || null;
  }, [five, text, line, file?.lang]);
  // (a line deep in a long file: show enough of it to reach that line, and some after it)
  const cap = useMemo(() => {
    const least = fromQuestion && tracing ? 140000 : 60000;
    if (!line || !text || text.length <= least) return least;
    let end = 0;
    for (let n = 1; n < line && end >= 0; n++) end = text.indexOf('\n', end) + 1 || -1;
    return Math.max(least, end + 20000);
  }, [fromQuestion, tracing, line, text]);
  if (!file) return null;
  const idx = pathIdx.get(p);
  // who uses it: the files on the map, then (a big project) the first few from outside the map's sample
  const usedBy = [
    ...facts.files.filter((g) => g.imp.includes(idx)),
    ...(file.by || []).map((path) => ({ p: path, outside: true })),
  ];
  const usedByAll = usedBy.length + Math.max(0, (file.more || 0) - (file.by?.length || 0));
  const uses = file.imp.map((j) => facts.files[j]);
  const tools = stack.filter((s) => s.used.includes(idx));
  const [, lname, , lcolor] = LAYER[file.layer];
  // a dialog for a question's line or a path's step (a section may be one; a side panel may not)
  const Box = fromQuestion ? 'section' : 'aside';
  return (
    <>
      <div className="drawer-veil" onClick={onClose} />
      <Box
        className={`drawer ${phone ? `tab-${tab}` : ''} ${five ? 'five' : ''}`}
        data-question={fromQuestion || undefined}
        ref={fromQuestion ? dialog : null}
        role={fromQuestion ? 'dialog' : undefined}
        aria-modal={fromQuestion ? true : undefined}
        aria-description={fromQuestion && line ? `${p}, line ${line}` : undefined}
        aria-label="File"
        {...swipeProps}
      >
        <div className="dr-top">
          <span className="dr-layer" style={{ '--c': lcolor }}>
            {lname}
          </span>
          {file.entry && !file.runBy && (
            <span className="dr-layer" style={{ '--c': 'var(--mint)' }}>
              starts here
            </span>
          )}
          <button className="ib dr-x" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>
        {five && (
          <TourCard
            i={tour.i}
            steps={tour.steps}
            go={tour.go}
            facts={facts}
            full={full}
            here={here}
            onQuestion={tour.onQuestion}
          />
        )}
        {tour && !five && (
          <div className={`dr-tour${tracing ? ' dr-trace' : ''}`}>
            <span className="tour-n">{tour.i + 1}</span>
            <div>
              <div className="mini-h" style={{ margin: 0 }}>
                {tracing ? 'where to change' : 'reading tour'} · {tour.i + 1} of {tour.steps.length}
              </div>
              <div className="dr-tour-w" aria-live={tracing ? 'polite' : undefined}>
                {tracing ? tour.steps[tour.i]?.title : <Md text={tour.steps[tour.i]?.why} />}
              </div>
            </div>
            <button
              className="ib"
              aria-label={tracing ? 'Previous step' : 'Previous file'}
              disabled={tour.i === 0}
              onClick={() => tour.go(tour.i - 1)}
            >
              ◀
            </button>
            <button className="btn tiny" onClick={() => tour.go(tour.i + 1)}>
              {tour.i + 1 < tour.steps.length
                ? tracing
                  ? 'Next step →'
                  : 'Next file →'
                : tracing
                  ? 'Back to the path'
                  : 'Finish ✓'}
            </button>
          </div>
        )}
        <div className="dr-path">{p}</div>
        {stale && (
          <p role="status" className="pq-stale">
            {tracing
              ? 'These lines changed since Bento found them. Search again to see the latest code.'
              : 'This line no longer matches the question. Refresh the project to check the latest code.'}
          </p>
        )}
        {role(p) && <h3 className="dr-role">{role(p)}</h3>}
        <div className="dr-meta">
          {file.lang && (
            <>
              <span className="ldot" style={{ background: langColor(file.lang) }} />
              {file.lang} ·{' '}
            </>
          )}
          {file.lines.toLocaleString()} lines{file.used ? ` · ${file.used} files use it` : ''}
        </div>
        <div className="dr-actions">
          {/* (on a step of the 5-step walk, Next is the one thing to press: this one steps back) */}
          <button
            className={five ? 'btn ghost' : 'btn'}
            disabled={!text || walking}
            onClick={() => {
              if (!canWalk?.()) return onExplain(p, text);
              used('file-walk');
              setWalking(true);
              setTab('code');
            }}
          >
            Explain it line by line
          </button>
          {onOthers && file.lang && (
            <button
              className="btn ghost"
              disabled={!text || others === 'busy'}
              onClick={async () => {
                setOthers('busy');
                try {
                  await onOthers(p, text);
                  setOthers(null);
                } catch (e) {
                  setOthers(
                    String(e.message || e).replace(
                      /^Error invoking remote method '[^']+': (Error: )?/,
                      '',
                    ),
                  );
                }
              }}
            >
              {others === 'busy' ? 'Searching GitHub…' : 'How do others write this?'}
            </button>
          )}
        </div>
        {others && others !== 'busy' && <div className="dr-note">{others}</div>}
        {splitTabs && !five && (
          <div className="dr-tabs" role="tablist">
            <button
              role="tab"
              aria-selected={tab === 'about'}
              className={tab === 'about' ? 'on' : ''}
              onClick={() => setTab('about')}
            >
              About
            </button>
            <button
              role="tab"
              aria-selected={tab === 'code'}
              className={tab === 'code' ? 'on' : ''}
              onClick={() => setTab('code')}
            >
              Code{file.lines ? <span>{file.lines.toLocaleString()}</span> : null}
            </button>
          </div>
        )}
        {!five &&
          (!splitTabs || tab === 'about') &&
          (uses.length > 0 || usedBy.length > 0 || tools.length > 0) && (
            <div className="dr-rel">
              {uses.length > 0 && (
                <div>
                  <div className="mini-h">it uses</div>
                  {uses.slice(0, 12).map((g) => (
                    <button key={g.p} className="rel" onClick={() => onOpen(g.p)}>
                      <span className="arrow out">→</span>
                      {displayName(g.p)}
                      <span className="muted">{role(g.p)}</span>
                    </button>
                  ))}
                </div>
              )}
              {usedBy.length > 0 && (
                <div>
                  <div className="mini-h">used by</div>
                  {usedBy.slice(0, 12).map((g) => (
                    <button key={g.p} className="rel" onClick={() => onOpen(g.p)}>
                      <span className="arrow in">←</span>
                      {displayName(g.p)}
                      <span className="muted">{g.outside ? g.p : role(g.p)}</span>
                    </button>
                  ))}
                  {usedByAll > 12 && <div className="muted small">and {usedByAll - 12} more</div>}
                </div>
              )}
              {tools.length > 0 && (
                <div>
                  <div className="mini-h">outside help</div>
                  <div className="dr-tools">
                    {tools.map((s) => (
                      <span key={s.id} className="ws">
                        <Brand slug={s.slug} name={s.name} color={s.color} size={18} plain />
                        {s.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        {!five && (!splitTabs || tab === 'about') && idx != null && (
          <Ripple facts={facts} idx={idx} onOpen={onOpen} />
        )}
        {walking && (!splitTabs || tab === 'code') && (
          <div className="dr-walk">
            {reading ? (
              <span className="dr-walk-note">
                <b>
                  Line {reading.from} · {reading.label}
                </b>{' '}
                {reading.text}
              </span>
            ) : (
              <span>
                {walkNotes.length
                  ? `${walkNotes.length === 1 ? 'A note' : `${walkNotes.length} notes`} from the code itself, on its lines: ${phone ? 'tap' : 'point at'} one to read it. No AI read it.`
                  : 'Nothing here Bento can explain without an AI.'}
              </span>
            )}
            {onNeedAI && (
              <button className="btn tiny" onClick={onNeedAI}>
                Have an AI explain it
              </button>
            )}
          </div>
        )}
        {(!splitTabs || tab === 'code') && (
          <div className="dr-code">
            {text == null || !mine ? (
              <div className="pad">
                <div className="shimmer" />
                <div className="shimmer short" />
              </div>
            ) : (
              <Editor
                ref={editor}
                value={text.length > cap ? text.slice(0, cap) + '\n// …' : text}
                lang={edLang(file.lang)}
                readOnly
                marks={lineMarks}
                lens="code"
                notes={walking ? walkNotes : undefined}
                onNoteHover={(r) => r && setNoteAt(r[0])}
                onView={setShown}
              />
            )}
          </div>
        )}
        <form
          className="dr-ask"
          onSubmit={(e) => {
            e.preventDefault();
            if (query.trim()) onAsk(query.trim(), p);
          }}
        >
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask about this file…"
            enterKeyHint="send"
          />
          {phone && (
            <button className="ask-go" aria-label="Ask" disabled={!query.trim()}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path
                  d="M12 19V5M6 11l6-6 6 6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          )}
        </form>
      </Box>
    </>
  );
}
