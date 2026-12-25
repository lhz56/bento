// Where everything is on the block that comes apart (Block.jsx here, and the homepage's: site/toy.js).
export const W = 360;
export const CX = 132; // the block's middle: room on the left for the way back up, and on the right for the names
export const HW = 104;
export const HH = 56;
export const T = 17; // how thick a layer is
const TOP = 106; // the first layer's middle, under the person
export const EDGE = HW * 0.906; // where a layer's rounded corner really ends
const GAP = { 2: 128, 3: 112, 4: 96, 5: 84 };
// a square, laid down as a layer's top
export const FACE = `matrix(${HW / 100} ${HH / 100} ${-HW / 100} ${HH / 100} 0 0)`;

/** where everything is, for n layers */
export function shape(n) {
  const gap = GAP[n] || 84;
  const y = Array.from({ length: n }, (_, i) => TOP + i * gap);
  const h = y[n - 1] + HH + T + 30;
  // closed: the same layers with no air between them, in the middle
  const shut = y.map((_, i) => h / 2 - ((n - 1) * T) / 2 - T / 2 + i * T);
  const x = CX + EDGE;
  const legs = [
    `M${CX + 24} 26 C ${x + 26} 26, ${x + 34} ${y[0] - 34}, ${x} ${y[0] + T / 2}`,
    ...y.slice(1).map((to, i) => {
      const from = y[i] + T / 2;
      const end = to + T / 2;
      return `M${x} ${from} C ${x + 30} ${from + gap * 0.22}, ${x + 30} ${end - gap * 0.22}, ${x} ${end}`;
    }),
  ];
  const l = CX - EDGE;
  const low = y[n - 1] + T / 2;
  const back = `M${l} ${low} C ${l - 46} ${low - 30}, ${l - 46} 26, ${CX - 24} 26`;
  return { h, y, shut, legs, back };
}
