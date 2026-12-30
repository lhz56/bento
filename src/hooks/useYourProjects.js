// My projects (electron/ipc/city.cjs): whether it's on, the dot beside it when something is new, and links into it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../bridge.js';

export default function useYourProjects({ view, setViewRaw }) {
  const [city, setCity] = useState(null);
  const [dot, setDot] = useState(/** @type {null | 'work' | 'new'} */ (null));
  const [go, setGo] = useState(/** @type {null | { to: string, n: number }} */ (null));
  const at = useRef(view);
  at.current = view;
  const working = useRef(new Map());
  useEffect(() => {
    if (!api.city) return undefined;
    const look = () => api.city.get().then(setCity, () => {});
    look();
    const show = () => {
      const fresh = [...working.current].filter(([, t]) => Date.now() - t < 45 * 60_000);
      working.current = new Map(fresh);
      setDot((d) => (d === 'new' ? d : fresh.length ? 'work' : null));
    };
    const off = api.city.onEvent((e) => {
      if (e.type === 'ready') return void look();
      if (e.type === 'work') working.current.set(e.project.id, Date.now());
      else working.current.delete(e.project.id);
      // (a dot only for something that says something, and only while you're elsewhere)
      if ((e.type === 'done' || e.type === 'pr') && e.card && at.current !== 'yours') setDot('new');
      show();
    });
    const changed = (e) => setCity(e.detail);
    addEventListener('bento:city', changed);
    const t = setInterval(show, 60_000);
    return () => {
      off();
      clearInterval(t);
      removeEventListener('bento:city', changed);
    };
  }, []);
  useEffect(() => {
    if (view === 'yours') setDot(working.current.size ? 'work' : null);
    // (come back later and it's all of them again, not the one a link once pointed at)
    else setGo(null);
  }, [view]);
  const open = useCallback(
    (to) => {
      setGo((g) => ({ to, n: (g?.n || 0) + 1 }));
      setViewRaw('yours');
    },
    [setViewRaw],
  );
  return { city, setCity, dot, go, open };
}
