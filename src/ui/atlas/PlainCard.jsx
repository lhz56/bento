// The web version, on a project nobody has explained yet: what you're looking at (Bento's own reading, no AI) and a
// button that has an AI write the explanation.
import { aiReady, needsMac, shareLink, used, WEB } from '../../web.js';
import { useState } from 'react';
import Icon from '../Icons.jsx';

export function PlainCard({ atlas, onExplain, guided = false }) {
  if (!WEB || atlas.status !== 'plain') return null;
  return (
    <div className="plain-card">
      <span>
        <b>{guided ? 'Want to go deeper?' : 'A quick map, no AI.'}</b>
        {guided
          ? 'An AI can explain this project your way, and answer what you ask.'
          : 'Made from file names, sizes and imports.'}
      </span>
      <button
        className="btn"
        onClick={() =>
          aiReady() ? onExplain() : needsMac('explain', { repo: atlas.src?.full || atlas.name })
        }
      >
        Explain it to me
      </button>
    </div>
  );
}

/** a link that opens this project, taken apart, for anyone @param {{ full?: string }} props */
export function ShareButton({ full }) {
  const [done, setDone] = useState(false);
  if (!WEB || !full) return null;
  const label = done ? 'Link copied' : 'Share';
  return (
    <button
      className="chip"
      aria-label={label}
      title={label}
      onClick={async () => {
        used('share');
        const url = shareLink(full);
        try {
          if (navigator.share) await navigator.share({ title: `${full}, taken apart`, url });
          else {
            await navigator.clipboard.writeText(url);
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          }
        } catch {}
      }}
    >
      <Icon name={done ? 'tick' : 'share'} size={16} />
      <span className="lbl">{label}</span>
    </button>
  );
}
