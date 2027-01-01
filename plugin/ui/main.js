import './style.css';
import { City, NAMES } from './city.js';

// ---------------------------------------------------------------- small helpers
/** @returns {any} */
const h = (tag, props = {}, ...kids) => {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [a, b] of Object.entries(v)) el.style.setProperty(a, b);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((x) => x != null && x !== false && x !== ''));
  return el;
};
/** words with `code` in them */
const say = (s) =>
  String(s || '')
    .split(/(`[^`]*`)/)
    .map((x) => (x[0] === '`' && x.length > 1 ? h('code', {}, x.slice(1, -1)) : x));
const plural = (n, w) => `${n} ${n === 1 ? w : `${w}s`}`;
const base = (p) => p.split('/').pop();
const api = async (path, opt) => {
  const r = await fetch(`/api/${path}`, opt);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Bento couldn’t read that.');
  return j;
};
const post = (path, data) =>
  api(path, {
    method: 'POST',
    headers: { 'x-bento': '1', 'content-type': 'application/json' },
    body: JSON.stringify(data || {}),
  });
const store = {
  get: (k, or) => {
    try {
      return localStorage.getItem(`bento.${k}`) ?? or;
    } catch {
      return or;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(`bento.${k}`, v);
    } catch {}
  },
};
const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1
    ? 'just now'
    : m < 60
      ? `${m} min ago`
      : m < 1440
        ? `${Math.round(m / 60)} h ago`
        : m < 2880
          ? 'yesterday'
          : `${Math.round(m / 1440)} days ago`;
};
const ICON = {
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  play: 'M8 5v14l11-7z',
  open: 'M14 5h5v5M19 5l-8 8M10 6H6a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-4',
  tell: 'M4 12l16-7-6 16-3-7z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  home: 'M4 5h7v14H4zM13 5h7v6h-7zM13 13h7v6h-7z',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  x: 'M6 6l12 12M18 6L6 18',
  to: 'M3 12h17M14 6l6 6-6 6',
  // the kinds of step: a screen, a server, something worked out, something kept
  ui: 'M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5zM9 20h6',
  server: 'M5 4.5h14v6H5zM5 13.5h14v6H5zM8.5 7.5h.01M8.5 16.5h.01',
  logic: 'M12 3.5l8.5 8.5-8.5 8.5L3.5 12z',
  data: 'M5 6.5v11c0 1.7 3.1 3 7 3s7-1.3 7-3v-11M5 6.5c0 1.7 3.1 3 7 3s7-1.3 7-3-3.1-3-7-3-7 1.3-7 3M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3',
  support: 'M5 12.5l4.5 4.5L19 7.5',
  pin: 'M9 4h6l-1 6 3.5 3.5h-11L10 10 9 4zM12 13.5V20',
};
const icon = (n, s = 18) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  e.setAttribute('viewBox', '0 0 24 24');
  e.setAttribute('width', s);
  e.setAttribute('height', s);
  e.setAttribute('class', `i i-${n}`);
  e.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', ICON[n]);
  e.append(p);
  return e;
};
const LOGO = () => h('span.logo', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));

// inside the Bento app, what only the app can do is asked of it
const APP = location.protocol === 'city:';
const askApp = (m) => parent.postMessage({ bento: 'city', ...m }, 'app://bento');
const AGENT = { claude: 'Claude', codex: 'Codex' };
const nameOf = (a) => AGENT[a] || 'Your agent';

const app = document.getElementById('app');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let S = {}; // what's on the screen: project v, turn t, tab, card, step

// ---------------------------------------------------------------- your projects
async function home() {
  // (looked at again because something happened: nothing jumps)
  const again = S.page === 'home';
  S.city?.end();
  S = { page: 'home' };
  document.title = 'Bento';
  const list = await api('projects');
  app.replaceChildren(
    h(
      'main.home',
      {},
      h(
        'header',
        {},
        APP ? null : LOGO(),
        h('h1', {}, list.length === 1 ? 'Your project' : 'Your projects'),
      ),
      list.length
        ? h(
            'ul.shelf',
            { class: `shelf${again ? ' again' : ''}` },
            list.map((p, k) =>
              h(
                'li',
                { style: { '--k': k }, 'data-id': p.id },
                h(
                  'a',
                  { href: `/p/${p.id}`, onclick: go },
                  cityOf(p),
                  h('b', {}, p.name, p.copy ? h('i.copy', {}, p.copy) : null),
                  p.now
                    ? h(
                        'span.now',
                        {},
                        h('i'),
                        `${nameOf(p.now.agent)} is working${p.now.prompt ? `: ${p.now.prompt}` : ' here now'}`,
                      )
                    : h(
                        'span',
                        { class: p.last?.unsaid ? 'miss' : '' },
                        p.last?.headline
                          ? p.last.headline.replace(/^\d+ changes?\. /, '')
                          : 'Nothing has changed since Bento met it.',
                      ),
                  h(
                    'small',
                    {},
                    [p.turns ? plural(p.turns, 'request') : '', ago(p.at)]
                      .filter(Boolean)
                      .join(' · '),
                  ),
                ),
                h(
                  'button.forget',
                  {
                    title: 'Forget this project (your files stay)',
                    'aria-label': `Forget ${p.name}`,
                    onclick: async () => {
                      await post(`p/${p.id}/forget`);
                      home();
                    },
                  },
                  icon('x', 14),
                ),
              ),
            ),
          )
        : h(
            'p.none',
            {},
            APP
              ? 'Ask Claude Code or Codex for something, and the project will be here.'
              : 'Ask your agent for something in a project, and it will be here.',
          ),
    ),
  );
  drawMissing(list);
}
const cityOf = (p) => {
  const night = matchMedia('(prefers-color-scheme: dark)').matches;
  const k =
    night && p.night ? 'night' : p.day && !night ? 'day' : p.night ? 'night' : p.day ? 'day' : '';
  return k
    ? h('img.sky', { src: `/api/p/${p.id}/picture/${k}?${p[k]}`, alt: '', width: 720, height: 450 })
    : skyline(p.mark);
};
const skyline = (mark) => {
  const m = mark?.length
    ? mark
    : [
        ['logic', 200],
        ['ui', 120],
        ['data', 60],
      ];
  const top = Math.max(...m.map((x) => x[1]));
  const order = m
    .map((x, i) => [x, (i * 7) % m.length])
    .sort((a, b) => a[1] - b[1])
    .map((x) => x[0]);
  return h(
    'span.sky',
    { 'aria-hidden': 'true' },
    order.map(([, n], i) =>
      h('i', {
        style: {
          height: `${18 + 78 * Math.sqrt(n / top)}%`,
          '--i': i,
        },
      }),
    ),
  );
};

// ---------------------------------------------------------------- one project
async function open(id, n) {
  if (S.v?.project.id !== id) {
    S.city?.end();
    S = { page: 'project', tab: 'changes' };
    app.replaceChildren(h('div.wait', {}, LOGO(), h('p', {}, 'Reading your project…')));
    S.v = await api(`p/${id}`);
    frame();
    await raise();
  }
  const turns = S.v.turns;
  const want = n != null ? turns.find((t) => t.n === n) : turns.at(-1);
  if (want) await show(want.n, { first: n == null });
  else {
    S.t = null;
    S.tab = 'how';
    panel();
    look();
  }
}

function frame() {
  const { v } = S;
  document.title = `${v.project.name} · Bento`;
  const stage = h('div.stage');
  S.way = h('section.journey', { hidden: true, 'aria-label': 'The way through your code' });
  S.pic = h('div.pic', { role: 'group', 'aria-label': 'What to look at', hidden: true });
  const tip = h('div.tip', { hidden: true });
  S.tip = tip;
  S.panel = h('section.panel', { 'aria-live': 'polite' });
  S.line = h('nav.line', { 'aria-label': 'Your requests' });
  app.replaceChildren(
    h(
      'div.project',
      {},
      stage,
      S.way,
      S.pic,
      tip,
      h(
        'header.bar',
        {},
        h(
          'a.home-link',
          { href: '/', onclick: go, title: 'All your projects', 'aria-label': 'All your projects' },
          icon('back', 20),
        ),
        (S.who = h('div')),
      ),
      h(
        'div.tabs',
        { role: 'tablist' },
        [
          ['changes', 'What changed'],
          ['how', 'How it works'],
        ].map(([k, name]) =>
          h('button', { role: 'tab', 'data-tab': k, onclick: () => tab(k) }, name),
        ),
      ),
      S.panel,
      (S.key = h('p.legend')),
      S.line,
    ),
  );
  who();
}
/** the city, the way you like it: flat and quiet, or the full one */
const style = () => store.get('city', 'flat');
async function raise() {
  const { v, panel: mine } = S;
  const stage = app.querySelector('.stage');
  S.city?.end();
  S.city = null;
  const want = style();
  const opt = { onHover: hover, onPick: pick };
  stage.replaceChildren();
  const up = (C) => {
    const c = new C(stage, opt);
    S.city = c;
    inset();
    c.build(v, { keep: new Set(v.turns.at(-1)?.touched) });
  };
  try {
    const C = want === 'full' ? (await import('./full/index.js')).FullCity : City;
    if (S.panel !== mine || style() !== want) return;
    up(C);
  } catch (e) {
    console.error(e);
    S.city = null;
    stage.replaceChildren();
    if (want !== 'full') {
      stage.append(h('p.nogl', {}, 'The city can’t be drawn here, so here is everything else.'));
      return;
    }
    // (a computer that can't draw the full one gets the flat one)
    store.set('city', 'flat');
    up(City);
  }
  window.__city = S.city;
  keepPicture();
}
/** another kind of city, showing what the last one showed */
async function restyle(k) {
  store.set('city', k);
  await raise();
  const { card, file: f } = S;
  if (f) file(f.p, f.line);
  else if (card) {
    S.card = null;
    focus(card);
  } else look();
}
/** its name, and whether an agent is in it right now */
function who() {
  const { v } = S;
  S.who?.replaceChildren(
    h('b', {}, v.project.name, v.project.copy ? h('i.copy', {}, v.project.copy) : null),
    v.now
      ? h('span.now', { title: v.now.prompt }, h('i'), `${nameOf(v.now.agent)} is working here`)
      : h('span', {}, `${plural(v.files.filter((f) => f.lang).length, 'file')} · ${v.language}`),
  );
}
const narrow = () => innerWidth < 820;
function inset() {
  S.city?.inset(
    narrow()
      ? { x: 0, y: innerHeight * 0.44, top: 165 }
      : {
          x: S.panel?.closest('.deep')
            ? Math.min(652, innerWidth * 0.48)
            : Math.min(460, innerWidth * 0.4),
          y: 0,
        },
  );
}
addEventListener('resize', inset);

const pins = (list) => S.city?.pins(list);
function hover(f) {
  const { tip } = S;
  if (!f) return void (tip.hidden = true);
  const c = S.t?.touched.find((x) => x.p === f.p);
  tip.replaceChildren(
    h('b', {}, base(f.p)),
    h('span', {}, f.role || NAMES[f.layer]),
    h(
      'small',
      {},
      `${f.lines.toLocaleString()} lines${f.used ? ` · ${plural(f.used, 'file')} use${f.used === 1 ? 's' : ''} it` : ''}${c ? ` · ${c.status === 'added' ? 'new' : `+${c.plus} −${c.minus}`}` : ''}`,
    ),
  );
  tip.hidden = false;
  tip.style.transform = `translate(${Math.min(f.x + 14, innerWidth - 270)}px, ${f.y + 16}px)`;
}
function pick(p) {
  if (!p) {
    if (S.file) back();
    return;
  }
  const c = S.tab === 'changes' && S.t?.cards.find((x) => x.p === p && x.level !== 'small');
  if (c && S.card !== c.id) focus(c.id);
  else file(p);
}
const back = () => {
  S.file = null;
  panel();
  look();
};

// ---------------------------------------------------------------- one request
async function show(n, { first } = {}) {
  const { v } = S;
  [S.t, S.ways] = await Promise.all([
    api(`p/${v.project.id}/t/${n}`),
    api(`p/${v.project.id}/t/${n}/ways`).catch(() => ({})),
  ]);
  Object.assign(S, { n, card: null, all: false, file: null, tab: 'changes' });
  if (!first) history.replaceState(null, '', `/p/${v.project.id}/${n}`);
  timeline();
  panel();
  look();
}
const nub = (c) => {
  if (/^New file/.test(c.title)) return 'New file';
  const f = c.facts?.[0];
  const went = /went from (.+) to (.+?)(?: \(|$)/.exec(c.title);
  if (went && went[1].length + went[2].length < 22) return `${went[1]} → ${went[2]}`;
  return (
    {
      'check-gone': 'A check is gone',
      'check-soft': 'A check lets it through',
      'check-new': 'New check',
      check: 'Check changed',
      secret: 'Secret in the code',
      swallow: 'Errors ignored',
      unfinished: 'Unfinished',
      'test-off': 'Test switched off',
      route: 'New address',
      setting: 'New setting',
      outside: 'Talks outside',
      package: 'New package',
      destroy: 'Deletes things',
      takes: 'Takes something new',
    }[f?.kind] ||
    (c.behind
      ? 'Left behind'
      : c.what === 'new'
        ? 'New'
        : c.what === 'gone'
          ? 'Gone'
          : `\`${c.name || base(c.p)}\``)
  );
};
/** the one thing to look at first */
const star = (t = S.t) => {
  const real = t.cards.filter((c) => c.level !== 'small');
  return (
    real.find((c) => c.rule) ||
    real.find((c) => c.level === 'look' && t.unsaid.includes(c.id)) ||
    real.find((c) => t.unsaid.includes(c.id)) ||
    real.find((c) => c.level === 'look') ||
    null
  );
};
/** who relies on it: on that very thing, else on its file */
const usersOf = (c) => {
  if (c.users?.length) return c.users;
  const f = S.v.files.find((x) => x.p === c.p);
  return f ? S.v.files.filter((x) => x.imp.includes(f.i)).map((x) => x.p) : [];
};
const linksOf = (c) => {
  const left = new Set((c.behind || []).map((b) => b.p));
  return [...new Set([...left, ...usersOf(c)])]
    .filter((p) => p !== c.p)
    .slice(0, 15)
    .map((u) => [c.p, u, left.has(u)]);
};
/** the city shows what the panel is about */
function look() {
  const { city, t } = S;
  const s = S.tab === 'changes' && t ? star() : null;
  // (the change to look at first; where nothing is alarming, the one that can be followed furthest)
  const long = (c) => S.ways?.[c.id]?.steps.length || 0;
  way(s || [...(t?.cards || [])].sort((a, b) => long(b) - long(a))[0]);
  if (!city) return;
  city.clear();
  if (S.tab !== 'changes' || !t) return;
  city.play(t);
  const seen = new Set();
  if (s) city.links(linksOf(s));
  pins(
    [s, ...t.cards.filter((c) => c.level !== 'small')]
      .filter((c) => c && !seen.has(c.p) && seen.add(c.p))
      .slice(0, 5)
      .map((c) => ({ p: c.p, text: nub(c), hot: c === s || c.level === 'look' })),
  );
}
/** the way through your code that a change sits on: what leads to it, the step that changed, and what it sets off */
function way(c, reading) {
  const w = S.tab === 'changes' && c ? S.ways?.[c.id] : null;
  const show = !!w && store.get('picture', '') === 'way';
  S.on = w ? c : null;
  S.pic.hidden = false;
  const at = show ? 'way' : style();
  S.pic.replaceChildren(
    ...[['flat', 'City'], ['full', '3D city'], w ? ['way', 'Step by step'] : null]
      .filter(Boolean)
      .map(([k, name]) =>
        h(
          'button',
          {
            'aria-pressed': String(at === k),
            'data-picture': k,
            onclick: () => {
              store.set('picture', k === 'way' ? 'way' : 'city');
              if (k !== 'way' && k !== style()) restyle(k);
              else way(c, reading);
            },
          },
          name,
        ),
      ),
  );
  S.way.hidden = !show;
  S.way.parentElement.classList.toggle('on-way', show);
  legend();
  if (!show) return;
  const key = `${S.n}:${c.id}:${S.v.read}`;
  // (drawn once: pressing a step only marks it)
  if (S.way.dataset.key !== key) {
    S.way.dataset.key = key;
    S.way.replaceChildren(steps(c, w));
    const on = S.way.querySelector('.on');
    const row = on?.parentElement;
    if (row) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  }
  for (const b of S.way.querySelectorAll('button[data-p]'))
    b.toggleAttribute('data-reading', b.dataset.p === reading && !S.file?.none);
}
const VERB = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/;
/** what a step is called: its function in words, or as it's written */
const stepName = (s) => {
  const dir = s.p.split('/').at(-2) || '';
  if (VERB.test(s.name)) return S.v.read === 'code' ? `${s.name} ${dir}` : human(dir);
  const own = s.name || (/^(index|route|page|main|__init__)\./.test(base(s.p)) && dir) || '';
  if (S.v.read === 'code') return own || base(s.p);
  return human(own || base(s.p).replace(/\.\w+$/, ''));
};
function steps(c, w) {
  const big = numbers(c);
  const at = w.steps.findIndex((s) => s.on);
  return h(
    'ol',
    { style: { '--n': w.steps.length } },
    w.steps.map((s, i) => {
      const also =
        !s.on &&
        S.t.cards.find((x) => x.level !== 'small' && x.p === s.p && s.name && x.name === s.name);
      return h(
        'li',
        {
          class: [
            s.on ? 'on' : '',
            i > at ? 'after' : '',
            also ? 'too' : '',
            w.skipped && i === 1 && i <= at ? 'gap' : '',
          ].join(' '),
          style: { '--k': i },
        },
        h(
          'button',
          {
            'data-p': s.p,
            title: `${s.p}:${s.line}`,
            'aria-current': s.on ? 'step' : null,
            onclick: () => {
              if (s.on) S.file ? back() : S.card !== c.id && c !== star() && focus(c.id);
              else file(s.p, s.line);
            },
          },
          h(
            'i',
            {},
            s.on && big
              ? h('b', { class: big[3].length > 4 ? 'long' : '' }, clean(big[3]))
              : icon(s.layer, s.on ? 36 : 22),
          ),
          h('span.name', {}, stepName(s)),
          h('span.path', {}, S.v.read === 'code' ? `${base(s.p)}:${s.line}` : base(s.p)),
          s.on
            ? h(
                'span.what',
                {},
                big
                  ? `${human(big[1])} was ${clean(big[2])}`
                  : say(nub(c).replace(/^`.*`$/, 'Changed')),
              )
            : also
              ? h('span.what', {}, 'Changed too')
              : null,
        ),
      );
    }),
    w.more ? h('li.more', { style: { '--k': w.steps.length } }, `and ${w.more} more`) : null,
  );
}
/** how to read it, in one line */
function legend() {
  const word = (k, t) => h('span', {}, h(`i.${k}`), t);
  S.key.replaceChildren(
    ...(!S.way.hidden
      ? ['Left to right, in the order it runs. Press a step to read it.']
      : style() === 'full'
        ? [
            'Each building is a file. Taller means more code. Drag to turn it, scroll to come closer.',
          ]
        : [
            'Each block is a file. Taller means more code.',
            ...(S.tab === 'changes' && S.t
              ? [word('hot', 'look here'), word('new', 'changed'), word('', 'not touched')]
              : []),
          ]),
  );
}
function focus(id) {
  const c = S.t.cards.find((x) => x.id === id) || S.groups?.get(id);
  if (!c) return;
  S.card = S.card === id ? null : id;
  S.file = null;
  panel();
  if (!S.card) return look();
  way(c.list?.find((x) => S.ways?.[x.id]) || c);
  const to = linksOf(c);
  S.city?.only([c.p, ...to.map((x) => x[1])]);
  S.city?.links(to);
  pins([
    { p: c.p, text: c.list ? `\`${base(c.p)}\`` : nub(c), hot: c.level === 'look', on: true },
    ...(c.behind || [])
      .filter((b, i, a) => a.findIndex((x) => x.p === b.p) === i && b.p !== c.p)
      .slice(0, 4)
      .map((b) => ({ p: b.p, text: `Not updated: \`${base(b.p)}\``, hot: true })),
  ]);
  S.panel
    .querySelector('.card.on')
    ?.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
}

const savePicture = (id, city, blob) =>
  blob?.type === 'image/webp'
    ? fetch(`/api/p/${id}/picture/${city.night ? 'night' : 'day'}`, {
        method: 'POST',
        headers: { 'x-bento': '1' },
        body: blob,
      }).catch(() => {})
    : null;
/** keeps a picture of the city for the list of your projects, once it's standing and nothing is going on */
function keepPicture() {
  const { city, v } = S;
  if (!city) return;
  setTimeout(async () => {
    if (S.city !== city || document.hidden) return;
    savePicture(v.project.id, city, await city.picture().catch(() => null));
  }, 1500);
}
/** draws the cities you haven't opened yet, one at a time and out of sight, so the list shows every project as it is */
const tried = new Set();
let drawing = false;
async function drawMissing(list) {
  const night = matchMedia('(prefers-color-scheme: dark)').matches;
  if (drawing) return;
  drawing = true;
  const gone = () => S.page !== 'home' || document.hidden;
  for (const p of list.filter((x) => !(night ? x.night : x.day)).slice(0, 8)) {
    if (tried.has(p.id)) continue;
    await wait(250);
    if (gone()) break;
    tried.add(p.id);
    const stage = h('div.unseen', { 'aria-hidden': 'true' });
    let city;
    try {
      const v = await api(`p/${p.id}`);
      document.body.append(stage);
      city = new City(stage);
      city.build(v);
      const blob = await city.picture();
      await savePicture(p.id, city, blob);
      const at = document.querySelector(`[data-id="${p.id}"] .sky`);
      if (blob && !gone())
        at?.replaceWith(
          h('img.sky.in', { src: URL.createObjectURL(blob), alt: '', width: 720, height: 450 }),
        );
    } catch {
      // (its street stays, which says the same in less)
    }
    city?.end();
    stage.remove();
  }
  drawing = false;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function timeline() {
  const { v, line } = S;
  const list = v.turns.slice(-40);
  if (list.length < 2) return line.replaceChildren();
  line.replaceChildren(
    h(
      'ol',
      {},
      list.map((t) =>
        h(
          'li',
          {},
          h(
            'button',
            {
              class: `${t.n === S.n ? 'on' : ''}${t.look ? ' hot' : ''}`,
              title: `${title(t)}\n${t.headline || 'Nothing that changes how it works'}\n${ago(t.at)}`,
              'aria-current': t.n === S.n ? 'true' : null,
              onclick: () => show(t.n),
            },
            h('i'),
            h('span', {}, title(t)),
          ),
        ),
      ),
    ),
  );
  const on = line.querySelector('.on');
  on?.scrollIntoView({ block: 'nearest', inline: 'center' });
}
/** what a change is held against, in the words that fit */
const told = (t = S.t) =>
  ({
    commit: {
      by: 'the commit message',
      whole: 'The whole message',
      yes: 'In the message',
      no: 'Not in the message',
      missing: 'Not in the commit message',
    },
    commits: {
      by: 'the commit messages',
      whole: 'The commit messages',
      yes: 'In a message',
      no: 'Not in the messages',
      missing: 'Not in the commit messages',
    },
    branch: {
      by: 'the description',
      whole: 'The description',
      yes: 'In the description',
      no: 'Not in the description',
      missing: 'Not in the pull request’s description',
    },
  })[t.told || (t.kind === 'commit' ? 'commit' : '')] || {
    by: 'your agent’s summary',
    whole: 'What your agent said',
    yes: 'It told you',
    no: 'Not in its summary',
    missing: 'Your agent didn’t mention this',
  };
const title = (t) =>
  t.prompt ||
  (t.kind === 'commit' || t.kind === 'branch'
    ? t.subject
    : t.kind === 'edits'
      ? 'Since the last commit'
      : t.kind === 'now'
        ? 'Being worked on'
        : '') ||
  'Since you last looked';

// ---------------------------------------------------------------- the panel
function tab(k) {
  S.tab = k;
  S.card = S.file = null;
  S.step = 0;
  panel();
  look();
}
function panel() {
  const wide = S.tab === 'changes' && !S.file && !!S.t && !!S.v.read && deep();
  if (S.panel.parentElement.classList.toggle('deep', wide) !== !!S.wide) {
    S.wide = wide;
    inset();
  }
  S.panel.parentElement.classList.toggle('calm', S.tab === 'changes' && !S.file && !deep());
  for (const b of app.querySelectorAll('.tabs button'))
    b.setAttribute('aria-selected', String(b.dataset.tab === S.tab && !S.file));
  const body = S.file ? fileView() : S.tab === 'how' ? how() : S.t ? changes() : nothing();
  const top = S.keep ? S.panel.scrollTop : 0;
  S.panel.replaceChildren(...[body].flat(9).filter(Boolean));
  S.panel.scrollTop = top;
}
const nothing = () => [
  h('h2', {}, 'Nothing has changed yet.'),
  h(
    'p.lead',
    {},
    'Ask your agent for something. When it finishes, what it changed will be here, and lit up in the city.',
  ),
];

function changes() {
  const { t } = S;
  if (!S.v.read) {
    const two = choose(t);
    if (two) return two;
  }
  const real = t.cards.filter((c) => c.level !== 'small');
  const small = t.cards.filter((c) => c.level === 'small');
  const quiet = t.unsaid.length;
  const top = star();
  const n = real.filter((c) => c.level === 'look' && c !== top);
  let rest = real.filter((c) => c.level !== 'look' && c !== top);
  // (a lot at once is told file by file)
  const many = rest.length > 9;
  if (many) {
    const by = new Map();
    for (const c of rest) by.set(c.p, [...(by.get(c.p) || []), c]);
    rest = [...by.values()].map((l) =>
      l.length === 1
        ? l[0]
        : {
            ...l[0],
            id: `f:${l[0].p}`,
            title: `\`${base(l[0].p)}\`: ${l.length} changes`,
            more: '',
            plain: '',
            facts: [],
            list: l,
            said: null,
            users: [...new Set(l.flatMap((c) => c.users || []))],
          },
    );
    S.groups = new Map(rest.filter((c) => c.list).map((c) => [c.id, c]));
  } else S.groups = null;
  rest = [...n, ...rest];
  const asked = title(t);
  const by = told(t).by;
  const broken = real.filter(against);
  const broke = broken.length;
  const past = broke && !broken.some((c) => wants(c));
  return [
    h(
      'div.asked',
      {},
      h(
        'small',
        {},
        t.kind === 'branch'
          ? t.pr?.number
            ? `Pull request #${t.pr.number}`
            : 'This branch'
          : t.kind === 'commit'
            ? 'The last commit'
            : t.kind === 'edits'
              ? 'Not committed yet'
              : t.kind === 'now'
                ? 'So far'
                : t.prompt
                  ? 'You asked'
                  : 'Your project',
      ),
      h('p', {}, asked.length > 200 ? `${asked.slice(0, 200)}…` : asked),
    ),
    broke
      ? h(
          'h2.miss',
          {},
          `This ${past ? 'broke' : 'breaks'} ${broke === 1 ? 'your rule' : `${broke} of your rules`}.`,
        )
      : quiet
        ? h(
            'h2.miss',
            {},
            by !== 'your agent’s summary'
              ? `${quiet === 1 ? 'One change isn’t' : `${quiet} changes aren’t`} in ${by}.`
              : `${nameOf(t.agent)} left ${few(quiet)} out.`,
          )
        : h(
            'h2',
            {},
            many
              ? `${plural(real.length, 'change')} in ${plural(new Set(real.map((c) => c.p)).size, 'file')}.`
              : real.length
                ? `${plural(real.length, 'thing')} changed.`
                : 'Nothing big changed.',
          ),
    t.heard && real.length
      ? quiet || broke
        ? null
        : h(
            'p.lead.told',
            {},
            icon('check', 18),
            `${by[0].toUpperCase()}${by.slice(1)} ${t.told === 'commits' ? 'mention' : 'mentions'} these.`,
          )
      : t.shared
        ? h('p.lead', {}, 'Another agent was at work here too, so some of this may be its doing.')
        : null,
    top ? hero(top) : null,
    t.lost?.length
      ? h(
          'p.lead.lost',
          {},
          'Bento can’t find a line you keep any more: ',
          h('button.link', { onclick: () => file(t.lost[0].p) }, base(t.lost[0].p)),
        )
      : null,
    rest.length ? h('h3', {}, top ? 'Also changed' : 'What changed') : null,
    h('ol.cards', {}, rest.slice(0, S.all ? 99 : 5).map(card)),
    rest.length > 5 && !S.all
      ? h(
          'button.more',
          {
            onclick: () => {
              S.all = true;
              S.keep = true;
              panel();
              S.keep = false;
            },
          },
          `${rest.length - 5} more`,
        )
      : null,
    small.length && (deep() || !real.length)
      ? h(
          'details.small',
          { open: !real.length },
          h('summary', {}, `${plural(small.length, 'small thing')}: tests, notes, tidying`),
          h(
            'ul',
            {},
            small
              .slice(0, 60)
              .map((c) =>
                h(
                  'li',
                  {},
                  h('button', { onclick: () => file(c.p) }, say(c.title)),
                  h('small', {}, c.p),
                ),
              ),
          ),
        )
      : null,
    t.words && deep()
      ? h('details.small', {}, h('summary', {}, told(t).whole), h('p.words', {}, t.words))
      : null,
    real.length ? readAs() : null,
  ];
}

/** a change, as it reads each way */
const numbers = (c) => {
  const w = /^`([\w$.-]+)` went from (.+) to (.+?)(?: \(|$)/.exec(c.title);
  return w && w[2].length + w[3].length < 15 ? w : null;
};
/** what it means, in words; where only the function's name is known, the file says as much and reads easier */
const meaning = (c) =>
  c.plain ||
  c.means ||
  (S.v.read !== 'code' && /^In `[^`]+`\.$/.test(c.more || '') ? `In ${base(c.p)}.` : c.more);
/** the first time: your own last change, both ways. The one you press is how Bento, and your agent, will tell you. */
function choose(t) {
  const c = star(t) || t.cards.find((x) => x.level !== 'small');
  if (!c) return null;
  const w = numbers(c);
  const f = c.facts?.[0];
  const lines = [
    ['-', f?.was ?? c.peek?.was],
    ['+', f?.now ?? c.peek?.now],
  ]
    .filter((x) => x[1]?.trim())
    .flatMap(([k, x]) =>
      x
        .split('\n')
        .slice(0, 4)
        .map((s) => [k, s]),
    );
  const margin = Math.min(...lines.map(([, s]) => (s.trim() ? /^\s*/.exec(s)[0].length : 99)));
  const way = (k, name, ...body) =>
    h('button.way-to-read', { 'data-read': k, onclick: () => setRead(k) }, body, h('b', {}, name));
  return [
    h(
      'div.asked',
      {},
      h('small', {}, t.kind === 'commit' ? 'The last change here' : 'What changed last'),
      h('p', {}, title(t)),
    ),
    h('h2', {}, 'How do you like to read a change?'),
    h('p.lead', {}, 'This is yours, both ways. Press one.'),
    h(
      'div.ways',
      {},
      way(
        'plain',
        'In plain words',
        w
          ? [
              h('span.what', {}, human(w[1])),
              h('span.went', {}, h('s', {}, clean(w[2])), icon('to', 26), h('b', {}, clean(w[3]))),
            ]
          : h('span.what.long', {}, say(c.title)),
        meaning(c) ? h('span.why', {}, say(meaning(c))) : null,
      ),
      way(
        'code',
        'As code',
        h('span.path', {}, `${base(c.p)}:${c.line}`),
        lines.length
          ? h(
              'span.mini',
              {},
              lines.map(([k, s]) =>
                h(`code.${k === '-' ? 'out' : 'in'}`, {}, `${k} ${s.slice(margin)}`),
              ),
            )
          : h('span.what.long', {}, say(c.title)),
        h(
          'span.why',
          {},
          usersOf(c).length
            ? `${plural(usersOf(c).length, 'file')} use${usersOf(c).length === 1 ? 's' : ''} it`
            : `+${t.totals.plus} −${t.totals.minus} in ${plural(t.totals.files, 'file')}`,
        ),
      ),
    ),
    h('p.faint', {}, 'You can switch whenever you like.'),
  ];
}
const clean = (x) => x.replace(/`/g, '');
async function setRead(k) {
  S.v.read = k;
  S.dug = null;
  panel();
  inset();
  look();
  S.panel.querySelector('h2')?.scrollIntoView({ block: 'nearest' });
  await post('read', { read: k }).catch(() => {});
}
/** the same choice, always within reach */
const readAs = () =>
  h(
    'div.read-as',
    { role: 'group', 'aria-label': 'How changes are told' },
    [
      ['plain', 'Plain words'],
      ['code', 'Code'],
    ].map(([k, name]) =>
      h('button', { 'aria-pressed': String(S.v.read === k), onclick: () => setRead(k) }, name),
    ),
  );

const few = (n) => ['', 'one thing', 'two things', 'three things'][n] || `${n} things`;
/** MIN_PASSWORD_LENGTH, minPasswordLength → Min password length */
const human = (x) => {
  const w = x
    .split(/[.:]/)
    .pop()
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
  return w ? w[0].toUpperCase() + w.slice(1) : x;
};
/** the one thing to look at: what it was, what it is, and what you can do about it. The rest is one press away. */
function hero(c) {
  const big = numbers(c);
  return h(
    'section',
    { class: `hero${S.card === c.id ? ' on' : ''}`, 'aria-label': 'Look at this first' },
    big
      ? [
          h('h3', { title: big[1] }, human(big[1])),
          h(
            'p.went',
            { 'aria-label': `It was ${big[2]}, and is now ${big[3]}` },
            h('s', {}, clean(big[2])),
            icon('to', 34),
            h('b', {}, clean(big[3])),
          ),
          !against(c) && (c.plain || c.means) ? h('p.why', {}, say(c.plain || c.means)) : null,
        ]
      : [h('h3.long', {}, say(c.title)), meaning(c) ? h('p.why', {}, say(meaning(c))) : null],
    against(c) ? h('p.why', {}, `${ruleSays(c)}.`) : null,
    choices(c),
    fold(c),
    deep() ? details(c) : null,
  );
}
const fold = (c) =>
  h(
    'button.fold',
    { 'aria-expanded': String(deep()), 'data-fold': c.id, onclick: () => dig(!deep(), c.id) },
    icon('next', 15),
    h('span', {}, deep() ? 'Hide the code' : 'Show the code'),
    h('span.path', {}, `${base(c.p)}:${c.line}`),
  );
/** the code is open when that's how you read, or when you've just opened it */
const deep = () => S.dug ?? S.v?.read === 'code';
function dig(on, id) {
  S.dug = on;
  S.held = id;
  again();
  inset();
  S.panel.querySelector(`[data-fold="${id}"]`)?.focus({ preventScroll: true });
}
/** draws the panel once more, with what you pressed staying where it is on the screen */
function again() {
  const at = () => S.panel.querySelector(`[data-fold="${S.held}"]`)?.getBoundingClientRect().top;
  const was = at();
  S.keep = true;
  panel();
  S.keep = false;
  const now = at();
  if (was != null && now != null) S.panel.scrollTop += now - was;
}
/** the code itself: what changed line by line, the lines that use it, and how far that goes */
function details(c) {
  const key = `${S.n}:${c.p}`;
  S.patches ||= new Map();
  if (!S.patches.has(key)) {
    S.patches.set(key, null);
    api(`p/${S.v.project.id}/t/${S.n}/patch?p=${encodeURIComponent(c.p)}`)
      .catch(() => ({}))
      .then((x) => {
        S.patches?.set(key, x);
        again();
      });
  }
  const p = S.patches.get(key);
  const at = (r) => (c.side === 'was' ? r.a : r.b);
  const k =
    p?.hunks?.find((x) => x.rows.some((r) => r.t !== ' ' && at(r) === c.line)) ||
    p?.hunks?.find((x) => x.rows.some((r) => at(r) === c.line));
  let rows = k?.rows || [];
  // (only its own change, with a few lines around it: another one nearby has a card of its own)
  let [i, z] = [rows.findIndex((r) => r.t !== ' ' && at(r) === c.line), 0];
  if (i < 0)
    i = Math.max(
      0,
      rows.findIndex((r) => at(r) === c.line),
    );
  z = i;
  while (i > 0 && rows[i].t !== ' ' && rows[i - 1].t !== ' ') i--;
  while (z < rows.length - 1 && rows[z + 1].t !== ' ') z++;
  rows = rows.slice(Math.max(0, i - 3), Math.min(z + 4, i + 24));
  const left = c.behind || [];
  const refs = (c.refs || []).filter((x) => !left.some((b) => b.p === x.p && b.line === x.line));
  const way = reach(c.p);
  const line = (x, hot) =>
    h(
      'li',
      { class: hot ? 'hot' : '' },
      h(
        'button',
        { title: 'Read it there', onclick: () => file(x.p, x.line) },
        h('span.path', {}, `${base(x.p)}:${x.line}${x.in ? ` · ${x.in}` : ''}`),
        x.s ? h('code', {}, x.s) : null,
      ),
    );
  return h(
    'div.deep',
    {},
    rows.length
      ? h(
          'div.code.diff',
          { tabindex: '0', 'aria-label': `The change in ${c.p}` },
          rows.map((r) =>
            h(
              'div',
              { class: `r${r.t === '+' ? ' in' : r.t === '-' ? ' out' : ''}` },
              h('i', {}, r.b ?? r.a),
              h('u', {}, r.t === ' ' ? '' : r.t),
              h('code', {}, r.s || ' '),
            ),
          ),
        )
      : proof(c, c.facts?.[0]),
    left.length
      ? [
          h('h4', {}, c.what === 'gone' || c.what === 'renamed' ? 'Still using it' : 'Not updated'),
          h(
            'ul.refs',
            {},
            left.slice(0, 8).map((x) => line(x, true)),
          ),
        ]
      : null,
    refs.length
      ? [
          h('h4', {}, 'Where it’s used'),
          h(
            'ul.refs',
            {},
            refs.map((x) => line(x)),
          ),
        ]
      : null,
    way.path.length > 1
      ? [
          h('h4', {}, `Reaches ${plural(way.all, 'file')}`),
          h(
            'p.way',
            {},
            way.path.map((q, i) => [
              i ? icon('next', 13) : null,
              h('button.chip', { title: q, onclick: () => file(q) }, base(q)),
            ]),
          ),
        ]
      : null,
    h(
      'div.do',
      {},
      h(
        'a.btn',
        {
          href: editor(c.p, c.line),
          onclick: inEditor(c.p, c.line),
          title: `Open line ${c.line} in your editor`,
        },
        icon('open', 15),
        'Open in editor',
      ),
      h('button.btn', { onclick: () => file(c.p) }, icon('eye', 15), 'File and its story'),
    ),
  );
}
/** who relies on a file, and who relies on them: the way up to where the project starts */
function reach(p) {
  const files = S.v.files;
  const from = files.find((f) => f.p === p);
  if (!from) return { path: [], all: 0 };
  const by = new Map([[from.i, null]]);
  const line = [from];
  let top = from;
  for (const f of line)
    for (const u of files)
      if (!by.has(u.i) && u.imp.includes(f.i) && u.layer !== 'support') {
        by.set(u.i, f.i);
        line.push(u);
        if (!top.entry) top = u;
      }
  const path = [];
  for (let i = top.i; i != null; i = by.get(i)) path.unshift(files[i].p);
  return {
    path: path.length > 5 ? [...path.slice(0, 2), ...path.slice(-2)] : path,
    all: by.size - 1,
  };
}
/** the rule of yours that one press on this change made */
const ruleFor = (c, k) =>
  (S.v.rules || []).find(
    (r) =>
      r.p === c.p &&
      r.kind === k.kind &&
      (k.kind === 'value'
        ? r.name === k.name && r.want === k.text
        : k.line === r.line || k.line.startsWith(r.line)),
  );
/** a rule you've just made of how it was before: what's left is to put it back */
const wants = (c) => {
  const k = c.keep?.find((x) => x.side === 'was');
  const r = k && ruleFor(c, k);
  return r?.how === 'broken' ? r : null;
};
/** does it still go against a rule of yours? (you may have said since that it's fine) */
const against = (c) => {
  const k = c.rule && c.keep?.find((x) => x.side === 'was');
  return !!c.rule && (!k || !!ruleFor(c, k));
};
const ruleSays = (c) => {
  const k = c.keep?.find((x) => x.side === 'was');
  return k?.kind === 'value'
    ? `You keep it at ${k.asks ? `${k.asks} ` : ''}${k.text}`
    : 'You keep this check';
};
/** keeps it, or takes it back */
async function keepIt(c, k) {
  const r = ruleFor(c, k);
  try {
    const got = await post(
      `p/${S.v.project.id}/${r ? 'drop' : 'keep'}`,
      r ? { rule: r.id } : { n: S.n, card: c.id, side: k.side },
    );
    S.v.rules = got.rules;
    S.v.carried = got.carried;
    S.why = '';
  } catch (e) {
    S.why = e.message;
  }
  S.keep = true;
  panel();
  S.keep = false;
  S.panel.querySelector(`[data-keep="${c.id}-${k.side}"]`)?.focus();
}
/** two things you can do, never more: ask or put it back, and keep it the way you want it */
function choices(c) {
  const list = S.t.kind === 'now' ? [] : c.keep || [];
  const [was, now] = ['was', 'now'].map((x) => list.find((k) => k.side === x));
  const kept = list.find((k) => ruleFor(c, k));
  const back = !!wants(c);
  // (once it's broken, the other thing to say is that this is fine; else, that it should stay as it was)
  const k = c.rule && kept !== now ? now || was : kept || was || now;
  const v = (x) => `${x.asks ? `${x.asks} ` : ''}${x.text}`;
  return [
    h(
      'div.do',
      {},
      h(
        'button.btn.key',
        { onclick: (e) => ask(e.currentTarget, c) },
        icon('tell', 15),
        back ? 'Put it back' : 'Ask why',
      ),
      k
        ? h(
            'button.btn',
            {
              class: `btn${kept === k && !(c.rule && k === was) ? ' kept' : ''}`,
              'aria-pressed': String(kept === k),
              'data-keep': `${c.id}-${k.side}`,
              onclick: () => keepIt(c, k),
            },
            kept === k && !(c.rule && k === was) ? icon('check', 15) : null,
            c.rule && back
              ? k.kind === 'value'
                ? `${v(k)} is fine`
                : 'It’s fine'
              : k.kind === 'value'
                ? `Always keep ${v(k)}`
                : 'Always keep this check',
          )
        : null,
    ),
    kept && !c.rule
      ? h(
          'p.note',
          {},
          S.v.carried
            ? 'Your agent will know, from your next message on.'
            : 'Bento will tell you if it changes.',
        )
      : S.why
        ? h('p.note', {}, S.why)
        : null,
  ];
}
/** your rules, and whether each still holds */
const ruleList = (list) =>
  h(
    'ul.rules',
    {},
    list.map((r) =>
      h(
        'li',
        { class: r.how },
        icon(r.how === 'holds' ? 'check' : r.how === 'broken' ? 'x' : 'eye', 15),
        h(
          'button.what',
          { onclick: () => file(r.p) },
          h(
            'b',
            {},
            r.kind === 'value'
              ? [human(r.name), ` ${r.asks || 'stays at'} ${r.want}`]
              : say(`This check stays${r.in ? ` in \`${r.in}\`` : ''}`),
          ),
          r.kind === 'check' ? h('code', {}, r.line) : null,
          h(
            'small',
            {},
            r.how === 'broken'
              ? r.now
                ? `It’s ${r.now} now`
                : 'It’s gone now'
              : r.how === 'changed'
                ? 'That line has changed since. Have a look'
                : base(r.p),
          ),
        ),
        h(
          'button.drop',
          {
            title: 'Take this rule back',
            'aria-label': `Take back: ${r.say.replace(/`/g, '')}`,
            onclick: async () => {
              S.v.rules = (await post(`p/${S.v.project.id}/drop`, { rule: r.id })).rules;
              S.keep = true;
              panel();
              S.keep = false;
            },
          },
          icon('x', 13),
        ),
      ),
    ),
  );
const day = (t) =>
  new Date(t).toDateString() === new Date().toDateString()
    ? 'Today'
    : new Date(t).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
      });
/** what happened to one part, latest first: what you asked, and what really changed there */
function story(list) {
  if (!list?.length) return null;
  // (what one request did here is told once)
  const by = new Map();
  for (const x of list) {
    const key = x.commit ? `${x.at}${x.what}` : x.n;
    if (!by.has(key)) by.set(key, { ...x, all: [] });
    const g = by.get(key);
    g.all.push(x.what);
    g.rule ||= x.rule;
    g.miss ||= x.miss;
  }
  list = [...by.values()];
  const n = S.file.whole ? list.length : 4;
  return [
    h('h3', {}, 'Its story'),
    h(
      'ol.story',
      {},
      list.slice(0, n).map((x) =>
        h(
          'li',
          { class: x.rule || x.miss ? 'miss' : x.commit ? 'commit' : '' },
          h(
            x.open ? 'button' : 'div',
            x.open ? { title: 'Open that request', onclick: () => show(x.n) } : {},
            x.all.map((w) => h('b', {}, say(w))),
            h(
              'small',
              {},
              day(x.at),
              x.commit ? ' · a commit' : x.ask ? ` · you asked “${x.ask}”` : '',
            ),
            x.rule
              ? h('mark', {}, 'Broke your rule')
              : x.miss
                ? h('mark', {}, 'You weren’t told')
                : null,
          ),
        ),
      ),
    ),
    list.length > n
      ? h(
          'button.more',
          {
            onclick: () => {
              S.file.whole = true;
              S.keep = true;
              panel();
              S.keep = false;
            },
          },
          `${list.length - n} more`,
        )
      : null,
  ];
}
function card(c) {
  const on = S.card === c.id;
  const miss = S.t.unsaid.includes(c.id);
  const more = c.facts
    .slice(1)
    .filter((x) => !x.quiet && x.weight >= 28 && x.title !== c.title)
    .slice(0, 4);
  return h(
    'li',
    {
      class: `card${on ? ' on' : ''}${c.level === 'look' ? ' look' : ''}`,
    },
    h(
      'button.head',
      { 'aria-expanded': String(on), onclick: () => focus(c.id) },
      h('i.dot'),
      h(
        'span',
        {},
        h('b', {}, say(c.title)),
        against(c) || miss
          ? h('span.meta', {}, h('mark', {}, against(c) ? 'Breaks your rule' : told().no))
          : c.mended
            ? h('span.meta', {}, h('span.ok', {}, icon('check', 13), 'Back to your rule'))
            : deep() && c.said
              ? h('span.meta', {}, h('span.ok', {}, icon('check', 13), told().yes))
              : null,
      ),
    ),
    on
      ? [
          meaning(c) ? h('p.why', {}, say(meaning(c))) : null,
          c.list
            ? h(
                'ul.also',
                {},
                c.list
                  .slice(0, 14)
                  .map((x) => h('li', {}, say(x.title), h('span.path', {}, ` :${x.line}`))),
              )
            : more.length
              ? h(
                  'ul.also',
                  {},
                  more.map((x) => h('li', {}, say(x.title))),
                )
              : null,
          choices(c),
          fold(c),
          deep() ? details(c) : null,
        ]
      : null,
  );
}
const people = (name, list, hot) =>
  h(
    'div.people',
    { class: `people${hot ? ' hot' : ''}` },
    h('small', {}, name),
    h(
      'div',
      {},
      list
        .slice(0, 8)
        .map(([p, line]) =>
          h(
            'button.chip',
            { title: p, onclick: () => file(p, line) },
            base(p) + (line ? `:${line}` : ''),
          ),
        ),
      list.length > 8 ? h('span', {}, `and ${list.length - 8} more`) : null,
    ),
  );
/** the lines that show it's true */
function proof(c, f) {
  const was = f?.was ?? (c.peek?.was || null),
    now = f?.now ?? (c.peek?.now || null);
  if (was == null && now == null) return null;
  const mark = (s, o, cls) => {
    if (o == null || /\n/.test(s + o)) return s;
    // what differs, picked out
    let a = 0;
    while (a < s.length && s[a] === o[a]) a++;
    let z = 0;
    while (z < s.length - a && z < o.length - a && s[s.length - 1 - z] === o[o.length - 1 - z]) z++;
    const mid = s.slice(a, s.length - z);
    return mid && mid.length < s.length * 0.8
      ? [s.slice(0, a), h(`mark.${cls}`, {}, mid), s.slice(s.length - z)]
      : s;
  };
  const [A, B] = [was, now].map((x) => (x == null ? null : /\n/.test(x) ? x : x.trim()));
  return h(
    'div.proof',
    {},
    A != null ? h('pre.was', {}, h('span', {}, 'Before'), h('code', {}, mark(A, B, 'x'))) : null,
    B != null ? h('pre.now', {}, h('span', {}, 'Now'), h('code', {}, mark(B, A, 'y'))) : null,
  );
}
const EDITORS = { code: 'VS Code', cursor: 'Cursor', zed: 'Zed', windsurf: 'Windsurf' };
const editor = (p, line) => {
  const e = store.get('editor', 'code');
  const full = `${S.v.project.root}/${p}`;
  const scheme =
    { code: 'vscode', cursor: 'cursor', zed: 'zed', windsurf: 'windsurf' }[e] || 'vscode';
  return `${scheme}://file${encodeURI(full)}${line ? `:${line}` : ''}`;
};
const inEditor = (p, line) => (e) => {
  if (!APP) return;
  e.preventDefault();
  askApp({ open: { id: S.v.project.id, p, line: line || 1, editor: store.get('editor', 'code') } });
};
async function ask(btn, c) {
  const plain = c.title.replace(/`/g, '');
  const rule = c.rule || wants(c);
  const text = rule
    ? `Your last change breaks a rule of mine. ${rule.say.replace(/`/g, '')}. Now: ${plain}. (${c.p}:${c.line})\nPut it back, unless I asked for this. If I did, tell me so.`
    : `About your last change: ${plain}. ${c.more ? c.more.replace(/`/g, '') : ''} (${c.p}:${c.line})\nTell me in plain words why you did this and whether you meant to. If you didn’t, put it back.`;
  btn.disabled = true;
  try {
    // (Bento's plugin carries it to your agent by itself; without it, you paste it)
    const { carried } = await post(`p/${S.v.project.id}/tell`, { text });
    if (APP) askApp({ copy: text });
    else await navigator.clipboard?.writeText(text).catch(() => {});
    btn.replaceChildren(
      icon('check', 15),
      carried ? 'It goes with your next message' : 'Copied. Paste it to your agent',
    );
    if (carried) btn.title = 'Copied too, if you’d rather paste it now';
  } catch (e) {
    btn.disabled = false;
    btn.replaceChildren(String(e.message));
  }
}

// ---------------------------------------------------------------- one file
async function file(p, line) {
  S.file = { p, line };
  panel();
  // (a file on the way is read beside it; any other one is shown in the whole)
  way(S.ways?.[S.on?.id]?.steps.some((x) => x.p === p) ? S.on : null, p);
  const v = S.v;
  const f = v.files.find((x) => x.p === p);
  const users = f ? v.files.filter((x) => x.imp.includes(f.i)).map((x) => x.p) : [];
  if (f) {
    S.city?.only([p, ...users.slice(0, 14)]);
    pins([{ p, text: `\`${base(p)}\``, on: true }]);
    S.city?.links(users.slice(0, 14).map((u) => [p, u]));
  }
  const changed = S.t?.touched.find((x) => x.p === p);
  const [patch, text, past] = await Promise.all([
    changed
      ? api(`p/${v.project.id}/t/${S.n}/patch?p=${encodeURIComponent(p)}`).catch(() => null)
      : null,
    changed ? null : api(`p/${v.project.id}/file?p=${encodeURIComponent(p)}`).catch(() => null),
    api(`p/${v.project.id}/story?p=${encodeURIComponent(p)}`).catch(() => []),
  ]);
  if (S.file?.p !== p) return;
  Object.assign(S.file, { patch, text: text?.text ?? null, past, users, done: true });
  panel();
  S.panel.querySelector('.code .at')?.scrollIntoView({ block: 'center' });
}
function fileView() {
  const { p, patch, text, past, users = [], line, done } = S.file;
  const mine = (S.v.rules || []).filter((r) => r.p === p);
  const f = S.v.files.find((x) => x.p === p);
  const uses = f ? f.imp.map((i) => S.v.files[i]?.p).filter(Boolean) : [];
  const row = (t, n, s, at) =>
    h(
      'div',
      { class: `r${t === '+' ? ' in' : t === '-' ? ' out' : ''}${at ? ' at' : ''}` },
      h('i', {}, n || ''),
      h('code', {}, s || ' '),
    );
  let code = null;
  if (patch?.hunks)
    code = patch.hunks.map((k, i) => [
      i ? h('div.gap') : null,
      k.rows.map((r) => row(r.t, r.b ?? r.a, r.s)),
    ]);
  else if (text != null)
    code = text
      .split('\n')
      .slice(0, 3000)
      .map((s, i) => row('', i + 1, s, i + 1 === line));
  return [
    h('button.quiet.back', { onclick: back }, icon('back', 16), 'Back'),
    h('h2.name', {}, base(p)),
    h('p.lead', {}, f?.role || (f ? NAMES[f.layer] : 'A file in this project')),
    h('p.path', {}, p),
    mine.length
      ? [h('h3', {}, mine.length === 1 ? 'Your rule' : 'Your rules'), ruleList(mine)]
      : null,
    story(past),
    past?.length || mine.length ? h('h3', {}, 'What it touches') : null,
    users.length
      ? people(
          `${plural(users.length, 'file')} rel${users.length === 1 ? 'ies' : 'y'} on it`,
          users.map((x) => [x]),
        )
      : f && done
        ? h('p.faint', {}, 'No other file brings this one in, as far as Bento can follow.')
        : null,
    uses.length
      ? people(
          'It relies on',
          uses.map((x) => [x]),
        )
      : null,
    h(
      'div.do',
      {},
      h(
        'a.btn',
        {
          href: editor(p, line || patch?.hunks?.[0]?.newAt),
          onclick: inEditor(p, line || patch?.hunks?.[0]?.newAt),
        },
        icon('open', 15),
        `Open in ${EDITORS[store.get('editor', 'code')]}`,
      ),
      h(
        'select',
        {
          'aria-label': 'Your editor',
          onchange: (e) => {
            store.set('editor', e.target.value);
            S.keep = true;
            panel();
            S.keep = false;
          },
        },
        Object.entries(EDITORS).map(([k, n]) =>
          h('option', { value: k, selected: store.get('editor', 'code') === k }, n),
        ),
      ),
    ),
    code
      ? h(
          'div.code',
          { tabindex: '0', 'aria-label': patch ? 'What changed in this file' : 'The file' },
          code,
        )
      : done
        ? h('p.faint', {}, 'Nothing here to read.')
        : h('p.faint', {}, 'Reading…'),
  ];
}

// ---------------------------------------------------------------- how it works
function how() {
  const { v } = S;
  const steps = v.tour;
  const s = steps[S.step - 1];
  if (!S.step || !s) {
    const layers = Object.keys(NAMES).filter((l) => v.files.some((f) => f.layer === l && f.lang));
    return [
      h('h2', {}, v.project.name),
      v.about ? h('p.lead', {}, v.about) : null,
      h(
        'ul.parts',
        {},
        layers.map((l) => {
          const mine = v.files.filter((f) => f.layer === l && f.lang);
          return h(
            'li',
            {},
            h(
              'button',
              {
                onclick: () => S.city?.only(mine.map((f) => f.p)),
              },
              h('b', {}, NAMES[l]),
              h('span', {}, plural(mine.length, 'file')),
            ),
          );
        }),
      ),
      v.rules?.length
        ? [
            h('h3', {}, 'Your rules'),
            ruleList(v.rules),
            h(
              'p.faint',
              {},
              v.carried
                ? 'Your agent is told these before it starts.'
                : 'Bento tells you when one is broken.',
            ),
          ]
        : null,
      v.stack.length
        ? h(
            'p.stack',
            {},
            h('small', {}, 'Built with'),
            v.stack.map((x) => h('span.chip', { title: x.what }, x.name)),
          )
        : null,
      steps.length
        ? h(
            'button.btn.key.big',
            { onclick: () => step(1) },
            `Walk through it in ${steps.length} steps`,
            icon('next', 17),
          )
        : h('p.faint', {}, 'It’s small enough to read: press any block.'),
    ];
  }
  return [
    h('p.count', {}, `${S.step} of ${steps.length}`),
    h('h2', {}, s.name),
    h('p.lead', {}, s.say),
    h('p', {}, s.why),
    h('p.path', {}, `${s.p}:${s.line}`),
    S.peek
      ? h(
          'div.code',
          { tabindex: '0', 'aria-label': `The code at line ${s.line}` },
          S.peek.map((x, i) =>
            h(
              'div',
              { class: `r${i + S.peekAt === s.line ? ' at' : ''}` },
              h('i', {}, i + S.peekAt),
              h('code', {}, x || ' '),
            ),
          ),
        )
      : null,
    h(
      'div.do.nav',
      {},
      h('button.btn', { onclick: () => step(S.step - 1), 'aria-label': 'Back' }, icon('back', 16)),
      h(
        'button.btn.key',
        { onclick: () => step(S.step === steps.length ? 0 : S.step + 1) },
        S.step === steps.length ? 'That’s the whole of it' : 'Then what?',
        S.step === steps.length ? icon('check', 16) : icon('next', 16),
      ),
    ),
  ];
}
async function step(n) {
  S.step = Math.max(0, n);
  S.peek = null;
  panel();
  const s = S.v.tour[n - 1];
  if (!s) return look();
  const f = S.v.files.find((x) => x.p === s.p);
  const near = f
    ? [
        ...S.v.files.filter((x) => x.imp.includes(f.i)).map((x) => x.p),
        ...f.imp.map((i) => S.v.files[i].p),
      ]
    : [];
  if (S.city) {
    S.city.clear();
    S.city.only([s.p, ...near]);
    pins([{ p: s.p, text: s.name, on: true }]);
    S.city.links(near.slice(0, 16).map((x) => [s.p, x]));
  }
  const { text } = await api(`p/${S.v.project.id}/file?p=${encodeURIComponent(s.p)}`).catch(() => ({
    text: null,
  }));
  if (S.step !== n || text == null) return;
  S.peekAt = Math.max(1, s.line - 2);
  S.peek = text.split('\n').slice(S.peekAt - 1, S.peekAt + 11);
  panel();
}

// ---------------------------------------------------------------- moving around
function go(e) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  e.preventDefault();
  history.pushState(null, '', e.currentTarget.getAttribute('href'));
  route();
}
async function route() {
  try {
    const m = /^\/p\/([a-z0-9-]+)(?:\/(\d+))?/.exec(location.pathname);
    if (m) await open(m[1], m[2] == null ? null : Number(m[2]));
    else await home();
  } catch (e) {
    app.replaceChildren(
      h(
        'main.home',
        {},
        h('header', {}, LOGO(), h('h1', {}, 'That didn’t open')),
        h('p.none', {}, e.message),
        h('a.btn', { href: '/', onclick: go }, 'Your projects'),
      ),
    );
  }
}
addEventListener('popstate', route);
addEventListener('keydown', (e) => {
  if (
    S.page !== 'project' ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '')
  )
    return;
  const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
  if (e.key === 'Escape') {
    if (S.file) back();
    else if (S.card) focus(S.card);
  } else if (d && S.tab === 'how') step(Math.min(S.v.tour.length, (S.step || 0) + d));
  else if (d && S.t && !S.file) {
    const list = S.t.cards.filter((c) => c.level !== 'small');
    const i = list.findIndex((c) => c.id === S.card);
    const c = list[i < 0 ? (d > 0 ? 0 : list.length - 1) : i + d];
    if (c) focus(c.id);
  }
});
// when your agent finishes, the open page moves on by itself
const live = new EventSource('/api/live');
let busy = false;
live.onmessage = async () => {
  if (busy) return;
  busy = true;
  try {
    if (S.page === 'home') await home();
    else if (S.v) {
      const id = S.v.project.id;
      const was = S.v.turns;
      const v = await api(`p/${id}`);
      const last = v.turns.at(-1);
      const news = last && !was.some((t) => t.n === last.n && t.at === last.at);
      const same = v.tree === S.v.tree;
      const onLast = !was.length || S.n === was.at(-1)?.n;
      S.v = v;
      who();
      if (!same && S.city) {
        S.city.build(v, { keep: new Set(v.turns.at(-1)?.touched) });
      }
      if (news && onLast && !S.file) await show(last.n);
      else timeline();
    }
  } finally {
    busy = false;
  }
};
if (APP) {
  document.documentElement.classList.add('in-app');
  // (the app's own light or dark, when it isn't the computer's; and where a link into Bento goes)
  addEventListener('message', (e) => {
    if (e.origin !== 'app://bento' || typeof e.data?.go !== 'string') return;
    history.pushState(null, '', e.data.go);
    route();
  });
}
route();
