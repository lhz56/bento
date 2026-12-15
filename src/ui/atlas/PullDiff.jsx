// One step of a pull request. All three views use the same parsed patch. A deletion always keeps its old line
// number and never points at a similarly numbered line of today's default branch.
import { useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AREAS, diffWindow, highlights, STATUS } from '../../atlas/pullWalk.js';
import { used, usedFromReadme, usedOnce } from '../../web.js';
import { I } from './phone/kit.jsx';
import ChangePlay, { Trial } from './ChangePlay.jsx';

export default function PullDiff({
  step,
  open,
  onSource,
  onTeach,
  model,
  disabledAI,
  afterAnswer,
  shareQuiz,
  showQuiz,
  jumpRef = null,
  onPrediction = null,
}) {
  const { file, note, hunk } = step;
  const [mode, setMode] = useState('Changes');
  const [around, setAround] = useState(0);
  const [teach, setTeach] = useState(showQuiz);
  const quizHeading = useRef(null);
  useLayoutEffect(() => {
    if (!showQuiz) return;
    const raf = requestAnimationFrame(() => {
      quizHeading.current?.scrollIntoView({ block: 'center' });
      quizHeading.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [showQuiz]);
  const review = useRef(null);
  const [label, icon, color] = AREAS[file.area];
  const focus = (r) => note && (note.side === 'before' ? r.old : r.now) === note.line;
  const rows = hunk?.rows || [];
  // Hunk ends are exclusive. Keep both gutters aligned even when the change
  // crosses a power of ten or the reader shows only a few of the rows.
  const digits = hunk ? String(Math.max(hunk.oldEnd, hunk.newEnd) - 1).length : 1;
  const marks = useMemo(() => highlights(hunk?.rows || []), [hunk]);
  const showDiff =
    mode === 'Before' ||
    file.status === 'removed' ||
    (mode === 'Changes' && note?.side === 'before');
  // Keep the highlighted line inside the code viewport without scrolling the whole page away from the heading.
  const pane = useRef(null);
  useLayoutEffect(() => {
    const box = pane.current;
    if (!box) return;
    const target = review.current ?? box.querySelector('.is-del, .is-add');
    if (!target) {
      box.scrollTop = 0;
      return;
    }
    const y = target.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTop =
      y + target.offsetHeight > box.clientHeight - 10
        ? Math.max(0, y - box.clientHeight * 0.48)
        : 0;
  }, [mode]);
  const { shown, earlier, later } = note ? diffWindow(rows, note, mode, around) : { shown: [] };
  const jump = () => {
    used('pull-review');
    setMode('Changes');
    requestAnimationFrame(() => {
      review.current?.scrollIntoView({ block: 'center', inline: 'nearest' });
      review.current?.focus({ preventScroll: true });
    });
  };
  useImperativeHandle(jumpRef, () => jump);
  const noPatch = file.clipped
    ? 'This patch exceeds the reading limit. Open the full diff on GitHub.'
    : file.status === 'renamed' && !file.plus && !file.minus
      ? 'Only the path changed. Check that imports still point to the new name.'
      : file.asset
        ? 'GitHub didn’t include a text diff for this asset.'
        : 'GitHub didn’t include a text diff for this file. It may be binary, empty or too large.';
  return (
    <article className="pull-change">
      <div className="pull-filehead">
        <span className="pull-fileicon" style={{ '--tone': `var(--${color}-ink)` }} title={label}>
          <I n={icon} s={17} />
        </span>
        <code dir="auto">{file.p}</code>
        <span>{STATUS[file.status]}</span>
      </div>
      {file.from && (
        <p className="pull-from">
          From <code dir="auto">{file.from}</code>
        </p>
      )}
      {note ? (
        <>
          <h2>{note.what}</h2>
          <button className="pull-question" onClick={jump}>
            <span>
              {note.side === 'before' ? 'Old line' : 'Line'} {note.line}
            </span>
            <b>{note.check}</b>
          </button>
          <div className="pull-codebox">
            <div className="pull-tools">
              <div role="group" aria-label="Compare versions" className="pull-modes">
                {['Changes', 'Before', 'After'].map((name) => (
                  <button
                    key={name}
                    aria-pressed={mode === name}
                    onClick={() => {
                      setMode(name);
                      usedOnce('pull-compare');
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <button
                className="pull-source"
                onClick={() =>
                  showDiff ? open('/files') : onSource(note.side === 'after' ? note.line : null)
                }
              >
                {showDiff ? 'Full diff ↗' : 'Source ↗'}
              </button>
            </div>
            <div
              className="pull-code"
              style={{ '--pull-line-width': `${digits + 0.8}ch` }}
              ref={pane}
              role="region"
              aria-label={`${mode} in ${file.p}`}
              tabIndex={0}
            >
              {earlier && (
                <button className="pull-expand" onClick={() => setAround((a) => a + 100)}>
                  Show earlier lines
                </button>
              )}
              {!shown.length && (
                <p className="pull-empty">
                  {mode === 'Before' ? 'These lines are new.' : 'These lines were removed.'}
                </p>
              )}
              {shown.map((r) => (
                <div
                  className={`pull-row ${r.sign === '+' ? 'is-add' : r.sign === '-' ? 'is-del' : ''} ${focus(r) ? 'is-line' : ''}`}
                  key={`${r.old}/${r.now}`}
                  tabIndex={focus(r) ? -1 : undefined}
                  ref={focus(r) ? review : null}
                >
                  {mode !== 'After' && (
                    <span
                      className="pull-ln"
                      aria-label={r.old ? 'Before line ' + r.old : undefined}
                    >
                      {r.old}
                    </span>
                  )}
                  {mode !== 'Before' && (
                    <span
                      className="pull-ln"
                      aria-label={r.now ? 'After line ' + r.now : undefined}
                    >
                      {r.now}
                    </span>
                  )}
                  <span className="pull-sign">{mode === 'Changes' ? r.sign : ' '}</span>
                  <code dir="ltr">
                    {mode === 'Changes' && marks.has(r) ? (
                      <>
                        {marks.get(r)[0]}
                        <mark>{marks.get(r)[1]}</mark>
                        {marks.get(r)[2]}
                      </>
                    ) : (
                      r.text || ' '
                    )}
                  </code>
                </div>
              ))}
              {later && (
                <button className="pull-expand" onClick={() => setAround((a) => a + 100)}>
                  Show more lines
                </button>
              )}
            </div>
          </div>
          {file.incomplete && (
            <p className="pull-warning">
              Only part of this file’s diff is available.{' '}
              <button onClick={() => open('/files')}>Full diff ↗</button>
            </p>
          )}
          <div className="pull-learn">
            <button
              className="pull-learn-toggle"
              aria-expanded={teach}
              onClick={() => {
                if (!teach) usedOnce('pull-teach');
                setTeach(!teach);
              }}
            >
              <I n="book" s={18} />
              <span>Teach me this change</span>
              <I n={teach ? 'up' : 'to'} s={16} />
            </button>
            {teach && (
              <div className="pull-lesson">
                <h3>{note.concept}</h3>
                <p>{note.lesson}</p>
                {note.quiz && (
                  <>
                    {shareQuiz && <div className="change-quiz-share">{shareQuiz}</div>}
                    {onPrediction ? (
                      <button className="pull-back-prediction" type="button" onClick={onPrediction}>
                        <I n="up" s={15} /> Back to the prediction
                      </button>
                    ) : (
                      <QuickCheck
                        quiz={note.quiz}
                        play={note.play}
                        trial={note.trial}
                        afterAnswer={afterAnswer}
                        heading={quizHeading}
                      />
                    )}
                  </>
                )}
                {!disabledAI && (
                  <div>
                    <button className="btn ghost" onClick={onTeach}>
                      <I n="spark" s={15} />{' '}
                      {model ? 'Make a full lesson' : 'Connect an AI for a full lesson'}
                    </button>
                    {model && <span>Shares this excerpt and its path with {model}.</span>}
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="pull-no-patch">
          <p>{noPatch}</p>
          <button className="btn ghost" onClick={() => open('/files')}>
            View on GitHub ↗
          </button>
        </div>
      )}
    </article>
  );
}

// Only ask about outcomes that follow directly from a matched edit. No code or test is executed.
export function QuickCheck({
  quiz,
  play = null,
  trial = null,
  afterAnswer = null,
  heading = null,
  onSolved = null,
  solved = false,
}) {
  const [choice, setChoice] = useState(solved ? quiz.correct : null);
  const right = choice === quiz.correct;
  return (
    <>
      <section className="pull-quiz" aria-label="Check your understanding">
        <b ref={heading} tabIndex={-1}>
          {quiz.ask}
        </b>
        <div>
          {quiz.choices.map((answer, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={choice === i}
              aria-disabled={solved || undefined}
              onClick={() => {
                if (solved) return;
                usedOnce('pull-check');
                usedFromReadme('walk-check');
                if (i === quiz.correct) {
                  onSolved?.();
                  usedOnce('pull-solved');
                  usedFromReadme('walk-solved');
                }
                setChoice(i);
              }}
            >
              {answer}
            </button>
          ))}
        </div>
        <span role="status" className={right ? 'is-correct' : ''}>
          {choice != null &&
            (right
              ? `That’s right. ${quiz.why}`
              : `Try again. ${quiz.hint || 'Look at the line marked +.'}`)}
        </span>
      </section>
      {right && trial && <Trial trial={trial} />}
      {right && play && <ChangePlay play={play} />}
      {right && afterAnswer}
    </>
  );
}
