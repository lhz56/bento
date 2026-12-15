// One short, playable question from a real merge. The excerpts ship with Bento.
// Only opening the full walkthrough contacts GitHub.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  changes,
  challengePath,
  forProjects,
  keyOf,
  nameOf,
  pickChange,
} from '../../atlas/changeChallenges.js';
import { highlights, hunksOf } from '../../atlas/pullWalk.js';
import { useFollowing } from '../../hooks/useFollowing.js';
import { markSolved, useSolvedChanges } from '../../hooks/useSolvedChanges.js';
import { DOWNLOAD, used, usedFromReadme, usedOnce, WEB } from '../../web.js';
import { challengeAttempt } from '../../web/changeReturns.js';
import example from '../../web/pull-example.json';
import Icon from '../Icons.jsx';
import AfterAnswer from './AfterAnswer.jsx';
import Share from './ShareChange.jsx';

// The original two-line bug hunt uses the deleted lines in render order.
const lines = example.files.map((file) => {
  const rows = hunksOf(file.patch)[0].rows;
  const before = rows.find((row) => row.sign === '-');
  const fix = file.p.endsWith('/Tests.jsx')
    ? highlights(rows).get(rows.find((row) => row.sign === '+'))
    : null;
  return { file: file.p.split('/').pop(), line: before.old, code: before.text.trim(), fix };
});
const [left, change, right] = lines.find((option) => option.fix).fix;

// Just the tokens in the excerpts. No editor, language runtime or HTML injection.
export function snippet(code) {
  return code
    .split(
      /('[^'\n]*'|"[^"\n]*"|\b(?:const|if|in|let|else|func|typeof|return|from|import|true|undefined)\b|\?\?=?|&&|Tests|\.\w+|\b\d+\b)/g,
    )
    .map((part, i) => {
      if (i % 2 === 0) return part;
      const color = /^['"]/.test(part)
        ? 'str'
        : /^\d/.test(part)
          ? 'num'
          : part.startsWith('.')
            ? 'prop'
            : 'kw';
      return (
        <span key={i} style={{ color: `var(--syn-${color})` }}>
          {color === 'prop' && <wbr />}
          {part}
        </span>
      );
    });
}

export default function ChangeChallenge({ item, solved, openRepo, openRepoAt, onUpdates }) {
  const [choice, setChoice] = useState(null);
  const feedback = useRef(null);
  const heading = useRef(null);
  const { list } = useFollowing();
  const progress = useSolvedChanges();
  const complete = progress.length === changes.length;
  const key = keyOf(item);
  const crash = item.id === 'bento-tests';
  const followed = forProjects(list);
  const pool = followed.some((c) => c !== item && !progress.includes(c.id)) ? followed : changes;
  const next = pickChange(pool, progress, item);
  const track = (action) => {
    usedOnce(`challenge-${action}`, key);
    if (crash) usedFromReadme(action);
  };

  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!WEB) return;
    document.title = `${nameOf(item)} · ${item.title} · Bento`;
    return () => {
      document.title = 'Bento';
    };
  }, [item]);
  useLayoutEffect(() => {
    if (choice != null) feedback.current?.scrollIntoView({ block: 'nearest' });
  }, [choice, solved]);
  useEffect(() => {
    usedOnce('challenge-start', key);
    if (crash) usedFromReadme('start');
  }, [key, crash]);
  const answer = (i) => {
    if (solved) return;
    if (WEB && choice == null) challengeAttempt(item.id, used);
    setChoice(i);
    track('check');
    if (i !== item.correct) return track('hint');
    track('solved');
    if (progress.length === changes.length - 1 && !progress.includes(item.id))
      usedOnce('challenge-complete');
    markSolved(item.id);
    openRepo(key, { challenge: 'solved' });
  };

  return (
    <div className="pull-page">
      <div className="crash-challenge">
        <div className="change-head">
          <div className="crash-byline">
            <Icon name="pull" size={17} /> {nameOf(item)} #{item.number}
          </div>
          <Share
            challenge
            link={new URL(challengePath(item), DOWNLOAD).href}
            title={`${nameOf(item)} · ${item.title}`}
          />
        </div>
        <h1 ref={heading} tabIndex={-1}>
          {item.title}
        </h1>
        <p>{item.prompt}</p>
        {!crash && (
          <div className="change-snippet">
            <span>
              {item.path.split('/').pop()} · Line {item.line}
            </span>
            <code dir="ltr">{snippet(item.code)}</code>
          </div>
        )}
        <div
          className={crash ? 'crash-choices' : 'crash-choices change-choices'}
          role="group"
          aria-label={crash ? 'Pick a line' : 'Choose an answer'}
        >
          {(crash ? lines.map((line) => line.code) : item.choices).map((value, i) => {
            const active = solved ? i === item.correct : choice === i;
            return (
              <button
                key={i}
                type="button"
                aria-pressed={active}
                aria-disabled={solved}
                tabIndex={solved && !active ? -1 : undefined}
                className={active ? (solved ? 'solved' : 'retry') : ''}
                onClick={() => answer(i)}
              >
                <span className="crash-letter" aria-hidden="true">
                  {active && solved ? <Icon name="tick" size={18} /> : 'ABC'[i]}
                </span>
                {crash ? (
                  <span>
                    <span className="crash-file">
                      {lines[i].file} · Line {lines[i].line}
                    </span>
                    <code dir="ltr">{snippet(value)}</code>
                  </span>
                ) : (
                  <span>
                    {value.split('/').map((part, index) => (
                      <span key={index}>
                        {index > 0 && (
                          <>
                            /<wbr />
                          </>
                        )}
                        {part}
                      </span>
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="crash-answer" role="status" aria-atomic="true" ref={feedback}>
          {solved ? (
            <>
              <strong>That’s right.</strong>{' '}
              {crash ? (
                <>
                  Reading <code>.cases</code> fails when <code>lesson.tests</code> is missing. The{' '}
                  <code>?</code> skips that lookup so <code>|| []</code> gives Bento an empty list.
                  <code className="crash-fix" dir="ltr">
                    {left.trimStart()}
                    <mark>{change}</mark>
                    {right}
                  </code>
                </>
              ) : (
                item.why
              )}
              <span className="change-progress">
                {complete
                  ? `All ${changes.length} solved`
                  : `${progress.length} of ${changes.length} solved`}
                <span aria-hidden="true">
                  {changes.map(({ id }, i) => (
                    <i key={id} className={i < progress.length ? 'filled' : ''} />
                  ))}
                </span>
              </span>
            </>
          ) : choice != null ? (
            <>
              <b>Try again.</b>{' '}
              {crash
                ? 'This line checks which tab is open. Which line tries to read the missing test cases?'
                : item.hint}
            </>
          ) : null}
        </div>
        <div className="change-actions">
          <button
            type="button"
            className="crash-walk"
            onClick={() => {
              track(solved ? 'fix' : 'skip');
              if (crash) openRepoAt(key, null, { fromChallenge: true });
              else
                openRepoAt(key, item.path, {
                  part: item.part,
                  rev: item.head,
                  fromChallenge: true,
                });
            }}
          >
            {solved
              ? crash
                ? 'Walk through both changes'
                : 'See the fix in context'
              : 'Skip to the full walkthrough'}
            <Icon name="chevron" size={15} />
          </button>
          {solved && next && (
            <button
              type="button"
              className="change-next"
              onClick={() => {
                track('next');
                openRepo(keyOf(next), { challenge: 'start' });
              }}
            >
              {complete ? 'Play another' : 'Next challenge'} <Icon name="chevron" size={16} />
            </button>
          )}
        </div>
        {solved && (
          <AfterAnswer
            full={item.full}
            number={item.number}
            current={key}
            challenge
            openRepo={openRepo}
            onUpdates={onUpdates}
          />
        )}
      </div>
    </div>
  );
}
