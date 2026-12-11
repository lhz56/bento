// Learn on the web version: where the demo (Showcase.jsx) ends, and where someone who has seen it
// starts. A box for any GitHub project, and a few to open with one press.
import { useRef, useState } from 'react';
import { bestBuiltin, projectNames, namesALesson } from '../findProject.js';
import { t } from '../i18n.js';
import { DOWNLOAD, needsMac, used } from '../web.js';
import { parseBlob, parseRepo, parseSite } from './Explore.jsx';
import { seenNow } from './Showcase.jsx';
import Yours, { yoursOf } from './Yours.jsx';

// projects you know, to open with one press
const KNOWN = [
  ['shadcn-ui/taxonomy', 'A website with login'],
  ['pallets/flask', 'Flask'],
  ['expressjs/express', 'Express'],
];

const IOS = /iPhone|iPad/.test(navigator.userAgent);
const STANDALONE =
  matchMedia('(display-mode: standalone)').matches || /** @type {any} */ (navigator).standalone;

export default function WebStart({
  builtins,
  daily,
  onAsk,
  onOpenAt,
  onOpenRepo,
  onOpenSite,
  onOpenYours,
  onShow,
  projects = [],
  first = false,
}) {
  // the first visit: what was picked first, counted once (their own project, an example, or the demo)
  const chose = useRef(false);
  /** @param {'paste' | 'example' | 'demo'} what */
  const choose = (what) => {
    if (!first || chose.current) return;
    chose.current = true;
    used(`first-choice-${what}`);
    if (what !== 'demo') seenNow();
  };
  const yours = yoursOf(projects);
  const known = KNOWN.filter(([full]) => !yours.some((p) => p.full === full));
  const [text, setText] = useState('');
  const box = useRef(null);
  const value = text.trim();
  const repo = parseRepo(value);
  const site = !repo && parseSite(value);
  const ready =
    !repo &&
    !site &&
    value.length > 5 &&
    !projectNames(value).some((n) => !namesALesson(n, builtins))
      ? bestBuiltin(value, builtins)
      : null;
  const go = (e) => {
    e.preventDefault();
    if (!value) return box.current?.focus();
    const blob = parseBlob(value);
    setText('');
    box.current?.blur();
    if (blob || repo) choose('paste');
    if (blob) return onOpenAt(blob.full, blob.path);
    if (repo) return onOpenRepo(repo);
    if (site) return onOpenSite(site);
    return onAsk(value, {});
  };
  return (
    <div className="wst">
      <div className="wst-in">
        <h1 className="wst-h">{t('Open any app.')}</h1>
        <p className="wst-sub">
          {t(
            'Paste a GitHub link for a quick map of it, made without AI. Add an AI to have it explained.',
          )}
        </p>
        <form className={`wst-box ${repo ? 'is-repo' : ''}`} onSubmit={go}>
          <input
            ref={box}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t('github.com/…')}
            aria-label={t('A GitHub link, or a question')}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
          />
          <button className="wst-go" disabled={!value}>
            {repo ? t('Open') : t('Go')}
          </button>
        </form>
        <Yours projects={yours} onOpen={onOpenYours || onOpenRepo} />
        <div className="wst-known">
          {known.map(([full, name]) => (
            <button
              key={full}
              onClick={() => {
                choose('example');
                onOpenRepo(full);
              }}
            >
              <b>{t(name)}</b>
              <span>{full}</span>
            </button>
          ))}
        </div>
        <button
          className="wst-again"
          onClick={() => {
            choose('demo');
            onShow();
          }}
        >
          ▶ {t('Try the 1-minute demo')}
        </button>
        {daily}
        {ready && (
          <button
            className="cx-ready fade-in"
            onClick={() => {
              setText('');
              ready.run();
            }}
          >
            <span className="cr-ic" aria-hidden="true">
              ▶
            </span>
            <span className="cr-t">
              {t('Ready now')}: <b>{ready.label}</b>
            </span>
            <em>{t('opens instantly, no AI needed')}</em>
          </button>
        )}
        <footer className="wst-foot">
          {IOS && !STANDALONE && <p>{t('Keep it: tap Share, then Add to Home Screen.')}</p>}
          <p>
            <button className="link" onClick={() => needsMac('mac')}>
              {t('Bento for Mac')}
            </button>
            {' · '}
            <a href={DOWNLOAD} target="_top">
              {t('About')}
            </a>
            {' · '}
            <a href="https://github.com/lhz56/bento" target="_blank" rel="noopener noreferrer">
              {t('Open source')}
            </a>
          </p>
        </footer>
      </div>
    </div>
  );
}
