// The web version, on a GitHub project it couldn't find: if it's private, a read-only GitHub token opens it. The
// token stays in this browser and goes only to GitHub (web/github.js). Settings can forget it.
import { useState } from 'react';
import { used } from '../../web.js';
import { NEW_TOKEN, getToken, looksLikeToken, setToken } from '../../web/github.js';

/** @param {{ onSaved: () => void, pull?: boolean, limit?: boolean }} props (limit: this connection's hourly share is used up) */
export default function GitHubToken({ onSaved, pull = false, limit = false }) {
  const had = !!getToken();
  const access = 'Allow read access to Pull requests and Contents for this repository.';
  const [open, setOpen] = useState(!had);
  const [value, setValue] = useState('');
  const ok = looksLikeToken(value);
  const save = (e) => {
    e.preventDefault();
    if (!ok) return;
    setToken(value);
    used('gh-token');
    onSaved();
  };
  if (!open)
    return (
      <div className="ght">
        <span>You’ve added a GitHub token.</span>
        {pull && <span>{access}</span>}
        <button type="button" className="link" onClick={() => setOpen(true)}>
          Use a different one
        </button>
      </div>
    );
  return (
    <form className="ght" onSubmit={save}>
      <b>
        {limit
          ? 'Don’t want to wait? Add a GitHub token'
          : pull
            ? 'Add a GitHub token'
            : 'Private? Add a GitHub token'}
      </b>
      <span>
        {limit
          ? 'Free, and it gives you your own, much bigger limit. No permissions needed.'
          : pull
            ? access
            : 'Read-only, for the repos you choose.'}{' '}
        <a href={NEW_TOKEN} target="_blank" rel="noopener noreferrer">
          Make one on GitHub ↗
        </a>
      </span>
      <div className="ght-row">
        <input
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="github_pat_…"
          aria-label="Your GitHub token"
          autoComplete="off"
          spellCheck={false}
        />
        <button className="btn tiny" disabled={!ok}>
          Open it
        </button>
      </div>
      <em>It stays in this browser and is only ever sent to GitHub.</em>
    </form>
  );
}
