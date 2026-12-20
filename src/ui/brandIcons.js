// The tool logos (atlas/icons.js, from simple-icons) are a fifth of what the page would otherwise download before it
// shows anything: they come in just after, on their own, and whatever draws a logo is drawn again when they're in.
import { useSyncExternalStore } from 'react';

/** @type {Record<string, [string, string]> | null} */
let icons = null;
const subs = new Set();
const load = import('../atlas/icons.js')
  .then((m) => {
    icons = /** @type {any} */ (m.ICONS);
    subs.forEach((f) => f());
  })
  .catch(() => {});
void load;

/** @param {() => void} f */
const subscribe = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};

/** the logos once they're in, else null @returns {Record<string, [string, string]> | null} */
export const useIcons = () =>
  useSyncExternalStore(
    subscribe,
    () => icons,
    () => icons,
  );
