// The card Bento's answers show inside ChatGPT, Claude and other MCP Apps hosts. One thing at a time: it opens on an
// overview (one sentence and a picture of the project's layers), and the walk, a layer's files, a file and the quick
// check each open in their own view with a way back. Two voices, Simple (explain it like I'm 5, the default) and Real
// terms. It moves through the walk and opens files itself (callServerTool), tells the AI where the person is
// (updateModelContext), can hand a question to the chat (sendMessage) and opens the same place in Bento (openLink).
// Every word from a repo goes in as text, never as HTML.
import { untitled } from '../../src/atlas/untitled.js';
import { App } from '@modelcontextprotocol/ext-apps';

const root = document.getElementById('bento');
const app = new App({ name: 'Bento', version: '1.3.0' }, {}, { autoResize: true });
let ready = false;

// ---------------------------------------------------------------- making elements, safely
/** @param {string} tag @param {Record<string, any> | null} [attrs] @param {...any} kids */
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...clean(kids));
  return el;
}
// (what's worth showing: never a stray false, null or the 0 of an empty list)
const clean = (kids) =>
  kids
    .flat(Infinity)
    .filter((k) => k != null && k !== false && k !== 0 && k !== '')
    .map((k) => (k instanceof Node ? k : document.createTextNode(String(k))));
const svg = (tag, attrs, ...kids) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null) el.setAttribute(k, String(v));
  el.append(...clean(kids));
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
const kilo = (x) => (x >= 1000 ? `${(x / 1000).toFixed(x >= 10000 ? 0 : 1)}k` : String(x));
const short = (s, k = 18) => (s.length > k ? `${s.slice(0, k - 1)}…` : s);
const base = (p) => String(p).split('/').pop();
const dedent = (text, max = 6) => {
  const lines = String(text || '')
    .split('\n')
    .slice(0, max);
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
const tell = (text) =>
  ready && app.updateModelContext({ content: [{ type: 'text', text }] }).catch(() => {});
const say = (text) =>
  app.sendMessage({ role: 'user', content: [{ type: 'text', text }] }).catch(() => {});

// ---------------------------------------------------------------- state
let simple = true;
let shown = null; // the tool's result
let view = { name: 'home' }; // what's open: home, walk, layer, file, quiz
let step = null; // the step of the walk on screen
let picked = null; // the answer to the quick check
let carry = { steps: [], files: {} }; // the rest of the walk and its files, sent along so moving on is instant
const pick = (plain, real) => (simple ? plain || real : real || plain);
const go = (v) => {
  view = v;
  draw();
};

// ---------------------------------------------------------------- shared pieces
const ICON = {
  back: 'M15 18l-6-6 6-6',
  next: 'M9 18l6-6-6-6',
  out: 'M7 17L17 7M9 7h8v8',
  walk: 'M8 5v14l11-7z',
  check: 'M4 12l5 5L20 6',
  chat: 'M4 5h16v11H9l-5 4z',
};
const icon = (name, cls = 'i') =>
  svg(
    'svg',
    { class: cls, viewBox: '0 0 24 24', 'aria-hidden': 'true' },
    svg('path', { d: ICON[name] }),
  );

function voice() {
  const set = (v) => {
    if (simple === v) return;
    simple = v;
    tell(
      simple
        ? 'The user switched Bento to Simple: explain like they are new, pictures first.'
        : 'The user switched Bento to Real terms: use the real technical words.',
    );
    draw();
  };
  return h(
    'div',
    { class: 'voice', role: 'group', 'aria-label': 'How to explain it' },
    h('button', { 'aria-pressed': String(simple), onclick: () => set(true) }, 'Simple'),
    h('button', { 'aria-pressed': String(!simple), onclick: () => set(false) }, 'Real'),
  );
}

function head({ title, sub, img, mark, toggle = true }) {
  return h(
    'header',
    { class: 'head' },
    img ? h('img', { class: 'av', src: img, alt: '' }) : h('div', { class: 'av' }, mark),
    h(
      'div',
      { class: 'id' },
      h('div', { class: 'name' }, title),
      sub && h('div', { class: 'sub' }, sub),
    ),
    toggle && voice(),
  );
}

// a view's top line: back, and where you are
const bar = (label, right) =>
  h(
    'div',
    { class: 'bar' },
    h(
      'button',
      { class: 'back', onclick: () => go(view.from || { name: 'home' }) },
      icon('back'),
      label,
    ),
    right,
  );

// a line of code, lightly coloured: comments fade back, words the language owns and texts stand out a little. It reads
// one line at a time and only colours, so a wrong guess is a wrong colour and never a wrong word.
const INK =
  /(\/\/.*$|\/\*.*?(?:\*\/|$)|^\s*\*(?:\s.*|\/)?$|(?:^|\s)#(?!include|define|if|endif|else|\[).*$|^\s*(?:"""|''').*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(async|await|break|case|catch|class|const|continue|def|default|defer|elif|else|enum|except|export|extends|extern|finally|fn|for|from|func|function|go|if|impl|import|in|interface|is|let|match|mut|new|not|or|and|package|pass|pub|raise|return|self|static|struct|switch|this|throw|try|type|typedef|use|var|while|with|yield|int|void|bool|char|True|False|None|true|false|null|nil|undefined)\b/g;
function inked(l) {
  if (!l) return ' ';
  const out = [];
  let last = 0;
  for (const m of l.matchAll(INK)) {
    if (m.index > last) out.push(l.slice(last, m.index));
    out.push(h('span', { class: m[1] ? 'c' : m[2] ? 's' : 'k' }, m[0]));
    last = m.index + m[0].length;
  }
  out.push(l.slice(last));
  return out;
}

/** lines of code, numbered, one lit: a few lines around the one that matters */
function code(c, lit, max = 7) {
  if (!c?.lines?.length) return null;
  const at = Math.max(0, (lit || c.from) - c.from);
  const from = Math.max(0, Math.min(at - 2, c.lines.length - max));
  const lines = c.lines.slice(from, from + max);
  return h(
    'div',
    { class: 'code' },
    lines.map((l, i) => {
      const no = c.from + from + i;
      return h(
        'div',
        { class: no === lit ? 'ln on' : 'ln' },
        h('span', { class: 'no' }, no),
        h('span', { class: 'tx' }, inked(l)),
      );
    }),
  );
}

const foot = (url) =>
  h(
    'footer',
    { class: 'foot' },
    h('span', null, shown?.guided ? 'Lines read from the code' : 'Read from the code · no AI'),
    h('button', { class: 'link', onclick: () => open(url) }, 'Open in Bento', icon('out', 'i sm')),
  );

// ---------------------------------------------------------------- take apart
const TONE = { ui: 'tone-ui', server: 'tone-server', logic: 'tone-logic', data: 'tone-data' };
const repoName = (r) => r.repo.split('/')[1];

function home(r) {
  const layers = r.layers || [];
  const walkLen = r.walk?.length || 0;
  // (its own story as a path when there's a guide, or when its layers wouldn't say much; an app shows its layers)
  const path = walkLen > 0 && (r.guided || layers.length < 3);
  return [
    head({
      img: r.avatar,
      mark: r.repo.slice(0, 2),
      title: r.repo,
      sub: [r.language, `${n(r.filesInRepo)} files`, r.stars != null && `★ ${kilo(r.stars)}`]
        .filter(Boolean)
        .join('  ·  '),
    }),
    h('p', { class: 'lead' }, words(simple ? r.picture : r.description || r.picture)),
    // (a guide's picture says what it's for; Bento's own only says what kind of thing it is)
    simple && !r.guided && r.description && h('p', { class: 'own' }, `“${r.description}”`),
    layers.length > 0 &&
      !path &&
      h(
        'div',
        { class: 'stack', role: 'list', 'aria-label': 'Its parts' },
        h(
          'div',
          { class: 'tier you', role: 'listitem' },
          h('span', { class: 'dot' }),
          h(
            'div',
            { class: 'tier-t' },
            h('b', null, 'You'),
            h('span', null, r.what === 'app' ? 'use it' : 'build on it'),
          ),
        ),
        layers.map((l) =>
          h(
            'button',
            {
              class: `tier ${TONE[l.id] || ''}`,
              role: 'listitem',
              onclick: () => go({ name: 'layer', id: l.id }),
            },
            h('span', { class: 'dot' }),
            h(
              'div',
              { class: 'tier-t' },
              h('b', null, simple ? l.eli5 : l.real),
              h('span', null, simple ? l.does : `${n(l.lines)} lines`),
            ),
            h('span', { class: 'count' }, `${l.files} ${l.files === 1 ? 'file' : 'files'}`),
            icon('next', 'i chev'),
          ),
        ),
      ),
    path &&
      h(
        'div',
        { class: 'stack', role: 'list', 'aria-label': 'How it works, in order' },
        r.walk.map((s, i) =>
          h(
            'button',
            { class: 'tier stop', role: 'listitem', onclick: () => startWalk(r, i) },
            h('span', { class: 'dot n' }, i + 1),
            h(
              'div',
              { class: 'tier-t' },
              h('b', simple ? null : { class: 'mono' }, simple ? s.name || base(s.p) : base(s.p)),
              h('span', { class: 'file' }, simple ? base(s.p) : s.p.slice(0, -base(s.p).length)),
            ),
            icon('next', 'i chev'),
          ),
        ),
      ),
    h(
      'div',
      { class: 'actions' },
      walkLen > 0 &&
        h(
          'button',
          { class: 'btn grow', onclick: () => startWalk(r, 0) },
          icon('walk', 'i fill'),
          simple ? 'Walk me through it' : 'Reading order',
          h('span', { class: 'pill' }, `${walkLen} steps`),
        ),
      r.quiz &&
        h(
          'button',
          { class: 'btn ghost', onclick: () => go({ name: 'quiz' }) },
          picked == null ? 'Quick check' : 'Quick check ✓',
        ),
    ),
    foot(r.url),
  ];
}

/** the walk, opened at a step */
function startWalk(r, i) {
  step = carry.steps[i] || (i === 0 ? r.first : null);
  if (step) return go({ name: 'walk' });
  // (no steps came along: a host that keeps them back)
  step = r.first;
  go({ name: 'walk' });
  ask('walk_step', { repo: r.repo, step: i + 1 })
    .then((res) => {
      step = res?.structuredContent?.step || step;
      draw();
    })
    .catch(() => {});
}

/** a layer's files: each opens */
function layerView(r) {
  const l = (r.layers || []).find((x) => x.id === view.id);
  if (!l) return home(r);
  const here = view;
  return [
    bar(repoName(r)),
    h(
      'div',
      { class: `layer-h ${TONE[l.id] || ''}` },
      h('span', { class: 'dot' }),
      h(
        'div',
        null,
        h('h2', null, simple ? l.eli5 : l.real),
        h(
          'p',
          null,
          simple
            ? `${l.does[0].toUpperCase()}${l.does.slice(1)}.`
            : `${n(l.files)} files, ${n(l.lines)} lines.`,
        ),
      ),
    ),
    h(
      'div',
      { class: 'files', role: 'list' },
      l.top.map((p) =>
        h(
          'button',
          {
            class: 'file-row',
            role: 'listitem',
            onclick: () => go({ name: 'file', p, from: here }),
          },
          h('span', { class: 'fname' }, base(p)),
          h('span', { class: 'fpath' }, p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : ''),
          icon('next', 'i chev'),
        ),
      ),
    ),
    foot(r.url),
  ];
}

// a note further from the line than this is about something else
const NEAR = 15;

/** a file, opened from a layer */
function fileView(r) {
  const p = view.p;
  const box = h('div', { class: 'file-view' });
  const show = (f) => {
    const near = [...(f.notes || [])]
      .filter((x) => Math.abs(x.from - f.line) <= NEAR)
      .sort((a, b) => Math.abs(a.from - f.line) - Math.abs(b.from - f.line))
      .slice(0, 2)
      .sort((a, b) => a.from - b.from);
    box.replaceChildren(
      ...clean([
        h(
          'div',
          { class: 'where' },
          h('span', { class: 'path' }, `${base(f.p)}:${f.line}`),
          f.role && h('span', { class: 'tag' }, f.role),
        ),
        code(f.code, f.line),
        near.length > 0 &&
          h(
            'ul',
            { class: 'notes' },
            near.map((x) =>
              h(
                'li',
                null,
                h('span', { class: 'at' }, x.from),
                h('span', null, words(pick(x.eli5, x.text))),
              ),
            ),
          ),
      ]),
    );
    tell(`The user opened ${f.p} in ${r.repo}.`);
  };
  const have = carry.files[p];
  if (have) show(have);
  else {
    box.append(h('div', { class: 'wait' }, h('span', { class: 'spin' }), `Opening ${base(p)}…`));
    ask('explain_file', { repo: r.repo, path: p })
      .then((res) => {
        const f = res?.structuredContent;
        if (view.name !== 'file' || view.p !== p) return;
        if (!f || f.kind !== 'explain_file') throw new Error('no file');
        show(f);
      })
      .catch(() =>
        box.replaceChildren(h('p', { class: 'muted' }, `Couldn’t open ${base(p)} just now.`)),
      );
  }
  return [
    bar('Back', h('span', { class: 'of' }, short(p, 34))),
    box,
    foot(`https://takeitapart.app/try/?repo=${r.repo}&file=${encodeURIComponent(p)}`),
  ];
}

/** the walk, one step at a time */
function walkView(r, solo = false) {
  const walk = r.walk || [];
  const s = step || r.first || r.step;
  if (!s) return home(r);
  const moveTo = async (i) => {
    if (i < 0 || i >= walk.length || i === s.n - 1) return;
    try {
      let to = carry.steps[i];
      if (!to) {
        root.querySelector('.walk-body')?.classList.add('busy');
        to = (await ask('walk_step', { repo: r.repo, step: i + 1 }))?.structuredContent?.step;
      }
      if (to) {
        step = to;
        draw();
        tell(
          `The user is on step ${step.n} of ${step.of} of the walk through ${r.repo}: ${step.p}, line ${step.line}.`,
        );
      }
    } catch {
      root.querySelector('.walk-body')?.classList.remove('busy');
    }
  };
  return [
    solo
      ? head({ mark: '▶', title: r.repo, sub: `A walk in ${walk.length} steps` })
      : bar(repoName(r), h('span', { class: 'of' }, `Step ${s.n} of ${s.of}`)),
    h(
      'div',
      { class: 'walk-body' },
      h(
        'div',
        { class: 'dots', role: 'tablist', 'aria-label': 'Steps' },
        walk.map((w, i) =>
          h('button', {
            class: i === s.n - 1 ? 'on' : i < s.n - 1 ? 'past' : '',
            role: 'tab',
            'aria-selected': String(i === s.n - 1),
            'aria-label': `Step ${i + 1}: ${w.p}`,
            title: base(w.p),
            onclick: () => moveTo(i),
          }),
        ),
      ),
      h(
        'div',
        { class: 'where' },
        s.name && h('h2', { class: 'stepname' }, s.name),
        h('span', { class: 'path dim' }, base(s.p)),
        s.role && !s.name && h('span', { class: 'tag' }, s.role),
      ),
      h('p', { class: 'lead sm' }, words(untitled(pick(s.eli5, s.why), s.name))),
      code(s.code, s.line),
      s.note &&
        h(
          'p',
          { class: 'caption' },
          h('span', { class: 'at' }, s.line),
          h('span', null, words(pick(s.noteEli5, s.note))),
        ),
    ),
    h(
      'div',
      { class: 'actions' },
      h(
        'button',
        {
          class: 'btn ghost square',
          'aria-label': 'Back a step',
          disabled: s.n === 1,
          onclick: () => moveTo(s.n - 2),
        },
        icon('back'),
      ),
      s.next
        ? h(
            'button',
            { class: 'btn grow', onclick: () => moveTo(s.n) },
            `Next: ${short(base(s.next), 22)}`,
            icon('next'),
          )
        : h(
            'button',
            {
              class: 'btn grow done',
              onclick: () => go({ name: r.quiz && picked == null ? 'quiz' : 'home' }),
            },
            icon('check'),
            r.quiz && picked == null ? 'Done. One question?' : `Done: all ${s.of} steps`,
          ),
      h(
        'button',
        {
          class: 'btn ghost square',
          'aria-label': 'Ask about this step in the chat',
          title: 'Ask about this step',
          onclick: () =>
            say(
              `Explain step ${s.n} of ${r.repo} (${s.p}, line ${s.line}) ${simple ? 'simply' : 'in detail'}.`,
            ),
        },
        icon('chat'),
      ),
    ),
    foot(s.url),
  ];
}

// the lines a question's answer is in: its step of the walk when it has one, else the project in Bento
function seeWhy(r, q) {
  const i = carry.steps.findIndex((s) => s.p === q.p && s.line === q.line);
  if (i >= 0) startWalk(r, i);
  else
    open(
      `https://takeitapart.app/try/?repo=${r.repo}&file=${encodeURIComponent(q.p)}&line=${q.line}`,
    );
}

/** a question about the project's own code */
function quizView(r) {
  const q = r.quiz;
  if (!q) return home(r);
  const answered = picked != null;
  return [
    bar(repoName(r), h('span', { class: 'of' }, 'Quick check')),
    h('p', { class: 'lead sm' }, words(q.ask)),
    q.code && h('pre', { class: 'snip' }, dedent(q.code)),
    h(
      'div',
      { class: 'choices' },
      q.choices.map((c, i) =>
        h(
          'button',
          {
            class: `choice${answered ? (i === q.correct ? ' right' : i === picked ? ' wrong' : ' off') : ''}`,
            disabled: answered,
            onclick: () => {
              picked = i;
              tell(
                `The user answered Bento's quick check on ${q.p} ${i === q.correct ? 'correctly' : `wrongly (picked “${c}”)`}.`,
              );
              draw();
            },
          },
          answered && i === q.correct && icon('check'),
          c,
        ),
      ),
    ),
    answered &&
      h(
        'p',
        { class: `why ${picked === q.correct ? 'ok' : 'no'}` },
        h('b', null, picked === q.correct ? 'Right. ' : 'Not quite. '),
        words(q.why),
      ),
    answered
      ? h(
          'div',
          { class: 'actions' },
          h(
            'button',
            { class: 'btn grow', onclick: () => go({ name: 'home' }) },
            `Back to ${short(repoName(r), 22)}`,
          ),
          h('button', { class: 'btn ghost', onclick: () => seeWhy(r, q) }, 'See it in the code'),
        )
      : h('p', { class: 'src' }, `From ${q.p}, line ${q.line}`),
  ];
}

// ---------------------------------------------------------------- the other tools
// who uses it: one line each, the project's own code first, tests only when there's nothing else
function usesList(u) {
  const real = u.list.filter((x) => x.what === 'call' || x.what === 'mention');
  const own = real.filter((x) => x.kind === 'own');
  const show = (own.length ? own : real.length ? real : u.list).slice(0, 6);
  const more = u.used - show.length;
  return h(
    'div',
    { class: 'places' },
    show.map((x) =>
      h(
        'div',
        null,
        h(
          'div',
          { class: 'where' },
          h('span', { class: 'path' }, `${base(x.p)}:${x.line}`),
          x.in && ` in ${x.in}`,
        ),
        h('pre', { class: 'snip' }, x.code),
      ),
    ),
    more > 0 &&
      h(
        'p',
        { class: 'muted' },
        `And ${n(more)} more${u.tests ? `, ${n(u.tests)} of them in tests` : ''}.`,
      ),
  );
}

function whereCard(r) {
  const steps = r.steps || [];
  const found = r.found?.length ? r.found : r.matches || [];
  const last = steps.length - 1;
  return [
    head({
      mark: '⌖',
      title: `“${asked(r.question)}”`,
      sub: `${r.repo}  ·  ${
        steps.length
          ? `${steps.length} steps to the code`
          : r.uses
            ? `used on ${n(r.uses.used)} line${r.uses.used === 1 ? '' : 's'}, in ${n(r.uses.files)} file${r.uses.files === 1 ? '' : 's'}`
            : r.status === 'unsure'
              ? 'not sure, but the closest is'
              : `${found.length} place${found.length === 1 ? '' : 's'}`
      }`,
    }),
    simple && steps.length > 0 && r.picture && h('p', { class: 'lead sm' }, r.picture),
    steps.length > 0
      ? h(
          'ol',
          { class: 'path-list' },
          steps.map((s, i) =>
            h(
              'li',
              { class: i === last ? 'end' : '' },
              h('span', { class: 'num' }, s.n),
              h(
                'details',
                { open: i === last },
                h(
                  'summary',
                  null,
                  h('span', { class: 'st' }, words(s.title)),
                  h('span', { class: 'path' }, `${base(s.p)}${s.line ? `:${s.line}` : ''}`),
                ),
                s.code && h('pre', { class: 'snip' }, dedent(s.code)),
              ),
            ),
          ),
        )
      : r.uses?.used
        ? usesList(r.uses)
        : found.length > 0
          ? h(
              'div',
              { class: 'places' },
              found
                .slice(0, 3)
                .map((f) =>
                  h(
                    'div',
                    null,
                    h('div', { class: 'where' }, h('span', { class: 'path' }, `${f.p}:${f.line}`)),
                    f.code?.lines
                      ? code(f.code, f.line, 5)
                      : f.code && h('pre', { class: 'snip' }, dedent(f.code)),
                  ),
                ),
            )
          : h(
              'p',
              { class: 'muted' },
              r.uses?.used
                ? 'It’s only brought in or named in comments.'
                : r.uses?.total
                  ? 'Nothing else here uses it.'
                  : 'Nothing found for that. Try the words it shows on screen, or a function’s name.',
            ),
    foot(r.url),
  ];
}

function fileCard(r) {
  const near = [...(r.notes || [])]
    .filter((x) => Math.abs(x.from - r.line) <= NEAR)
    .sort((a, b) => Math.abs(a.from - r.line) - Math.abs(b.from - r.line))
    .slice(0, 3)
    .sort((a, b) => a.from - b.from);
  return [
    head({
      mark: '{ }',
      title: base(r.p),
      sub: `${r.repo}  ·  ${n(r.lines)} lines${r.used ? `  ·  used by ${r.used}` : ''}`,
    }),
    r.role && h('p', { class: 'lead sm' }, r.role),
    code(r.code, r.line, 9),
    near.length > 0 &&
      h(
        'ul',
        { class: 'notes' },
        near.map((x) =>
          h(
            'li',
            null,
            h('span', { class: 'at' }, x.from),
            h('span', null, words(pick(x.eli5, x.text))),
          ),
        ),
      ),
    foot(r.url),
  ];
}

function puzzleCard(r) {
  const opened = view.hints || 0;
  const plain = view.plain ?? simple;
  const tier = { warm: 'Warm-up', classic: 'Classic', boss: 'Boss' }[r.tier] || r.tier;
  return [
    head({ mark: `#${r.n}`, title: r.title, sub: `Bento Daily  ·  ${tier}` }),
    simple && r.picture && h('p', { class: 'picture' }, r.picture),
    h('p', { class: 'lead sm' }, words(r.task)),
    h(
      'div',
      { class: 'code-h' },
      h('span', null, 'Starter code'),
      h(
        'button',
        {
          class: 'chipbtn',
          'aria-pressed': String(plain),
          onclick: () => go({ ...view, plain: !plain }),
        },
        'Plain words',
      ),
    ),
    h(
      'div',
      { class: 'code' },
      r.start.map((l, i) =>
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
    ),
    r.tests.length > 0 &&
      h(
        'div',
        { class: 'tests' },
        r.tests
          .slice(0, 2)
          .map((t) =>
            h(
              'div',
              null,
              h('code', null, t.call),
              h('span', { class: 'arrow' }, '→'),
              h('code', null, t.want),
            ),
          ),
      ),
    opened > 0 &&
      h(
        'div',
        { class: 'hints' },
        r.hints
          .slice(0, opened)
          .map((x, i) => h('p', null, h('b', null, `Hint ${i + 1}  `), words(x))),
      ),
    h(
      'div',
      { class: 'actions' },
      h(
        'button',
        { class: 'btn grow', onclick: () => open(r.url) },
        'Solve it in your browser',
        icon('out'),
      ),
      opened < r.hints.length &&
        h(
          'button',
          {
            class: 'btn ghost',
            onclick: () => {
              tell(
                `The user opened hint ${opened + 1} of today's puzzle (${r.title}). Don't give more than that away.`,
              );
              go({ ...view, hints: opened + 1 });
            },
          },
          opened ? 'Another hint' : 'A hint',
        ),
    ),
  ];
}

// ---------------------------------------------------------------- drawing
function body(r) {
  switch (r.kind) {
    case 'take_apart':
      return view.name === 'walk'
        ? walkView(r)
        : view.name === 'layer'
          ? layerView(r)
          : view.name === 'file'
            ? fileView(r)
            : view.name === 'quiz'
              ? quizView(r)
              : home(r);
    case 'walk_step':
      return walkView(r, true);
    case 'where_to_change':
      return whereCard(r);
    case 'explain_file':
      return fileCard(r);
    case 'daily_puzzle':
      return puzzleCard(r);
    case 'error':
      return [
        h('div', { class: 'err' }, h('b', null, 'Bento couldn’t do that'), h('p', null, r.message)),
      ];
    default:
      return [];
  }
}

function draw() {
  if (!shown) return;
  // (someone moving with the keyboard stays where they were: the same button on the next view, or the way back)
  const was = root.contains(document.activeElement) ? document.activeElement.className : null;
  root.replaceChildren(h('div', { class: `card k-${shown.kind} v-${view.name}` }, body(shown)));
  if (was != null) {
    const same = [...root.querySelectorAll('button')].find((b) => b.className === was);
    (same || root.querySelector('.btn.grow, .back'))?.focus({ preventScroll: true });
  }
}

// while it works: what it's doing, in Bento's words
app.ontoolinput = ({ arguments: a }) => {
  if (shown) return;
  if (a?.eli5 === false) simple = false;
  root.replaceChildren(
    h(
      'div',
      { class: 'card' },
      h(
        'div',
        { class: 'wait big' },
        h('span', { class: 'spin' }),
        a?.repo ? `Reading ${a.repo}…` : 'Getting today’s puzzle…',
      ),
    ),
  );
};
app.ontoolresult = (res) => {
  const r = res?.structuredContent;
  if (!r) return;
  if (typeof r.eli5 === 'boolean') simple = r.eli5;
  shown = r;
  view = { name: 'home' };
  step = null;
  picked = null;
  const more = res._meta?.['bento/carry'];
  carry = { steps: more?.steps || [], files: more?.files || {} };
  draw();
};
const theme = (ctx) => {
  if (ctx?.theme) document.documentElement.dataset.theme = ctx.theme;
};
app.onhostcontextchanged = theme;
app.connect().then(() => {
  ready = true;
  theme(app.getHostContext());
});
