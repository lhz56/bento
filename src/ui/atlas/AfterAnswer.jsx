// A project entered here always goes through the GitHub reader. Never route malformed input to Ask.
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { MAX_PROJECTS, projectName } from '../../atlas/following.js';
import { EXAMPLE_PULL, invalidPull, parsePull, PULL_HELP } from '../../atlas/githubLinks.js';
import { follow, useFollowing } from '../../hooks/useFollowing.js';
import { usedFromReadme, usedOnce, WEB } from '../../web.js';
import { seenNow } from '../Showcase.jsx';
import Icon from '../Icons.jsx';

export default function AfterAnswer({
  full,
  number,
  openRepo,
  onUpdates,
  current,
  challenge = false,
  fromCheckout = false,
}) {
  const { list, temporary } = useFollowing();
  const following = list.some((p) => p.full.toLowerCase() === full.toLowerCase());
  const limit = !following && list.length >= MAX_PROJECTS;
  const [show, setShow] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const section = useRef(null);
  const toggle = useRef(null);
  const input = useRef(null);
  const id = useId();
  const track = (action) => {
    if (!challenge) usedOnce(`pull-${action}`);
    else {
      usedOnce(`challenge-${action}`, current);
      if (action === 'follow' || action === 'own-ok') {
        usedOnce('challenge-continue', current);
        if (current === EXAMPLE_PULL) usedFromReadme('next');
      }
      if (current !== EXAMPLE_PULL) return;
    }
    usedFromReadme(action);
  };

  useLayoutEffect(() => {
    if (show) input.current?.focus({ preventScroll: true });
  }, [show]);
  useLayoutEffect(() => {
    section.current?.scrollIntoView({ block: 'nearest' });
  }, [show, error]);

  const submit = async (event) => {
    event.preventDefault();
    const value = text.trim();
    const repo = projectName(value);
    const pull = parsePull(value);
    if (pull?.key.toLowerCase() === current.toLowerCase()) {
      setError('You’re already reading this pull request. Try another one or open the repository.');
      input.current?.focus();
      return;
    }
    if (!repo) {
      setError(invalidPull(value) ? PULL_HELP : 'Enter owner/repo or paste a GitHub link.');
      input.current?.focus();
      return;
    }
    input.current?.blur();
    if (WEB) seenNow();
    if (pull) {
      track('own-pr');
      openRepo(pull.key);
      return;
    }
    track('own');
    const project = await openRepo(repo);
    if (project?.facts) track('own-ok');
  };

  return (
    <section className="after-answer" aria-label="Keep exploring" ref={section}>
      <div className="after-options">
        <button
          type="button"
          ref={toggle}
          aria-expanded={show}
          onClick={() => {
            if (!show) track('own-box');
            setError('');
            setShow(!show);
          }}
        >
          <Icon name="folder" size={17} />
          {fromCheckout ? 'Open another project or PR' : 'Try your own repository'}
        </button>
        <button
          type="button"
          onClick={() => {
            if (following || limit) {
              track(limit ? 'manage' : 'feed');
              onUpdates();
            } else if (follow(full, number)) {
              track('follow');
              requestAnimationFrame(() => section.current?.scrollIntoView({ block: 'nearest' }));
            }
          }}
        >
          <Icon name={following ? 'merge' : limit ? 'gear' : 'plus'} size={16} />
          {following ? 'See what’s changed' : limit ? 'Manage projects' : 'Follow this project'}
        </button>
      </div>
      <div role="status" className="after-status">
        {following && (
          <>
            Following <bdi>{full}</bdi> in Bento{temporary ? ' for this session only' : ''}.
          </>
        )}
        {limit &&
          `You’re following ${MAX_PROJECTS} projects. Unfollow one in Projects to add another.`}
      </div>
      {show && (
        <form
          onSubmit={submit}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            e.preventDefault();
            e.stopPropagation();
            setError('');
            setShow(false);
            toggle.current?.focus();
          }}
        >
          <label htmlFor={id}>GitHub repository or pull request</label>
          <div className="after-input">
            <input
              ref={input}
              id={id}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setError('');
              }}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="go"
              placeholder="github.com/owner/repo"
              aria-invalid={!!error}
              aria-describedby={error ? `${id}-error` : undefined}
            />
            <button type="submit" disabled={!text.trim()}>
              Open
            </button>
          </div>
          {error && (
            <div id={`${id}-error`} role="alert">
              {error}
            </div>
          )}
        </form>
      )}
    </section>
  );
}
