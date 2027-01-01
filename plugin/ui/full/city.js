// The project as a city. A building is a file: taller for more code, in the colour of what it does, its windows laid
// out like lines of code. Daylight in light mode; at night the windows are lit. What changed is lit up, and lines
// run from it to the files that rely on it.
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { NAMES } from '../city.js';
import { SHAPES, car, crane, lamp, shapeOf, slab as plate, tree } from './shapes.js';

export const TONE = {
  ui: '#ff7446',
  server: '#368af2',
  logic: '#7d5fff',
  data: '#17ad82',
  support: '#9a8f82',
};
const ORDER = ['ui', 'server', 'logic', 'data', 'support'];
const HOT = '#ff4d2e',
  WARM = '#ffb02e';
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, k) => a + (b - a) * k;
const ease = (k) => 1 - (1 - k) ** 3;
const inout = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
const bounce = (k) =>
  k < 1 / 2.75
    ? 7.5625 * k * k
    : k < 2 / 2.75
      ? 7.5625 * (k -= 1.5 / 2.75) * k + 0.75
      : k < 2.5 / 2.75
        ? 7.5625 * (k -= 2.25 / 2.75) * k + 0.9375
        : 7.5625 * (k -= 2.625 / 2.75) * k + 0.984375;
const seedOf = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
};
export const tall = (lines, layer) =>
  (0.3 + Math.pow(Math.min(6000, Math.max(1, lines)), 0.47) * 0.15) *
  (layer === 'support' ? 0.55 : 1);
const MOST = 700;

/** boxes into rows no wider than this: where each goes, and how big the whole of it is */
function rows(boxes, gap, wide) {
  let x = 0,
    z = 0,
    deep = 0,
    W = 0;
  const at = [];
  for (const b of boxes) {
    if (x && x + b.w > wide + 0.01) {
      x = 0;
      z += deep + gap;
      deep = 0;
    }
    at.push([x, z]);
    x += b.w + gap;
    deep = Math.max(deep, b.d);
    W = Math.max(W, x - gap);
  }
  return { at, w: W, d: z + deep };
}
const STREET = 1.9;
/**
 * The parts side by side as real blocks are: in rows, all in a row equally deep, all rows equally wide, whichever way
 * wastes the least ground. @param {any[]} D
 */
function lay(D) {
  for (const x of D) {
    const min = Math.max(...x.blocks.map((b) => b.w));
    const area = x.blocks.reduce((n, b) => n + (b.w + 0.62) * (b.d + 0.62), 0);
    const seen = new Set();
    x.ways = [];
    for (let k = 0; k < 40; k++) {
      const r = rows(x.blocks, 0.62, Math.max(min, Math.sqrt(area) * (0.35 + k * 0.08)));
      const key = `${r.w.toFixed(2)}|${r.d.toFixed(2)}`;
      if (!seen.has(key)) x.ways.push({ ...r, w: Math.max(r.w + 1.3, 4.6), d: r.d + 2.2 });
      seen.add(key);
    }
  }
  for (const x of D) x.need = Math.min(...x.ways.map((w) => w.w * w.d));
  // every way to cut a piece of land in two, and again, giving each part ground in proportion to what stands on it
  const cuts = (list) => {
    if (list.length === 1) return [list[0]];
    const out = [];
    for (let m = 1; m < 1 << (list.length - 1); m++) {
      const a = list.filter((_, i) => !((m >> i) & 1)),
        b = list.filter((_, i) => (m >> i) & 1);
      for (const x of cuts(a))
        for (const y of cuts(b)) for (const across of [true, false]) out.push({ x, y, across });
    }
    return out;
  };
  const ask = new Map();
  const need = (n) => ask.get(n) ?? need(n.x) + need(n.y);
  let short = null;
  const place = (n, x, z, w, d, out) => {
    if (n.blocks) {
      const way = n.ways
        .filter((k) => k.w <= w + 1e-6 && k.d <= d + 1e-6)
        .sort((a, b) => b.w - a.w)[0];
      if (!way) {
        short = n;
        return false;
      }
      out.push([n, x, z, w, d, way]);
      return true;
    }
    const k = need(n.x) / (need(n.x) + need(n.y));
    return n.across
      ? place(n.x, x, z, (w - STREET) * k, d, out) &&
          place(n.y, x + (w - STREET) * k + STREET, z, (w - STREET) * (1 - k), d, out)
      : place(n.x, x, z, w, (d - STREET) * k, out) &&
          place(n.y, x, z + (d - STREET) * k + STREET, w, (d - STREET) * (1 - k), out);
  };
  let best = null;
  const trees = cuts(D);
  for (const shape of [1.2, 0.95])
    for (const tree of trees) {
      for (const x of D) ask.set(x, x.need);
      // whoever hasn't enough room gets a little more, until everyone fits
      for (let go = 0; go < 70; go++) {
        const area = D.reduce((n, x) => n + ask.get(x), 0) * 1.1;
        if (best && area >= best.area * 0.985) break;
        const w = Math.sqrt(area * shape),
          d = area / w,
          out = [];
        if (place(tree, -w / 2, -d / 2, w, d, out)) {
          best = { area, w, d, out };
          break;
        }
        ask.set(short, ask.get(short) * 1.09);
      }
    }
  if (!best) {
    // (nothing fits neatly: one row after another, always possible)
    let z = 0;
    const out = [];
    for (const n of D) {
      const way = n.ways[Math.floor(n.ways.length / 2)];
      out.push([n, 0, z, way.w, way.d, way]);
      z += way.d + STREET;
    }
    const w = Math.max(...out.map((o) => o[3]));
    best = {
      w,
      d: z - STREET,
      out: out.map(([n, , y, , d, way]) => [n, -w / 2, y - (z - STREET) / 2, w, d, way]),
    };
  }
  for (const [n, x, z, w, d, way] of best.out) {
    Object.assign(n, { x, z, w, d });
    // (in the middle of its ground, with the name in front)
    const [ox, oz] = [(w - way.w) / 2, Math.max(0, (d - way.d) / 2)];
    n.blocks.forEach((b, i) => {
      b.x = x + ox + 0.65 + way.at[i][0];
      b.z = z + oz + 0.65 + way.at[i][1];
    });
  }
  return { w: best.w, d: best.d };
}
const folderOf = (p) => {
  const s = p.split('/').slice(0, -1);
  return s
    .slice(0, /^(src|app|lib|packages|apps|crates|internal|pkg|cmd)$/.test(s[0] || '') ? 3 : 2)
    .join('/');
};

/** where every file stands */
export function plan(files, keep = new Set()) {
  const worth = (f) =>
    (keep.has(f.p) ? 1e9 : 0) +
    (f.vendored ? 0 : 1e4) * (f.layer === 'support' ? 0.3 : 1) +
    f.lines +
    f.used * 20;
  // (notes, settings and pictures aren't buildings, unless one of them changed)
  files = files.filter((f) => f.lang || keep.has(f.p));
  const shown =
    files.length > MOST ? [...files].sort((a, b) => worth(b) - worth(a)).slice(0, MOST) : files;
  const districts = [];
  for (const layer of ORDER) {
    const mine = shown.filter((f) => (ORDER.includes(f.layer) ? f.layer : 'logic') === layer);
    if (!mine.length) continue;
    const by = new Map();
    for (const f of mine) {
      const k = folderOf(f.p);
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(f);
    }
    // (a folder with a great many files is several blocks, as a big quarter is)
    const split = [...by].flatMap(([name, list]) => {
      list.sort((a, b) => b.lines - a.lines);
      if (list.length <= 40) return [[name, list]];
      const n = Math.ceil(list.length / 30);
      return Array.from({ length: n }, (_, i) => [
        name,
        list.slice(Math.floor((i * list.length) / n), Math.floor(((i + 1) * list.length) / n)),
      ]);
    });
    const blocks = split
      .map(([name, list]) => {
        const cols = Math.max(1, Math.ceil(Math.sqrt(list.length * 1.15)));
        const rows = Math.ceil(list.length / cols);
        return { name, list, cols, rows, w: cols + 0.36, d: rows + 0.36 };
      })
      .sort((a, b) => b.w * b.d - a.w * a.d);
    districts.push({ layer, blocks, peak: Math.max(...mine.map((f) => tall(f.lines, layer))) });
  }
  const all = lay(districts);
  const at = new Map();
  for (const D of districts)
    for (const B of D.blocks)
      B.list.forEach((f, i) =>
        at.set(f.p, {
          x: B.x + 0.68 + (i % B.cols),
          z: B.z + 0.68 + Math.floor(i / B.cols),
          layer: D.layer,
          f,
        }),
      );
  return { districts, at, w: all.w, d: all.d, left: files.length - shown.length };
}

const KERB = 0.15,
  GROUND = KERB + 0.05;
const LIFT =
  '#include <begin_vertex>\nif (transformed.y > .5) transformed.y += aH - 1.; else transformed.y = min(transformed.y, aH * .5); transformed.y += aY;\n';
const slab = (w, d, h, r, b) => plate(w, d, h, r, b, 6);
/** round a block, a set distance out: where you are after s, and which way you face */
function loop(x, z, w, d, r) {
  const a = w - 2 * r,
    b = d - 2 * r,
    q = (Math.PI * r) / 2;
  const long = 2 * a + 2 * b + 4 * q;
  const legs = [
    [a, x + r, z, 1, 0, 0],
    [q, x + w - r, z + r, -Math.PI / 2],
    [b, x + w, z + r, 0, 1, -Math.PI / 2],
    [q, x + w - r, z + d - r, 0],
    [a, x + w - r, z + d, -1, 0, Math.PI],
    [q, x + r, z + d - r, Math.PI / 2],
    [b, x, z + d - r, 0, -1, Math.PI / 2],
    [q, x + r, z + r, Math.PI],
  ];
  return {
    long,
    at(s, out = 0) {
      s = ((s % long) + long) % long;
      for (const l of legs) {
        if (s > l[0]) {
          s -= l[0];
          continue;
        }
        if (l.length === 6)
          return { x: l[1] + l[3] * s + l[4] * out, z: l[2] + l[4] * s - l[3] * out, a: l[5] };
        const t = l[3] + s / r;
        return {
          x: l[1] + Math.cos(t) * (r + out),
          z: l[2] + Math.sin(t) * (r + out),
          a: -t - Math.PI / 2,
        };
      }
      return { x, z, a: 0 };
    },
  };
}
let shadeTex = null;
const shadeOf = () => {
  if (shadeTex) return shadeTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 10, 32, 32, 32);
  g.addColorStop(0, 'rgba(50,30,45,.9)');
  g.addColorStop(0.5, 'rgba(50,30,45,.42)');
  g.addColorStop(1, 'rgba(50,30,45,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return (shadeTex = new T.CanvasTexture(c));
};
/** gives small things their colours, and says which bits light up */
const TINT = [
  [1, 1, 1],
  [1, 1, 1],
  [0.96, 0.95, 0.92],
  [0.3, 0.29, 0.33],
  [0.62, 0.62, 0.62],
  [1, 0.92, 0.75],
  [1, 1, 1],
];
const paint = (g) => {
  const K = g.attributes.aPart,
    n = K.count;
  const c = new Float32Array(n * 3),
    l = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    c.set(TINT[K.getX(i)], i * 3);
    l[i] = K.getX(i) === 5 ? 1 : 0;
  }
  g.setAttribute('color', new T.BufferAttribute(c, 3));
  g.setAttribute('aGlow', new T.BufferAttribute(l, 1));
  return g;
};

export class City {
  constructor(el, { onHover, onPick, onMove } = {}) {
    this.el = el;
    Object.assign(this, { onHover, onPick, onMove });
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.R = new T.WebGLRenderer({
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.R.setPixelRatio(Math.min(2, devicePixelRatio));
    this.R.shadowMap.enabled = true;
    this.R.shadowMap.type = T.PCFSoftShadowMap;
    this.R.shadowMap.autoUpdate = false;
    el.append(this.R.domElement);
    this.S = new T.Scene();
    this.cam = new T.PerspectiveCamera(30, 1, 0.5, 600);
    this.C = new OrbitControls(this.cam, this.R.domElement);
    Object.assign(this.C, {
      enableDamping: true,
      dampingFactor: 0.09,
      maxPolarAngle: 1.32,
      minPolarAngle: 0.25,
      screenSpacePanning: false,
      zoomToCursor: true,
    });
    this.C.addEventListener('start', () => (this.fly = null));
    this.C.addEventListener('change', () => this.draw());
    const pm = new T.PMREMGenerator(this.R);
    this.S.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.sun = new T.DirectionalLight('#fff1de', 2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(3072, 3072);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    this.hemi = new T.HemisphereLight('#ffffff', '#e2d2bb', 0.5);
    this.S.add(this.sun, this.sun.target, this.hemi);
    this.floor = new T.Mesh(
      new T.PlaneGeometry(900, 900).rotateX(-Math.PI / 2),
      new T.ShadowMaterial({ color: '#4a3418', opacity: 0.2 }),
    );
    this.floor.receiveShadow = true;
    this.S.add(this.floor);
    this.uni = { uNight: { value: 0 }, uDim: { value: 0 }, uTime: { value: 0 } };
    this.world = new T.Group();
    this.S.add(this.world);
    this.fx = new T.Group();
    this.S.add(this.fx);
    this.sites = new T.Group();
    this.S.add(this.sites);
    this.R.toneMapping = T.LinearToneMapping;
    const target = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 4 });
    this.E = new EffectComposer(this.R, target);
    this.E.addPass(new RenderPass(this.S, this.cam));
    this.bloom = new UnrealBloomPass(new T.Vector2(256, 256), 0.42, 0.5, 0.78);
    this.E.addPass(this.bloom);
    this.E.addPass(new OutputPass());
    this.jobs = new Set();
    this.need = true;
    this.marks = new Map();
    this.dark = matchMedia('(prefers-color-scheme: dark)');
    this.light(this.dark.matches);
    this.dark.addEventListener('change', (e) => this.light(e.matches));
    this.ray = new T.Raycaster();
    this.mouse = new T.Vector2(9, 9);
    let down = null;
    const c = this.R.domElement;
    c.addEventListener('pointermove', (e) => this.point(e));
    c.addEventListener('pointerleave', () => this.hover(null));
    c.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]));
    c.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      this.point(e, true);
      this.onPick?.(this.over ? this.over.f.p : null);
    });
    new ResizeObserver(() => this.size()).observe(el);
    this.size();
    const loop = (t) => {
      this.raf = requestAnimationFrame(loop);
      this.frame(t);
    };
    this.raf = requestAnimationFrame(loop);
  }
  light(night) {
    this.night = night;
    // the sky, from the top of the window down
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 512;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 512);
    for (const [k, v] of night
      ? [
          [0, '#12111d'],
          [0.55, '#1b1830'],
          [1, '#33263f'],
        ]
      : [
          [0, '#fbf8f2'],
          [0.5, '#fdf6ea'],
          [1, '#ffeedd'],
        ])
      g.addColorStop(k, v);
    x.fillStyle = g;
    x.fillRect(0, 0, 4, 512);
    this.S.background?.dispose?.();
    this.S.background = Object.assign(new T.CanvasTexture(c), { colorSpace: T.SRGBColorSpace });
    this.S.environmentIntensity = night ? 0.12 : 0.26;
    this.sun.color.set(night ? '#8fa4ff' : '#ffeacb');
    this.sun.intensity = night ? 1.3 : 2.05;
    this.hemi.color.set(night ? '#4a4f8f' : '#dfeaff');
    this.hemi.groundColor.set(night ? '#241a2c' : '#f0cda6');
    this.hemi.intensity = night ? 1.5 : 0.78;
    this.floor.material.opacity = night ? 0.55 : 0.2;
    this.floor.material.color.set(night ? '#05040a' : '#6b4524');
    this.floor.position.y = -0.5;
    this.bloom.enabled = night;
    this.uni.uNight.value = night ? 1 : 0;
    this.paint?.();
    this.draw();
  }
  size() {
    const { clientWidth: w, clientHeight: h } = this.el;
    if (!w || !h) return;
    this.R.setSize(w, h);
    this.E.setPixelRatio(this.R.getPixelRatio());
    this.E.setSize(w, h);
    this.cam.aspect = w / h;
    this.lens();
    this.draw();
  }
  /** the panel covers part of the window: the middle of the picture is the middle of what's left */
  inset(px) {
    this.side = px;
    this.lens();
    this.draw();
  }
  lens() {
    const { clientWidth: w, clientHeight: h } = this.el;
    const { x = 0, y = 0, top = 0 } = this.side || {};
    if (x || y || top) this.cam.setViewOffset(w, h, x / 2, (y - top) / 2, w, h);
    else this.cam.clearViewOffset();
    this.cam.updateProjectionMatrix();
  }
  draw(shadow) {
    this.need = true;
    if (shadow) this.R.shadowMap.needsUpdate = true;
  }
  /** something that takes time: fn gets 0 → 1 */
  run(ms, fn, { delay = 0, then } = {}) {
    if (this.still) {
      fn(1);
      then?.();
      this.draw(true);
      return;
    }
    const job = { from: performance.now() + delay, ms, fn, then };
    this.jobs.add(job);
    return job;
  }

  build(v, { keep, grow = true } = {}) {
    this.world.clear();
    this.fx.clear();
    this.sites.clear();
    this.jobs.clear();
    this.v = v;
    const P = (this.P = plan(v.files, keep));
    this.span = Math.max(P.w, P.d) + 3;
    this.sun.position.set(-this.span * 0.72, this.span * 0.78 + 10, this.span * 0.34);
    const c = this.sun.shadow.camera;
    const r = this.span * 0.78 + 4;
    Object.assign(c, {
      left: -r,
      right: r,
      top: r,
      bottom: -r,
      near: 1,
      far: this.span * 3.2 + 60,
    });
    c.updateProjectionMatrix();
    const rnd = (n) => {
      const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
      return x - Math.floor(x);
    };
    const add = (m, shade = true) => {
      m.receiveShadow = true;
      m.castShadow = shade;
      this.world.add(m);
      return m;
    };
    // ---- the island everything stands on, its streets the gaps between the parts
    const land = add(
      new T.Mesh(slab(P.w + 3.6, P.d + 3.6, 0.5, 1.7, 0.1), [
        new T.MeshStandardMaterial({ roughness: 0.95 }),
        new T.MeshStandardMaterial({ roughness: 0.8 }),
      ]),
    );
    land.position.y = -0.5;
    const loops = P.districts.map((D) => loop(D.x - 0.95, D.z - 0.95, D.w + 1.9, D.d + 1.9, 1.1));
    const dashes = [];
    for (const L of loops) for (let s = 0; s < L.long; s += 0.62) dashes.push(L.at(s));
    const dash = new T.InstancedMesh(
      new T.PlaneGeometry(0.26, 0.03).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false }),
      dashes.length,
    );
    const m4 = new T.Matrix4(),
      q = new T.Quaternion(),
      up = new T.Vector3(0, 1, 0),
      one = new T.Vector3(1, 1, 1);
    dashes.forEach((d, i) =>
      dash.setMatrixAt(
        i,
        m4.compose(new T.Vector3(d.x, 0.012, d.z), q.setFromAxisAngle(up, d.a), one),
      ),
    );
    this.world.add(dash);
    // ---- the parts: raised pavements in their own colour
    this.plinths = P.districts.map((D) => {
      const m = add(
        new T.Mesh(slab(D.w, D.d, KERB, 0.42, 0.045), [
          new T.MeshStandardMaterial({ roughness: 0.85 }),
          new T.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.3 }),
        ]),
      );
      m.position.set(D.x + D.w / 2, 0, D.z + D.d / 2);
      m.userData = D;
      return m;
    });
    // each folder, a block of its own
    const lots = P.districts.flatMap((D) =>
      D.blocks.map((b) =>
        slab(b.w, b.d, 0.05, 0.2, 0.012).translate(b.x + b.w / 2, KERB, b.z + b.d / 2),
      ),
    );
    const lot = add(
      new T.Mesh(mergeGeometries(lots), new T.MeshStandardMaterial({ roughness: 0.9 })),
      false,
    );
    // the name of each part, painted on its pavement
    this.names = P.districts.map((D) => {
      const k = document.createElement('canvas');
      const x = k.getContext('2d');
      const font = '680 104px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
      x.font = font;
      const w = Math.ceil(x.measureText(NAMES[D.layer]).width) + 20;
      k.width = w;
      k.height = 130;
      const tex = new T.CanvasTexture(k);
      tex.colorSpace = T.SRGBColorSpace;
      tex.anisotropy = 12;
      const high = Math.min(1.12, ((D.w - 0.5) * 130) / w);
      const m = new T.Mesh(
        new T.PlaneGeometry((w / 130) * high, high).rotateX(-Math.PI / 2),
        new T.MeshBasicMaterial({
          map: tex,
          transparent: true,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      m.position.set(D.x + 0.42 + ((w / 130) * high) / 2, KERB + 0.012, D.z + D.d - 0.66);
      m.userData = () => {
        x.clearRect(0, 0, w, 130);
        x.font = font;
        x.textBaseline = 'middle';
        const col = new T.Color(TONE[D.layer]).lerp(
          new T.Color(this.night ? '#ffffff' : '#1f1b16'),
          this.night ? 0.42 : 0.32,
        );
        x.fillStyle = `#${col.getHexString()}`;
        x.fillText(NAMES[D.layer], 10, 68);
        tex.needsUpdate = true;
      };
      this.world.add(m);
      return m;
    });

    // ---- the buildings, one family for each shape
    const list = (this.list = [...P.at.values()]);
    for (const b of list) {
      b.h = tall(b.f.lines, b.layer);
      b.seed = seedOf(b.f.p);
      b.shape = shapeOf(b.layer, b.h, b.seed);
    }
    list.sort((a, b) => (a.shape < b.shape ? -1 : a.shape > b.shape ? 1 : 0));
    const n = list.length;
    this.at = new Map(list.map((b, i) => [b.f.p, i]));
    this.H = new Float32Array(n);
    this.Y = new Float32Array(n);
    this.G = new Float32Array(n * 2); // how lit, and how warm the light
    this.D = new Float32Array(n); // 1: stays bright when the rest dims
    this.full = new Float32Array(list.map((b) => b.h));
    const tones = new Float32Array(n * 3),
      seeds = new Float32Array(n);
    const col = new T.Color();
    list.forEach((b, i) => {
      b.i = i;
      col.set(TONE[b.layer]);
      // (no two quite alike)
      col.offsetHSL((b.seed - 0.5) * 0.035, 0, (rnd(b.seed * 77) - 0.5) * 0.07);
      col.toArray(tones, i * 3);
      seeds[i] = b.seed;
    });
    this.a = [];
    const mat = this.wallMaterial();
    const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
    depth.onBeforeCompile = (s) => {
      s.vertexShader = `attribute float aH; attribute float aY;\n${s.vertexShader.replace('#include <begin_vertex>', LIFT)}`;
    };
    for (let i = 0; i < n;) {
      let j = i;
      while (j < n && list[j].shape === list[i].shape) j++;
      const g = SHAPES[list[i].shape]();
      const inst = (name, arr, size) => {
        const a = new T.InstancedBufferAttribute(arr.subarray(i * size, j * size), size);
        a.setUsage(T.DynamicDrawUsage);
        g.setAttribute(name, a);
        return a;
      };
      this.a.push(
        inst('aH', this.H, 1),
        inst('aY', this.Y, 1),
        inst('aG', this.G, 2),
        inst('aD', this.D, 1),
      );
      inst('aTone', tones, 3);
      inst('aSeed', seeds, 1);
      const mesh = new T.InstancedMesh(g, mat, j - i);
      mesh.customDepthMaterial = depth;
      mesh.frustumCulled = false;
      for (let k = i; k < j; k++) {
        const b = list[k];
        // shops and gates face the street; towers stand as they like, a little different each
        const turn =
          b.layer === 'ui' || b.layer === 'server' || b.layer === 'support'
            ? 0
            : Math.floor(b.seed * 4) * (Math.PI / 2);
        const s = 0.94 + rnd(b.seed * 31) * 0.12;
        mesh.setMatrixAt(
          k - i,
          m4.compose(
            new T.Vector3(b.x, GROUND, b.z),
            q.setFromAxisAngle(up, turn),
            new T.Vector3(s, 1, s),
          ),
        );
      }
      add(mesh);
      i = j;
    }
    // soft shade where each one meets the ground
    const soft = new T.InstancedMesh(
      new T.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({
        map: shadeOf(),
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
      n,
    );
    list.forEach((b, i) => soft.setMatrixAt(i, m4.makeTranslation(b.x, GROUND + 0.004, b.z)));
    soft.renderOrder = 1;
    this.world.add(soft);

    // ---- life: trees on empty lots and along the pavement, lamps, cars
    const trees = [],
      lamps = [];
    for (const D of P.districts) {
      for (const b of D.blocks)
        for (let k = b.list.length; k < b.cols * b.rows; k++)
          for (let t = 0; t < 2; t++) {
            const s = rnd(k * 3.3 + t + b.x);
            trees.push([
              b.x + 0.68 + (k % b.cols) + (s - 0.5) * 0.5,
              b.z + 0.68 + Math.floor(k / b.cols) + (rnd(s * 9) - 0.5) * 0.5,
              0.9 + s * 0.8,
              GROUND,
            ]);
          }
      // ground nobody built on is a park
      for (let x = D.x + 0.9; x < D.x + D.w - 0.6; x += 0.62)
        for (let z = D.z + 0.9; z < D.z + D.d - 1.5; z += 0.62) {
          const r = rnd(x * 13.7 + z * 5.1);
          if (
            r > 0.42 ||
            D.blocks.some(
              (b) =>
                x > b.x - 0.35 && x < b.x + b.w + 0.35 && z > b.z - 0.35 && z < b.z + b.d + 0.35,
            )
          )
            continue;
          trees.push([
            x + (r - 0.3) * 0.5,
            z + (rnd(r * 99) - 0.5) * 0.4,
            0.9 + rnd(r * 31) * 1,
            KERB,
          ]);
        }
      const side = (n2, f) => {
        for (let k = 0; k < n2; k++) f((k + 0.5) / n2, k);
      };
      side(Math.floor(D.d / 1.5), (k, i) =>
        i % 2
          ? lamps.push([D.x + 0.2, D.z + D.d * k, Math.PI])
          : trees.push([D.x + 0.28, D.z + D.d * k, 0.85 + rnd(i + D.x) * 0.5, KERB]),
      );
      side(Math.floor(D.d / 1.5), (k, i) =>
        i % 2
          ? trees.push([D.x + D.w - 0.28, D.z + D.d * k, 0.85 + rnd(i + D.z) * 0.5, KERB])
          : lamps.push([D.x + D.w - 0.2, D.z + D.d * k, 0]),
      );
      side(
        Math.floor(D.w / 1.7),
        (k, i) =>
          i % 2 && trees.push([D.x + D.w * k, D.z + 0.28, 0.85 + rnd(i * 5 + D.x) * 0.5, KERB]),
      );
    }
    const prop = this.propMaterial();
    const many = (g, all, place, shade) => {
      if (!all.length) return null;
      const m = new T.InstancedMesh(paint(g), prop, all.length);
      all.forEach((x, i) => place(m, x, i));
      m.frustumCulled = false;
      return add(m, shade);
    };
    many(tree(), trees, (m, [x, z, s, y], i) => {
      m.setMatrixAt(
        i,
        m4.compose(new T.Vector3(x, y, z), q.setFromAxisAngle(up, i), new T.Vector3(s, s, s)),
      );
      m.setColorAt(
        i,
        col.setHSL(0.27 + rnd(i) * 0.06, 0.42, 0.5 + rnd(i * 3) * 0.14).multiplyScalar(1.7),
      );
    });
    many(lamp(), lamps, (m, [x, z, a], i) => {
      m.setMatrixAt(i, m4.compose(new T.Vector3(x, KERB, z), q.setFromAxisAngle(up, a), one));
      m.setColorAt(i, col.set('#ffffff'));
    });
    this.cars = [];
    const fleet = Math.min(46, Math.round(loops.reduce((s, L) => s + L.long, 0) / 7));
    for (let i = 0; i < fleet; i++) {
      const L = loops[Math.floor(rnd(i * 7.7) * loops.length)];
      this.cars.push({ L, s: rnd(i * 3.1) * L.long, v: 0.55 + rnd(i) * 0.4, way: i % 2 ? 1 : -1 });
    }
    this.fleet = many(
      car(),
      this.cars,
      (m, x, i) =>
        m.setColorAt(
          i,
          col.set(
            ['#ff7446', '#ffffff', '#368af2', '#ffcf4a', '#3a3540', '#17ad82', '#ffffff'][i % 7],
          ),
        ),
      false,
    );
    this.drive(0);

    this.paint = () => {
      const N = this.night;
      land.material[0].color.set(N ? '#2c2a3a' : '#cfc9c4');
      land.material[1].color.set(N ? '#16141c' : '#b9ada0');
      dash.material.color.set(N ? '#5c566b' : '#fffaf0');
      soft.material.opacity = N ? 0.75 : 0.5;
      for (const m of this.plinths) {
        const t = new T.Color(TONE[m.userData.layer]);
        m.material[0].color.set(N ? '#3a3648' : '#fffaf1').lerp(t, N ? 0.16 : 0.3);
        m.material[1].color.copy(t).multiplyScalar(N ? 0.6 : 1);
      }
      lot.material.color.set(N ? '#4a4560' : '#fff8ee');
      for (const x of this.names) x.userData();
    };
    this.paint();
    this.rise(grow);
    if (grow && !this.still) {
      this.home(true, 0.75);
      this.home(false, 0, 2300);
    } else this.home(true);
    this.draw(true);
  }
  /** cars, a moment further on */
  drive(dt) {
    if (!this.fleet) return;
    const m = new T.Matrix4(),
      q = new T.Quaternion(),
      up = new T.Vector3(0, 1, 0),
      s = new T.Vector3(1, 1, 1);
    this.cars.forEach((c, i) => {
      c.s = (c.s + c.v * dt * c.way + c.L.long) % c.L.long;
      const p = c.L.at(c.s, 0.3 * c.way);
      this.fleet.setMatrixAt(
        i,
        m.compose(
          new T.Vector3(p.x, 0.01, p.z),
          q.setFromAxisAngle(up, p.a + (c.way < 0 ? Math.PI : 0)),
          s,
        ),
      );
    });
    this.fleet.instanceMatrix.needsUpdate = true;
  }
  propMaterial() {
    const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uni);
      s.vertexShader = `attribute float aGlow; varying float vGlow;\n${s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;')}`;
      s.fragmentShader = `uniform float uNight; varying float vGlow;\n${s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1., .74, .38) * vGlow * uNight * 3.2;')}`;
    };
    return m;
  }
  wallMaterial() {
    const mat = new T.MeshPhysicalMaterial({
      roughness: 0.62,
      clearcoat: 0.18,
      clearcoatRoughness: 0.5,
    });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uni);
      s.vertexShader = `attribute float aH; attribute float aY; attribute float aSeed; attribute float aD; attribute float aU; attribute float aPart; attribute vec2 aG; attribute vec3 aTone; varying vec3 vP; varying vec3 vTone; varying float vU; varying float vPart; varying float vH; varying float vSeed; varying float vD; varying float vFace; varying vec2 vG;
${s.vertexShader.replace('#include <begin_vertex>', `${LIFT}vP = vec3(position.x, transformed.y - aY, position.z); vU = aU; vPart = aPart; vTone = aTone; vH = aH; vSeed = aSeed; vG = aG; vD = aD; vFace = abs(normal.x) > abs(normal.z) ? sign(normal.x) * 2. + 5. : sign(normal.z) + 1.;`)}`;
      s.fragmentShader =
        `uniform float uNight; uniform float uDim; uniform float uTime; varying vec3 vP; varying vec3 vTone; varying float vU; varying float vPart; varying float vH; varying float vSeed; varying float vD; varying float vFace; varying vec2 vG;
float h1(float n){ return fract(sin(n * 127.1 + 11.7) * 43758.5453); }
${s.fragmentShader}`
          .replace(
            '#include <color_fragment>',
            `
float part = floor(vPart + .5);
float isWall = step(part, .5);
// lines of code for windows: each floor has its own indent and its own words
float fl = floor(vP.y / .125);
float fy = fract(vP.y / .125);
float inRow = smoothstep(.22, .3, fy) * (1. - smoothstep(.7, .78, fy));
float r = h1(fl + vSeed * 91. + floor(vFace + .5) * 7.);
float ind = .13 + floor(r * 3.) * .09;
float cut = ind + .16 + h1(fl * 3.1 + vSeed * 17.) * .3;
float end = min(.88, cut + .05 + h1(fl * 5.7 + vSeed * 53.) * .36);
float word = step(ind, vU) * step(vU, cut) + step(cut + .035, vU) * step(vU, end);
float win = word * inRow * step(.1, h1(fl * 2.3 + vSeed * 29.)) * isWall * step(.16, vP.y) * step(vP.y, vH - .06);
// (too far away to read, they'd be noise: they melt into the wall)
float far = smoothstep(.3, .8, fwidth(vP.y / .125));
float seen = win * (1. - far);
vec3 wall = mix(vec3(1., .975, .94), vTone, mix(.16, .3, h1(vSeed * 5.)) + far * .08);
vec3 ink = mix(vTone * .7, vec3(.19,.18,.25), step(.58, h1(fl * 9.1 + vSeed)) * .75);
vec3 paint = wall;
if (part == 1.) paint = vTone;
else if (part == 2.) paint = vec3(1., .972, .925);
else if (part == 3.) paint = vec3(.36, .35, .4);
else if (part == 4.) paint = vec3(.36, .62, .36);
else if (part == 5.) paint = mix(vec3(.17, .2, .3), vTone, .2);
else if (part == 6.) paint = mix(vec3(1., .97, .93), vTone, .4);
paint = mix(paint, ink, seen * .86);
// darker where it meets the ground, a touch lighter up high
float low = smoothstep(0., .6, vP.y);
paint *= mix(vec3(.66, .62, .66), vec3(1.), isWall > .5 ? low : max(low, .55));
vec3 dusk = paint * mix(vec3(.34, .32, .46), vec3(.5, .47, .62), low);
diffuseColor.rgb = mix(paint, dusk, uNight);
float keep = max(vD, vG.x);
float dim = uDim * (1. - keep);
// (what needs a look is orange through and through, whatever part it's in)
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.82, .13, .02) * mix(1., .62, win), vG.x * vG.y * .9);
float grey = dot(diffuseColor.rgb, vec3(.3, .55, .15));
diffuseColor.rgb = mix(diffuseColor.rgb, mix(mix(vec3(.93, .9, .86) * (.62 + grey * .42), diffuseColor.rgb, .2), diffuseColor.rgb * .5, uNight), dim * .62);`,
          )
          .replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
vec3 lampCol = mix(vec3(1., .72, .36), mix(vec3(1., .9, .72), vTone, .35), h1(fl * 7.3 + vSeed * 11.));
float on = step(.36, h1(fl * 4.7 + vSeed * 71. + floor(vU * 3.)));
float glow = (seen * on + win * far * .28) + (part == 5. ? 1.25 : 0.);
totalEmissiveRadiance += lampCol * glow * uNight * 1.15 * (1. - dim * .88);
vec3 hot = mix(vec3(1., .58, .08), vec3(1., .2, .07), vG.y);
float beat = .8 + .2 * sin(uTime * 2.6 + vSeed * 6.);
float top = part == 1. ? 1. : 0.;
totalEmissiveRadiance += hot * vG.x * beat * mix(top * .34 + seen * .7 + .05, top * .5 + win * 1.8 + .06, uNight);`,
          );
    };
    return mat;
  }
  sync(shadow = true) {
    for (const a of this.a) a.needsUpdate = true;
    this.draw(shadow);
  }
  /** the city goes up, the near side first */
  rise(grow) {
    if (!grow || this.still) {
      this.H.set(this.full);
      this.sync();
      return;
    }
    const far = this.list.map((b) => (b.x + b.z + this.span) / (this.span * 2));
    this.H.fill(0.02);
    this.run(1500, (k) => {
      for (let i = 0; i < this.H.length; i++)
        this.H[i] = Math.max(0.02, this.full[i] * back(clamp(k * 1.9 - far[i] * 0.9)));
      this.sync();
    });
  }
  box(i) {
    const b = this.list[i];
    return new T.Vector3(b.x, GROUND + this.H[i] + this.Y[i], b.z);
  }
  top(p) {
    const i = this.at?.get(p);
    return i == null ? null : new T.Vector3(this.list[i].x, GROUND + this.full[i], this.list[i].z);
  }

  // ---- the camera
  home(now, turn = 0, ms) {
    const c = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([x, z]) => new T.Vector3(x * (this.P.w / 2 + 0.9), 0, z * (this.P.d / 2 + 0.9)));
    for (const D of this.P.districts)
      for (const [x, z] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ])
        c.push(new T.Vector3(D.x + D.w * x, 0.2, D.z + D.d * z));
    for (const b of this.list)
      if (this.full[b.i] > 2) c.push(new T.Vector3(b.x, 0.4 + this.full[b.i], b.z));
    this.frameAll(c, { az: 0.66 + turn, el: 0.6 - turn * 0.25, now, room: 0.9, ms });
  }
  /** stands just far enough back to see every one of these, in the part of the window that's free */
  frameAll(pts, { az, el, now, room = 0.8, near = 7, ms }) {
    const { clientWidth: w, clientHeight: h } = this.el;
    const { x = 0, y = 0, top = 0 } = this.side || {};
    const [fw, fh] = [w - x, h - y - top];
    const cam = new T.PerspectiveCamera(this.cam.fov, w / h, 0.5, 900);
    const c = new T.Box3().setFromPoints(pts).getCenter(new T.Vector3());
    const dir = new T.Vector3().setFromSphericalCoords(1, Math.PI / 2 - el, az);
    let d = near;
    const v = new T.Vector3();
    for (let turn = 0; turn < 3; turn++) {
      let lo = near,
        hi = this.span * 6 + 60,
        box = [0, 0, 0, 0];
      for (let k = 0; k < 16; k++) {
        d = (lo + hi) / 2;
        cam.position.copy(c).addScaledVector(dir, d);
        cam.lookAt(c);
        cam.updateMatrixWorld();
        box = [9, -9, 9, -9];
        for (const p of pts) {
          v.copy(p).project(cam);
          box = [
            Math.min(box[0], v.x),
            Math.max(box[1], v.x),
            Math.min(box[2], v.y),
            Math.max(box[3], v.y),
          ];
        }
        const ok =
          (box[1] - box[0]) / 2 < (fw / w) * room && (box[3] - box[2]) / 2 < (fh / h) * room * 0.86;
        if (ok) hi = d;
        else lo = d;
      }
      d = hi;
      // slide so the middle of what's seen is the middle of the free part
      const mid = new T.Vector3((box[0] + box[1]) / 2, (box[2] + box[3]) / 2, 0.5)
        .unproject(cam)
        .sub(cam.position)
        .normalize();
      if (Math.abs(mid.y) > 0.05) {
        const s = (c.y - cam.position.y) / mid.y;
        if (s > 0) c.copy(cam.position).addScaledVector(mid, s);
      }
    }
    this.go(c, d, { az, el, now, ms });
  }
  go(target, dist, { az, el, now, ms = 1300 } = {}) {
    const d = dist;
    const off = this.cam.position.clone().sub(this.C.target);
    const s0 = new T.Spherical().setFromVector3(off.length() ? off : new T.Vector3(1, 1, 1));
    const to = {
      t: target.clone(),
      r: d,
      th: az ?? s0.theta,
      ph: Math.PI / 2 - (el ?? Math.PI / 2 - s0.phi),
    };
    while (to.th - s0.theta > Math.PI) to.th -= 2 * Math.PI;
    while (to.th - s0.theta < -Math.PI) to.th += 2 * Math.PI;
    const t0 = this.C.target.clone();
    const set = (k) => {
      const e = inout(k);
      this.C.target.lerpVectors(t0, to.t, e);
      // up and over: a longer way flies higher
      const hop =
        Math.sin(Math.PI * k) *
        Math.min(1, t0.distanceTo(to.t) / Math.max(8, this.span)) *
        this.span *
        0.22;
      const sp = new T.Spherical(
        mix(s0.radius, to.r, e) + hop,
        mix(s0.phi, to.ph, e),
        mix(s0.theta, to.th, e),
      );
      this.cam.position.setFromSpherical(sp).add(this.C.target);
      this.cam.lookAt(this.C.target);
      this.draw();
    };
    this.C.minDistance = 3;
    this.C.maxDistance = this.span * 5 + 40;
    if (now || this.still) {
      set(1);
      this.C.update();
      return;
    }
    this.fly = { from: performance.now(), ms, set };
  }
  /** close to one file, or to a few */
  visit(paths, { near = 1 } = {}) {
    const pts = paths.map((p) => this.top(p)).filter(Boolean);
    if (!pts.length) return this.home();
    // (spread over most of the city: then the whole of it)
    const wide = new T.Box3().setFromPoints(pts).getSize(new T.Vector3());
    if (Math.max(wide.x, wide.z) > this.span * 0.42) return this.home();
    const all = pts.flatMap((p) => [p.clone().setY(p.y + 0.7), new T.Vector3(p.x, 0.3, p.z)]);
    const s = new T.Spherical().setFromVector3(this.cam.position.clone().sub(this.C.target));
    this.frameAll(all, { az: s.theta, el: 0.46, room: pts.length > 1 ? 0.7 : 0.4, near: 9 * near });
  }

  // ---- what changed
  clear() {
    this.fx.clear();
    this.sites.clear();
    this.arms = [];
    this.G?.fill(0);
    this.D?.fill(0);
    this.Y?.fill(0);
    if (this.full) this.H.set(this.full);
    this.uni.uDim.value = 0;
    this.pulse = false;
    this.marks.clear();
    if (this.a) this.sync();
  }
  /**
   * One request, played: the city steps back, what changed lights up, what's new lands, and light runs from each to
   * the files that rely on it.
   * @param {{ touched: any[], cards: any[], ripple: string[] }} t
   */
  play(t, { quick = false, then } = {}) {
    this.clear();
    const level = new Map();
    for (const c of t.cards) {
      const v = c.level === 'look' ? 2 : c.level === 'main' ? 1 : 0.35;
      level.set(c.p, Math.max(level.get(c.p) || 0, v));
    }
    const came = [],
      moved = [];
    for (const f of t.touched) {
      const i = this.at.get(f.p);
      if (i == null) continue;
      const lv = level.get(f.p) || 0.2;
      this.marks.set(f.p, lv);
      const was =
        f.status === 'added'
          ? 0
          : tall(Math.max(1, this.list[i].f.lines - f.plus + f.minus), this.list[i].layer);
      (f.status === 'added' ? came : moved).push({ i, lv, was });
    }
    this.pulse = true;
    const lit = (o, k) => {
      this.G[o.i * 2] = Math.min(1, o.lv >= 1 ? 1 : 0.35) * k;
      this.G[o.i * 2 + 1] = o.lv >= 2 ? 1 : 0;
      this.D[o.i] = k;
    };
    const slow = quick || this.still ? 0 : 1;
    this.run(500 * slow + 1, (k) => {
      this.uni.uDim.value = ease(k);
      this.draw();
    });
    for (const o of came) this.H[o.i] = 0.001;
    for (const o of moved) this.H[o.i] = mix(this.full[o.i], o.was, slow);
    this.sync();
    moved.forEach((o, n) =>
      this.run(
        620 * slow + 1,
        (k) => {
          this.H[o.i] = mix(o.was, this.full[o.i], ease(k));
          lit(o, ease(k));
          this.sync(k === 1);
        },
        { delay: slow * (320 + Math.min(n, 14) * 70) },
      ),
    );
    came.forEach((o, n) =>
      this.run(
        820 * slow + 1,
        (k) => {
          this.H[o.i] = this.full[o.i];
          this.Y[o.i] = (1 - bounce(k)) * 7;
          lit(o, ease(clamp(k * 1.6)));
          this.sync();
        },
        { delay: slow * (520 + Math.min(n, 14) * 90) },
      ),
    );
    const lines = [];
    for (const c of [...t.cards].sort((a, b) => b.weight - a.weight).slice(0, 8))
      for (const u of (c.users || []).slice(0, 7))
        if (lines.length < 36 && !lines.some((l) => l[0] === c.p && l[1] === u))
          lines.push([c.p, u, c.level === 'look']);
    this.run(1, () => {}, { delay: slow * 1150, then: () => this.links(lines, slow) });
    const seenAt = new Set();
    const sites = [...t.cards]
      .filter((c) => c.level !== 'small' && !seenAt.has(c.p) && seenAt.add(c.p))
      .slice(0, 12)
      .map((c) => [c.p, level.get(c.p) >= 2]);
    this.run(1, () => {}, { delay: slow * 760, then: () => this.cranes(sites) });
    this.run(1, () => {}, { delay: slow * 900, then });
  }
  /** a crane over each file that was worked on */
  cranes(list) {
    this.sites.clear();
    this.arms = [];
    if (!list.length) return;
    const { mast, arm } = (this.kit ||= crane());
    for (const [p, hot] of list) {
      const i = this.at.get(p);
      if (i == null) continue;
      const b = this.list[i];
      const m = new T.MeshStandardMaterial({
        color: hot ? '#e8431c' : '#f5b21f',
        roughness: 0.55,
        emissive: hot ? '#e8431c' : '#f5b21f',
        emissiveIntensity: this.night ? 0.5 : 0.08,
      });
      const high = this.full[i] + 0.75;
      const M = new T.Mesh(mast, m),
        A = new T.Mesh(arm, m);
      M.castShadow = A.castShadow = true;
      M.position.set(b.x + 0.44, GROUND, b.z - 0.44);
      A.position.set(b.x + 0.44, GROUND + high, b.z - 0.44);
      A.userData = { a: b.seed * 6.28, v: 0.16 + b.seed * 0.2 };
      this.arms.push(A);
      this.sites.add(M, A);
      this.run(700, (k) => {
        const e = ease(k);
        M.scale.set(1, Math.max(0.01, high * e), 1);
        A.position.y = GROUND + high * e;
        A.scale.setScalar(Math.max(0.01, e));
        this.draw(k === 1);
      });
    }
    this.swing(0);
  }
  swing(t) {
    for (const A of this.arms || []) A.rotation.y = A.userData.a + Math.sin(t * A.userData.v) * 1.3;
  }
  links(pairs, slow = 1) {
    for (const [a, b, hot] of pairs) {
      const [p, q] = [this.top(a), this.top(b)];
      if (!p || !q || p.distanceTo(q) < 0.1) continue;
      const d = p.distanceTo(q);
      const m = p.clone().add(q).multiplyScalar(0.5);
      m.y = Math.max(p.y, q.y) + 0.8 + d * 0.28;
      const curve = new T.QuadraticBezierCurve3(p, m, q);
      const g = new T.TubeGeometry(curve, 48, 0.013, 6);
      const total = g.index.count;
      const tube = new T.Mesh(
        g,
        new T.MeshBasicMaterial({
          color: hot ? HOT : WARM,
          transparent: true,
          opacity: this.night ? 0.8 : 0.72,
          depthWrite: false,
        }),
      );
      const spark = new T.Mesh(
        new T.SphereGeometry(0.05, 14, 10),
        new T.MeshBasicMaterial({ color: hot ? HOT : WARM }),
      );
      this.fx.add(tube, spark);
      g.setDrawRange(0, 0);
      this.run(
        700 * slow + 1,
        (k) => {
          g.setDrawRange(0, Math.floor((total * ease(k)) / 18) * 18);
          spark.position.copy(curve.getPoint(ease(k)));
          this.draw();
        },
        { delay: Math.random() * 260 * slow },
      );
      const i = this.at.get(b);
      if (i != null) {
        this.D[i] = 1;
        this.sync(false);
      }
    }
  }
  /** point at files: the rest steps back */
  only(paths) {
    if (!this.D) return;
    const set = new Set(paths);
    this.list.forEach((b, i) => (this.D[i] = set.has(b.f.p) ? 1 : 0));
    for (const [p] of this.marks)
      if (!set.has(p)) this.G[this.at.get(p) * 2] = 0.25;
      else this.G[this.at.get(p) * 2] = 1;
    const from = this.uni.uDim.value;
    this.run(260, (k) => {
      this.uni.uDim.value = mix(from, paths.length ? 1 : 0, k);
      this.sync(false);
    });
  }

  // ---- the mouse
  point(e, now) {
    this.touched = performance.now();
    const r = this.R.domElement.getBoundingClientRect();
    this.mouse.set(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -((e.clientY - r.top) / r.height) * 2 + 1,
    );
    this.xy = [e.clientX - r.left, e.clientY - r.top];
    if (now) this.find();
    else this.look = true;
  }
  find() {
    if (!this.list) return;
    this.ray.setFromCamera(this.mouse, this.cam);
    const { origin: o, direction: d } = this.ray.ray;
    let best = Infinity,
      hit = null;
    for (const b of this.list) {
      let a = 0,
        z = Infinity;
      const lo = [b.x - 0.4, GROUND, b.z - 0.4],
        hi = [b.x + 0.4, GROUND + this.H[b.i] + this.Y[b.i], b.z + 0.4];
      const O = [o.x, o.y, o.z],
        V = [d.x, d.y, d.z];
      for (let k = 0; k < 3; k++) {
        const t1 = (lo[k] - O[k]) / V[k],
          t2 = (hi[k] - O[k]) / V[k];
        a = Math.max(a, Math.min(t1, t2));
        z = Math.min(z, Math.max(t1, t2));
      }
      if (a <= z && a < best) {
        best = a;
        hit = b;
      }
    }
    this.hover(hit);
  }
  hover(b) {
    if (b === this.over && !b) return;
    const was = this.over;
    this.over = b;
    this.R.domElement.style.cursor = b ? 'pointer' : 'grab';
    if (was !== b || b)
      this.onHover?.(b ? { ...b.f, layer: b.layer, x: this.xy[0], y: this.xy[1] } : null);
  }
  /** where a file's roof is on the screen, or null when it's behind you */
  spot(p) {
    const v = this.top(p);
    if (!v) return null;
    v.y += 0.12;
    v.project(this.cam);
    const { clientWidth: w, clientHeight: h } = this.el;
    return v.z > 1 ? null : [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
  }
  unlink() {
    this.fx.clear();
    this.draw();
  }
  frame(t) {
    if (document.hidden) return;
    for (const j of this.jobs) {
      const k = (t - j.from) / j.ms;
      if (k < 0) continue;
      j.fn(clamp(k));
      if (k >= 1) {
        this.jobs.delete(j);
        j.then?.();
      }
    }
    if (this.fly) {
      const k = clamp((t - this.fly.from) / this.fly.ms);
      this.fly.set(k);
      if (k >= 1) this.fly = null;
    } else this.C.update();
    if (this.look) {
      this.look = false;
      this.find();
    }
    // the city is alive while you're with it, and rests when you've been away a while
    if (!this.still && this.a && t - (this.beat || 0) > 32) {
      const dt = Math.min(0.1, (t - (this.beat || t)) / 1000);
      this.beat = t;
      if (t - (this.touched || 0) < 90_000) {
        this.uni.uTime.value = t / 1000;
        this.drive(dt);
        this.swing(t / 1000);
        this.need = true;
      }
    }
    if (!this.need) return;
    this.need = false;
    // (a computer that can't keep up gets a slightly softer picture, not a stuttering one)
    const dt = t - (this.last || 0);
    this.last = t;
    if (dt < 200) this.slow = (this.slow || 16) * 0.92 + dt * 0.08;
    if (this.slow > 26 && this.R.getPixelRatio() > 1 && t > 4000) {
      this.R.setPixelRatio(Math.max(1, this.R.getPixelRatio() - 0.35));
      this.E.setPixelRatio(this.R.getPixelRatio());
      this.slow = 16;
    }
    this.E.render();
    this.onMove?.();
  }
  /** the city from its best side, small @returns {Promise<Blob | null>} */
  picture() {
    if (!this.P) return Promise.resolve(null);
    const [w, h] = [720, 450];
    const cam = this.cam.clone(),
      t = this.C.target.clone(),
      side = this.side,
      fly = this.fly;
    const keep = [this.fx.visible, this.sites.visible, this.uni.uDim.value];
    this.fly = null;
    this.fx.visible = this.sites.visible = false;
    this.uni.uDim.value = 0;
    const G = this.G.slice();
    this.G.fill(0);
    for (const a of this.a) a.needsUpdate = true;
    this.side = { x: 0, y: 0 };
    const pr = this.R.getPixelRatio();
    this.R.setPixelRatio(1);
    this.E.setPixelRatio(1);
    this.R.setSize(w, h, false);
    this.E.setSize(w, h);
    this.cam.aspect = w / h;
    this.cam.clearViewOffset();
    this.cam.updateProjectionMatrix();
    const real = this.el;
    this.el = { clientWidth: w, clientHeight: h };
    this.home(true);
    this.E.render();
    const out = new Promise((r) => this.R.domElement.toBlob(r, 'image/webp', 0.86));
    this.el = real;
    this.side = side;
    this.G.set(G);
    for (const a of this.a) a.needsUpdate = true;
    [this.fx.visible, this.sites.visible, this.uni.uDim.value] = keep;
    this.R.setPixelRatio(pr);
    this.E.setPixelRatio(pr);
    this.cam.position.copy(cam.position);
    this.cam.quaternion.copy(cam.quaternion);
    this.C.target.copy(t);
    this.fly = fly;
    this.size();
    this.E.render();
    return out;
  }
  end() {
    cancelAnimationFrame(this.raf);
    this.R.dispose();
    this.R.domElement.remove();
  }
}
const back = (k, s = 1.25) => 1 + (s + 1) * (k - 1) ** 3 + s * (k - 1) ** 2;
