// The project as a city. A building is a file: taller for more code, in the colour of what it does, its windows laid
// out like lines of code. Daylight in light mode; at night the windows are lit. What changed is lit up, and lines
// run from it to the files that rely on it.
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const TONE = { ui: '#ff7446', server: '#368af2', logic: '#7d5fff', data: '#17ad82', support: '#9a8f82' };
export const NAMES = { ui: 'What you see', server: 'Where requests come in', logic: 'Where the work is done', data: 'What it remembers', support: 'Tests, settings and docs' };
const ORDER = ['ui', 'server', 'logic', 'data', 'support'];
const HOT = '#ff4d2e', WARM = '#ffb02e';
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, k) => a + (b - a) * k;
const ease = (k) => 1 - (1 - k) ** 3;
const inout = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
const bounce = (k) => (k < 1 / 2.75 ? 7.5625 * k * k : k < 2 / 2.75 ? 7.5625 * (k -= 1.5 / 2.75) * k + 0.75 : k < 2.5 / 2.75 ? 7.5625 * (k -= 2.25 / 2.75) * k + 0.9375 : 7.5625 * (k -= 2.625 / 2.75) * k + 0.984375);
const seedOf = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
};
export const tall = (lines, layer) => (0.3 + Math.pow(Math.min(6000, Math.max(1, lines)), 0.47) * 0.15) * (layer === 'support' ? 0.55 : 1);
const MOST = 700;

/** boxes into rows, the whole of it about as wide as it is deep */
function pack(boxes, gap) {
  const area = boxes.reduce((n, b) => n + (b.w + gap) * (b.d + gap), 0);
  const wide = Math.max(Math.sqrt(area) * 1.12, ...boxes.map((b) => b.w + gap));
  let x = 0, z = 0, deep = 0, W = 0;
  for (const b of boxes) {
    if (x && x + b.w > wide) {
      x = 0;
      z += deep + gap;
      deep = 0;
    }
    b.x = x;
    b.z = z;
    x += b.w + gap;
    deep = Math.max(deep, b.d);
    W = Math.max(W, x - gap);
  }
  return { w: W, d: z + deep };
}
const folderOf = (p) => {
  const s = p.split('/').slice(0, -1);
  return s.slice(0, /^(src|app|lib|packages|apps|crates|internal|pkg|cmd)$/.test(s[0] || '') ? 3 : 2).join('/');
};

/** where every file stands */
export function plan(files, keep = new Set()) {
  const worth = (f) => (keep.has(f.p) ? 1e9 : 0) + (f.vendored ? 0 : 1e4) * (f.layer === 'support' ? 0.3 : 1) + f.lines + f.used * 20;
  // (notes, settings and pictures aren't buildings, unless one of them changed)
  files = files.filter((f) => f.lang || keep.has(f.p));
  const shown = files.length > MOST ? [...files].sort((a, b) => worth(b) - worth(a)).slice(0, MOST) : files;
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
    const blocks = [...by].map(([name, list]) => {
      list.sort((a, b) => b.lines - a.lines);
      const cols = Math.max(1, Math.ceil(Math.sqrt(list.length * 1.15)));
      const rows = Math.ceil(list.length / cols);
      return { name, list, cols, w: cols + 0.36, d: rows + 0.36 };
    }).sort((a, b) => b.w * b.d - a.w * a.d);
    const size = pack(blocks, 0.42);
    districts.push({ layer, blocks, w: size.w + 1, d: size.d + 1 });
  }
  districts.sort((a, b) => b.w * b.d - a.w * a.d);
  const all = pack(districts, 1.75);
  const at = new Map();
  for (const D of districts) {
    D.x -= all.w / 2;
    D.z -= all.d / 2;
    for (const B of D.blocks) {
      B.x += D.x + 0.5;
      B.z += D.z + 0.5;
      B.list.forEach((f, i) => at.set(f.p, { x: B.x + 0.68 + (i % B.cols), z: B.z + 0.68 + Math.floor(i / B.cols), layer: D.layer, f }));
    }
  }
  return { districts, at, w: all.w, d: all.d, left: files.length - shown.length };
}

/** a slab with round corners, standing on y = 0 */
function slab(w, d, h, r, bevel = 0.04) {
  const s = new T.Shape();
  const x = w / 2 - bevel, y = d / 2 - bevel;
  r = Math.min(r, x - 0.001, y - 0.001);
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  s.lineTo(x, y - r);
  s.absarc(x - r, y - r, r, 0, Math.PI / 2);
  s.lineTo(-x + r, y);
  s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  s.lineTo(-x, -y + r);
  s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  const g = new T.ExtrudeGeometry(s, { depth: h - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 6 });
  g.translate(0, 0, bevel);
  g.rotateX(-Math.PI / 2);
  return g;
}

export class City {
  constructor(el, { onHover, onPick, onMove } = {}) {
    this.el = el;
    Object.assign(this, { onHover, onPick, onMove });
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.R = new T.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.R.setPixelRatio(Math.min(2, devicePixelRatio));
    this.R.shadowMap.enabled = true;
    this.R.shadowMap.type = T.PCFSoftShadowMap;
    this.R.shadowMap.autoUpdate = false;
    el.append(this.R.domElement);
    this.S = new T.Scene();
    this.cam = new T.PerspectiveCamera(30, 1, 0.5, 600);
    this.C = new OrbitControls(this.cam, this.R.domElement);
    Object.assign(this.C, { enableDamping: true, dampingFactor: 0.09, maxPolarAngle: 1.32, minPolarAngle: 0.25, screenSpacePanning: false, zoomToCursor: true });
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
    this.floor = new T.Mesh(new T.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new T.ShadowMaterial({ color: '#4a3418', opacity: 0.2 }));
    this.floor.receiveShadow = true;
    this.S.add(this.floor);
    this.uni = { uNight: { value: 0 }, uDim: { value: 0 }, uTime: { value: 0 } };
    this.world = new T.Group();
    this.S.add(this.world);
    this.fx = new T.Group();
    this.S.add(this.fx);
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
    this.S.background = new T.Color(night ? '#15141a' : '#f5f0e7');
    this.S.fog = new T.Fog(this.S.background, 60, 260);
    this.S.environmentIntensity = night ? 0.16 : 0.3;
    this.sun.color.set(night ? '#9db4ff' : '#fff1de');
    this.sun.intensity = night ? 0.7 : 1.75;
    this.hemi.intensity = night ? 0.2 : 0.42;
    this.hemi.groundColor.set(night ? '#1b1826' : '#e2d2bb');
    this.floor.material.opacity = night ? 0.5 : 0.2;
    this.uni.uNight.value = night ? 1 : 0;
    this.paint?.();
    this.draw();
  }
  size() {
    const { clientWidth: w, clientHeight: h } = this.el;
    if (!w || !h) return;
    this.R.setSize(w, h);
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
    if (this.side?.x || this.side?.y) this.cam.setViewOffset(w, h, (this.side.x || 0) / 2, (this.side.y || 0) / 2, w, h);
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

  /** @param {{ files: any[] }} v @param {any} [before] the heights to grow from */
  build(v, { keep, grow = true } = {}) {
    this.world.clear();
    this.fx.clear();
    this.jobs.clear();
    this.v = v;
    const P = (this.P = plan(v.files, keep));
    this.span = Math.max(P.w, P.d);
    this.sun.position.set(-this.span * 0.55, this.span * 0.95 + 14, this.span * 0.5);
    const c = this.sun.shadow.camera;
    const r = this.span * 0.82 + 5;
    Object.assign(c, { left: -r, right: r, top: r, bottom: -r, near: 1, far: this.span * 3.2 + 60 });
    c.updateProjectionMatrix();
    this.paint = () => {
      for (const m of this.plinths || []) {
        const t = new T.Color(TONE[m.userData.layer]);
        const base = new T.Color(this.night ? '#26242f' : '#fffdf9');
        m.material[0].color.copy(base).lerp(t, this.night ? 0.22 : 0.24);
        m.material[1].color.copy(t).multiplyScalar(this.night ? 0.55 : 1);
      }
      for (const n of this.names || []) n.userData();
    };
    this.plinths = P.districts.map((D) => {
      const g = slab(D.w, D.d, 0.34, 0.5, 0.06);
      const m = new T.Mesh(g, [new T.MeshPhysicalMaterial({ roughness: 0.6, clearcoat: 0.3 }), new T.MeshPhysicalMaterial({ roughness: 0.45, clearcoat: 0.45 })]);
      m.position.set(D.x + D.w / 2, 0, D.z + D.d / 2);
      m.receiveShadow = m.castShadow = true;
      m.userData = D;
      this.world.add(m);
      return m;
    });
    // the name of each part, painted on the ground in front of it
    this.names = P.districts.map((D) => {
      const k = document.createElement('canvas');
      const x = k.getContext('2d');
      const font = '650 96px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
      x.font = font;
      const w = Math.ceil(x.measureText(NAMES[D.layer]).width) + 20;
      k.width = w;
      k.height = 130;
      const tex = new T.CanvasTexture(k);
      tex.colorSpace = T.SRGBColorSpace;
      tex.anisotropy = 8;
      const tall = Math.min(1.35, ((D.w + 1) * 130) / w);
      const m = new T.Mesh(new T.PlaneGeometry((w / 130) * tall, tall).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
      m.position.set(D.x + D.w - 0.3 - ((w / 130) * tall) / 2, 0.02, D.z + D.d + 0.14 + tall / 2);
      m.userData = () => {
        x.clearRect(0, 0, w, 130);
        x.font = font;
        x.textBaseline = 'middle';
        const col = new T.Color(TONE[D.layer]).lerp(new T.Color(this.night ? '#ffffff' : '#1f1b16'), this.night ? 0.3 : 0.34);
        x.fillStyle = `#${col.getHexString()}`;
        x.fillText(NAMES[D.layer], 10, 68);
        tex.needsUpdate = true;
      };
      this.world.add(m);
      return m;
    });
    // each folder, a slightly raised block
    const lots = P.districts.flatMap((D) => D.blocks.filter((b) => D.blocks.length > 1).map((b) => {
      const g = slab(b.w, b.d, 0.06, 0.22, 0.015);
      g.translate(b.x + b.w / 2, 0.34, b.z + b.d / 2);
      return g;
    }));
    if (lots.length) {
      const m = new T.Mesh(mergeGeometries(lots), new T.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.2, roughness: 0.8 }));
      m.receiveShadow = true;
      this.world.add(m);
      this.lots = m;
    }
    this.paint();

    const list = (this.list = [...P.at.values()]);
    const n = list.length;
    // one building, a unit tall: its top moves up by itself, so its edges stay round
    const g = slab(0.74, 0.74, 1, 0.13, 0.035);
    this.at = new Map(list.map((b, i) => [b.f.p, i]));
    this.H = new Float32Array(n);
    this.Y = new Float32Array(n);
    this.G = new Float32Array(n * 2); // how lit, and how warm the light
    this.D = new Float32Array(n); // 1: stays bright when the rest dims
    this.full = new Float32Array(list.map((b) => tall(b.f.lines, b.layer)));
    const tone = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    const col = new T.Color();
    list.forEach((b, i) => {
      col.set(TONE[b.layer]);
      col.toArray(tone, i * 3);
      seed[i] = seedOf(b.f.p);
      b.i = i;
      b.h = this.full[i];
    });
    const inst = (name, arr, size) => {
      const a = new T.InstancedBufferAttribute(arr, size);
      a.setUsage(T.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.a = { H: inst('aH', this.H, 1), Y: inst('aY', this.Y, 1), G: inst('aG', this.G, 2), D: inst('aD', this.D, 1) };
    inst('aTone', tone, 3);
    inst('aSeed', seed, 1);
    const mat = new T.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.35 });
    const VERT = 'attribute float aH; attribute float aY; attribute float aSeed; attribute float aD; attribute vec2 aG; attribute vec3 aTone; varying vec3 vP; varying vec3 vTone; varying vec3 vN2; varying float vH; varying float vSeed; varying float vD; varying vec2 vG;\n';
    const LIFT = '#include <begin_vertex>\nif (transformed.y > .5) transformed.y += aH - 1.; else transformed.y = min(transformed.y, aH * .5); transformed.y += aY;\n';
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uni);
      s.vertexShader = VERT + s.vertexShader.replace('#include <begin_vertex>', `${LIFT}vP = vec3(position.x, transformed.y - aY, position.z); vN2 = normal; vTone = aTone; vH = aH; vSeed = aSeed; vG = aG; vD = aD;`);
      s.fragmentShader = `uniform float uNight; uniform float uDim; uniform float uTime; varying vec3 vP; varying vec3 vTone; varying vec3 vN2; varying float vH; varying float vSeed; varying float vD; varying vec2 vG;
float h1(float n){ return fract(sin(n * 127.1 + 11.7) * 43758.5453); }
${s.fragmentShader}`
        .replace('#include <color_fragment>', `
vec3 wall = mix(vec3(.985, .955, .915), vTone, .3);
float roof = step(.6, vN2.y);
// lines of code for windows: each floor has its own indent and its own words
float side = abs(vN2.x) > abs(vN2.z) ? vP.z : vP.x;
float u = side / .74 + .5;
float fl = floor(vP.y / .13);
float inRow = smoothstep(.2, .28, fract(vP.y / .13)) * (1. - smoothstep(.66, .74, fract(vP.y / .13)));
float r = h1(fl + vSeed * 91. + (abs(vN2.x) > abs(vN2.z) ? 7. : 0.) + sign(vN2.x + vN2.z) * 3.);
float ind = .14 + floor(r * 3.) * .09;
float cut = ind + .16 + h1(fl * 3.1 + vSeed * 17.) * .3;
float end = min(.86, cut + .05 + h1(fl * 5.7 + vSeed * 53.) * .34);
float word = step(ind, u) * step(u, cut) + step(cut + .035, u) * step(u, end);
float blank = step(.13, h1(fl * 2.3 + vSeed * 29.));
float win = word * inRow * blank * (1. - roof) * step(.09, vP.y) * step(vP.y, vH - .1);
// (too far away to read, they'd be noise: they melt into the wall)
float far = smoothstep(.22, .62, fwidth(vP.y / .13));
win *= 1. - far;
vec3 ink = mix(vTone * .72, mix(vec3(.2,.19,.24), vTone, .35), step(.62, h1(fl * 9.1 + vSeed)));
vec3 day = mix(mix(mix(wall, vTone, far * .16), ink, win * .86), vTone, roof);
vec3 dusk = mix(mix(vTone * (.1 + far * .16) + vec3(.035,.033,.05), vTone * .14, win), vTone * .38, roof);
diffuseColor.rgb = mix(day, dusk, uNight);
float keep = max(vD, vG.x);
float dim = uDim * (1. - keep);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(mix(vec3(.9,.875,.835), vTone, .1), vec3(.06,.058,.075), uNight), dim * .62);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
vec3 lamp = mix(vec3(1., .86, .6), vTone, .25);
float on = step(.32, h1(fl * 4.7 + vSeed * 71.));
totalEmissiveRadiance += lamp * win * on * uNight * .95 * (1. - dim * .9);
vec3 hot = mix(vec3(1., .62, .12), vec3(1., .22, .1), vG.y);
float beat = .82 + .18 * sin(uTime * 2.6 + vSeed * 6.);
totalEmissiveRadiance += hot * vG.x * beat * (roof * .55 + win * .9 + .1);`);
    };
    const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
    depth.onBeforeCompile = (s) => {
      s.vertexShader = `attribute float aH; attribute float aY;\n${s.vertexShader.replace('#include <begin_vertex>', LIFT)}`;
    };
    const mesh = (this.mesh = new T.InstancedMesh(g, mat, n));
    mesh.customDepthMaterial = depth;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    const m4 = new T.Matrix4();
    list.forEach((b, i) => mesh.setMatrixAt(i, m4.makeTranslation(b.x, 0.36, b.z)));
    this.world.add(mesh);
    // (what the mouse is over is worked out from plain boxes, not from the rounded ones)
    this.rise(grow);
    this.home(!grow);
    this.draw(true);
  }
  sync(shadow = true) {
    for (const a of Object.values(this.a)) a.needsUpdate = true;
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
      for (let i = 0; i < this.H.length; i++) this.H[i] = Math.max(0.02, this.full[i] * back(clamp(k * 1.9 - far[i] * 0.9)));
      this.sync();
    });
  }
  box(i) {
    const b = this.list[i];
    return new T.Vector3(b.x, 0.36 + this.H[i] + this.Y[i], b.z);
  }
  top(p) {
    const i = this.at?.get(p);
    return i == null ? null : new T.Vector3(this.list[i].x, 0.36 + this.full[i], this.list[i].z);
  }

  // ---- the camera
  home(now) {
    const c = [];
    for (const D of this.P.districts) for (const [x, z] of [[0, 0], [1, 0], [0, 1], [1, 1]]) c.push(new T.Vector3(D.x + D.w * x, 0.2, D.z + D.d * z));
    for (const b of this.list) if (this.full[b.i] > 2) c.push(new T.Vector3(b.x, 0.4 + this.full[b.i], b.z));
    this.frameAll(c, { az: 0.72, el: 0.68, now, room: 0.93 });
  }
  /** stands just far enough back to see every one of these, in the part of the window that's free */
  frameAll(pts, { az, el, now, room = 0.8, near = 7 }) {
    const { clientWidth: w, clientHeight: h } = this.el;
    const [fw, fh] = [w - (this.side?.x || 0), h - (this.side?.y || 0)];
    const cam = new T.PerspectiveCamera(this.cam.fov, w / h, 0.5, 900);
    const c = new T.Box3().setFromPoints(pts).getCenter(new T.Vector3());
    const dir = new T.Vector3().setFromSphericalCoords(1, Math.PI / 2 - el, az);
    let d = near;
    const v = new T.Vector3();
    for (let turn = 0; turn < 3; turn++) {
      let lo = near, hi = this.span * 6 + 60, box = [0, 0, 0, 0];
      for (let k = 0; k < 16; k++) {
        d = (lo + hi) / 2;
        cam.position.copy(c).addScaledVector(dir, d);
        cam.lookAt(c);
        cam.updateMatrixWorld();
        box = [9, -9, 9, -9];
        for (const p of pts) {
          v.copy(p).project(cam);
          box = [Math.min(box[0], v.x), Math.max(box[1], v.x), Math.min(box[2], v.y), Math.max(box[3], v.y)];
        }
        const ok = (box[1] - box[0]) / 2 < (fw / w) * room && (box[3] - box[2]) / 2 < (fh / h) * room * 0.86;
        if (ok) hi = d;
        else lo = d;
      }
      d = hi;
      // slide so the middle of what's seen is the middle of the free part
      const mid = new T.Vector3((box[0] + box[1]) / 2, (box[2] + box[3]) / 2, 0.5).unproject(cam).sub(cam.position).normalize();
      if (Math.abs(mid.y) > 0.05) {
        const s = (c.y - cam.position.y) / mid.y;
        if (s > 0) c.copy(cam.position).addScaledVector(mid, s);
      }
    }
    this.go(c, d, { az, el, now });
  }
  go(target, dist, { az, el, now, ms = 1300 } = {}) {
    const d = dist;
    const off = this.cam.position.clone().sub(this.C.target);
    const s0 = new T.Spherical().setFromVector3(off.length() ? off : new T.Vector3(1, 1, 1));
    const to = { t: target.clone(), r: d, th: az ?? s0.theta, ph: Math.PI / 2 - (el ?? Math.PI / 2 - s0.phi) };
    while (to.th - s0.theta > Math.PI) to.th -= 2 * Math.PI;
    while (to.th - s0.theta < -Math.PI) to.th += 2 * Math.PI;
    const t0 = this.C.target.clone();
    const set = (k) => {
      const e = inout(k);
      this.C.target.lerpVectors(t0, to.t, e);
      // up and over: a longer way flies higher
      const hop = Math.sin(Math.PI * k) * Math.min(1, t0.distanceTo(to.t) / Math.max(8, this.span)) * this.span * 0.22;
      const sp = new T.Spherical(mix(s0.radius, to.r, e) + hop, mix(s0.phi, to.ph, e), mix(s0.theta, to.th, e));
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
    const all = pts.flatMap((p) => [p, new T.Vector3(p.x, 0.3, p.z)]);
    const s = new T.Spherical().setFromVector3(this.cam.position.clone().sub(this.C.target));
    this.frameAll(all, { az: s.theta, el: 0.56, room: pts.length > 1 ? 0.7 : 0.4, near: 9 * near });
  }

  // ---- what changed
  clear() {
    this.fx.clear();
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
    const came = [], moved = [];
    for (const f of t.touched) {
      const i = this.at.get(f.p);
      if (i == null) continue;
      const lv = level.get(f.p) || 0.2;
      this.marks.set(f.p, lv);
      const was = f.status === 'added' ? 0 : tall(Math.max(1, this.list[i].f.lines - f.plus + f.minus), this.list[i].layer);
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
    moved.forEach((o, n) => this.run(620 * slow + 1, (k) => {
      this.H[o.i] = mix(o.was, this.full[o.i], ease(k));
      lit(o, ease(k));
      this.sync(k === 1);
    }, { delay: slow * (320 + Math.min(n, 14) * 70) }));
    came.forEach((o, n) => this.run(820 * slow + 1, (k) => {
      this.H[o.i] = this.full[o.i];
      this.Y[o.i] = (1 - bounce(k)) * 7;
      lit(o, ease(clamp(k * 1.6)));
      this.sync();
    }, { delay: slow * (520 + Math.min(n, 14) * 90) }));
    const lines = [];
    for (const c of [...t.cards].sort((a, b) => b.weight - a.weight).slice(0, 8)) for (const u of (c.users || []).slice(0, 7)) if (lines.length < 36 && !lines.some((l) => l[0] === c.p && l[1] === u)) lines.push([c.p, u, c.level === 'look']);
    this.run(1, () => {}, { delay: slow * 1150, then: () => this.links(lines, slow) });
    this.run(1, () => {}, { delay: slow * 900, then });
  }
  links(pairs, slow = 1) {
    for (const [a, b, hot] of pairs) {
      const [p, q] = [this.top(a), this.top(b)];
      if (!p || !q || p.distanceTo(q) < 0.1) continue;
      const d = p.distanceTo(q);
      const m = p.clone().add(q).multiplyScalar(0.5);
      m.y = Math.max(p.y, q.y) + 0.8 + d * 0.28;
      const curve = new T.QuadraticBezierCurve3(p, m, q);
      const g = new T.TubeGeometry(curve, 48, Math.min(0.03, 0.011 + this.span * 0.0006), 6);
      const total = g.index.count;
      const tube = new T.Mesh(g, new T.MeshBasicMaterial({ color: hot ? HOT : WARM, transparent: true, opacity: this.night ? 0.8 : 0.72, depthWrite: false }));
      const spark = new T.Mesh(new T.SphereGeometry(Math.min(0.09, 0.05 + this.span * 0.001), 14, 10), new T.MeshBasicMaterial({ color: hot ? HOT : WARM }));
      this.fx.add(tube, spark);
      g.setDrawRange(0, 0);
      this.run(700 * slow + 1, (k) => {
        g.setDrawRange(0, Math.floor((total * ease(k)) / 18) * 18);
        spark.position.copy(curve.getPoint(ease(k)));
        this.draw();
      }, { delay: Math.random() * 260 * slow });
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
    for (const [p] of this.marks) if (!set.has(p)) this.G[this.at.get(p) * 2] = 0.25;
      else this.G[this.at.get(p) * 2] = 1;
    const from = this.uni.uDim.value;
    this.run(260, (k) => {
      this.uni.uDim.value = mix(from, paths.length ? 1 : 0, k);
      this.sync(false);
    });
  }

  // ---- the mouse
  point(e, now) {
    const r = this.R.domElement.getBoundingClientRect();
    this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.xy = [e.clientX - r.left, e.clientY - r.top];
    if (now) this.find();
    else this.look = true;
  }
  find() {
    if (!this.list) return;
    this.ray.setFromCamera(this.mouse, this.cam);
    const { origin: o, direction: d } = this.ray.ray;
    let best = Infinity, hit = null;
    for (const b of this.list) {
      let a = 0, z = Infinity;
      const lo = [b.x - 0.37, 0.36, b.z - 0.37], hi = [b.x + 0.37, 0.36 + this.H[b.i] + this.Y[b.i], b.z + 0.37];
      const O = [o.x, o.y, o.z], V = [d.x, d.y, d.z];
      for (let k = 0; k < 3; k++) {
        const t1 = (lo[k] - O[k]) / V[k], t2 = (hi[k] - O[k]) / V[k];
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
    if (was !== b || b) this.onHover?.(b ? { ...b.f, layer: b.layer, x: this.xy[0], y: this.xy[1] } : null);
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
    // (lit files breathe slowly, a few times a second is enough)
    if (this.pulse && !this.still && t - (this.beat || 0) > 50) {
      this.beat = t;
      this.uni.uTime.value = t / 1000;
      this.need = true;
    }
    if (!this.need) return;
    this.need = false;
    // (a computer that can't keep up gets a slightly softer picture, not a stuttering one)
    const dt = t - (this.last || 0);
    this.last = t;
    if (dt < 200) this.slow = (this.slow || 16) * 0.92 + dt * 0.08;
    if (this.slow > 26 && this.R.getPixelRatio() > 1 && t > 4000) {
      this.R.setPixelRatio(Math.max(1, this.R.getPixelRatio() - 0.35));
      this.slow = 16;
    }
    this.R.render(this.S, this.cam);
    this.onMove?.();
  }
  end() {
    cancelAnimationFrame(this.raf);
    this.R.dispose();
    this.R.domElement.remove();
  }
}
const back = (k, s = 1.25) => 1 + (s + 1) * (k - 1) ** 3 + s * (k - 1) ** 2;
