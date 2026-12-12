// What's changed on Explore and Learn. Each entry opens the same walkthrough as pasting the PR link.
// Names, titles, filters and read history stay here. Usage counts have fixed names only.
import { useRef, useState, useEffect } from 'react';
import { feedItems, MAX_PROJECTS, projectName } from '../atlas/following.js';
import { forProjects } from '../atlas/changeChallenges.js';
import ChallengePick from './ChallengePick.jsx';
import {
  follow,
  readChanges,
  refreshChanges,
  retryChanges,
  unfollow,
  useChanges,
} from '../hooks/useFollowing.js';
import { used, usedOnce, WEB } from '../web.js';
import { api } from '../bridge.js';
import GitHubToken from './atlas/GitHubToken.jsx';
import Icon from './Icons.jsx';
import '../styles/app/71-updates.css';

const STARTERS = ['lhz56/bento', 'react/react', 'vercel/next.js'];
const dateLabel = (ms) => {
  const minutes = Math.floor((Date.now() - ms) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  const then = new Date(ms);
  return then.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(then.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
  });
};

function Projects({ list, projects, onAdded, focusManage }) {
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const picker = useRef(null);
  const limit = list.length >= MAX_PROJECTS;
  const names = new Set(list.map((p) => p.full.toLowerCase()));
  const choices = [
    ...projects.filter((p) => p.kind === 'github' || p.kind === 'pull').map((p) => p.full),
    ...STARTERS,
  ]
    .filter((full) => {
      if (!full || projectName(full) !== full || names.has(full.toLowerCase())) return false;
      names.add(full.toLowerCase());
      return true;
    })
    .slice(0, 3);
  const add = (text) => {
    const full = projectName(text);
    setNote('');
    if (!full) {
      setError('Enter owner/name or a GitHub project or pull request link.');
      picker.current?.focus();
    } else if (!follow(full)) {
      setError(`You’re already following ${full}.`);
      picker.current?.focus();
    } else {
      setInput('');
      setError('');
      setNote(`Following ${full}.`);
      onAdded(full);
      // A chosen suggestion disappears. Keep Escape and Tab inside the picker, but leave a
      // typist in the input when there is still room to paste another project.
      if (document.activeElement !== picker.current || list.length + 1 === MAX_PROJECTS)
        focusManage();
    }
  };
  return (
    <div className="updates-projects">
      <p>
        Pick up to {MAX_PROJECTS} GitHub projects. Open any merge for a walkthrough. Your list stays
        on this device and your GitHub notifications stay the same.
      </p>
      {!limit && (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              add(input);
            }}
          >
            <input
              ref={picker}
              value={input}
              aria-label="Project to follow"
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              placeholder="owner/name"
              aria-invalid={!!error}
              onChange={(e) => {
                setInput(e.target.value);
                setError('');
                setNote('');
              }}
            />
            <button type="submit" disabled={!input.trim()}>
              Follow
            </button>
          </form>
          {!input && (
            <div className="updates-suggestions">
              {choices.map((full) => (
                <button key={full} aria-label={`Follow ${full}`} onClick={() => add(full)}>
                  <Icon name="plus" size={15} /> <bdi>{full}</bdi>
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <span className="updates-sr" role="status">
        {note}
      </span>
      {list.map(({ full }) => (
        <div key={full} className="updates-followed">
          <bdi>{full}</bdi>
          <button
            aria-label={`Unfollow ${full}`}
            onClick={() => {
              setError('');
              setNote(`Stopped following ${full}.`);
              unfollow(full);
              focusManage();
            }}
          >
            Unfollow
          </button>
        </div>
      ))}
      {limit && <p>Unfollow a project to make room for another.</p>}
    </div>
  );
}

function Trouble({ failed, onConnect, focusManage }) {
  if (!failed.length) return null;
  const access = failed.some((p) => ['private', '404'].includes(p.error));
  const rate = failed.some((p) => p.error === 'rate');
  return (
    <div className="updates-trouble">
      <div role="status">
        {failed.map((p) => (
          <p key={p.full}>
            <bdi>{p.full}</bdi>
            {' · '}
            {p.error === 'rate'
              ? 'GitHub’s hourly limit was reached. Try again later.'
              : ['404', 'private'].includes(p.error)
                ? 'Check the project name and your GitHub access.'
                : 'Couldn’t load changes. Check your connection.'}
          </p>
        ))}
      </div>
      {(access || rate) && WEB && (
        <details>
          <summary>GitHub access</summary>
          <GitHubToken
            pull
            onSaved={() => {
              focusManage();
              used('updates-access');
            }}
          />
        </details>
      )}
      {access &&
        !WEB &&
        (api.remote ? (
          <p>Check the GitHub sign-in on your paired computer.</p>
        ) : (
          <button onClick={onConnect}>Connect GitHub</button>
        ))}
      <button
        onClick={() => {
          focusManage();
          retryChanges(failed);
        }}
      >
        Try again
      </button>
    </div>
  );
}

// Keep a reader's filter and place on the way back from a walkthrough, for this tab only.
let back = null;
export default function Updates({ projects = [], onOpen, compact = false, onConnect = null }) {
  const { list, results, temporary } = useChanges();
  const [manage, setManage] = useState(
    () =>
      WEB &&
      !compact &&
      !list.length &&
      new URLSearchParams(location.search).get('updates') === '1',
  );
  const [filter, setFilter] = useState(() => back?.filter || '');
  const [limit, setLimit] = useState(() => back?.limit || 3);
  const panel = useRef(null);
  const toggle = useRef(null);
  const focusManage = () =>
    toggle.current?.focus({ preventScroll: !document.activeElement?.matches(':focus-visible') });
  const active = list.some((p) => p.full === filter) ? filter : '';
  const selected = list.filter((p) => !active || active === p.full);
  const busy = selected.some((p) => !results[p.full]);
  const disabled = selected.filter((p) => results[p.full]?.pullsDisabled);
  const failed = selected
    .filter((p) => results[p.full]?.error)
    .map((p) => ({ full: p.full, error: results[p.full].error }));
  const rows = feedItems(selected, results);
  const limited = selected.some((p) => results[p.full]?.limited);
  const unread = rows.filter((p) => p.unread).length;
  const since = Date.now() - 86_400_000;
  const today = rows.filter((p) => p.mergedAt > since).length;
  const summary = unread
    ? `${unread} unread`
    : busy
      ? 'Checking…'
      : rows.length && !failed.length
        ? 'All read'
        : '';
  const oneProject = selected.length === 1;
  const choose = (full) => {
    setFilter(full);
    setLimit(3);
  };
  const toggleProjects = () => {
    if (!manage) used('updates-manage');
    setManage(!manage);
  };
  useEffect(() => {
    if (!WEB || compact) return;
    const url = new URL(location.href);
    if (url.searchParams.get('updates') !== '1') return;
    url.searchParams.delete('updates');
    history.replaceState(history.state, '', url);
    used('updates-arrive');
  }, [compact]);
  useEffect(() => {
    if (!back || !panel.current) return;
    const last = back;
    back = null;
    const entry = last.challenge
      ? panel.current.querySelector('.change-play')
      : [...panel.current.querySelectorAll('.updates-item')].find(
          (el) => el.dataset.key === last.key,
        );
    if (entry) {
      entry.focus({ preventScroll: true });
      entry.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  }, []);
  useEffect(() => {
    if (rows.length) usedOnce('updates-shown');
    if (unread) usedOnce('updates-unread');
  }, [rows.length, unread]);
  if (!list.length && compact && !manage) return null;
  const hasProjects = list.length > 0;
  return (
    <section
      className={`updates${!hasProjects && !manage ? ' is-empty' : ''}`}
      aria-label="What’s changed"
      ref={panel}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && manage) {
          e.stopPropagation();
          setManage(false);
          focusManage();
        }
      }}
    >
      <div className="updates-head">
        <Icon name="merge" size={21} />
        <h2>What’s changed</h2>
        {hasProjects && (
          <span className="updates-count" role="status">
            {summary}
            {!!today && (
              <span>
                {summary && ' · '}
                {today} merged in the last 24h
              </span>
            )}
          </span>
        )}
        <div className="updates-actions">
          {hasProjects && (
            <button
              className="updates-refresh"
              aria-label="Refresh changes"
              title="Refresh changes"
              disabled={busy}
              onClick={() => {
                used('updates-refresh');
                focusManage();
                refreshChanges();
              }}
            >
              <Icon name="refresh" size={17} />
            </button>
          )}
          <button
            className="updates-manage"
            aria-expanded={manage}
            ref={toggle}
            onClick={toggleProjects}
          >
            <Icon name={manage ? 'tick' : hasProjects ? 'gear' : 'plus'} size={16} />
            {manage ? 'Done' : hasProjects ? 'Projects' : 'Follow projects'}
          </button>
        </div>
      </div>
      {manage && (
        <Projects list={list} projects={projects} onAdded={choose} focusManage={focusManage} />
      )}
      {temporary && (
        <p className="updates-note" role="status">
          Storage is full or blocked. Changes will last for this session only.
        </p>
      )}
      {hasProjects && (
        <>
          <div className="updates-filters">
            {list.length > 1 ? (
              <select
                aria-label="Filter changes by project"
                value={active}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">All projects ({list.length})</option>
                {list.map((p) => {
                  const n = results[p.full]?.merges?.filter(
                    (row) => !p.read.includes(row.number),
                  ).length;
                  return (
                    <option key={p.full} value={p.full}>
                      {p.full}
                      {n ? ` · ${n} unread` : ''}
                    </option>
                  );
                })}
              </select>
            ) : (
              <bdi>{list[0].full}</bdi>
            )}
            {!!unread && !busy && (
              <button
                className="updates-read"
                onClick={() => {
                  panel.current?.querySelector('.updates-item')?.focus({ preventScroll: true });
                  readChanges(rows);
                  used('updates-read');
                }}
              >
                {active && list.length > 1
                  ? 'Mark project read'
                  : failed.length
                    ? 'Mark loaded read'
                    : 'Mark all read'}
              </button>
            )}
          </div>
          {!manage && (
            <ChallengePick
              feed
              items={forProjects(selected)}
              onOpen={onOpen}
              onChoose={() => {
                back = { filter: active, limit, challenge: true };
              }}
            />
          )}
          <Trouble failed={failed} onConnect={onConnect} focusManage={focusManage} />
          {!!disabled.length && (
            <div className="updates-note">
              <div role="status">
                {oneProject
                  ? 'Pull requests are turned off.'
                  : disabled.map(({ full }) => (
                      <p key={full}>
                        <bdi>{full}</bdi> has pull requests turned off.
                      </p>
                    ))}
              </div>
              {!manage && (
                <button
                  onClick={() => {
                    focusManage();
                    toggleProjects();
                  }}
                >
                  {list.length < MAX_PROJECTS ? 'Choose another project' : 'Manage projects'}
                </button>
              )}
            </div>
          )}
          {busy && !rows.length && (
            <div className="updates-loading" aria-hidden="true">
              <div className="shimmer" />
              <div className="shimmer" />
            </div>
          )}
          {!busy && !rows.length && !failed.length && !disabled.length && (
            <p className="updates-note" role="status">
              No recent merges here. New pull requests appear once they merge.
            </p>
          )}
          {rows.slice(0, limit).map((row) => {
            const key = `${row.full}/pull/${row.number}`;
            const time = new Date(row.mergedAt);
            return (
              <button
                key={key}
                data-key={key}
                data-number={row.number}
                className={`updates-item${row.unread ? ' unread' : ''}`}
                onClick={() => {
                  back = { filter: active, limit, key };
                  used('updates-open');
                  onOpen(key);
                }}
              >
                <span className="updates-dot" aria-hidden="true" />
                <span className="updates-summary">
                  <span className="updates-meta">
                    <span className="updates-sr">{row.unread ? 'Unread. ' : 'Read. '}</span>
                    <bdi className={oneProject ? 'updates-sr' : ''}>{row.full}</bdi>{' '}
                    <span>#{row.number}</span>
                    <time dateTime={time.toISOString()} title={time.toLocaleString()}>
                      <span className={oneProject ? '' : 'updates-sr'}>Merged </span>
                      {dateLabel(row.mergedAt)}
                    </time>
                  </span>
                  <bdi className="updates-title" dir="auto">
                    {row.title}
                  </bdi>
                </span>
                <Icon name="chevron" size={17} />
              </button>
            );
          })}
          {(rows.length > 3 || limited) && (
            <div className="updates-bottom">
              {rows.length > 3 && (
                <button onClick={() => setLimit(rows.length > limit ? limit + 6 : 3)}>
                  {rows.length > limit
                    ? `Show ${Math.min(rows.length - limit, 6)} more`
                    : 'Show less'}
                  <Icon name={rows.length > limit ? 'down' : 'up'} size={14} />
                </button>
              )}
              {limited && <small>From the 30 most recently updated closed PRs per project.</small>}
            </div>
          )}
        </>
      )}
    </section>
  );
}
