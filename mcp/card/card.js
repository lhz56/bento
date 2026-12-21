// The card Bento's answers show inside ChatGPT, Claude and other MCP Apps hosts. It gets each tool's result from the
// host (ontoolresult) and draws it in Bento's own look, in two voices: Simple (explain it like I'm 5: pictures first,
// the default) and Real (the real terms). It moves through the walk and opens files itself (callServerTool), asks a
// question about the project's own code, suggests the next question (sendMessage), tells the AI where the person is
// (updateModelContext), and opens the same place in Bento (openLink). Every word from a repo goes in as text.
import { App } from '@modelcontextprotocol/ext-apps';

const root = document.getElementById('bento');
const app = new App({ name: 'Bento', version: '1.1.0' }, {}, { autoResize: true });
let ready = false;

// ---------------------------------------------------------------- a small, safe way to make elements
/** @param {string} tag @param {Record<string, any> | null} [attrs] @param {...any} kids */
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat(Infinity)) {
    // (an empty list's length, 0, is nothing to show)
    if (kid == null || kid === false || kid === 0 || kid === '') continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
// (an element's children replaced by what's worth showing: never a stray false or 0)
const fill = (el, ...kids) =>
  el.replaceChildren(
    ...kids.flat(Infinity).filter((k) => k != null && k !== false && k !== 0 && k !== ''),
  );
const svg = (tag, attrs, ...kids) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null) el.setAttribute(k, String(v));
  for (const kid of kids.flat(Infinity))
    if (kid) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
};
// **bold** and `code`, as elements (nothing else is read as markup)
const words = (text) =>
  String(text || '')
    .split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
    .filter(Boolean)
    .map((part) =>
      part.startsWith('**')
        ? h('b', null, part.slice(2, -2))
        : part.startsWith('`')
          ? h('code', null, part.slice(1, -1))
          : part,
    );
const n = (x) => Number(x || 0).toLocaleString('en-US');
const short = (s, k = 14) => (s.length > k ? `${s.slice(0, k - 1)}…` : s);
const fileName = (p) => {
  const parts = String(p).split('/');
  const base = (parts.pop() || '').replace(/\.[^.]+$/, '');
  return /^(index|__init__|__main__|mod|main|page|layout|route)$/.test(base) && parts.length
    ? `${parts.pop()}/${base}`
    : base;
};
// a snippet without the indent it had in its file
const dedent = (text) => {
  const lines = String(text || '')
    .split('\n')
    .slice(0, 7);
  const pad = Math.min(...lines.filter((l) => l.trim()).map((l) => l.match(/^\s*/)[0].length));
  return lines.map((l) => l.slice(Number.isFinite(pad) ? pad : 0)).join('\n');
};
// "where would I change the Sign In button?" → "the Sign In button"
const asked = (q) =>
  String(q || '')
    .replace(
      /^\s*(in [\w./-]+,?\s*)?(where|how)\s+(would|could|do|does|can|should)\s+(i|we|you)\s+(change|edit|find|fix|update)\s+/i,
      '',
    )
    .replace(/^\s*where\s+(is|are)\s+/i, '')
    .replace(/\?+\s*$/, '')
    .slice(0, 60);

// ---------------------------------------------------------------- talking to the chat
const open = (url) => app.openLink({ url }).catch(() => window.open(url, '_blank', 'noopener'));
const ask = (name, args) => app.callServerTool({ name, arguments: args });
// (the AI hears what the person did here, so its next answer follows on)
const tell = (text) =>
  ready && app.updateModelContext({ content: [{ type: 'text', text }] }).catch(() => {});
const say = (text) =>
  app.sendMessage({ role: 'user', content: [{ type: 'text', text }] }).catch(() => {});

// ---------------------------------------------------------------- Simple ⇄ Real
let simple = true;
let shown = null;
const pick = (plain, real) => (simple ? plain || real : real || plain);
function voiceSwitch() {
  const set = (v) => {
    if (simple === v) return;
    simple = v;
    tell(
      simple
        ? 'The user switched Bento to Simple: explain like they are new, with pictures first.'
        : 'The user switched Bento to Real terms: use the real technical words.',
    );
    render(shown);
  };
  return h(
    'div',
    { class: 'voice', role: 'group', 'aria-label': 'How to explain it' },
    h(
      'button',
      { class: simple ? 'on' : '', 'aria-pressed': String(simple), onclick: () => set(true) },
      'Simple',
    ),
    h(
      'button',
      { class: simple ? '' : 'on', 'aria-pressed': String(!simple), onclick: () => set(false) },
      'Real terms',
    ),
  );
}

// ---------------------------------------------------------------- pieces
function head({ mark, title, sub, img, tag }) {
  return h(
    'div',
    { class: 'b-head' },
    img ? h('img', { class: 'b-av', src: img, alt: '' }) : h('div', { class: 'b-av' }, mark),
    h(
      'div',
      { class: 'b-id' },
      h('div', { class: 'b-name' }, title),
      sub && h('div', { class: 'b-sub' }, sub),
    ),
    tag ? h('span', { class: 'b-tag' }, tag) : voiceSwitch(),
  );
}

/** lines of code, numbered, with some lit */
function code(c, lit = []) {
  if (!c?.lines?.length) return null;
  const on = new Set(lit);
  return h(
    'div',
    {
      class: 'code',
      role: 'group',
      'aria-label': `Lines ${c.from}–${c.from + c.lines.length - 1}`,
    },
    c.lines.map((l, i) => {
      const no = c.from + i;
      return h(
        'div',
        { class: on.has(no) ? 'ln hl' : 'ln' },
        h('span', { class: 'no' }, no),
        h('span', { class: 'tx' }, l || ' '),
      );
    }),
  );
}

const GLYPH = {
  door: 'M7 21V4h10v17M4 21h16M14 13h.01',
  work: 'M5 12h12M13 7l5 5-5 5',
  hub: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M12 3v6M12 15v6M3 12h6M15 12h6',
  core: 'M12 8.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3',
  end: 'M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6',
  caller: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8c0-3.3 3.1-6 7-6s7 2.7 7 6',
};
const LAYER_ICON = {
  ui: 'M3 5h18v12H3zM8 21h8M12 17v4',
  server: 'M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01',
  logic: GLYPH.core,
  data: GLYPH.end,
};

/** the project's layers as a picture: you, then each layer, with its files; a file opens right here */
function layerMap(r, peek) {
  const layers = r.layers || [];
  if (!layers.length) return null;
  return h(
    'div',
    { class: 'layers' },
    h(
      'div',
      { class: 'lay you' },
      h('div', { class: 'lay-top' }, h('span', { class: 'lay-ic' }, '☺')),
      h('div', { class: 'lay-name' }, 'You'),
      h('div', { class: 'lay-does' }, r.what === 'app' ? 'use it' : 'build on it'),
    ),
    layers.map((l) => [
      h('div', { class: 'arrow', 'aria-hidden': 'true' }, '→'),
      h(
        'div',
        { class: `lay l-${l.id}` },
        h(
          'div',
          { class: 'lay-top' },
          svg(
            'svg',
            { class: 'lay-svg', viewBox: '0 0 24 24', 'aria-hidden': 'true' },
            svg('path', { d: LAYER_ICON[l.id] }),
          ),
          l.steps.length
            ? h(
                'span',
                { class: 'lay-steps', title: 'Steps of the walk in here' },
                l.steps.map((s) => h('i', null, s)),
              )
            : null,
        ),
        h('div', { class: 'lay-name' }, simple ? l.eli5 : l.real),
        h(
          'div',
          { class: 'lay-does' },
          simple ? l.does : `${n(l.files)} files · ${n(l.lines)} lines`,
        ),
        h(
          'div',
          { class: 'chips' },
          // (two files with one name, such as migration.sql in two folders: one chip)
          l.top
            .filter((p, i, all) => all.findIndex((q) => fileName(q) === fileName(p)) === i)
            .map((p) =>
              h(
                'button',
                { class: 'chip', title: `Open ${p}`, onclick: () => peek(p) },
                short(fileName(p), 16),
              ),
            ),
        ),
      ),
    ]),
  );
}

/** the walk as a picture: one dot a step, the path drawn as far as you've come */
function walkMap(walk, at) {
  const gap = 78;
  const w = gap * walk.length;
  const x = (i) => gap / 2 + i * gap;
  return svg(
    'svg',
    {
      class: 'map',
      viewBox: `0 0 ${w} 62`,
      width: w,
      height: 62,
      role: 'img',
      'aria-label': `Step ${at + 1} of ${walk.length}`,
    },
    walk.slice(1).map((_, i) =>
      svg('line', {
        class: i < at ? 'edge on' : 'edge',
        x1: x(i) + 16,
        x2: x(i + 1) - 16,
        y1: 20,
        y2: 20,
      }),
    ),
    walk.map((s, i) =>
      svg(
        'g',
        {
          class: i === at ? 'node now' : i < at ? 'node past' : 'node',
          transform: `translate(${x(i)} 20)`,
          tabindex: 0,
          role: 'button',
          'aria-label': `Step ${i + 1}: ${s.p}`,
        },
        i === at && svg('circle', { class: 'halo', r: 21 }),
        svg('circle', { class: 'dot', r: 15 }),
        svg('path', {
          class: 'ic',
          d: GLYPH[s.kind] || GLYPH.core,
          transform: 'translate(-9 -9) scale(.75)',
        }),
        svg('text', { class: 'nm', y: 35 }, short(fileName(s.p), 12)),
      ),
    ),
  );
}

/** a step of the walk: the map, what it is (in the voice chosen), its lines, Back and Next */
// what the person has done on this card, kept when Simple ⇄ Real draws it again: the step they're on, their answer
const kept = { step: null, picked: null };

function stepBlock(repo, walk, first) {
  const box = h('div', { class: 'walk' });
  let step = kept.step?.repo === repo ? kept.step : first;
  const draw = () => {
    const s = step;
    const map = walkMap(walk, s.n - 1);
    fill(
      box,
      h(
        'div',
        { class: 'walk-h' },
        h(
          'span',
          null,
          simple ? `A walk through the ${s.of} files that matter` : `Reading order · ${s.of} files`,
        ),
        h('b', null, `${s.n}/${s.of}`),
      ),
      map,
      h(
        'div',
        { class: 'file-row' },
        h('span', { class: 'file' }, `${s.p}:${s.line}`),
        s.role && h('span', { class: 'role' }, s.role),
      ),
      h('p', { class: 'say' }, words(pick(s.eli5, s.why))),
      s.note &&
        h(
          'p',
          { class: 'note' },
          h('span', { class: 'note-at' }, `Line ${s.line}`),
          ' ',
          words(pick(s.noteEli5, s.note)),
        ),
      code(s.code, [s.line]),
      s.also?.length &&
        h(
          'p',
          { class: 'also' },
          simple ? 'Also made in this file: ' : 'Also defined here: ',
          s.also.map((a, i) => [i ? ', ' : '', h('code', null, a.name)]),
        ),
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          { class: 'ib', 'aria-label': 'Back', disabled: s.n === 1, onclick: () => go(s.n - 2) },
          '◀',
        ),
        s.next
          ? h(
              'button',
              { class: 'btn', onclick: () => go(s.n) },
              `Next: ${short(fileName(s.next), 18)} →`,
            )
          : h('span', { class: 'done' }, `✓ You’ve read the ${s.of} parts that matter`),
        h('button', { class: 'btn ghost', onclick: () => open(s.url) }, 'Open in Bento ↗'),
      ),
    );
    map.querySelectorAll('.node').forEach((node, i) => {
      node.addEventListener('click', () => go(i));
      node.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && go(i));
    });
  };
  const go = async (i) => {
    if (i < 0 || i >= walk.length || i === step.n - 1) return;
    box.classList.add('busy');
    try {
      const res = await ask('walk_step', { repo, step: i + 1 });
      if (res?.structuredContent?.step) {
        step = { ...res.structuredContent.step, repo };
        kept.step = step;
        draw();
        tell(
          `The user is now on step ${step.n} of ${step.of} of the walk through ${repo}: ${step.p}, line ${step.line}.`,
        );
      }
    } catch (e) {
      console.warn('Bento: that step couldn’t be opened', e?.message || e);
    } finally {
      box.classList.remove('busy');
    }
  };
  draw();
  return box;
}

/** a file opened from the map, inside the card */
function peekBlock(repo) {
  const box = h('div', { class: 'peek', hidden: true });
  box.show = async (p) => {
    box.hidden = false;
    fill(
      box,
      h('div', { class: 'wait small' }, h('div', { class: 'spin' }), h('p', null, `Opening ${p}…`)),
    );
    try {
      const res = await ask('explain_file', { repo, path: p });
      const r = res?.structuredContent;
      if (!r || r.kind !== 'explain_file') throw new Error('no file');
      const near = [...(r.notes || [])]
        .sort((a, b) => Math.abs(a.from - r.line) - Math.abs(b.from - r.line))
        .slice(0, 3)
        .sort((a, b) => a.from - b.from);
      fill(
        box,
        h(
          'div',
          { class: 'peek-h' },
          h('span', { class: 'file' }, `${r.p}:${r.line}`),
          r.role && h('span', { class: 'role' }, r.role),
          h(
            'button',
            { class: 'ib x', 'aria-label': 'Close', onclick: () => (box.hidden = true) },
            '✕',
          ),
        ),
        code(r.code, [r.line]),
        near.length &&
          h(
            'ul',
            { class: 'notes' },
            near.map((x) =>
              h(
                'li',
                null,
                h('span', { class: 'note-at' }, `Line ${x.from}`),
                ' ',
                words(pick(x.eli5, x.text)),
              ),
            ),
          ),
      );
      tell(`The user opened ${r.p} in ${repo} from the map.`);
    } catch {
      fill(box, h('p', { class: 'muted pad' }, `Couldn’t open ${p} just now.`));
    }
  };
  return box;
}

/** a question about the project's own code: pick, see why */
function quizBlock(q) {
  if (!q) return null;
  const box = h('div', { class: 'quiz' });
  const choices = h(
    'div',
    { class: 'choices' },
    q.choices.map((c, i) =>
      h(
        'button',
        {
          class: 'choice',
          onclick: () => {
            kept.picked = i;
            const right = i === q.correct;
            choices.querySelectorAll('.choice').forEach((b, j) => {
              b.disabled = true;
              b.classList.add(j === q.correct ? 'right' : j === i ? 'wrong' : 'off');
            });
            box.append(
              h(
                'p',
                { class: right ? 'why ok' : 'why no' },
                h('b', null, right ? 'Right. ' : 'Not quite. '),
                words(q.why),
              ),
            );
            tell(
              `The user answered Bento's quick check on ${q.p} ${right ? 'correctly' : `wrongly (picked “${c}”)`}.`,
            );
          },
        },
        c,
      ),
    ),
  );
  box.append(
    h(
      'div',
      { class: 'quiz-h' },
      h('span', null, simple ? 'Quick check: can you read it?' : 'Quick check'),
      h('span', { class: 'file' }, `${q.p}:${q.line}`),
    ),
    h('pre', { class: 'snip' }, dedent(q.code)),
    h('p', { class: 'quiz-q' }, words(q.ask)),
    choices,
  );
  // (answered before the card was drawn again: shown answered, without telling the AI twice)
  if (kept.picked != null) {
    const i = kept.picked;
    choices.querySelectorAll('.choice').forEach((b, j) => {
      b.disabled = true;
      b.classList.add(j === q.correct ? 'right' : j === i ? 'wrong' : 'off');
    });
    box.append(
      h(
        'p',
        { class: i === q.correct ? 'why ok' : 'why no' },
        h('b', null, i === q.correct ? 'Right. ' : 'Not quite. '),
        words(q.why),
      ),
    );
  }
  return box;
}

/** what to ask next: each sends the question to the chat */
function nextBlock(list) {
  if (!list?.length) return null;
  return h(
    'div',
    { class: 'next' },
    list.map((t) =>
      h(
        'button',
        { class: 'ask', onclick: () => say(t) },
        t,
        h('span', { 'aria-hidden': 'true' }, ' ↵'),
      ),
    ),
  );
}

// ---------------------------------------------------------------- the cards
const CARDS = {
  take_apart(r) {
    const owner = r.repo.split('/')[0];
    const peek = peekBlock(r.repo);
    return [
      head({
        img: r.avatar,
        mark: owner.slice(0, 2),
        title: r.repo,
        sub: [r.language, `${n(r.filesInRepo)} files`, r.stars != null && `${n(r.stars)} ★`]
          .filter(Boolean)
          .join(' · '),
      }),
      h('p', { class: 'say-big' }, words(simple ? r.picture : r.description || r.picture)),
      !simple &&
        r.summary &&
        h('p', { class: 'say-sub' }, words(r.summary.replace(/^\*\*[^*]+\*\*\s*/, ''))),
      layerMap(r, (p) => peek.show(p)),
      peek,
      !simple &&
        r.tools.length &&
        h(
          'div',
          { class: 'tools' },
          r.tools.slice(0, 6).map((t) => h('span', null, t)),
        ),
      r.first
        ? stepBlock(r.repo, r.walk, r.first)
        : h(
            'p',
            { class: 'muted pad' },
            'Too small or too scattered for a walk: open it in Bento to look around.',
          ),
      quizBlock(r.quiz),
      nextBlock(r.next),
      h(
        'div',
        { class: 'foot' },
        h('span', null, simple ? 'Read from the code itself. No AI made this up.' : r.note),
        h(
          'a',
          { href: r.url, onclick: (e) => (e.preventDefault(), open(r.url)) },
          'Open in Bento ↗',
        ),
      ),
    ];
  },
  walk_step(r) {
    return [
      head({ mark: '▶', title: r.repo, sub: `A walk in ${r.walk.length} steps` }),
      stepBlock(r.repo, r.walk, r.step),
    ];
  },
  where_to_change(r) {
    const steps = r.steps || [];
    const found = r.found?.length ? r.found : r.matches || [];
    return [
      head({
        mark: '⌖',
        title: steps.length
          ? `From “${asked(r.question)}” to its code`
          : `“${asked(r.question)}” in the code`,
        sub: `${r.repo} · ${steps.length ? `${steps.length} steps` : `${found.length} places`}`,
      }),
      simple && steps.length && r.picture && h('p', { class: 'picture' }, r.picture),
      steps.length
        ? h(
            'ol',
            { class: 'path' },
            steps.map((s, i) =>
              h(
                'li',
                { class: i === steps.length - 1 ? 'hop end' : 'hop' },
                h('span', { class: 'num' }, s.n),
                h(
                  'div',
                  null,
                  h('h4', null, words(s.title)),
                  h('div', { class: 'file' }, `${s.p}${s.line ? `:${s.line}` : ''}`),
                  s.code && h('pre', { class: 'snip' }, dedent(s.code)),
                ),
              ),
            ),
          )
        : found.length
          ? h(
              'div',
              { class: 'places' },
              found.map((f) =>
                h(
                  'div',
                  { class: 'place' },
                  h('div', { class: 'file' }, `${f.p}:${f.line}`),
                  f.code?.lines
                    ? code(f.code, [f.line])
                    : f.code && h('pre', { class: 'snip' }, dedent(f.code)),
                ),
              ),
            )
          : h(
              'p',
              { class: 'muted pad' },
              'Nothing found for that. Try the words it shows on screen, or a function’s name.',
            ),
      (steps.length || found.length) &&
        h(
          'p',
          { class: 'proof' },
          h('i', null, '✓ checked'),
          ' Every place above is a line in the repo today.',
        ),
      h(
        'div',
        { class: 'row pad-x' },
        h('button', { class: 'btn ghost', onclick: () => open(r.url) }, 'Walk it in Bento ↗'),
      ),
    ];
  },
  explain_file(r) {
    const notes = [...(r.notes || [])]
      .sort((a, b) => Math.abs(a.from - r.line) - Math.abs(b.from - r.line))
      .slice(0, 5)
      .sort((a, b) => a.from - b.from);
    return [
      head({
        mark: '{ }',
        title: r.p,
        sub: `${r.repo} · ${n(r.lines)} lines${r.used ? ` · ${r.used === 1 ? '1 file uses' : `${r.used} files use`} it` : ''}`,
      }),
      r.role && h('p', { class: 'say-sub' }, r.role),
      h('div', { class: 'file pad-x' }, `${r.p}:${r.line}`),
      code(r.code, [r.line]),
      notes.length &&
        h(
          'ul',
          { class: 'notes pad-x' },
          notes.map((x) =>
            h(
              'li',
              null,
              h('span', { class: 'note-at' }, `Line ${x.from}`),
              !simple && h('b', null, x.label),
              ' ',
              words(pick(x.eli5, x.text)),
            ),
          ),
        ),
      h(
        'div',
        { class: 'row pad-x' },
        h('button', { class: 'btn ghost', onclick: () => open(r.url) }, 'Open in Bento ↗'),
      ),
    ];
  },
  daily_puzzle(r) {
    let opened = 0;
    const hints = h('div', { class: 'hints' });
    const more = h('button', { class: 'btn ghost' }, 'A hint');
    more.addEventListener('click', () => {
      if (opened >= r.hints.length) return;
      hints.append(
        h('p', { class: 'hint' }, h('b', null, `Hint ${opened + 1}`), ' ', words(r.hints[opened])),
      );
      opened++;
      tell(
        `The user opened hint ${opened} of today's puzzle (${r.title}). Don't give more than that away.`,
      );
      if (opened >= r.hints.length) more.remove();
    });
    let plain = simple;
    const start = h('div', { class: 'code puzzle' });
    const lens = h('button', { class: 'lens' }, 'Plain words');
    const drawStart = () => {
      lens.setAttribute('aria-pressed', String(plain));
      start.replaceChildren(
        ...r.start.map((l, i) =>
          h(
            'div',
            { class: 'ln' },
            h('span', { class: 'no' }, i + 1),
            h(
              'span',
              { class: plain && l.plain ? 'tx plain' : 'tx' },
              plain && l.plain ? l.plain : l.code || ' ',
            ),
          ),
        ),
      );
    };
    lens.addEventListener('click', () => {
      plain = !plain;
      drawStart();
    });
    drawStart();
    return [
      head({
        mark: `#${r.n}`,
        title: r.title,
        sub: `Bento Daily #${r.n} · ${{ warm: 'warm-up', classic: 'classic', boss: 'boss level' }[r.tier] || r.tier} · the same for everyone today`,
      }),
      simple && r.picture && h('p', { class: 'picture' }, r.picture),
      h('p', { class: 'say-big' }, words(r.task)),
      h(
        'div',
        { class: 'lens-row pad-x' },
        h('span', { class: 'muted' }, 'Starter code · Python'),
        lens,
      ),
      start,
      r.tests.length &&
        h(
          'div',
          { class: 'tests' },
          r.tests.map((t) =>
            h(
              'div',
              { class: 'test' },
              h('code', null, t.call),
              h('span', null, '→'),
              h('code', null, t.want),
            ),
          ),
        ),
      hints,
      h(
        'div',
        { class: 'row pad-x' },
        h(
          'button',
          { class: 'btn mint', onclick: () => open(r.url) },
          'Solve it in your browser ↗',
        ),
        r.hints.length && more,
      ),
    ];
  },
  error(r) {
    return [
      h('div', { class: 'err' }, h('b', null, 'Bento couldn’t do that'), h('p', null, r.message)),
    ];
  },
};

function render(r) {
  if (!r || !CARDS[r.kind]) return;
  shown = r;
  root.replaceChildren(
    h('div', { class: `bento k-${r.kind}${simple ? ' simple' : ''}` }, CARDS[r.kind](r)),
  );
}

// while it works: what it's doing, in Bento's words
app.ontoolinput = ({ arguments: a }) => {
  if (root.firstChild?.classList?.contains('bento')) return;
  if (a?.eli5 === false) simple = false;
  const what = a?.repo ? `Reading ${a.repo}…` : 'Getting today’s puzzle…';
  root.replaceChildren(
    h('div', { class: 'bento wait' }, h('div', { class: 'spin' }), h('p', null, what)),
  );
};
app.ontoolresult = (res) => {
  const r = res?.structuredContent;
  kept.step = null;
  kept.picked = null;
  if (r && typeof r.eli5 === 'boolean') simple = r.eli5;
  render(r);
};
const theme = (ctx) => {
  if (ctx?.theme) document.documentElement.dataset.theme = ctx.theme;
};
app.onhostcontextchanged = theme;
app.connect().then(() => {
  ready = true;
  theme(app.getHostContext());
});
