// Take apart a GitHub pull request. Its snapshot is separate from the project's Atlas. Opening it never calls an AI
// or checks out the contributor's branch. The graph follows once the diff is already usable.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { cleanErr } from '../bridgeError.js';
import { modelLabel, noAI } from '../ai.js';
import {
  DOWNLOAD,
  aiReady,
  failKind,
  needsMac,
  shareLink,
  used,
  usedFromReadme,
  usedOnce,
  WEB,
} from '../web.js';
import { pullVisit } from '../web/changeReturns.js';
import { lessonFor, overview, startAt, walkthrough } from '../atlas/pullWalk.js';
import { pullOpening } from '../atlas/pullOpening.js';
import { challengePath, changeFor, withChallenge } from '../atlas/changeChallenges.js';
import { markSolved } from '../hooks/useSolvedChanges.js';
import GitHubToken from '../ui/atlas/GitHubToken.jsx';
import Icon from '../ui/Icons.jsx';
import FollowProject from '../ui/FollowProject.jsx';
import { readChanges, useFollowing } from '../hooks/useFollowing.js';
import { I } from '../ui/atlas/phone/kit.jsx';
import { ChangeMap, Impact } from '../ui/atlas/PullMap.jsx';
import PullDiff, { QuickCheck } from '../ui/atlas/PullDiff.jsx';
import AfterAnswer from '../ui/atlas/AfterAnswer.jsx';
import ChangeChallenge, { snippet } from '../ui/atlas/ChangeChallenge.jsx';
import ChangePlay, { Trial } from '../ui/atlas/ChangePlay.jsx';
import Share from '../ui/atlas/ShareChange.jsx';
import '../styles/app/70-pull-request.css';
import '../styles/app/72-pull-quiz.css';

export default function PullScreen(props) {
  const { atlas, openRepo, openRepoAt, onUpdates } = props;
  const item = atlas.challenge && changeFor(atlas.src.key);
  if (item) {
    return (
      <ChangeChallenge
        item={item}
        solved={atlas.challenge === 'solved'}
        openRepo={openRepo}
        openRepoAt={openRepoAt}
        onUpdates={onUpdates}
      />
    );
  }
  return <Walkthrough {...props} />;
}

function Prediction({
  opening,
  step,
  example,
  reviewKey,
  heading,
  inspect,
  afterAnswer,
  playChallenge,
}) {
  const [solved, setSolved] = useState(false);
  const { file, note } = step;
  useLayoutEffect(() => {
    // A new simulation can be taller than the phone. Keep the answer beside
    // its question even if the follow buttons below it also try to come into view.
    if (solved) heading.current?.scrollIntoView({ block: 'nearest' });
  }, [solved, heading]);
  return (
    <section className="pull-opening" aria-label="Make a prediction">
      <div className="prediction-prompt">
        <div className="prediction-label">
          <Icon name="practice" size={16} />
          {opening.test ? 'Test expectation · Not run' : 'Predict the result'}
        </div>
        <QuickCheck
          quiz={note.quiz}
          heading={heading}
          solved={solved}
          onSolved={() => {
            setSolved(true);
            if (example) markSolved(example.id);
            usedOnce('pull-predicted', reviewKey);
          }}
        />
      </div>
      <div className="prediction-evidence">
        {opening.label && (
          <p className="prediction-test">
            “<bdi>{opening.label}</bdi>”
          </p>
        )}
        <div className="change-snippet">
          <span title={file.p}>
            <bdi>{file.p.split('/').pop()}</bdi> · Line {note.line}
          </span>
          <code dir="ltr">{snippet(opening.lines.join('\n'))}</code>
        </div>
        <button className="prediction-jump" type="button" onClick={inspect}>
          See change {opening.at + 1} in context <Icon name="chevron" size={15} />
        </button>
        {example && (
          <button type="button" className="prediction-jump" onClick={() => playChallenge(solved)}>
            Full challenge <Icon name="chevron" size={15} />
          </button>
        )}
        {solved && !example && note.trial && <Trial trial={note.trial} />}
        {solved && !example && note.play && <ChangePlay play={note.play} />}
      </div>
      {solved && afterAnswer}
    </section>
  );
}

function Walkthrough({
  api,
  atlas,
  initial,
  onReady,
  onUpdates,
  openRepo,
  askLesson,
  settings,
  providers,
  onSetup,
}) {
  const { full, number, key } = atlas.src;
  const { list, temporary } = useFollowing();
  const following = list.some((p) => p.full.toLowerCase() === full.toLowerCase());
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [impact, setImpact] = useState(null);
  const [trace, setTrace] = useState(null);
  const [focus, setFocus] = useState(initial);
  const [at, setAt] = useState(0);
  const [warning, setWarning] = useState('');
  const [done, setDone] = useState(false);
  const ready = useRef(onReady);
  ready.current = onReady;
  const page = useRef(null);
  const detail = useRef(null);
  const prediction = useRef(null);
  const jump = useRef(null);
  const url = `https://github.com/${key}`;
  const open = (suffix = '') => api.openExternal(url + suffix);

  useEffect(() => {
    const ctl = new AbortController();
    usedOnce('pull-open', key);
    const load = async () => {
      try {
        const pr = await api.ghPull(full, number, WEB ? ctl.signal : undefined);
        if (ctl.signal.aborted) return;
        const walk = withChallenge(pr, walkthrough(pr.files));
        const opening = pullOpening(pr, walk, focus);
        const start = startAt(walk.steps, focus, pr.head);
        setAt(start.index);
        const sharedQuiz =
          focus?.quiz &&
          pr.private === false &&
          !start.warning &&
          focus.rev === pr.head &&
          focus.part === walk.steps[start.index]?.part &&
          !!walk.steps[start.index]?.note?.quiz;
        setWarning(
          start.warning ||
            (focus?.quiz && !sharedQuiz
              ? 'That question is no longer available. You can still read the change.'
              : ''),
        );
        setImpact(pr.savedImpact || null);
        setSnapshot({
          pr,
          ...walk,
          opening,
          startPath: walk.steps[start.index]?.file.p,
          sharedQuiz: sharedQuiz ? start.index : -1,
        });
        if (pr.state === 'Merged') readChanges([{ full, number }]);
        if (WEB && pr.private === false && walk.steps.some((s) => s.note)) {
          if (focus?.fromCheckout && !pr.savedImpact) usedOnce('checkout-ready');
          pullVisit(pr, sharedQuiz || focus?.fromChallenge, !!focus?.fromCheckout, used);
        }
        ready.current();
        usedOnce('pull-ok', key);
        if (opening) usedOnce('pull-prediction', key);
        if (sharedQuiz) usedOnce('challenge-live-arrive');
        usedFromReadme('walk');
      } catch (e) {
        if (ctl.signal.aborted) return;
        usedOnce(`pull-fail-${failKind(e)}`, key);
        setError(cleanErr(e));
      }
    };
    load();
    return () => ctl.abort();
  }, [api, key, full, number, focus, retry]);

  useEffect(() => {
    if (!snapshot || snapshot.pr.savedImpact) return undefined;
    const { pr, files } = snapshot;
    const selected = trace?.path || snapshot.startPath;
    const paths = files.filter((f) => f.lang && f.status !== 'removed' && !f.asset).map((f) => f.p);
    // Start with the file in a shared step, even when it's far down a large pull request.
    const index = paths.indexOf(selected);
    if (index > 0) paths.unshift(...paths.splice(index, 1));
    if (!paths.length) return undefined;
    const ctl = new AbortController();
    api
      .ghPullImpact(full, pr.head, paths.slice(0, 250), pr.publicHead, WEB ? ctl.signal : undefined)
      .then((data) => {
        if (!ctl.signal.aborted) setImpact({ ...data, focus: paths[0] });
      })
      .catch(() => {
        if (!ctl.signal.aborted) setImpact({ failed: true });
      });
    return () => ctl.abort();
  }, [snapshot, api, full, trace]);

  const refresh = () => {
    if (step) setFocus({ path: step.file.p, part: step.part, rev: pr.head });
    setSnapshot(null);
    setError('');
    setDone(false);
    setImpact(null);
    setTrace(null);
    setRetry((n) => n + 1);
    page.current?.scrollTo(0, 0);
  };
  const { pr, files, groups, steps, opening } = snapshot || {};
  const step = steps?.[at];
  const file = step?.file;
  useEffect(() => {
    if (!snapshot || !focus?.fromChallenge || warning) return;
    const frame = requestAnimationFrame(() => {
      const target = detail.current;
      if (!target) return;
      target.scrollIntoView({ block: 'start' });
      target.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [snapshot, focus, warning]);
  const share = useMemo(() => {
    if (!step || pr.private !== false) return '';
    return `${shareLink(key)}&file=${encodeURIComponent(step.file.p)}&part=${step.part}&rev=${pr.head}`;
  }, [key, pr, step]);
  const example = snapshot?.example;
  const quizLink =
    example?.code && step?.file.p === example.path && step.part === example.part
      ? new URL(challengePath(example), DOWNLOAD).href
      : share + '&quiz=1';
  const go = (i, inspect = false) => {
    if (i < 0 || i >= steps.length) return;
    if (i !== at) usedOnce('pull-next', key);
    setDone(false);
    setAt(i);
    requestAnimationFrame(() => {
      const box = detail.current;
      if (!box) return;
      if (inspect && jump.current) return jump.current();
      const pos = box.getBoundingClientRect().top - page.current.getBoundingClientRect().top;
      if (pos < 0 || pos > page.current.clientHeight * 0.35) box.scrollIntoView({ block: 'start' });
      box.focus({ preventScroll: true });
    });
  };
  const teach = () => {
    if (WEB && !aiReady()) {
      needsMac('pull', { repo: key, file: file.p, part: step.part, rev: pr.head });
      return;
    }
    if (!WEB && (settings.noAI || noAI(providers))) return onSetup();
    const { question, options } = lessonFor(pr, step);
    usedOnce('pull-lesson', key);
    askLesson(question, options);
  };
  const canTeach = WEB ? aiReady() : !settings.noAI && !noAI(providers);
  const afterAnswer = pr && (
    <AfterAnswer
      full={full}
      fromCheckout={!!initial?.fromCheckout}
      current={key}
      number={pr.state === 'Merged' ? number : 0}
      openRepo={openRepo}
      onUpdates={onUpdates}
    />
  );
  const actions = (
    <div className="pull-actions">
      {pr && <FollowProject full={full} number={pr.state === 'Merged' ? number : 0} />}
      {share && <Share key={share} link={share} title={atlas.name} />}
      <button onClick={() => open()} aria-label="Open pull request on GitHub">
        GitHub ↗
      </button>
      {pr && (
        <button
          onClick={refresh}
          className="pull-refresh"
          aria-label="Refresh pull request"
          title="Refresh pull request"
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M20 10a8 8 0 1 0-.7 6M20 4v6h-6" />
          </svg>
        </button>
      )}
    </div>
  );
  return (
    <div className="pull-page" ref={page}>
      <div className="pull-inner">
        <header className="pull-top">
          <div className="pull-id">
            <Icon name="pull" size={19} />
            <button
              onClick={() => openRepo(full)}
              title="Open the whole project on its default branch"
            >
              {full}
            </button>
            <span>#{number}</span>
          </div>
          {actions}
        </header>
        {!pr ? (
          <div className="pull-wait">
            {error ? (
              <>
                <h1>Couldn’t open this pull request</h1>
                <p role="alert">{error}</p>
                <button className="btn" onClick={refresh}>
                  Try again
                </button>
                {/access|sign-in|couldn’t find|hourly limit/i.test(error) &&
                  (WEB ? (
                    <GitHubToken onSaved={refresh} pull />
                  ) : api.remote ? (
                    <p>Check the GitHub sign-in on your paired computer, then try again.</p>
                  ) : (
                    <p>
                      Check which GitHub account has access, then try again.{' '}
                      <button className="link" onClick={onSetup}>
                        Connect GitHub →
                      </button>
                    </p>
                  ))}
              </>
            ) : (
              <>
                <h1 role="status">Reading the changes…</h1>
                <div aria-hidden="true" className="pull-skeleton">
                  {[70, 50, 90, 82, 65].map((width) => (
                    <div key={width} className="shimmer" style={{ width: `${width}%` }} />
                  ))}
                </div>
              </>
            )}
          </div>
        ) : (
          <>
            <div className="pull-heading">
              {following && (
                <button className="updates-back" onClick={onUpdates}>
                  <Icon name="merge" size={16} /> What’s changed
                  {temporary ? ' · this session only' : ' in your projects'} →
                </button>
              )}
              <h1>{pr.title}</h1>
              {snapshot.example && !opening && (
                <button
                  type="button"
                  className="change-in-reader"
                  onClick={() => {
                    usedOnce('challenge-reader', key);
                    openRepo(key, { challenge: 'start' });
                  }}
                >
                  <Icon name="practice" size={17} /> Try the challenge · {snapshot.example.title}
                  <Icon name="chevron" size={15} />
                </button>
              )}
              <div className="pull-meta">
                <span className={`pull-state is-${pr.state.toLowerCase()}`}>{pr.state}</span>
                {pr.savedImpact && <span role="status">Saved example</span>}
                {pr.author && <span>@{pr.author}</span>}
                {pr.target && (
                  <span>
                    into <code>{pr.target}</code>
                  </span>
                )}
                <span>
                  {pr.total} {pr.total === 1 ? 'file' : 'files'}
                </span>
                <span className="pull-lines">
                  <b>+{pr.plus.toLocaleString()}</b> <b>−{pr.minus.toLocaleString()}</b>
                </span>
                <code title={pr.head}>{pr.head.slice(0, 7)}</code>
              </div>
              <div className="pull-overview">
                <span>{overview(files)}</span>
                {pr.description && (
                  <details>
                    <summary>Author’s notes</summary>
                    <div>{pr.description}</div>
                  </details>
                )}
              </div>
            </div>
            {pr.total > files.length && (
              <p className="pull-warning">
                Showing {files.length} of {pr.total} files.{' '}
                <button onClick={() => open('/files')}>See the full list on GitHub ↗</button>
              </p>
            )}
            {warning && (
              <p className="pull-warning" role="status">
                {warning}
              </p>
            )}
            {opening && (
              <Prediction
                opening={opening}
                step={steps[opening.at]}
                reviewKey={key}
                example={example}
                heading={prediction}
                afterAnswer={afterAnswer}
                playChallenge={(solved) => {
                  usedOnce('challenge-reader', key);
                  openRepo(key, { challenge: solved ? 'solved' : 'start' });
                }}
                inspect={() => {
                  usedOnce('pull-prediction-source', key);
                  go(opening.at, true);
                }}
              />
            )}
            {step && (
              <div className="pull-layout">
                <ChangeMap groups={groups} files={files} impact={impact} active={file} go={go} />
                <section
                  ref={detail}
                  tabIndex={-1}
                  className="pull-detail"
                  aria-label="Change walkthrough"
                >
                  <div className="pull-pager">
                    <button
                      type="button"
                      aria-label="Previous change"
                      disabled={!at && !done}
                      onClick={() => go(done ? at : at - 1)}
                    >
                      <I n="from" s={18} />
                    </button>
                    <div className="pull-position">
                      {!done && steps.length > 500 && (
                        <form
                          className="pull-seek"
                          key={at}
                          onSubmit={(e) => {
                            e.preventDefault();
                            go(Number(new FormData(e.currentTarget).get('change')) - 1);
                          }}
                        >
                          <input
                            aria-label="Jump to change number"
                            type="number"
                            inputMode="numeric"
                            enterKeyHint="go"
                            min={1}
                            max={steps.length}
                            name="change"
                            required
                            defaultValue={at + 1}
                            onFocus={(e) => e.currentTarget.select()}
                          />
                          <b>of {steps.length}</b>
                        </form>
                      )}
                      <span
                        aria-live="polite"
                        aria-atomic="true"
                        className={!done && steps.length > 500 ? 'sr-only' : undefined}
                      >
                        <b>{done ? 'End of walkthrough' : `Change ${at + 1} of ${steps.length}`}</b>
                        <span className="sr-only">
                          {file.p}
                          {step.note ? `, ${step.note.side} line ${step.note.line}` : ''}
                        </span>
                      </span>
                      {!done && steps.length > 1 && steps.length <= 500 && (
                        <>
                          <Icon name="down" size={14} />
                          <select
                            value={at}
                            aria-label="Jump to a change"
                            onChange={(e) => go(Number(e.target.value))}
                          >
                            {steps.map((s, i) => (
                              <option key={i} value={i}>
                                {i + 1}. {s.file.p}
                                {s.note
                                  ? ` · ${s.note.side === 'before' ? 'old ' : ''}line ${s.note.line}`
                                  : ''}
                              </option>
                            ))}
                          </select>
                        </>
                      )}
                    </div>
                    <div className="pull-track" aria-hidden="true">
                      <i style={{ width: `${((at + 1) / steps.length) * 100}%` }} />
                    </div>
                    <button
                      className="btn pull-next"
                      onClick={() => {
                        if (done) return go(0);
                        if (at + 1 < steps.length) return go(at + 1);
                        usedOnce('pull-end', key);
                        setDone(true);
                      }}
                    >
                      {done ? 'Start over' : at + 1 === steps.length ? 'Finish' : 'Next'}
                      <I n={at + 1 === steps.length && !done ? 'check' : 'to'} s={17} />
                    </button>
                  </div>
                  {done ? (
                    <div className="pull-end">
                      <I n="check" s={32} />
                      <h2>That’s the last change.</h2>
                      <p>Ready to review it? Open the discussion on GitHub.</p>
                      <button className="btn" onClick={() => open()}>
                        View discussion ↗
                      </button>
                    </div>
                  ) : (
                    <>
                      <PullDiff
                        key={at}
                        step={step}
                        jumpRef={jump}
                        onPrediction={
                          opening?.at === at
                            ? () => {
                                prediction.current?.scrollIntoView({ block: 'center' });
                                prediction.current?.focus({ preventScroll: true });
                              }
                            : null
                        }
                        showQuiz={snapshot.sharedQuiz === at}
                        shareQuiz={
                          share && step.note?.quiz ? (
                            <Share challenge link={quizLink} title={step.note.quiz.ask} />
                          ) : null
                        }
                        open={open}
                        onSource={(line) => api.openExternal(sourceURL(pr, file.p, line))}
                        onTeach={teach}
                        model={canTeach ? modelLabel(settings.model) : ''}
                        disabledAI={!WEB && (settings.noAI || (api.remote && !canTeach))}
                        afterAnswer={afterAnswer}
                      />
                      <Impact
                        file={file}
                        files={files}
                        impact={impact}
                        go={go}
                        open={(p) => api.openExternal(sourceURL(pr, p))}
                        retry={() => {
                          setImpact(null);
                          setTrace({ path: file.p });
                        }}
                      />
                    </>
                  )}
                </section>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function sourceURL(pr, p, line = null) {
  return `https://github.com/${pr.full}/blob/${pr.head}/${p.split('/').map(encodeURIComponent).join('/')}${line ? '#L' + line : ''}`;
}
