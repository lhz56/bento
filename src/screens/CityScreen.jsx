// My projects: what you work on with Claude Code or Codex, as a city that keeps itself up to date (electron/ipc/city.cjs).
// Off until you turn it on. Then the whole page is the city's own, in a frame of its own.
import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n.js';
import { api } from '../bridge.js';
import day from '../assets/city-day.webp';
import night from '../assets/city-night.webp';

const HOME = 'city://bento';
const AI = { claude: 'Claude Code', codex: 'Codex' };

/** @param {{ city: { on: boolean, ready: boolean, trouble: string, agents: string[] } | null, setCity: (c: any) => void, go?: { to: string, n: number } | null }} props */
export default function CityScreen({ city, setCity, go = null }) {
  const frame = useRef(null);
  const [busy, setBusy] = useState(false);
  const [first] = useState(go?.to || '/');
  const seen = useRef(go?.n);
  // a link into Bento, while the page is already open
  useEffect(() => {
    if (!go || go.n === seen.current) return;
    seen.current = go.n;
    frame.current?.contentWindow?.postMessage({ go: go.to }, HOME);
  }, [go]);
  useEffect(() => {
    const hear = (e) => {
      if (e.origin !== HOME || e.data?.bento !== 'city') return;
      if (typeof e.data.copy === 'string')
        navigator.clipboard?.writeText(e.data.copy.slice(0, 5000));
      if (e.data.open) api.city.open(e.data.open).catch(() => {});
    };
    addEventListener('message', hear);
    return () => removeEventListener('message', hear);
  }, []);
  const turn = async () => {
    setBusy(true);
    try {
      setCity(await api.city.set(true));
    } finally {
      setBusy(false);
    }
  };
  if (!city) return null;
  if (city.on && city.ready && !city.trouble)
    return (
      <iframe ref={frame} className="city-frame" src={`${HOME}${first}`} title={t('My projects')} />
    );
  const words =
    city.trouble === 'git'
      ? t('This needs Git, which isn’t on this computer yet.')
      : city.trouble
        ? t('Something stopped. Try again.')
        : t(
            'Each time Claude Code or Codex finishes, see what it really changed, and what it didn’t tell you.',
          );
  return (
    <div className="city-off">
      <picture aria-hidden="true">
        <source srcSet={night} media="(prefers-color-scheme: dark)" />
        <img src={day} alt="" />
      </picture>
      <div className="city-say">
        <h1>{t('Your projects, as they change')}</h1>
        <p>{words}</p>
        <button
          className="btn primary"
          onClick={turn}
          disabled={busy || (city.on && !city.trouble)}
        >
          {busy || (city.on && !city.trouble)
            ? t('Looking for your projects…')
            : t('Show my projects')}
        </button>
        <small>
          {t('It reads the session logs')} {Object.values(AI).join(` ${t('and')} `)}{' '}
          {t('keep on this computer. Nothing is sent anywhere.')}
        </small>
      </div>
    </div>
  );
}
