// Explore: take apart any app. Search open source, paste a GitHub link or any website, or pick from shelves of
// popular projects, and see the projects you opened before.
import { useEffect, useRef, useState } from 'react';
import Icon from './Icons.jsx';
import {
  invalidPull,
  otherHost,
  parseOwner,
  parsePull,
  parseRepo,
  PULL_HELP,
} from '../atlas/githubLinks.js';
import Yours, { yoursOf } from './Yours.jsx';
import Toys from './Toys.jsx';
import Updates from './Updates.jsx';
import ChallengePick from './ChallengePick.jsx';
import LocalChangesButton from './LocalChangesButton.jsx';
import { forProjects } from '../atlas/changeChallenges.js';
import { useFollowing } from '../hooks/useFollowing.js';
import { TOUCH } from '../platform.js';
import { t, tx } from '../i18n.js';
import { WEB } from '../web.js';
import { sizeWord, fmtN, langColor } from '../atlas/analyze.js';
import FEATURED from '../atlas-featured.json';

// Shelves are searches, not hand-picked repos, so they're always fresh and always real.
const monthAgo = () => {
  const d = new Date(Date.now() - 30 * 864e5);
  return d.toISOString().slice(0, 10);
};
/** @type {Array<[name: string, query: string | (() => string), icon: string, language?: string, extra?: object]>} */
const SHELVES = [
  ['New this month', () => `created:>${monthAgo()}`, '🆕', null, { stars: '>100' }],
  ['Tiny games', 'topic:game', '🎮', 'javascript', { stars: '>50' }],
  ['To-do apps', 'todo app react', '✓'],
  ['Discord bots', 'discord bot', '🤖', 'python'],
  ['Chrome extensions', 'chrome extension', '🧩', 'javascript'],
  ['Portfolio sites', 'portfolio nextjs', '✦'],
  ['AI chat apps', 'ai chatbot nextjs', '✳'],
  ['Chat apps', 'realtime chat socket.io', '💬'],
  ['Markdown editors', 'markdown editor', '✎'],
  ['CLI tools', 'command line tool', '⌘', 'python'],
  ['Weather apps', 'weather app', '☀'],
];
const PH = [
  'a todo app in React',
  'github.com/pallets/flask',
  'any website, like stripe.com',
  'discord bot',
  'a pomodoro timer',
  'owner/repo',
  'a snake game',
];
// (a website can only be taken apart on the Mac)
const ASK = WEB ? PH.filter((p) => !/website/.test(p)) : PH;
export const parseSite = (s) => {
  const t = String(s || '').trim();
  if (/github\.com/i.test(t) || /\s/.test(t)) return null;
  const m = /^(https?:\/\/)?((?:[\w-]+\.)+[a-z]{2,})(\/\S*)?$/i.exec(t);
  return m ? (m[1] ? t : `https://${t}`) : null;
};
export const parseBlob = (s) => {
  const m = /github\.com\/([\w.-]+\/[\w.-]+)\/(?:blob|tree)\/[^/]+\/(.+?)(?:[?#].*)?$/.exec(
    String(s || '').trim(),
  );
  try {
    return m ? { full: m[1], path: decodeURIComponent(m[2]) } : null;
  } catch {
    return null;
  }
};
export { parseRepo };

export default function Explore({
  top,
  daily,
  api,
  onOpenAt,
  onCompare,
  onOpenSite,
  onOpenRepo,
  onOpenYours,
  onOpenFolder,
  onChanges,
  projects,
  onOpenProject,
  repos,
  loadRepos,
  user,
  onConnectGitHub,
}) {
  const [query, setQuery] = useState('');
  const { list } = useFollowing();
  const [shelf, setShelf] = useState(1);
  const [res, setRes] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [ph, setPh] = useState(0);
  const inp = useRef(null);
  const reqId = useRef(0);
  useEffect(() => {
    loadRepos?.();
    const t = setInterval(() => setPh((p) => p + 1), 3000);
    if (!TOUCH && !list.length) inp.current?.focus();
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loads your repos once, when Explore opens
  }, []);
  const search = async (query, opts = {}) => {
    const id = ++reqId.current;
    setBusy(true);
    setErr(null);
    try {
      const r = await api.ghSearch(query, { limit: 18, ...opts });
      if (id === reqId.current) setRes({ q: query, items: r });
    } catch (e) {
      if (id === reqId.current) setErr(e.message);
    } finally {
      if (id === reqId.current) setBusy(false);
    }
  };
  useEffect(() => {
    if (shelf == null) return;
    const [, query, , language, extra] = SHELVES[shelf];
    search(typeof query === 'function' ? query() : query, {
      stars: '>20',
      size: '<40000',
      language,
      ...(extra || {}),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a shelf searches when you pick it
  }, [shelf]);
  const repo = parseRepo(query);
  const pull = parsePull(query);
  const badPull = invalidPull(query);
  const elsewhere = !repo ? otherHost(query) : null;
  const owner = !repo ? parseOwner(query) : null;
  const site = !repo && !elsewhere && parseSite(query);
  const submit = (e) => {
    e.preventDefault();
    if (badPull || elsewhere) return;
    if (owner) {
      setShelf(null);
      return search(`user:${owner}`);
    }
    const blob = parseBlob(query);
    if (blob && onOpenAt) return onOpenAt(blob.full, blob.path);
    if (repo) return onOpenRepo(repo);
    if (site) return onOpenSite(site);
    if (query.trim()) {
      setShelf(null);
      search(query.trim());
    }
  };

  return (
    <div className="explore">
      <div className="ex-inner">
        {top}
        <div className="hello">{t('Explore')}</div>
        <h1 className="home-h">{tx('Take apart *any* app.')}</h1>
        {WEB ? (
          <>
            <p className="ex-sub">
              {t('See what every part does and how it all fits together, down to the code.')}
            </p>
            <Updates projects={projects} onOpen={onOpenRepo} />
            {daily}
            <Yours projects={yoursOf(projects)} onOpen={onOpenYours || onOpenRepo} />
            {/* (on the web, where to start: three apps that open instantly, the first one lit) */}
            <div className="ex-start">
              <div className="mini-h">{t('Start here · these open instantly')}</div>
              <div className="ex-start-row">
                {Object.entries(FEATURED).map(([k, featured], i) => (
                  <button
                    key={k}
                    className={`ex-start-i ${i === 0 ? 'lit' : ''}`}
                    onClick={() => onOpenRepo(k)}
                  >
                    <img src={featured.meta?.avatar} alt="" />
                    <span>
                      <b>{k.split('/')[1]}</b>
                      <i>{featured.narr?.gist?.one || featured.narr?.gist?.kind || ''}</i>
                    </span>
                    <em aria-hidden="true">→</em>
                  </button>
                ))}
              </div>
            </div>
            <div className="mini-h ex-or">{t('Or paste a project or pull request')}</div>
          </>
        ) : (
          <>
            <p className="ex-sub long">
              {t(
                'Search open source, paste a GitHub project or pull request, or paste any website. Bento shows what every part does, how the parts connect, which outside tools it leans on, and why it was built that way.',
              )}
            </p>
            <p className="ex-sub short">{t('Paste a project, a pull request, or a website.')}</p>
            <Updates projects={projects} onOpen={onOpenRepo} onConnect={onConnectGitHub} />
          </>
        )}

        <form className={`ex-search ${repo || site ? 'is-repo' : ''}`} onSubmit={submit}>
          <span className="ex-ic">{repo ? '⌥' : site ? '◎' : '⌕'}</span>
          <input
            ref={inp}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search or paste a GitHub project or pull request"
            aria-invalid={badPull}
            aria-describedby={badPull ? 'ex-pull-help' : undefined}
            placeholder={`Try “${ASK[ph % ASK.length]}”`}
          />
          <button className="send" disabled={!query.trim() || badPull || !!elsewhere}>
            {repo ? (
              <>
                Take apart <b>{pull ? `#${pull.number}` : repo.split('/')[1]}</b>
              </>
            ) : site ? (
              <>
                Take apart <b>{new URL(site).hostname.replace(/^www\./, '')}</b>
              </>
            ) : (
              'Search'
            )}
            <kbd>↵</kbd>
          </button>
        </form>
        {badPull && (
          <p className="pull-help" id="ex-pull-help" role="status">
            {PULL_HELP}
          </p>
        )}
        {elsewhere && (
          <p className="pull-help" role="status">
            {elsewhere}
          </p>
        )}

        {!query && onChanges && <LocalChangesButton open={onChanges} />}
        {!query && !forProjects(list).length && <ChallengePick onOpen={onOpenRepo} />}
        {!WEB && (
          <div className="site-try">
            <span>or take apart a website you use:</span>
            {['stripe.com', 'airbnb.com', 'wikipedia.org', 'nytimes.com', 'linear.app'].map((d) => (
              <button key={d} onClick={() => onOpenSite(`https://${d}`)}>
                {d}
              </button>
            ))}
          </div>
        )}
        {!WEB && !query && <Toys onOpen={onOpenRepo} />}
        <div className="shelves">
          {SHELVES.map(([shelve, , ic], i) => (
            <button
              key={shelve}
              className={`shelf ${shelf === i ? 'on' : ''}`}
              onClick={() => {
                setShelf(i);
                setQuery('');
              }}
            >
              <span>{ic}</span>
              {shelve}
            </button>
          ))}
        </div>

        <div className="ex-cols">
          <div className="ex-results">
            <div className="mini-h">
              {shelf != null
                ? `${SHELVES[shelf][0].toLowerCase()} · small enough to read`
                : `results for “${res?.q || query}”`}
              {busy && (
                <span className="lens-spin" style={{ display: 'inline-block', marginLeft: 8 }} />
              )}
            </div>
            {err && <div className="story-err">{err}</div>}
            {!res &&
              !err &&
              Array.from({ length: 5 }, (_, i) => (
                <div key={i} className="spec ghost">
                  <span className="spec-av" />
                  <div className="spec-main">
                    <div className="shimmer" style={{ width: '40%' }} />
                    <div className="shimmer short" />
                  </div>
                </div>
              ))}
            {res?.items.length === 0 && (
              <div className="muted pad">Nothing found. Try fewer words.</div>
            )}
            <div className={busy ? 'faded' : ''}>
              {res?.items.map((item) => (
                <button key={item.full} className="spec" onClick={() => onOpenRepo(item.full)}>
                  <img
                    className="spec-av"
                    src={`https://avatars.githubusercontent.com/${item.owner}?s=72`}
                    alt=""
                    onError={(e) => {
                      e.currentTarget.style.visibility = 'hidden';
                    }}
                  />
                  <div className="spec-main">
                    <div className="spec-name">
                      <span className="muted">{item.owner}/</span>
                      {item.full.split('/')[1]}
                    </div>
                    {item.description && <div className="spec-desc">{item.description}</div>}
                    <div className="spec-meta">
                      {item.language && (
                        <span>
                          <span className="ldot" style={{ background: langColor(item.language) }} />
                          {item.language}
                        </span>
                      )}
                      <span>★ {fmtN(item.stars)}</span>
                      {item.size != null && (
                        <span
                          className={`sz sz-${item.size < 600 ? 0 : item.size < 6000 ? 1 : item.size < 60000 ? 2 : 3}`}
                        >
                          {sizeWord(item.size)}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="spec-go">
                    {projects.some((x) => x.full === item.full) ? (
                      <>
                        Open again <span>→</span>
                      </>
                    ) : (
                      <>
                        Take apart <span>→</span>
                      </>
                    )}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <aside className="ex-side" aria-label="Your projects">
            {!WEB && Object.keys(FEATURED).length > 0 && (
              <div className="ex-box feat">
                <div className="mini-h">ready instantly</div>
                {Object.entries(FEATURED).map(([k, featured]) => (
                  <button key={k} className="feat-i" onClick={() => onOpenRepo(k)}>
                    <img src={featured.meta?.avatar} alt="" />
                    <span>
                      <b>{k.split('/')[1]}</b>
                      <i>{featured.narr?.gist?.kind || ''}</i>
                    </span>
                    <em>→</em>
                  </button>
                ))}
              </div>
            )}
            {projects.filter((p) => p.kind === 'github' || p.kind === 'local').length > 1 && (
              <button className="cmp-cta" onClick={onCompare}>
                <span>⇄</span>
                <b>Compare two apps</b>
                <i>Same job, different choices</i>
              </button>
            )}
            {projects.length > 0 && (
              <div className="ex-box">
                <div className="mini-h">taken apart before</div>
                {projects.slice(0, 6).map((p) => (
                  <button key={p.key} className="ex-proj" onClick={() => onOpenProject(p)}>
                    <span className="ldot" style={{ background: langColor(p.lang) }} />
                    {p.name}
                  </button>
                ))}
              </div>
            )}
            {!WEB && (
              <div className="ex-box">
                <div className="mini-h">your own code</div>
                {!api?.remote && (
                  <button className="ex-proj strong" onClick={onOpenFolder}>
                    <span className="ex-pi">
                      <Icon name="folder" size={14} />
                    </span>
                    Open a folder on this Mac…
                  </button>
                )}
                {user && !repos && <div className="muted small pad">Loading your repos…</div>}
                {!user && (
                  <div className="muted small ex-gh">
                    Your GitHub repos, private ones too, can show up here.{' '}
                    {onConnectGitHub && (
                      <button className="link small" onClick={onConnectGitHub}>
                        Connect GitHub →
                      </button>
                    )}
                  </div>
                )}
                {(repos || []).slice(0, 12).map((repo) => (
                  <button
                    key={repo.nameWithOwner}
                    className="ex-proj"
                    onClick={() => onOpenRepo(repo.nameWithOwner)}
                  >
                    <span
                      className="ldot"
                      style={{ background: langColor(repo.primaryLanguage?.name) }}
                    />
                    {repo.name}
                    {repo.isPrivate && <span className="priv">private</span>}
                  </button>
                ))}
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
