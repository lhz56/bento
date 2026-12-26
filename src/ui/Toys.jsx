// Three things people use and wonder about (ones you haven't opened first), each to take apart with one press: on the web's first screen and on the
// desktop app's Explore. Their words are in atlas/toys.js.
import { STEP_ICONS } from '../atlas/stepIcons.js';
import { fresh, isNew } from '../atlas/toys.js';
import { t } from '../i18n.js';
import '../styles/app/eli5.css';

// the ones already played, so the three to pick are ones you haven't
export const PLAYED = 'bento.web.played';

/** @param {{ onOpen: (full: string) => void, not?: string[] }} props not: ones you've opened before */
export default function Toys({ onOpen, not = [] }) {
  return (
    <div className="wst-known wst-toys">
      {fresh(not, 3).map((toy, i) => {
        const { full, tab, ask, icon } = toy;
        return (
          <button key={full} type="button" onClick={() => onOpen(full)}>
            <i style={{ '--c': `var(--e5-${i + 1})` }}>
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                <path d={STEP_ICONS[icon]} />
              </svg>
            </i>
            <b>
              {t(tab)}
              {isNew(toy) && <em className="wst-new">{t('New')}</em>}
            </b>
            <span>{t(ask)}</span>
          </button>
        );
      })}
    </div>
  );
}
