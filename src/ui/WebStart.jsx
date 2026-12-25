// Learn on the web version: where the demo (Showcase.jsx) ends, and where someone who has seen it
// starts. A box for any GitHub project, and a few to open with one press.
import { useEffect, useRef, useState } from 'react';
import { api } from '../bridge.js';
import { bestBuiltin, projectNames, namesALesson } from '../findProject.js';
import { t } from '../i18n.js';
import { DOWNLOAD, needsMac, used } from '../web.js';
import { invalidPull, otherHost, parseOwner, parsePull, PULL_HELP } from '../atlas/githubLinks.js';
import { forProjects } from '../atlas/changeChallenges.js';
import { useFollowing } from '../hooks/useFollowing.js';
import ChallengePick from './ChallengePick.jsx';
import { parseBlob, parseRepo, parseSite } from './Explore.jsx';
import { seenNow } from './Showcase.jsx';
import Yours, { yoursOf } from './Yours.jsx';
import Updates from './Updates.jsx';
import '../styles/app/eli5.css';

// projects you know, to open with one press
const KNOWN = [
  [
    'xai-org/x-algorithm',
    'Your X feed',
    'who picks the posts?',
    'M6 4.5h12a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-6.5L7 20v-4H6a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2ZM8.5 10.3h.01M12 10.3h.01M15.5 10.3h.01',
  ],
  [
    'CompVis/stable-diffusion',
    'AI that draws',
    'how, exactly?',
    'M20.5 3.5 10.5 13M8 13.5a3 3 0 0 1 3 3c0 2.5-2 4-7.5 4 1.8-1.2 1.5-2 1.5-4a3 3 0 0 1 3-3Z',
  ],
  [
    'signalapp/libsignal',
    'Private messages',
    'can anyone else read them?',
    'M6 11h12v9H6ZM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 14.5v2',
  ],
];

const IOS = /iPhone|iPad/.test(navigator.userAgent);
const STANDALONE =
  matchMedia('(display-mode: standalone)').matches || /** @type {any} */ (navigator).standalone;

/**
 * The best-known projects of the person or team whose GitHub page was pasted.
 * @param {string | null} owner @returns {{ items: any[] | null, error: string | null }}
 */
function useTheirs(owner) {
  const [got, setGot] = useState(
    /** @type {{ owner: string | null, items: any[] | null, error: string | null }} */ ({
      owner: null,
      items: null,
      error: null,
    }),
  );
  useEffect(() => {
    if (!owner) return undefined;
    let live = true;
    // (typed by hand, it changes with every letter: asked once it's been still a moment)
    const timer = setTimeout(() => {
      api
        .ghSearch(`user:${owner}`, { limit: 6 })
        .then((items) => live && setGot({ owner, items, error: null }))
        .catch(
          (e) =>
            live &&
            setGot({
              owner,
              items: /\(422\)/.test(e.message) ? [] : null,
              error: /\(422\)/.test(e.message) ? null : e.message,
            }),
        );
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [owner]);
  return got.owner === owner ? got : { items: null, error: null };
}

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
  const { list } = useFollowing();
  const known = KNOWN.filter(([full]) => !yours.some((p) => p.full === full));
  const [text, setText] = useState('');
  const box = useRef(null);
  const value = text.trim();
  const repo = parseRepo(value);
  const badPull = invalidPull(value);
  const elsewhere = !repo ? otherHost(value) : null;
  const owner = !repo ? parseOwner(value) : null;
  const theirs = useTheirs(owner);
  const site = !repo && !elsewhere && parseSite(value);
  const ready =
    !repo &&
    !badPull &&
    !elsewhere &&
    !owner &&
    !site &&
    value.length > 5 &&
    !projectNames(value).some((n) => !namesALesson(n, builtins))
      ? bestBuiltin(value, builtins)
      : null;
  const go = (e) => {
    e.preventDefault();
    if (!value || badPull || elsewhere || owner) return box.current?.focus();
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
          {t('Take it apart, see how it works, then break it. Made for people who’ve never coded.')}
        </p>
        <form className={`wst-box ${repo ? 'is-repo' : ''}`} onSubmit={go}>
          <input
            ref={box}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t('Paste a link from GitHub')}
            aria-label={t('A GitHub link, or a question')}
            aria-invalid={badPull}
            aria-describedby={badPull ? 'web-pull-help' : undefined}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
          />
          <button className="wst-go" disabled={!value || badPull || !!elsewhere || !!owner}>
            {parsePull(value) ? t('Review') : repo ? t('Open') : t('Go')}
          </button>
        </form>
        {badPull && (
          <p className="pull-help" id="web-pull-help" role="status">
            {PULL_HELP}
          </p>
        )}
        {elsewhere && (
          <p className="pull-help" role="status">
            {elsewhere}
          </p>
        )}
        {owner && (
          <div className="wst-theirs" role="status">
            {theirs.error ? (
              <p className="pull-help">{theirs.error}</p>
            ) : !theirs.items ? (
              <p className="pull-help">
                {t('Looking for projects by')} {owner}…
              </p>
            ) : !theirs.items.length ? (
              <p className="pull-help">
                {owner} {t('has no public projects on GitHub.')}
              </p>
            ) : (
              <>
                <p className="pull-help">
                  {t('Pick a project by')} <b>{owner}</b>
                </p>
                <div className="wst-known">
                  {theirs.items.map((r) => (
                    <button
                      key={r.full}
                      type="button"
                      onClick={() => {
                        choose('paste');
                        setText('');
                        onOpenRepo(r.full);
                      }}
                    >
                      <b>{r.full.split('/')[1]}</b>
                      <span>{r.description || r.language || r.full}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        <Updates projects={projects} onOpen={onOpenRepo} compact />
        <Yours projects={yours} onOpen={onOpenYours || onOpenRepo} />
        <div className="wst-known wst-toys">
          {known.map(([full, name, what, icon], i) => (
            <button
              key={full}
              onClick={() => {
                choose('example');
                onOpenRepo(full);
              }}
            >
              <i style={{ '--c': `var(--e5-${i + 1})` }}>
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <path d={icon} />
                </svg>
              </i>
              <b>{t(name)}</b>
              <span>{t(what)}</span>
            </button>
          ))}
        </div>
        {!forProjects(list).length && (
          <ChallengePick onOpen={onOpenRepo} onChoose={() => choose('example')} />
        )}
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
