// What shows while a project is being brought in and taken apart.
import { useState, useEffect } from 'react';
import { WEB, aiReady, used } from '../../web.js';
import { AskedBanner } from './AskBar.jsx';
import GitHubToken from './GitHubToken.jsx';
import Block from './eli5/Block.jsx';
import '../../styles/app/eli5.css';

const SHUT = Array.from({ length: 4 }, () => ({ name: '' }));

export function AtlasLoading({
  atlas,
  facts,
  onRetry,
  onBig,
  asked,
  onIdeaInstead,
  onOpenRepo,
  simple,
  block = false,
}) {
  const steps = [
    ['clone', WEB ? 'Bringing the code into your browser' : 'Bringing the code onto your Mac'],
    ['read', 'Reading every file and following the imports'],
    ['narr', WEB && !aiReady() ? 'Drawing the picture' : 'Asking your model to explain it'],
  ];
  const real = facts ? 2 : atlas.status === 'cloning' ? 0 : atlas.status === 'reading' ? 1 : 2;
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (at >= real) return;
    const t = setTimeout(() => setAt((x) => x + 1), 480);
    return () => clearTimeout(t);
  }, [at, real]);
  // GitHub's hourly limit: try again by itself a moment after it lifts, while this stays open
  const retryAt = atlas.status === 'error' ? atlas.retryAt : null;
  useEffect(() => {
    if (!retryAt) return undefined;
    const t = setTimeout(onRetry, Math.max(retryAt - Date.now(), 0) + 3000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one try per lifted limit; onRetry is new each render
  }, [retryAt]);
  const counts = facts && {
    files: facts.totals.code,
    lines: facts.totals.lines,
    links: facts.files.reduce((a, f) => a + (f.imp?.length || 0), 0),
    outside: new Set(facts.files.flatMap((f) => f.ext || [])).size,
  };
  // ELI5: the project, still shut, while its code is on the way (anything that goes wrong is said as before)
  if (block && !['big', 'error'].includes(atlas.status)) {
    const pct = atlas.progress?.phase !== 'cached' && at === 0 ? atlas.progress?.pct : null;
    return (
      <div className="atlas is-e5 e5-wait">
        <h1 className="sr-only">Reading {atlas.name}</h1>
        <p className="e5-wait-n" aria-hidden="true">
          {atlas.name.split('/').pop()}
        </p>
        <div className="e5-room">
          <Block
            parts={SHUT}
            open={false}
            busy={
              at === 0
                ? `Fetching it${pct == null ? '…' : ` · ${pct}%`}`
                : at === 1
                  ? 'Looking inside…'
                  : 'Ready to take apart'
            }
          />
        </div>
        {simple && <p className="e5-like">{simple}</p>}
      </div>
    );
  }
  return (
    <div className="atlas-loading">
      {asked && <AskedBanner asked={asked} atlas={atlas} onIdeaInstead={onIdeaInstead} waiting />}
      <h1 className="sr-only">Reading {atlas.name}</h1>
      <div className="al-name" aria-hidden="true">
        {atlas.name}
      </div>
      {/* (something worth reading while a big project comes in) */}
      {simple && atlas.status !== 'error' && <p className="analogy al-simple">{simple}</p>}
      {atlas.status === 'big' ? (
        <div className="big-warn">
          <b>This one is huge.</b> GitHub lists {atlas.meta?.full} at{' '}
          {(atlas.meta.size / 1024 / 1024).toFixed(1)} GB with its whole history. Bento only
          downloads the latest version, but that can still take a few minutes and real disk space.
          <div className="big-acts">
            <button className="btn" onClick={onBig}>
              Take it apart anyway
            </button>
            <span className="muted small">or try a “bite-size” project in Explore</span>
          </div>
        </div>
      ) : atlas.status === 'error' ? (
        <div className="story-err">
          <b>Couldn’t open it.</b> {atlas.error}
          {atlas.suggest && onOpenRepo && (
            <p className="al-suggest">
              Did you mean{' '}
              <button
                className="link"
                onClick={() => {
                  used('repo-suggest-open');
                  onOpenRepo(atlas.suggest);
                }}
              >
                {atlas.suggest}
              </button>
              ?
            </p>
          )}
          <div>
            <button className="btn tiny" onClick={onRetry}>
              Try again
            </button>
          </div>
          {WEB &&
            atlas.src?.kind === 'github' &&
            (retryAt || /on GitHub/.test(atlas.error || '')) && (
              <GitHubToken onSaved={onRetry} limit={!!retryAt} />
            )}
        </div>
      ) : (
        <div className="al-steps">
          {steps.map(([k, label], i) => (
            <div key={k} className={`al-step ${i < at ? 'done' : i === at ? 'now' : ''}`}>
              <span className="al-dot">{i < at ? '✓' : ''}</span>
              {label}
              {i === 0 && at === 0 && atlas.progress?.pct != null && (
                <span className="al-pct">
                  {atlas.progress.phase === 'cached' ? 'already here' : `${atlas.progress.pct}%`}
                </span>
              )}
              {i === 1 && at >= 1 && counts && (
                <span className="al-pct">
                  {counts.files.toLocaleString()} files · {counts.lines.toLocaleString()} lines ·{' '}
                  {counts.links.toLocaleString()} imports followed · {counts.outside} outside
                  packages
                </span>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="al-ghost">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="alg-band">
            <div className="shimmer" style={{ width: 90 }} />
            {Array.from({ length: 6 + i }, (_, j) => (
              <span
                key={j}
                className="alg-peb"
                style={{ animationDelay: `${(i * 6 + j) * 40}ms` }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
