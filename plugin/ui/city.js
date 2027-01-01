// The project as an architect would model it: one plate, one material. The plate is divided into the parts of the
// project, then by folder. A block is a file: it covers more ground for more code, and stands taller the more files rely
// on it. Colour is kept for meaning: orange is "look here", and nothing else has any. When something changed, the rest
// lies down to its footprint, so what matters and what it reaches are the only things standing.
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
  S30 = 0.5;
const iso = (x, y, z = 0) => [(x - y) * C30, (x + y) * S30 - z];
const isCode = (f) => f.lang && !/\.(json|ya?ml|toml|lock|txt|md|mdx)$/.test(f.p);
const folder = (f) => f.p.split('/').slice(0, -1).join('/');
const sum = (l, of) => l.reduce((n, x) => n + of(x), 0);

/** which files stand in each part: the ones that matter most, and always the ones asked for */
export function choose(files, must) {
  const worth = (f) =>
    (must.has(f.p) ? 1000 : 0) + (f.entry ? 60 : 0) + f.used * 6 + Math.sqrt(f.lines);
  return ORDER.map((id) => {
    const all = files.filter((f) => f.layer === id && (isCode(f) || must.has(f.p)));
    const cap = Math.max(
      id === 'support' ? 16 : 44,
      Math.min(70, all.filter((f) => must.has(f.p)).length),
    );
    const shown = all.sort((a, b) => worth(b) - worth(a)).slice(0, cap);
    return { id, files: shown, total: files.filter((f) => f.layer === id).length };
  }).filter((d) => d.files.length);
}
/** the ground a file covers */
const ground = (f) => Math.max(3.2, Math.min(40, f.lines ** 0.62));

/** divides a rectangle between things by their size, keeping each as square as it can (Bruls, Huizing, van Wijk) */
function share(list, size, box, out = []) {
  let { x, y, w, d } = box;
  const todo = [...list].sort((a, b) => size(b) - size(a));
  let left = sum(todo, size);
  while (todo.length) {
    const scale = (w * d) / left;
    const side = Math.min(w, d);
    const worst = (row) => {
      const all = sum(row, size) * scale;
      return Math.max(
        ...row.map((r) => {
          const a = size(r) * scale;
          return Math.max((side * side * a) / (all * all), (all * all) / (side * side * a));
        }),
      );
    };
    const row = [todo.shift()];
    while (todo.length && worst([...row, todo[0]]) <= worst(row)) row.push(todo.shift());
    const all = sum(row, size) * scale;
    const thick = all / side;
    let at = 0;
    for (const r of row) {
      const long = (size(r) * scale) / thick;
      out.push(
        w >= d
          ? { it: r, x, y: y + at, w: thick, d: long }
          : { it: r, x: x + at, y, w: long, d: thick },
      );
      at += long;
    }
    if (w >= d) ((x += thick), (w -= thick));
    else ((y += thick), (d -= thick));
    left -= sum(row, size);
  }
  return out;
}
/** the parts keep their order, from what people see to where things are kept: halved, and halved again */
function parcel(list, size, box) {
  if (list.length === 1) return [{ it: list[0], ...box }];
  const all = sum(list, size);
  let cut = 1;
  for (let i = 1; i < list.length; i++)
    if (
      Math.abs(sum(list.slice(0, i), size) - all / 2) <
      Math.abs(sum(list.slice(0, cut), size) - all / 2)
    )
      cut = i;
  const [a, b] = [list.slice(0, cut), list.slice(cut)];
  const k = sum(a, size) / all;
  const { x, y, w, d } = box;
  return w >= d
    ? [
        ...parcel(a, size, { x, y, w: w * k, d }),
        ...parcel(b, size, { x: x + w * k, y, w: w * (1 - k), d }),
      ]
    : [
        ...parcel(a, size, { x, y, w, d: d * k }),
        ...parcel(b, size, { x, y: y + d * k, w, d: d * (1 - k) }),
      ];
}
/** where each part and block goes, on a plate 100 wide */
export function plan(bands) {
  const SIDE = 100;
  // (the smallest part still has room for its name)
  const all = sum(bands, (b) => sum(b.files, ground));
  const size = (b) => Math.max(sum(b.files, ground), all * 0.09);
  const street = 5.2;
  return parcel(bands, size, { x: 0, y: 0, w: SIDE, d: SIDE }).map(({ it, x, y, w, d }) => {
    const plot = { x: x + street / 2, y: y + street / 2, w: w - street, d: d - street };
    const by = new Map();
    for (const f of it.files) by.set(folder(f), [...(by.get(folder(f)) || []), f]);
    const inner = { x: plot.x + 1, y: plot.y + 1, w: plot.w - 2, d: plot.d - 2 };
    // (a part with little in it isn't filled to the edges with one giant block)
    const full = Math.min(
      1,
      Math.sqrt((sum(it.files, ground) * 1.5) / ((all / (SIDE * SIDE)) * inner.w * inner.d)),
    );
    const box = { x: inner.x, y: inner.y, w: inner.w * full, d: inner.d * full };
    const lots = share([...by.values()], (l) => sum(l, ground), box).flatMap((g) => {
      const e = by.size > 1 ? 0.45 : 0;
      return share(g.it, ground, { x: g.x + e, y: g.y + e, w: g.w - 2 * e, d: g.d - 2 * e }).map(
        (b) => {
          const gap = Math.min(0.42, b.w * 0.12, b.d * 0.12);
          return { f: b.it, x: b.x + gap, y: b.y + gap, w: b.w - 2 * gap, d: b.d - 2 * gap };
        },
      );
    });
    return { id: it.id, total: it.total, ...plot, lots };
  });
}
/** back to front, for blocks of any size: one is behind another when it ends before the other begins */
function depth(lots) {
  const e = 0.01;
  const behind = (a, b) =>
    (a.x + a.w <= b.x + e && !(b.y + b.d <= a.y + e)) ||
    (a.y + a.d <= b.y + e && !(b.x + b.w <= a.x + e));
  const wait = new Map(lots.map((b) => [b, lots.filter((a) => a !== b && behind(a, b))]));
  const out = [];
  const done = new Set();
  const put = (b) => {
    if (done.has(b)) return;
    done.add(b);
    wait.get(b).forEach(put);
    out.push(b);
  };
  lots.forEach(put);
  return out;
}
const ruler = () => {
  const c = document.createElement('canvas').getContext('2d');
  return (t, big) => {
    if (c) c.font = big ? '600 14px system-ui' : '500 12px system-ui';
    return (c ? c.measureText(t).width : t.length * 7) + (big ? 22 : 12);
  };
};
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const LOW = 0.7;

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
    this.hub = Math.max(4, ...this.v.files.map((f) => f.used));
    this.city = plan(choose(this.v.files, this.must));
    this.lots = depth(this.city.flatMap((d) => d.lots));
    this.lot = new Map(this.lots.map((l) => [l.f.p, l]));
    this.up = new Map(this.lots.map((l) => [l.f.p, this.high(l.f)]));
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
  /** the more files rely on it, the taller it stands */
  high(f) {
    return 1.4 + 19 * Math.min(1, f.used / this.hub) ** 0.85;
  }
  /** how high each one stands now: what the picture is about stays up, and the rest lies down */
  wanted() {
    const about =
      this.lit || (this.marks.size ? new Set([...this.marks.keys(), ...this.ends()]) : null);
    return new Map(
      this.lots.map(({ f }) => [
        f.p,
        !about ? this.high(f) : about.has(f.p) ? Math.max(8, this.high(f)) : LOW,
      ]),
    );
  }
  ends() {
    return this.pairs.flatMap((x) => [x[0], x[1]]);
  }

  // ---- drawing
  draw() {
    const W = this.el.clientWidth || 720,
      H = this.el.clientHeight || 450;
    const small = W < 820 || H < 520;
    const box = {
      x: small ? 14 : 36,
      y: small ? 30 : 84,
      w: W - this.pad.x - (small ? 28 : 72),
      h: H - this.pad.y - (small ? 60 : 176),
    };
    // (room above the plate for what stands at its far corner)
    const head = 15;
    // (a project of a few files is a small model, not a few giant slabs)
    const size = 2.2 + 0.18 * Math.sqrt(sum(this.lots, (l) => ground(l.f)));
    const k = Math.min(box.w / (200 * C30), box.h / (100 + head), small ? 9 : size);
    const left = box.x + box.w / 2,
      up = box.y + (box.h - (100 + head) * k) / 2 + head * k;
    this.k = k;
    this.at = (x, y, z = 0) => {
      const [a, b] = iso(x, y, z);
      return [a * k + left, b * k + up];
    };
    const at = this.at;
    this.box = box;
    this.svg.setAttribute('width', W);
    this.svg.setAttribute('height', H);
    this.svg.setAttribute(
      'aria-label',
      `The project as a city: ${this.lots.length} files in ${this.city.length} parts. Arrow keys walk between them, Enter opens one.`,
    );
    const flat = (r, z = 0) =>
      pts([
        at(r.x, r.y, z),
        at(r.x + r.w, r.y, z),
        at(r.x + r.w, r.y + r.d, z),
        at(r.x, r.y + r.d, z),
      ]);
    const base = { x: 0, y: 0, w: 100, d: 100 };
    const plate = s(
      'g',
      { class: 'plate' },
      s('polygon', {
        class: 'lip',
        points: pts([at(0, 100), at(100, 100), at(100, 100, -1.5), at(0, 100, -1.5)]),
      }),
      s('polygon', {
        class: 'lip r',
        points: pts([at(100, 0), at(100, 100), at(100, 100, -1.5), at(100, 0, -1.5)]),
      }),
      s('polygon', { class: 'top', points: flat(base) }),
    );
    const plots = this.city.map((d) =>
      s('polygon', { class: 'plot', 'data-part': d.id, points: flat(d) }),
    );
    this.block = new Map();
    const blocks = this.lots.map((l) => {
      const { f } = l;
      const g = s(
        'g',
        { class: 'bld', 'data-p': f.p },
        s('polygon', { class: 'l' }),
        s('polygon', { class: 'r' }),
        s('polygon', { class: 't' }),
      );
      g.addEventListener('pointerenter', (e) => e.pointerType !== 'touch' && this.point(f.p, e));
      g.addEventListener('pointermove', (e) => this.over === f.p && this.tell(e));
      g.addEventListener('pointerleave', () => this.point(null));
      g.addEventListener('click', () => this.onPick(f.p));
      this.block.set(f.p, g);
      return g;
    });
    // each part's name is written along its front edge, on the ground, the way a plan is lettered
    const px = Math.max(10.5, Math.min(14, k * 2.5));
    const signs = this.city.map((d) => {
      const [x, y] = at(d.x + 0.3, d.y + d.d + 2.9);
      return s(
        'text',
        {
          class: 'sign',
          'data-part': d.id,
          'font-size': px,
          transform: `matrix(${C30},${S30},${-C30},${S30},${x.toFixed(1)},${y.toFixed(1)})`,
        },
        NAMES[d.id],
      );
    });
    this.signs = s('g', { class: 'signs' }, ...signs);
    this.laid = null;
    this.beams = s('g', { class: 'beams' });
    this.tags = s('g', { class: 'tags' });
    this.svg.replaceChildren(plate, ...plots, ...blocks, this.signs, this.beams, this.tags);
    this.show();
  }
  /** puts every block at its height of this moment */
  stand() {
    const { at } = this;
    this.roof = new Map();
    for (const l of this.lots) {
      const z = this.up.get(l.f.p);
      const { x, y, w, d } = l;
      const [tl, tr, br, bl] = [at(x, y, z), at(x + w, y, z), at(x + w, y + d, z), at(x, y + d, z)];
      const [B, C, D] = [at(x + w, y), at(x + w, y + d), at(x, y + d)];
      const [a, b, c] = this.block.get(l.f.p).children;
      a.setAttribute('points', pts([D, C, br, bl]));
      b.setAttribute('points', pts([C, B, tr, br]));
      c.setAttribute('points', pts([tl, tr, br, bl]));
      this.roof.set(l.f.p, [(tl[0] + br[0]) / 2, (tl[1] + br[1]) / 2]);
    }
  }
  /** blocks rise and lie down once, quickly, and then it's still */
  settle() {
    const want = this.wanted();
    const from = new Map(this.up);
    cancelAnimationFrame(this.frame);
    const moves = [...want].some(([p, z]) => Math.abs(z - (from.get(p) ?? z)) > 0.05);
    const end = () => {
      this.up = want;
      this.stand();
      this.overlay();
    };
    if (!moves || still() || !this.shown || document.hidden) {
      this.shown = true;
      return end();
    }
    const t0 = performance.now();
    const go = (now) => {
      const t = Math.min(1, Math.max(0, (now - t0) / 420));
      if (t === 1) return end();
      const e = 1 - (1 - t) ** 3;
      for (const [p, z] of want) this.up.set(p, from.get(p) + (z - from.get(p)) * e);
      this.stand();
      this.overlay();
      this.frame = requestAnimationFrame(go);
    };
    this.frame = requestAnimationFrame(go);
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
    if (over && !lit) {
      // pointing at a block shows what it uses, and who uses it
      const f = this.by.get(over);
      const uses = f.imp.map((i) => this.v.files[i].p);
      const users = this.v.files.filter((x) => x.imp.includes(f.i)).map((x) => x.p);
      pairs = [...users.map((u) => [over, u]), ...uses.map((u) => [u, over])].slice(0, 40);
      lit = new Set([over, ...users, ...uses]);
    }
    const ends = new Set(pairs.flatMap((x) => [x[0], x[1]]));
    for (const [p, g] of this.block) {
      const m = marks.get(p);
      g.setAttribute(
        'class',
        `bld${m ? ` ${m}` : ''}${p === over ? ' over' : ''}${
          lit
            ? lit.has(p)
              ? ' lit'
              : ' dim'
            : marks.size
              ? ends.has(p)
                ? ' lit'
                : m
                  ? ''
                  : ' calm'
              : ''
        }`,
      );
    }
    // (written over the blocks while they all stand; once most lie down, on the ground, under what's still up)
    const up = this.wanted();
    const flat =
      this.lit || marks.size ? this.lots.filter((l) => up.get(l.f.p) === LOW) : this.lots;
    const key = flat.map((l) => l.f.p).join();
    if (key !== this.laid) {
      this.laid = key;
      const down = new Set(flat);
      const of = (list) => list.map((l) => this.block.get(l.f.p));
      this.beams.before(...of(flat), this.signs, ...of(this.lots.filter((l) => !down.has(l))));
    }
    this.now = { lit, pairs, ends };
    this.settle();
  }
  /** what's drawn over the blocks: the lines between them, and their names */
  overlay() {
    const { over, marks } = this;
    const { lit, pairs, ends } = this.now;
    // lines run above the plate along its two directions, so several to one place share a way, as wires do
    const top = Math.max(0, ...[...ends].map((p) => this.up.get(p) || 0)) + 3;
    const mid = (p) => {
      const l = this.lot.get(p);
      return l && [l.x + l.w / 2, l.y + l.d / 2];
    };
    const wire = ([a, b, kind]) => {
      const A = mid(a),
        B = mid(b);
      if (!A || !B || a === b) return null;
      const way = [
        this.roof.get(a),
        this.at(A[0], A[1], top),
        this.at(B[0], A[1], top),
        this.at(B[0], B[1], top),
        this.roof.get(b),
      ];
      return s(
        'g',
        { class: `wire${kind === true ? ' hot' : ''}` },
        s('path', { d: round(way, 7) }),
        s('circle', { cx: way[4][0], cy: way[4][1], r: 2.8 }),
      );
    };
    this.beams.replaceChildren(...pairs.map(wire).filter(Boolean));
    // names: what the panel is about first, then who's connected, else the files most others rely on
    const names = over && !this.lit ? [] : this.names;
    const pinned = new Set(names.map((n) => n.p));
    const rest = lit
      ? lit.size <= 14
        ? [...lit]
        : [over].filter(Boolean)
      : marks.size
        ? ends.size <= 14
          ? [...ends]
          : []
        : [...this.lots]
            .sort((a, b) => b.f.used - a.f.used)
            .slice(0, 7)
            .map((l) => l.f.p);
    this.name([
      ...names,
      ...rest.filter((p) => !pinned.has(p)).map((p) => ({ p, text: p.split('/').pop() })),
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
        h = big ? 28 : 20;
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
          s('rect', { x: n.x - n.w / 2, y: n.y - n.h, width: n.w, height: n.h, rx: 5 }),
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
    const shapes = [...this.svg.querySelectorAll('.lip, .top, .plot, .bld polygon')];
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
    cancelAnimationFrame(this.frame);
    this.eye.disconnect();
    this.svg.remove();
    this.said.remove();
  }
}
/** a way through these points, its corners eased */
function round(list, r) {
  const d = [`M${pts([list[0]])}`];
  for (let i = 1; i < list.length - 1; i++) {
    const [a, b, c] = [list[i - 1], list[i], list[i + 1]];
    const la = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1,
      lc = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
    const k = Math.min(r, la / 2, lc / 2);
    const on = (q, l) => [b[0] + ((q[0] - b[0]) / l) * k, b[1] + ((q[1] - b[1]) / l) * k];
    d.push(`L${pts([on(a, la)])} Q${pts([b])} ${pts([on(c, lc)])}`);
  }
  return `${d.join(' ')} L${pts([list.at(-1)])}`;
}
