// The first minute of a local review. All proof, answers and comparisons come
// from the same immutable patch as the full walkthrough. The picture comes
// first: the steps a test takes, or a result before and after the edit.
import { useMemo } from 'react';
import { matchingEdit, point } from '../../atlas/reviewEvidence.js';
import { PRIVATE_LINE } from '../../atlas/reviewPrivacy.js';
import { storyOf } from '../../atlas/reviewStory.js';
import { followUps } from '../../atlas/reviewFollowups.js';
import { exampleFor } from '../../atlas/reviewShare.js';
import { Citation } from './ReviewCitation.jsx';
import { highlights } from '../../atlas/pullWalk.js';
import Icon from '../Icons.jsx';
import { QuickCheck } from './PullDiff.jsx';
import ChangePlay, { Trial } from './ChangePlay.jsx';
import ShareExample from './ShareExample.jsx';
import { Compare, FollowUps, KindChip, ScreenSketch, Storyboard } from './ReviewStory.jsx';
import '../../styles/app/75-quick-review.css';
import '../../styles/app/82-review-story.css';

// Each source line opens in context on its own side. A line that holds the
// answer to the prediction stays covered until the reader has answered. A
// line that may hold a password or key keeps its place and number but not
// its text; opening it shows the full diff.
function Proof({ step, at, proof, withheld = [], open, inspect, covered }) {
  const { file, hunk } = step;
  const marks = highlights(proof);
  const where = (ref) =>
    hunk.rows.findIndex((r) =>
      ref.old ? r.sign === '-' && r.old === ref.line : r.now === ref.line,
    );
  const lines = [
    ...proof.map((row) => ({ row, ref: point(step, at, row) })),
    ...withheld.map((ref) => ({ row: hunk.rows[where(ref)], ref, hidden: true })),
  ]
    .filter((l) => l.row)
    .sort((a, b) => hunk.rows.indexOf(a.row) - hunk.rows.indexOf(b.row));
  return (
    <div className="quick-source">
      <div className="quick-path">
        <Icon name="merge" size={16} />
        <code dir="auto">{file.p}</code>
      </div>
      <div className="quick-lines" role="group" aria-label={`Source lines in ${file.p}`}>
        {lines.map(({ row, ref, hidden }) => {
          const mark = !hidden && marks.get(row);
          const before = row.sign === '-';
          const hide = !hidden && covered.has(row);
          if (hidden)
            return (
              <button
                type="button"
                key={`${row.old}/${row.now}`}
                className={`quick-line is-private ${before ? 'is-del' : row.sign === '+' ? 'is-add' : ''}`}
                data-point={ref.at + ':' + ref.line + ':' + ref.old}
                onClick={(e) => inspect(ref, e.currentTarget)}
                title="Open this line in the full diff"
              >
                <span>
                  <span className="sr-only">{before ? 'Before line ' : 'Line '}</span>
                  {ref.line}
                </span>
                <span aria-hidden="true">{before ? '−' : row.sign}</span>
                <code className="quick-cover">{PRIVATE_LINE}</code>
              </button>
            );
          return (
            <button
              type="button"
              key={`${row.old}/${row.now}`}
              className={`quick-line ${before ? 'is-del' : row.sign === '+' ? 'is-add' : ''} ${hide ? 'is-covered' : ''}`}
              data-point={ref.at + ':' + ref.line + ':' + ref.old}
              onClick={(e) => inspect(ref, e.currentTarget)}
              title="Open this line in context"
            >
              <span>
                <span className="sr-only">{before ? 'Before line ' : 'Line '}</span>
                {row.now ?? row.old}
              </span>
              <span aria-hidden="true">{before ? '−' : row.sign}</span>
              {hide ? (
                <code className="quick-cover">Answer first to see this line</code>
              ) : (
                <code dir="ltr">
                  {mark ? (
                    <>
                      {mark[0]}
                      <mark>{mark[1]}</mark>
                      {mark[2]}
                    </>
                  ) : (
                    row.text
                  )}
                </code>
              )}
            </button>
          );
        })}
      </div>
      <button className="quick-context" onClick={open}>
        See in context <Icon name="chevron" size={14} />
      </button>
    </div>
  );
}

export default function QuickReview({
  api,
  step,
  steps,
  focus,
  scope,
  open,
  inspect,
  solved,
  onSolved,
  detail,
  followUp,
  setFollowUp,
}) {
  const { note } = step;
  const story = useMemo(() => storyOf(steps, focus), [steps, focus]);
  const asks = useMemo(() => followUps(steps, focus, story), [steps, focus, story]);
  const link = useMemo(
    () => (solved && note.behavior ? matchingEdit(steps, note) : null),
    [steps, note, solved],
  );
  const done = solved || !note.quiz;
  // The line the question asks about is the answer for a story or a pair.
  const covered = new Set(
    !done && (note.story || note.pair || note.copy)
      ? focus.proof.filter((r) => r.now === note.line && r.sign === '+')
      : [],
  );
  const picture = story.frames || story.compare || story.screen;
  const head = (
    <div className="quick-head">
      <KindChip kind={story.kind} status={story.status} />
      <h2>{story.title}</h2>
      {story.quote && <p className="quick-attribution">The test’s own words, beside its check</p>}
    </div>
  );
  return (
    <section
      className={`quick-review ${picture ? 'has-picture' : ''}`}
      ref={detail}
      tabIndex={-1}
      aria-label="60-second review"
    >
      {picture && head}
      {story.frames && (
        <Storyboard frames={story.frames} asides={story.asides} solved={done} open={inspect} />
      )}
      {story.screen && <ScreenSketch screen={story.screen} open={inspect} />}
      {story.compare && <Compare compare={story.compare} solved={done} open={inspect} />}
      <div className="quick-prompt">
        {!picture && head}
        {story.rule && (
          <button
            type="button"
            className="quick-rule"
            data-point={`${focus.at}:${note.line}:false`}
            onClick={(e) =>
              inspect(
                point(
                  step,
                  focus.at,
                  focus.proof.find((r) => r.now === note.line),
                ),
                e.currentTarget,
              )
            }
            title="Open this line in context"
          >
            <span>Check</span>
            <code dir="ltr">{story.rule}</code>
            <small>line {note.line}</small>
          </button>
        )}
        {note.quiz ? (
          <QuickCheck quiz={note.quiz} solved={solved} onSolved={onSolved} />
        ) : (
          <div className="quick-reflect">
            <b>{note.check}</b>
            <details>
              <summary>How to check</summary>
              <p>{note.lesson}</p>
            </details>
          </div>
        )}
        {solved && story.effect && (
          <p className="quick-effect">
            <Icon name="tick" size={16} /> {story.effect}
          </p>
        )}
      </div>
      <div className="quick-evidence">
        <Proof
          step={step}
          at={focus.at}
          proof={focus.proof}
          withheld={focus.withheld}
          open={open}
          inspect={inspect}
          covered={covered}
        />
        {story.added && (
          <p className="quick-added">
            <span aria-hidden="true">+</span> Added in this change
          </p>
        )}
        {link && (
          <div className="review-sources">
            <Citation item={link.ref} open={inspect} label={link.label} />
          </div>
        )}
        {focus.trial && solved && <Trial trial={focus.trial} scope={scope} />}
        {note.quiz && solved && <ChangePlay play={note.play} />}
      </div>
      {done && (
        <div className="quick-more">
          <FollowUps items={asks} active={followUp} choose={setFollowUp} open={inspect}>
            <ShareExample api={api} id={exampleFor(note)} />
          </FollowUps>
        </div>
      )}
    </section>
  );
}
