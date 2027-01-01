// The buildings: what a file does decides its shape. Screens are shops with awnings and a sign, the places requests
// come in are gates and masts, the work is done in towers, what's remembered is kept in silos, tests are workshops.
// Each is one unit tall; whatever is above its middle goes up with the file's length (city.js), so details keep their size.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// what a piece is made of (the shader's table): wall with windows, the colour of its part, plaster, metal, leaves, glass, plain wall
export const PART = { wall: 0, tone: 1, pale: 2, metal: 3, leaf: 4, glass: 5, plain: 6 };

const tag = (g, part, u) => {
  g = g.index ? g.toNonIndexed() : g;
  const n = g.attributes.position.count;
  const P = g.attributes.position,
    N = g.attributes.normal;
  const U = new Float32Array(n),
    K = new Float32Array(n).fill(part);
  g.computeBoundingBox();
  const b = g.boundingBox;
  for (let i = 0; i < n; i++)
    U[i] = u
      ? u(P.getX(i), P.getZ(i))
      : Math.abs(N.getX(i)) > Math.abs(N.getZ(i))
        ? (P.getZ(i) - b.min.z) / (b.max.z - b.min.z || 1)
        : (P.getX(i) - b.min.x) / (b.max.x - b.min.x || 1);
  // (only what faces out is a wall: the top of it is its roof)
  if (part === PART.wall) for (let i = 0; i < n; i++) if (N.getY(i) > 0.6) K[i] = PART.tone;
  g.setAttribute('aU', new T.BufferAttribute(U, 1));
  g.setAttribute('aPart', new T.BufferAttribute(K, 1));
  g.deleteAttribute('uv');
  return g;
};
/** a box with round corners seen from above, from y to y + h */
export function slab(w, d, h, r = 0.1, bevel = 0.02, seg = 4) {
  const s = new T.Shape();
  const x = w / 2 - bevel,
    y = d / 2 - bevel;
  r = Math.max(0.001, Math.min(r, x - 0.001, y - 0.001));
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  s.lineTo(x, y - r);
  s.absarc(x - r, y - r, r, 0, Math.PI / 2);
  s.lineTo(-x + r, y);
  s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  s.lineTo(-x, -y + r);
  s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  const g = new T.ExtrudeGeometry(s, {
    depth: Math.max(0.001, h - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: seg,
  });
  g.translate(0, 0, bevel);
  g.rotateX(-Math.PI / 2);
  return g;
}
const box = (w, h, d, x, y, z, part, r = 0.05, bevel = 0.014) =>
  tag(slab(w, d, h, r, bevel, 3).translate(x, y, z), part);
const cyl = (r, h, x, y, z, part, seg = 20, r2 = r) =>
  tag(
    new T.CylinderGeometry(r2, r, h, seg).translate(x, y + h / 2, z),
    part,
    (a, b) => (Math.atan2(b - z, a - x) / Math.PI + 1) / 2,
  );
const dome = (r, x, y, z, part, k = 0.55) =>
  tag(
    new T.SphereGeometry(r, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2)
      .scale(1, k, 1)
      .translate(x, y, z),
    part,
  );
const roof = (w, d, h, x, y, z, part) => {
  const s = new T.Shape([new T.Vector2(-d / 2, 0), new T.Vector2(d / 2, 0), new T.Vector2(0, h)]);
  return tag(
    new T.ExtrudeGeometry(s, { depth: w, bevelEnabled: false })
      .translate(0, 0, -w / 2)
      .rotateY(Math.PI / 2)
      .translate(x, y, z),
    part,
  );
};
const saw = (w, d, h, x, y, z) => {
  const s = new T.Shape([
    new T.Vector2(-d / 2, 0),
    new T.Vector2(d / 2, 0),
    new T.Vector2(d / 2, h),
  ]);
  return tag(
    new T.ExtrudeGeometry(s, { depth: w, bevelEnabled: false })
      .translate(0, 0, -w / 2)
      .rotateY(Math.PI / 2)
      .translate(x, y, z),
    PART.tone,
  );
};
const one = (...parts) => mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
const { wall, tone, pale, metal, leaf, glass, plain } = PART;

export const SHAPES = {
  // ---- where the work is done: towers
  spire: () =>
    one(
      box(0.78, 0.62, 0.78, 0, 0, 0, wall, 0.1),
      box(0.58, 0.24, 0.58, 0, 0.6, 0, wall, 0.09),
      box(0.36, 0.2, 0.36, 0, 0.82, 0, wall, 0.07),
      cyl(0.012, 0.44, 0, 1.0, 0, metal, 6),
      cyl(0.028, 0.05, 0, 1.42, 0, glass, 8),
    ),
  tower: () =>
    one(
      box(0.76, 1, 0.76, 0, 0, 0, wall, 0.17),
      box(0.66, 0.05, 0.66, 0, 0.99, 0, pale, 0.14),
      box(0.24, 0.13, 0.2, -0.13, 1.02, 0.1, pale),
      box(0.14, 0.09, 0.22, 0.16, 1.02, -0.12, metal),
      cyl(0.075, 0.12, 0.17, 1.02, 0.15, metal, 12),
    ),
  step: () =>
    one(
      box(0.8, 0.52, 0.8, 0, 0, 0, wall, 0.08),
      box(0.46, 0.48, 0.74, -0.15, 0.51, 0, wall, 0.08),
      box(0.24, 0.02, 0.7, 0.24, 0.51, 0, leaf, 0.04),
      dome(0.07, 0.24, 0.52, 0.2, leaf, 1.1),
      dome(0.06, 0.25, 0.52, -0.02, leaf, 1.1),
      dome(0.075, 0.23, 0.52, -0.22, leaf, 1.1),
      box(0.2, 0.09, 0.26, -0.15, 0.98, 0, metal),
    ),
  round: () =>
    one(
      cyl(0.38, 1, 0, 0, 0, wall, 28),
      cyl(0.38, 0.012, 0, 0.995, 0, tone, 28),
      cyl(0.3, 0.09, 0, 1, 0, pale, 24),
      cyl(0.2, 0.05, 0, 1.08, 0, tone, 20),
    ),
  block: () =>
    one(
      box(0.8, 1, 0.8, 0, 0, 0, wall, 0.07),
      box(0.5, 0.02, 0.3, -0.08, 0.995, 0.17, leaf, 0.04),
      dome(0.06, -0.22, 1.0, 0.16, leaf, 1.2),
      dome(0.05, 0.02, 1.0, 0.2, leaf, 1.2),
      box(0.2, 0.09, 0.2, 0.18, 0.99, -0.18, metal),
    ),
  // ---- what you see: shops
  shop: () =>
    one(
      box(0.8, 1, 0.74, 0, 0, -0.02, wall, 0.06),
      box(0.62, 0.17, 0.02, 0, 0.05, 0.355, glass, 0.01, 0.004),
      awning(0.72, 0.24, 0.35),
      box(0.56, 0.2, 0.05, 0, 1.03, 0.12, tone, 0.03),
      box(0.44, 0.09, 0.012, 0, 1.085, 0.152, glass, 0.005, 0.003),
      cyl(0.01, 0.06, -0.18, 0.98, 0.12, metal, 5),
      cyl(0.01, 0.06, 0.18, 0.98, 0.12, metal, 5),
    ),
  store: () =>
    one(
      box(0.8, 0.44, 0.78, 0, 0, 0, wall, 0.06),
      box(0.6, 0.17, 0.02, 0, 0.05, 0.385, glass, 0.01, 0.004),
      awning(0.74, 0.25, 0.375),
      box(0.66, 0.56, 0.62, 0, 0.44, -0.05, wall, 0.12),
      box(0.72, 0.03, 0.68, 0, 0.99, -0.05, pale, 0.13),
    ),
  flats: () =>
    one(
      box(0.78, 1, 0.7, 0, 0, -0.03, wall, 0.12),
      ...[0.56, 0.7, 0.84].map((y) => box(0.62, 0.028, 0.16, 0, y, 0.33, pale, 0.05, 0.008)),
      box(0.62, 0.02, 0.5, 0, 0.995, -0.05, leaf, 0.08),
      dome(0.07, -0.16, 1.0, -0.08, leaf, 1.1),
      dome(0.06, 0.16, 1.0, 0.02, leaf, 1.1),
    ),
  // ---- where requests come in: gates and masts
  gate: () =>
    one(
      box(0.24, 1, 0.76, -0.28, 0, 0, wall, 0.06),
      box(0.24, 1, 0.76, 0.28, 0, 0, wall, 0.06),
      box(0.8, 0.36, 0.76, 0, 0.66, 0, wall, 0.06),
      box(0.33, 0.012, 0.8, 0, 0.004, 0, tone, 0.02, 0.003),
      cyl(0.012, 0.3, 0.26, 1, 0.2, metal, 6),
      cyl(0.026, 0.045, 0.26, 1.29, 0.2, glass, 8),
    ),
  mast: () =>
    one(
      box(0.78, 1, 0.78, 0, 0, 0, wall, 0.08),
      cyl(0.014, 0.5, -0.16, 1, -0.14, metal, 6),
      cyl(0.03, 0.05, -0.16, 1.48, -0.14, glass, 8),
      tag(
        new T.SphereGeometry(0.16, 16, 6, 0, Math.PI * 2, 0, 1.1)
          .rotateX(-1)
          .translate(0.14, 1.1, 0.1)
          .scale(1, 1, 1),
        pale,
      ),
      cyl(0.014, 0.12, 0.14, 0.99, 0.04, metal, 6),
    ),
  // ---- what it remembers: silos
  silo: () =>
    one(
      cyl(0.36, 0.95, 0, 0, 0, wall, 28),
      ...[0.05, 0.62, 0.9].map((y) => cyl(0.375, 0.04, 0, y, 0, tone, 28)),
      dome(0.36, 0, 0.94, 0, tone, 0.42),
      cyl(0.05, 0.06, 0, 1.08, 0, pale, 12),
    ),
  silos: () =>
    one(
      ...[
        [-0.19, -0.14, 0.23, 0.96],
        [0.21, -0.12, 0.2, 0.86],
        [0.02, 0.22, 0.19, 0.74],
      ].flatMap(([x, z, r, h]) => [
        cyl(r, h, x, 0, z, wall, 20),
        cyl(r + 0.012, 0.03, x, h - 0.08, z, tone, 20),
        dome(r, x, h - 0.01, z, tone, 0.42),
      ]),
    ),
  // ---- tests, settings and docs: workshops
  works: () =>
    one(
      box(0.82, 0.86, 0.78, 0, 0, 0, wall, 0.03),
      saw(0.8, 0.26, 0.15, 0, 0.855, 0.255),
      saw(0.8, 0.26, 0.15, 0, 0.855, 0),
      saw(0.8, 0.26, 0.15, 0, 0.855, -0.255),
      cyl(0.045, 0.2, 0.3, 0.9, 0.3, pale, 10),
    ),
  shed: () =>
    one(
      box(0.72, 0.78, 0.72, 0, 0, 0, wall, 0.03),
      roof(0.8, 0.82, 0.28, 0, 0.77, 0, tone),
      box(0.09, 0.2, 0.09, 0.2, 0.86, 0.14, plain, 0.01),
    ),
};
function awning(w, y, z) {
  const strips = 6;
  const out = [];
  for (let i = 0; i < strips; i++) {
    const s = w / strips;
    const g = new T.BoxGeometry(s, 0.018, 0.17)
      .rotateX(0.5)
      .translate(-w / 2 + s * (i + 0.5), y, z + 0.07);
    out.push(tag(g, i % 2 ? pale : tone));
  }
  return mergeGeometries(out);
}
/** which shape a file gets: the same one every time @param {string} layer @param {number} h @param {number} seed */
export function shapeOf(layer, h, seed) {
  const pick = (...l) => l[Math.floor(seed * 997) % l.length];
  if (layer === 'ui')
    return h > 1.5 ? pick('flats', 'store', 'flats') : pick('shop', 'store', 'shop');
  if (layer === 'server') return h > 0.9 ? pick('gate', 'mast') : 'mast';
  if (layer === 'data') return h > 0.8 ? pick('silo', 'silos') : 'silo';
  if (layer === 'support') return pick('works', 'shed', 'works');
  return h > 2
    ? pick('spire', 'tower', 'round', 'step')
    : h > 1.15
      ? pick('tower', 'step', 'round', 'block')
      : 'block';
}

export const tree = () =>
  mergeGeometries([
    tag(new T.CylinderGeometry(0.018, 0.026, 0.14, 6).translate(0, 0.07, 0), metal),
    tag(new T.IcosahedronGeometry(0.13, 1).scale(1, 1.1, 1).translate(0, 0.24, 0), leaf),
    tag(new T.IcosahedronGeometry(0.09, 1).translate(0.06, 0.34, 0.03), leaf),
  ]);
export const lamp = () =>
  mergeGeometries([
    tag(new T.CylinderGeometry(0.009, 0.012, 0.36, 5).translate(0, 0.18, 0), metal),
    tag(new T.BoxGeometry(0.1, 0.012, 0.02).translate(0.045, 0.36, 0), metal),
    tag(new T.SphereGeometry(0.024, 8, 6).translate(0.09, 0.345, 0), glass),
  ]);
export const car = () =>
  mergeGeometries([
    tag(slab(0.26, 0.13, 0.07, 0.04, 0.012, 2).translate(0, 0.02, 0), tone),
    tag(slab(0.14, 0.11, 0.055, 0.03, 0.01, 2).translate(-0.01, 0.085, 0), pale),
    tag(new T.BoxGeometry(0.012, 0.025, 0.09).translate(0.13, 0.055, 0), glass),
  ]);
/** a crane: its mast, and the arm that swings */
export const crane = () => {
  const m = [],
    a = [];
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ])
    m.push(new T.BoxGeometry(0.014, 1, 0.014).translate(x * 0.035, 0.5, z * 0.035));
  for (let y = 0.06; y < 1; y += 0.12)
    for (const r of [0, 1])
      m.push(
        new T.BoxGeometry(0.084, 0.01, 0.01)
          .rotateZ((y * 100) % 2 > 1 ? 0.7 : -0.7)
          .translate(0, y, 0.035)
          .rotateY((r * Math.PI) / 2),
        new T.BoxGeometry(0.084, 0.01, 0.01)
          .rotateZ(0.7)
          .translate(0, y, -0.035)
          .rotateY((r * Math.PI) / 2),
      );
  const arm = 0.95;
  a.push(
    new T.BoxGeometry(arm, 0.014, 0.014).translate(arm / 2, 0, 0.03),
    new T.BoxGeometry(arm, 0.014, 0.014).translate(arm / 2, 0, -0.03),
    new T.BoxGeometry(arm * 0.96, 0.012, 0.012).translate(arm / 2, 0.06, 0),
  );
  for (let x = 0.05; x < arm; x += 0.1)
    a.push(
      new T.BoxGeometry(0.082, 0.009, 0.009)
        .rotateZ(Math.round(x * 10) % 2 ? 0.8 : -0.8)
        .translate(x, 0.03, 0.015),
    );
  a.push(
    new T.BoxGeometry(0.34, 0.02, 0.07).translate(-0.17, 0, 0),
    new T.BoxGeometry(0.1, 0.1, 0.09).translate(-0.29, -0.04, 0),
    new T.BoxGeometry(0.075, 0.085, 0.07).translate(0.02, -0.06, 0.05),
    new T.BoxGeometry(0.012, 0.2, 0.012).translate(0, 0.1, 0),
    new T.BoxGeometry(0.72, 0.006, 0.006).rotateZ(-0.25).translate(0.35, 0.11, 0),
    new T.BoxGeometry(0.006, 0.34, 0.006).translate(0.7, -0.17, 0),
    new T.BoxGeometry(0.1, 0.05, 0.05).translate(0.7, -0.36, 0),
  );
  return { mast: mergeGeometries(m), arm: mergeGeometries(a) };
};
