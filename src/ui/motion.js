// Calm, interruptible motion for the review screens. Only opacity and
// transform, so nothing reflows. Nothing waits for an animation: content and
// focus are final the moment React commits, and motion only eases them in.
import { useEffect } from 'react';

export const calm = () =>
  typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
export const MOTION_ID = 'bento-enter';

// Fade an element in from a few pixels away. A newer call on the same
// element replaces the older one, so rapid changes never stack.
export function enter(
  el,
  { x = 0, y = 4, scale = 1, fromOpacity = 0, duration = 180, delay = 0 } = {},
) {
  if (!el?.animate || calm()) return null;
  for (const a of el.getAnimations()) if (a.id === MOTION_ID) a.cancel();
  const move = x || y || scale !== 1;
  const from = move
    ? { opacity: fromOpacity, transform: `translate(${x}px, ${y}px) scale(${scale})` }
    : { opacity: fromOpacity };
  const anim = el.animate([from, move ? { opacity: 1, transform: 'none' } : { opacity: 1 }], {
    duration,
    delay,
    easing: EASE,
    // Hidden only during its own short delay, never held after the end.
    fill: 'backwards',
  });
  anim.id = MOTION_ID;
  return anim;
}

// Ease in what a click reveals inside `root`: an answer, a follow-up, the
// next step. Only nodes React inserts on their own are matched, never ones
// that arrive inside a larger new subtree, so a refreshed review swaps in
// place instead of replaying every entrance.
export function useReveal(root, rules) {
  useEffect(() => {
    const el = root.current;
    if (!el || typeof MutationObserver !== 'function') return undefined;
    const observer = new MutationObserver((records) => {
      if (calm()) return;
      let order = 0;
      const seen = new Set();
      for (const r of records) {
        // Inserted elements, then elements whose own text was replaced.
        const nodes =
          r.type === 'characterData'
            ? [[r.target.parentElement, true]]
            : [
                ...[...r.addedNodes].map((n) => [n, false]),
                ...(r.addedNodes.length ? [[r.target, true]] : []),
              ];
        for (const [node, changed] of nodes) {
          if (!(node instanceof HTMLElement) || seen.has(node) || !node.isConnected) continue;
          const rule = rules.find((x) => !!x.changed === changed && node.matches(x.match));
          if (!rule) continue;
          seen.add(node);
          rule.run(node, Math.min(order++, 4));
        }
      }
    });
    observer.observe(el, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [root, rules]);
}
