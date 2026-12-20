// The web version, for someone coming back: the projects you took apart before, newest first, each saying what has
// happened to it since. On Explore (where the web version opens) and on Learn.
import { useEffect, useState } from 'react';
import { t } from '../i18n.js';
import { usedOnce } from '../web.js';
import { dayWord, newsOf } from '../web/changes.js';

/** the ones to show: yours from GitHub, newest first @param {any[]} projects */
export const yoursOf = (projects) =>
  (projects || [])
    .filter((p) => (p.kind === 'github' || p.kind === 'pull') && p.full && p.at)
    .slice(0, 3);

/** "3 changes since Tuesday", for a project that moved on while you were away @param {{ n: number, more?: boolean }} news @param {number} at */
export const newsLine = (news, at) =>
  `${news.more ? `${news.n}+` : news.n} ${news.n === 1 ? 'change' : 'changes'} since ${dayWord(at)}`;

// Only the newest two are asked about (GitHub allows a browser 60 questions an hour).
export default function Yours({ projects, onOpen }) {
  const [news, setNews] = useState({});
  const names = projects.map((p) => p.key).join(' ');
  useEffect(() => {
    let live = true;
    // (once a visit: it's drawn again each time Explore or Learn is opened)
    if (projects.length) usedOnce('yours-shown');
    projects
      .filter((p) => p.kind === 'github')
      .slice(0, 2)
      .forEach(async (p) => {
        const n = await newsOf(p.full, p.at);
        if (live && n) setNews((m) => ({ ...m, [p.full]: n }));
        // (once per tab: a project you came back to says it moved on; never which one)
        if (live && n?.n) usedOnce('changes-shown', p.full);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- asked once per list of projects
  }, [names]);
  if (!projects.length) return null;
  return (
    <div className="wst-yours">
      <div className="mini-h">{t('Your projects')}</div>
      <div className="wst-known">
        {projects.map((p) => {
          const pull = p.kind === 'pull';
          const n = !pull && news[p.full];
          return (
            <button
              key={p.key}
              className={n?.n ? 'has-news' : ''}
              onClick={() => {
                usedOnce(n?.n ? 'changes-open' : 'yours-open');
                onOpen(pull ? p.key : p.full, n?.n ? n : null);
              }}
            >
              <b>{pull ? p.name.split('/').pop() : p.full.split('/')[1]}</b>
              <span>
                {pull
                  ? 'Pull request'
                  : n?.n
                    ? newsLine(n, p.at)
                    : n
                      ? `${t('Nothing new since')} ${dayWord(p.at)}`
                      : `${t('Opened')} ${dayWord(p.at)}`}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
