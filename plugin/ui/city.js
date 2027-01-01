// The project as a small, still city, the same one the Bento app draws (src/ui/City.jsx). A district is a part of the
// project, a block is a file: taller for more code, with what the project is
// built on in a row above. It never moves by itself. What changed keeps its colour, what needs a look is orange, and
// everything else steps back.
export const TONE = {
  ui: '#ff7446',
  server: '#368af2',
  logic: '#7d5fff',
  data: '#17ad82',
  support: '#9a8f82',
};
export const NAMES = {
  ui: 'Screens',
  server: 'Server',
  logic: 'Logic',
  data: 'Data',
  support: 'Support',
};
const ORDER = ['ui', 'server', 'logic', 'data', 'support'];
const NS = 'http://www.w3.org/2000/svg';
/** @returns {any} */
const s = (tag, at = {}, ...kids) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(at)) if (v != null) e.setAttribute(k, v);
  e.append(...kids.filter((x) => x != null));
  return e;
};
const pts = (list) => list.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
const C30 = 0.866,
  S30 = 0.5,
  WIDE = 0.62;
const iso = (x, y, z = 0) => [(x - y) * C30, (x + y) * S30 - z];
const isCode = (f) => f.lang && !/\.(json|ya?ml|toml|lock|txt|md|mdx)$/.test(f.p);
const folder = (f) => f.p.split('/').slice(0, -1).slice(0, 2).join('/');

/** which files stand in each district: the ones that matter most, and always the ones asked for */
export function choose(files, must) {
  const worth = (f) =>
    (must.has(f.p) ? 1000 : 0) + (f.entry ? 60 : 0) + f.used * 6 + Math.sqrt(f.lines);
  return ORDER.map((id) => {
    const all = files.filter((f) => f.layer === id && (isCode(f) || must.has(f.p)));
    const cap = Math.max(
      id === 'support' ? 12 : 30,
      Math.min(60, all.filter((f) => must.has(f.p)).length),
    );
    const shown = all.sort((a, b) => worth(b) - worth(a)).slice(0, cap);
    const top = new Set(shown.slice(0, id === 'support' ? 1 : 3).map((f) => f.p));
    shown.sort((a, b) => folder(a).localeCompare(folder(b)) || worth(b) - worth(a));
    return {
      id,
      files: shown.map((f) => ({ f, top: top.has(f.p) })),
      total: files.filter((f) => f.layer === id && f.lang).length,
    };
  }).filter((d) => d.files.length);
}
/** where each district and block goes */
export function plan(bands, high = (_) => 1) {
  const ds = bands.map((b) => {
    const n = b.files.length;
    const cols = Math.max(2, Math.ceil(Math.sqrt(n * 1.5)));
    return { ...b, x: 0, y: 0, cols, W: cols + 0.7, D: Math.max(1, Math.ceil(n / cols)) + 0.7 };
  });
  const place = (row) =>
    row.forEach((d, i) => {
      const prev = row[i - 1];
      if (!prev) return;
      d.x = prev.x + prev.W + 1.3;
      d.y = prev.x + prev.W / 2 + prev.y + prev.D / 2 - (d.x + d.W / 2) - d.D / 2;
    });
  const total = ds.reduce((n, d) => n + d.W + d.D, 0);
  const rows = total > 22 && ds.length > 3 ? [ds.slice(0, 3), ds.slice(3)] : [ds];
  rows.forEach(place);
  if (rows[1]) {
    // the front row is centred, then comes forward until nothing overlaps
    const span = (r) => {
      const xs = r.flatMap((d) => [iso(d.x, d.y + d.D)[0], iso(d.x + d.W, d.y)[0]]);
      return (Math.min(...xs) + Math.max(...xs)) / 2;
    };
    const shift = (span(rows[0]) - span(rows[1])) / (2 * C30);
    for (const d of rows[1]) {
      d.x += shift;
      d.y -= shift;
    }
    const hit = () =>
      rows[1].some((b) =>
        rows[0].some(
          (a) =>
            b.x < a.x + a.W + 1 &&
            b.x + b.W + 1 > a.x &&
            b.y < a.y + a.D + 1 &&
            b.y + b.D + 1 > a.y,
        ),
      );
    const on = (by) =>
      rows[1].forEach((d) => {
        d.x += by;
        d.y += by;
      });
    for (let i = 0; i < 60 && hit(); i++) on(0.5);
    on(2.2);
    // (and no block stands in front of a name)
    const covered = () =>
      rows[1].some((d) =>
        d.files.some((b, k) => {
          const [x, y] = iso(
            d.x + 0.85 + (k % d.cols),
            d.y + 0.85 + Math.floor(k / d.cols),
            high(b.f) + 0.6,
          );
          return rows[0].some((a) => {
            const [sx, sy] = iso(a.x + a.W, a.y + a.D);
            return Math.abs(sx - x) < 5.4 && y < sy + 2;
          });
        }),
      );
    for (let i = 0; i < 24 && covered(); i++) on(0.4);
  }
  for (const d of ds)
    d.lots = d.files.map((b, k) => ({
      ...b,
      d,
      x: d.x + 0.54 + (k % d.cols),
      y: d.y + 0.54 + Math.floor(k / d.cols),
    }));
  return ds;
}
const ruler = () => {
  const c = document.createElement('canvas').getContext('2d');
  return (t, big) => {
    if (c) c.font = big ? '650 14px system-ui' : '600 11.5px system-ui';
    return (c ? c.measureText(t).width : t.length * 7) + (big ? 26 : 16);
  };
};

export class City {
  constructor(el, { onHover = (_) => {}, onPick = (_) => {} } = {}) {
    this.el = el;
    this.onHover = onHover;
    this.onPick = onPick;
    this.pad = { x: 0, y: 0 };
    this.must = new Set();
    this.names = [];
    this.wide = ruler();
    this.clear(false);
    this.svg = s('svg', {
      class: 'city',
      tabindex: 0,
      role: 'group',
      'aria-roledescription': 'city',
    });
    this.said = document.createElement('span');
    this.said.className = 'sr-only';
    this.said.setAttribute('aria-live', 'polite');
    el.append(this.svg, this.said);
    this.svg.addEventListener('keydown', (e) => this.key(e));
    this.svg.addEventListener('blur', () => this.point(null));
    this.svg.addEventListener('click', (e) => e.target === this.svg && this.onPick(null));
    this.eye = new ResizeObserver(() => this.v && this.draw());
    this.eye.observe(el);
  }
  get night() {
    return matchMedia('(prefers-color-scheme: dark)').matches;
  }
  /** what covers the city: a panel on the right, or one below */
  inset(pad) {
    this.pad = pad;
    if (this.v) this.draw();
  }
  build(v, { keep = new Set() } = {}) {
    this.v = v;
    this.by = new Map(v.files.map((f) => [f.p, f]));
    this.must = new Set(keep);
    this.lay();
    this.draw();
  }
  lay() {
    this.most = Math.max(60, ...this.v.files.filter((f) => f.lang).map((f) => f.lines));
    this.city = plan(choose(this.v.files, this.must), (f) => this.high(f));
    this.lots = this.city.flatMap((d) => d.lots).sort((a, b) => a.x + a.y - (b.x + b.y));
    this.hub = Math.max(1, ...this.v.files.map((f) => f.used));
  }
  /** makes sure these stand in the city, which may not have room for every file */
  ensure(paths) {
    const up = new Set(this.lots.map((l) => l.f.p));
    const out = paths.filter((p) => this.by.has(p) && !up.has(p));
    if (!out.length) return;
    this.must = new Set(paths);
    this.lay();
    this.draw();
  }
  high(f) {
    return 0.6 + 3.35 * Math.sqrt(Math.min(1, f.lines / this.most));
  }

  // ---- drawing
  draw() {
    const W = this.el.clientWidth || 720,
      H = this.el.clientHeight || 450;
    const small = W < 820 || H < 520;
    const box = {
      x: small ? 14 : 40,
      y: (small ? 20 : 86) + (this.pad.top || 0),
      w: W - this.pad.x - (small ? 28 : 80),
      h: H - this.pad.y - (this.pad.top || 0) - (small ? 60 : 210),
    };
    const svcs = (this.v.stack || []).slice(0, Math.max(3, Math.floor(box.w / 84))).slice(0, 12);
    const sky = svcs.length && !small ? 92 : 0;
    const all = this.city.flatMap((d) => [
      iso(d.x, d.y),
      iso(d.x + d.W, d.y),
      iso(d.x + d.W, d.y + d.D),
      iso(d.x, d.y + d.D),
      ...d.lots.map((l) => iso(l.x, l.y, this.high(l.f))),
    ]);
    const xs = all.map((p) => p[0]),
      ys = all.map((p) => p[1]);
    const x0 = Math.min(...xs),
      x1 = Math.max(...xs),
      y0 = Math.min(...ys),
      y1 = Math.max(...ys);
    const k = Math.min(box.w / (x1 - x0), (box.h - sky) / (y1 - y0), 58);
    const left = box.x + (box.w - (x1 - x0) * k) / 2,
      up = box.y + sky + Math.max(0, (box.h - sky - (y1 - y0) * k) / 2);
    const at = (x, y, z = 0) => {
      const [a, b] = iso(x, y, z);
      return [(a - x0) * k + left, (b - y0) * k + up];
    };
    this.box = box;
    this.roof = new Map();
    this.svg.setAttribute('width', W);
    this.svg.setAttribute('height', H);
    this.svg.setAttribute(
      'aria-label',
      `The project as a city: ${this.lots.length} files in ${this.city.length} districts. Arrow keys walk between them, Enter opens one.`,
    );
    const ground = this.city.map((d) => {
      const [a, b, c, e] = [
        at(d.x, d.y),
        at(d.x + d.W, d.y),
        at(d.x + d.W, d.y + d.D),
        at(d.x, d.y + d.D),
      ];
      const c2 = at(d.x + d.W, d.y + d.D, -0.28);
      return s(
        'g',
        { class: 'plot', style: `--c:${TONE[d.id]}` },
        s('polygon', { class: 'lip', points: pts([e, c, c2, at(d.x, d.y + d.D, -0.28)]) }),
        s('polygon', { class: 'lip r', points: pts([b, c, c2, at(d.x + d.W, d.y, -0.28)]) }),
        s('polygon', { class: 'top', points: pts([a, b, c, e]) }),
      );
    });
    this.block = new Map();
    const blocks = this.lots.map((l) => {
      const { f } = l,
        h = this.high(f),
        w = WIDE;
      const tl = at(l.x, l.y, h),
        tr = at(l.x + w, l.y, h),
        br = at(l.x + w, l.y + w, h),
        bl = at(l.x, l.y + w, h);
      const B = at(l.x + w, l.y),
        C = at(l.x + w, l.y + w),
        D = at(l.x, l.y + w);
      const mid = [(tl[0] + br[0]) / 2, (tl[1] + br[1]) / 2];
      this.roof.set(f.p, mid);
      const g = s(
        'g',
        {
          class: 'bld',
          'data-p': f.p,
          style: `--c:${TONE[l.d.id]};--roof:${TONE[l.d.id]}`,
        },
        // (what the pointer feels stays put; what's drawn may lift)
        s('polygon', { class: 'feel', points: pts([D, C, B, tr, tl, bl]) }),
        s(
          'g',
          { class: 'up' },
          s('polygon', { class: 'l', points: pts([D, C, br, bl]) }),
          s('polygon', { class: 'r', points: pts([C, B, tr, br]) }),
          s('polygon', { class: 't', points: pts([tl, tr, br, bl]) }),
          f.entry && l.d.id !== 'support'
            ? s(
                'g',
                { class: 'flag', transform: `translate(${mid})` },
                s('line', { y2: -14 }),
                s('path', { d: 'M0,-14 L9,-11 L0,-8 Z' }),
              )
            : null,
        ),
      );
      g.addEventListener('pointerenter', (e) => e.pointerType !== 'touch' && this.point(f.p, e));
      g.addEventListener('pointermove', (e) => this.over === f.p && this.tell(e));
      g.addEventListener('pointerleave', () => this.point(null));
      g.addEventListener('click', () => this.onPick(f.p));
      this.block.set(f.p, g);
      return g;
    });
    const signs = (k < 17 ? [] : this.city).map((d) => {
      const [x, y] = at(d.x + d.W, d.y + d.D);
      const w = this.wide(NAMES[d.id]) + 38 + String(d.total).length * 9;
      return s(
        'g',
        {
          class: 'sign',
          style: `--c:${TONE[d.id]}`,
          transform: `translate(${Math.max(6, x - w / 2)},${y + 0.28 * k + 7})`,
        },
        s('rect', { width: w, height: 24, rx: 12 }),
        s('circle', { cx: 14, cy: 12, r: 4 }),
        s('text', { x: 25, y: 16.5 }, NAMES[d.id]),
        s('text', { class: 'n', x: w - 11, y: 16.5, 'text-anchor': 'end' }, d.total),
      );
    });
    this.sky = new Map();
    const help = !sky
      ? []
      : svcs.map((v, i) => {
          const x =
            box.x + box.w / 2 + (i - (svcs.length - 1) / 2) * Math.min(86, box.w / svcs.length);
          this.sky.set(v.id, { x, y: box.y + 12, v });
          return s(
            'g',
            { class: 'svc', transform: `translate(${x},${box.y + 12})` },
            s('title', {}, `${v.name}: ${v.what}`),
            s('circle', { r: 17 }),
            v.icon
              ? s('path', {
                  d: v.icon[1],
                  transform: 'translate(-9.5,-9.5) scale(.79)',
                  style: pale(v.icon[0]) ? '' : `fill:#${v.icon[0]}`,
                })
              : s('text', { class: 'two', dy: 4.5 }, v.name.slice(0, 2)),
            s('text', { class: 'name', y: 32 }, v.name),
          );
        });
    this.beams = s('g', { class: 'beams' });
    this.tags = s('g', { class: 'tags' });
    this.svg.replaceChildren(...ground, ...help, ...blocks, ...signs, this.beams, this.tags);
    this.show();
  }

  // ---- what's lit
  /** one request: what it changed, and what needs a look */
  play(t) {
    this.marks = new Map(t.touched.map((x) => [x.p, 'changed']));
    for (const c of t.cards)
      if (c.level === 'look' || t.unsaid.includes(c.id)) this.marks.set(c.p, 'hot');
    this.ensure(this.near([...this.marks.keys()]));
    this.show();
  }
  /** these, and those who rely on them */
  near(paths) {
    const at = new Set(paths.map((p) => this.by.get(p)?.i).filter((i) => i != null));
    const users = this.v.files.filter((f) => f.imp.some((i) => at.has(i))).map((f) => f.p);
    return [...new Set([...paths, ...users.slice(0, 16)])];
  }
  only(paths) {
    this.lit = paths.length ? new Set(paths) : null;
    if (this.lit && this.lit.size < 40) this.ensure([...this.lit]);
    this.show();
  }
  links(pairs) {
    this.pairs = pairs;
    this.show();
  }
  pins(list) {
    this.names = list;
    this.show();
  }
  clear(draw = true) {
    this.lit = null;
    this.over = null;
    this.marks = new Map();
    this.pairs = [];
    this.names = [];
    if (draw) this.show();
  }
  show() {
    if (!this.block) return;
    const { over, marks } = this;
    let { lit, pairs } = this;
    let help = [];
    if (over && !lit) {
      // pointing at a block shows what it uses, and who uses it
      const f = this.by.get(over);
      const uses = f.imp.map((i) => this.v.files[i].p);
      const users = this.v.files.filter((x) => x.imp.includes(f.i)).map((x) => x.p);
      pairs = [...users.map((u) => [over, u]), ...uses.map((u) => [u, over, 'out'])].slice(0, 40);
      help = [...this.sky.values()].filter((x) => x.v.used?.includes(f.i));
      lit = new Set([over, ...users, ...uses]);
    }
    const ends = new Set(pairs.flatMap((x) => [x[0], x[1]]));
    for (const [p, g] of this.block) {
      const m = marks.get(p);
      g.setAttribute(
        'class',
        `bld${m ? ` ${m}` : ''}${p === over ? ' over' : ''}${
          lit ? (lit.has(p) ? ' lit' : ' dim') : marks.size && !m && !ends.has(p) ? ' calm' : ''
        }`,
      );
    }
    this.svg.classList.toggle('busy', !!lit);
    // (nothing that stepped back stands in the way of what it's about: blocks in front of it turn to glass)
    const seen = this.lots.filter((l) => (lit ? lit.has(l.f.p) : marks.has(l.f.p)));
    for (const l of this.lots) {
      if (lit ? lit.has(l.f.p) : marks.has(l.f.p) || !marks.size) continue;
      const hides = seen.some((m) => {
        const [dx, dy] = [l.x - m.x, l.y - m.y];
        return (
          l.d === m.d &&
          dx > -0.1 &&
          dy > -0.1 &&
          Math.abs(dx - dy) < 1.5 &&
          this.high(l.f) > (dx + dy) * 0.5
        );
      });
      if (hides) this.block.get(l.f.p).classList.add('glass');
    }
    const arc = (a, b, cls) => {
      if (!a || !b) return null;
      const y = Math.min(a[1], b[1]) - 26 - Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.22;
      return s('path', {
        class: `beam ${cls}`,
        d: `M${pts([a])} Q${pts([[(a[0] + b[0]) / 2, y]])} ${pts([b])}`,
      });
    };
    this.beams.replaceChildren(
      ...pairs
        .map(([a, b, kind]) =>
          arc(this.roof.get(a), this.roof.get(b), kind === true ? 'hot' : kind || 'in'),
        )
        .concat(help.map((x) => arc(this.roof.get(over), [x.x, x.y + 17], 'svc')))
        .filter(Boolean),
    );
    // names: what the panel is about first, then who's connected, else each district's best known
    const names = over && !this.lit ? [] : this.names;
    const pinned = new Set(names.map((n) => n.p));
    const rest = lit
      ? lit.size <= 14
        ? [...lit]
        : []
      : marks.size
        ? ends.size <= 14
          ? [...ends]
          : []
        : this.lots.filter((l) => l.top).map((l) => l.f.p);
    this.name([
      ...names,
      ...rest
        .filter((p) => !pinned.has(p))
        .map((p) => ({
          p,
          // (a test has the name of what it tests: then the whole of its own)
          text:
            this.by.get(p)?.layer === 'support' ? p.split('/').pop() : this.by.get(p)?.name || p,
        })),
    ]);
  }
  /** name tags, none over another */
  name(list) {
    const put = [];
    for (const n of list) {
      const at = this.roof.get(n.p);
      if (!at) continue;
      const big = !!(n.hot || n.on);
      const t = String(n.text).replace(/`/g, '');
      const w = this.wide(t, big),
        h = big ? 28 : 19;
      const x = Math.max(w / 2 + 4, Math.min(this.box.x + this.box.w - w / 2 + 30, at[0]));
      let y = at[1] - (big ? 20 : 12);
      for (
        let i = 0;
        i < 30 &&
        put.some(
          (o) => Math.abs(o.x - x) < (o.w + w) / 2 + 4 && y - h < o.y + 3 && y > o.y - o.h - 3,
        );
        i++
      )
        y -= 7;
      put.push({ ...n, at, t, w, h, x, y, big });
    }
    this.tags.replaceChildren(
      ...put.reverse().map((n) => {
        const g = s(
          'g',
          { class: `tag${n.big ? ' big' : ''}${n.hot ? ' hot' : ''}`, 'data-p': n.p },
          s('line', { x1: n.at[0], y1: n.at[1] - 3, x2: n.x, y2: n.y }),
          s('rect', { x: n.x - n.w / 2, y: n.y - n.h, width: n.w, height: n.h, rx: n.h / 2 }),
          s('text', { x: n.x, y: n.y - (n.big ? 9 : 5.5) }, n.t),
        );
        if (n.big) g.addEventListener('click', () => this.onPick(n.p));
        return g;
      }),
    );
  }

  // ---- pointing
  point(p, e) {
    if (this.over === p) return;
    this.over = p;
    this.show();
    this.tell(e);
  }
  tell(e) {
    const f = this.over && this.by.get(this.over);
    if (!f) return this.onHover(null);
    const at = this.roof.get(f.p);
    this.onHover({ ...f, x: e?.clientX ?? at[0], y: e?.clientY ?? at[1] });
  }
  key(e) {
    const order = this.city.flatMap((d) => d.lots.map((l) => l.f.p));
    const i = order.indexOf(this.over);
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (by) this.point(order[i < 0 ? 0 : (i + by + order.length) % order.length]);
    else if ((e.key === 'Enter' || e.key === ' ') && i >= 0) this.onPick(order[i]);
    else return;
    this.said.textContent = this.over || '';
    e.preventDefault();
    e.stopPropagation();
  }

  /** a small picture of it, for the list of your projects */
  picture() {
    const W = 720,
      H = 450;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const x = c.getContext('2d');
    if (!x) return Promise.resolve(null);
    const shapes = [...this.svg.querySelectorAll('.lip, .top, .up polygon')];
    const all = shapes.map((g) =>
      g
        .getAttribute('points')
        .split(' ')
        .map((q) => q.split(',').map(Number)),
    );
    const xs = all.flat().map((q) => q[0]),
      ys = all.flat().map((q) => q[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const k = Math.min((W - 90) / (x1 - x0), (H - 80) / (y1 - y0));
    x.fillStyle = getComputedStyle(document.body).backgroundColor;
    x.fillRect(0, 0, W, H);
    x.translate(W / 2, H / 2);
    x.scale(k, k);
    x.translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    shapes.forEach((g, i) => {
      x.beginPath();
      for (const q of all[i]) x.lineTo(q[0], q[1]);
      x.closePath();
      x.fillStyle = getComputedStyle(g).fill;
      x.fill();
    });
    return new Promise((r) => c.toBlob(r, 'image/webp', 0.9));
  }
  end() {
    this.eye.disconnect();
    this.svg.remove();
    this.said.remove();
  }
}
/** a logo so dark or so light that it needs the ink instead */
function pale(hex) {
  const n = parseInt(hex, 16);
  const l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l < 0.16 || l > 0.9;
}
