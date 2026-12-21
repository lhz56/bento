// The card Bento's answers show inside ChatGPT, Claude and other MCP Apps hosts. It gets each tool's result from the
// host (ontoolresult), draws it in Bento's own look, and can ask for the next step itself (callServerTool) or open
// the same place in Bento (openLink). Every word from a repo is put on the page as text, never as HTML.
import { App } from '@modelcontextprotocol/ext-apps';

const root = document.getElementById('bento');
const app = new App({ name: 'Bento', version: '1.0.0' }, {}, { autoResize: true });

// ---------------------------------------------------------------- a small, safe way to make elements
/** @param {string} tag @param {Record<string, any> | null} [attrs] @param {...any} kids */
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.setAttribute('style', v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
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
  return /^(index|__init__|__main__|mod|main)$/.test(base) && parts.length
    ? `${parts.pop()}/${base}`
    : base;
};

// a snippet without the indent it had in its file
const dedent = (text) => {
  const lines = String(text || '')
    .split('\n')
    .slice(0, 6);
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
const open = (url) => app.openLink({ url }).catch(() => window.open(url, '_blank', 'noopener'));
const ask = (name, args) => app.callServerTool({ name, arguments: args });

// ---------------------------------------------------------------- pieces
function head({ mark, title, sub, tag, img }) {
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
    tag && h('span', { class: 'b-tag' }, tag),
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
// (clicks and keys on the map's dots)
function bindMap(el, walk, go) {
  el.querySelectorAll('.node').forEach((node, i) => {
    node.addEventListener('click', () => go(i));
    node.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && go(i));
  });
}

/** a step of the walk: the map, its words, its lines, Back and Next */
function stepBlock(repo, walk, step) {
  const box = h('div', { class: 'walk' });
  const draw = (s) => {
    const map = walkMap(walk, s.n - 1);
    box.replaceChildren(
      map,
      h('p', { class: 'say' }, h('b', null, `${s.n}/${s.of}`), ' ', words(s.why)),
      s.note &&
        h('p', { class: 'note' }, h('span', { class: 'note-at' }, `Line ${s.line}`), ' ', s.note),
      h('div', { class: 'file' }, s.p),
      code(s.code, [s.line]),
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
    bindMap(map, walk, go);
  };
  const go = async (i) => {
    if (i < 0 || i >= walk.length) return;
    box.classList.add('busy');
    try {
      const res = await ask('walk_step', { repo, step: i + 1 });
      if (res?.structuredContent?.step) draw(res.structuredContent.step);
    } catch (e) {
      // (the card stays as it was)
      console.warn('Bento: that step couldn’t be opened', e?.message || e);
    } finally {
      box.classList.remove('busy');
    }
  };
  draw(step);
  return box;
}

// ---------------------------------------------------------------- the cards
const CARDS = {
  take_apart(r) {
    const owner = r.repo.split('/')[0];
    return [
      head({
        img: r.avatar,
        mark: owner.slice(0, 2),
        title: r.repo,
        sub: [r.language, `${n(r.filesInRepo)} files`, r.stars != null && `${n(r.stars)} ★`]
          .filter(Boolean)
          .join(' · '),
        tag: 'No AI used',
      }),
      r.description && h('p', { class: 'say-big' }, r.description),
      r.parts.length > 1 &&
        h(
          'div',
          { class: 'parts' },
          (() => {
            const most = Math.max(...r.parts.map((p) => p.lines), 1);
            return r.parts.slice(0, 4).map((p, i) =>
              h(
                'div',
                { class: p.starts ? 'part start' : 'part' },
                p.starts && h('span', { class: 'pill' }, 'starts here'),
                h('h4', null, p.area),
                h('p', null, `${n(p.files)} files · ${n(p.lines)} lines`),
                h(
                  'div',
                  { class: 'bar' },
                  h('i', {
                    style: `width:${Math.max(6, Math.round((100 * p.lines) / most))}%`,
                    class: `c${i}`,
                  }),
                ),
              ),
            );
          })(),
        ),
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
      h(
        'div',
        { class: 'foot' },
        r.note,
        ' ',
        h(
          'a',
          { href: r.url, onclick: (e) => (e.preventDefault(), open(r.url)) },
          'takeitapart.app',
        ),
      ),
    ];
  },
  walk_step(r) {
    return [
      head({
        mark: '▶',
        title: r.repo,
        sub: `A walk in ${r.walk.length} steps`,
        tag: 'No AI used',
      }),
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
        tag: 'Found in code',
      }),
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
    // (the notes nearest the line asked about first, then in the file's order)
    const notes = [...(r.notes || [])]
      .sort((a, b) => Math.abs(a.from - r.line) - Math.abs(b.from - r.line))
      .slice(0, 5)
      .sort((a, b) => a.from - b.from);
    return [
      head({
        mark: '{ }',
        title: r.p,
        sub: `${r.repo} · ${n(r.lines)} lines${r.used ? ` · ${r.used === 1 ? '1 file uses' : `${r.used} files use`} it` : ''}`,
        tag: r.lang || 'Code',
      }),
      h('div', { class: 'file pad-x' }, `${r.p}:${r.line}`),
      code(r.code, [r.line]),
      notes.length &&
        h(
          'ul',
          { class: 'notes' },
          notes.map((x) =>
            h(
              'li',
              null,
              h('span', { class: 'note-at' }, `Line ${x.from}`),
              h('b', null, x.label),
              ' ',
              x.text,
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
    let shown = 0;
    const hints = h('div', { class: 'hints' });
    const more = h('button', { class: 'btn ghost' }, 'A hint');
    more.addEventListener('click', () => {
      if (shown >= r.hints.length) return;
      hints.append(
        h('p', { class: 'hint' }, h('b', null, `Hint ${shown + 1}`), ' ', words(r.hints[shown])),
      );
      shown++;
      if (shown >= r.hints.length) more.remove();
    });
    let plain = false;
    const start = h('div', { class: 'code puzzle' });
    const drawStart = () =>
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
    drawStart();
    const lens = h('button', { class: 'lens', 'aria-pressed': 'false' }, 'Plain words');
    lens.addEventListener('click', () => {
      plain = !plain;
      lens.setAttribute('aria-pressed', String(plain));
      drawStart();
    });
    return [
      head({
        mark: `#${r.n}`,
        title: r.title,
        sub: `Bento Daily #${r.n} · the same puzzle for everyone today`,
        tag: { warm: 'Warm-up', classic: 'Classic', boss: 'Boss' }[r.tier] || r.tier,
      }),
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
  root.replaceChildren(h('div', { class: `bento k-${r.kind}` }, CARDS[r.kind](r)));
}

// while it works: what it's doing, in Bento's words
app.ontoolinput = ({ arguments: a }) => {
  if (root.firstChild?.classList?.contains('bento')) return;
  const what = a?.repo ? `Reading ${a.repo}…` : 'Getting today’s puzzle…';
  root.replaceChildren(
    h('div', { class: 'bento wait' }, h('div', { class: 'spin' }), h('p', null, what)),
  );
};
app.ontoolresult = (res) => render(res?.structuredContent);
const theme = (ctx) => {
  if (ctx?.theme) document.documentElement.dataset.theme = ctx.theme;
};
app.onhostcontextchanged = theme;
app.connect().then(() => theme(app.getHostContext()));
