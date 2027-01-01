// The full city, with streets, trees and people's cars, for those who like it: the same questions asked of it as of the
// flat one (../city.js). It's only fetched when somebody picks it. It never flies off by itself: you turn and zoom it.
import { City } from './city.js';

export class FullCity extends City {
  constructor(el, { onHover = (_) => {}, onPick = (_) => {} } = {}) {
    super(el, { onHover, onPick, onMove: () => this.place() });
    this.C.addEventListener('start', () => (this.moved = true));
    this.over2 = document.createElement('div');
    this.over2.className = 'over';
    el.append(this.over2);
    this.tags = [];
  }
  build(v, { keep = new Set() } = {}) {
    super.build(v, { keep, grow: false });
    this.home(true);
  }
  inset(pad) {
    super.inset(pad);
    if (this.P && !this.moved) this.home(true);
  }
  size() {
    super.size();
    if (this.P && !this.moved) this.home(true);
  }
  /** what one request changed (what needs a look includes what the agent didn't say) */
  play(t) {
    const hot = new Set(t.unsaid);
    super.play(
      { ...t, cards: t.cards.map((c) => (hot.has(c.id) ? { ...c, level: 'look' } : c)) },
      { quick: true },
    );
  }
  /** lines from one file to those that rely on it (its own, drawn while playing, are left to the page) */
  links(pairs, slow) {
    if (slow !== undefined) return;
    this.unlink();
    super.links(pairs);
  }
  pins(list) {
    for (const p of this.tags) p.remove();
    this.tags = list.map(({ p, text, hot, on }) => {
      const b = document.createElement('button');
      b.className = `pin${hot ? ' hot' : ''}${on ? ' on' : ''}`;
      b.dataset.p = p;
      b.addEventListener('click', () => this.onPick(p));
      const s = document.createElement('span');
      s.textContent = String(text).replace(/`/g, '');
      b.append(s);
      this.over2.append(b);
      return b;
    });
    this.place();
  }
  /** names stay over what they name, and never cover each other: the ones behind stand higher */
  place() {
    const taken = [];
    const all = (this.tags || []).map((b) => [b, this.spot(b.dataset.p)]);
    for (const [b, at] of all.sort((x, y) => (y[1]?.[1] || 0) - (x[1]?.[1] || 0))) {
      b.style.display = at ? '' : 'none';
      if (!at) continue;
      b.style.transform = `translate(${at[0].toFixed(1)}px, ${at[1].toFixed(1)}px)`;
      b.wide ||= b.firstChild.offsetWidth + 8;
      const hits = (up) =>
        taken.some(
          (r) => Math.abs(r[0] - at[0]) < (r[2] + b.wide) / 2 && Math.abs(r[1] - (at[1] - up)) < 37,
        );
      let up = 0;
      while (up < 260 && hits(up)) up += 6;
      taken.push([at[0], at[1] - up, b.wide]);
      b.style.setProperty('--up', `${up}px`);
    }
  }
  clear() {
    super.clear();
    if (this.tags) this.pins([]);
  }
  /** (it rests while something else is shown in its place) */
  frame(t) {
    if (!this.el.closest?.('.on-way')) super.frame(t);
  }
  end() {
    this.pins([]);
    this.over2.remove();
    super.end();
    this.R.forceContextLoss();
  }
}
