// The picture at the top of a 60-second review: the steps a test takes, the
// expected result before and after the edit, or the words a change adds to a
// screen. Every tile opens its exact line. A step that holds the answer stays
// hidden until the reader has predicted. Lines Bento can't put into words are
// listed as written under the steps, each opening its own line.
import { useId } from 'react';
import { I } from './phone/kit.jsx';
import { Citation } from './ReviewCitation.jsx';

const key = (ref) => ref.at + ':' + ref.line + ':' + ref.old;
const side = (ref) => (ref.old ? 'before line ' : 'line ') + ref.line;
const GLYPH = { type: 'Aa', click: '↖', nav: '↻', see: '◉', code: '{ }', check: '?' };

export function KindChip({ kind, status }) {
  return (
    <span className={`quick-kind is-${kind}`}>
      <I n={kind === 'expectation' ? 'check' : kind === 'text' ? 'doc' : 'code'} s={14} />
      {status}
    </span>
  );
}

export function Storyboard({ frames, asides = [], solved, open }) {
  return (
    <div className="story-board">
      <ol className="story-frames" aria-label="What the test does, step by step">
        {frames.map((frame, i) => {
          const hidden = frame.hidden && !solved;
          const value = hidden ? 'Answer first' : frame.quoted ? `“${frame.value}”` : frame.value;
          return (
            <li key={key(frame.ref)} className={`story-frame is-${frame.kind}`}>
              <button
                type="button"
                data-point={key(frame.ref)}
                onClick={(e) => open(frame.ref, e.currentTarget)}
                title={`Open ${frame.ref.p} · ${side(frame.ref)}`}
              >
                <span className="sr-only">Step {i + 1}: </span>
                <span className="story-glyph" aria-hidden="true">
                  {frame.glyph
                    ? frame.glyph
                    : hidden
                      ? '?'
                      : frame.kind === 'check'
                        ? '✓'
                        : GLYPH[frame.kind]}
                </span>
                <b>{frame.title}</b>
                {frame.valueCode && !hidden ? (
                  <code className="story-value" dir="ltr">
                    {value}
                  </code>
                ) : (
                  <span className="story-value" dir="auto">
                    {value}
                  </span>
                )}
                {frame.where &&
                  (frame.whereCode ? (
                    <code className="story-where" dir="ltr">
                      {frame.where}
                    </code>
                  ) : (
                    <small className="story-where" dir="auto">
                      {frame.where}
                    </small>
                  ))}
                {frame.via && (
                  <small className="story-via">
                    <span className="sr-only">The test runs </span>
                    <code dir="ltr">{frame.via}</code>
                  </small>
                )}
                <small className="story-line">{side(frame.ref)}</small>
              </button>
            </li>
          );
        })}
      </ol>
      {asides.length > 0 && <AsWritten asides={asides} open={open} />}
    </div>
  );
}

// The test's other lines between these steps, exactly as written. Closed at
// first. Each line opens in context.
export function AsWritten({ asides, open }) {
  const n = asides.length;
  return (
    <details className="story-asides">
      <summary>
        {n} more {n === 1 ? 'step' : 'steps'}, as written in the test
      </summary>
      <ol>
        {asides.map((a) => (
          <li key={key(a.ref)}>
            <button
              type="button"
              data-point={key(a.ref)}
              onClick={(e) => open(a.ref, e.currentTarget)}
              title={`Open ${a.ref.p} · ${side(a.ref)}`}
            >
              <code dir="ltr">{a.code}</code>
              <small>{side(a.ref)}</small>
            </button>
          </li>
        ))}
      </ol>
    </details>
  );
}

const ROLE_NAMES = {
  heading: 'Heading',
  text: 'Text',
  button: 'Button',
  link: 'Link',
  field: 'Field',
  label: 'Label',
};
// A sketch of the new part of a screen, in the order it appears in the code.
// It shows words and kinds of controls, not a layout Bento never saw.
export function ScreenSketch({ screen, open }) {
  return (
    <div className="screen-sketch" role="group" aria-label="New on screen, from the added lines">
      <div className="screen-bar" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <ol>
        {screen.items.map((item, i) => (
          <li key={i} className={`is-${item.role}`}>
            <button
              type="button"
              className="screen-item"
              data-point={key(item.ref)}
              onClick={(e) => open(item.ref, e.currentTarget)}
              title={`Open ${item.ref.p} · ${side(item.ref)}`}
            >
              <span className="sr-only">{ROLE_NAMES[item.role]}: </span>
              <span className="screen-words" dir="auto">
                {item.value}
              </span>
              <small>{side(item.ref)}</small>
            </button>
          </li>
        ))}
      </ol>
      {screen.more > 0 && (
        <p className="screen-more">
          And {screen.more} more {screen.more === 1 ? 'text' : 'texts'} in the added lines
        </p>
      )}
    </div>
  );
}

export function Compare({ compare, solved, open }) {
  const cell = (item) => {
    const hidden = item.hidden && !solved;
    return (
      <button
        type="button"
        className={`review-compare-cell ${item.label === 'Before' ? 'is-before' : 'is-after'}`}
        data-point={key(item.ref)}
        onClick={(e) => open(item.ref, e.currentTarget)}
        title="Open this line in context"
      >
        <span>{item.label}</span>
        <b>
          {hidden ? '?' : item.value}
          {hidden && <span className="sr-only"> (shown after you answer)</span>}
        </b>
        <small>{side(item.ref)}</small>
      </button>
    );
  };
  return (
    <div
      className="review-compare"
      role="group"
      aria-label={`Expected result of ${compare.subject}`}
    >
      {compare.code ? (
        <code className="review-compare-subject" dir="ltr">
          {compare.subject}
        </code>
      ) : (
        <span className="review-compare-subject is-words">{compare.subject}</span>
      )}
      <div className="review-compare-cells">
        {cell(compare.before)}
        <span className="review-compare-arrow" aria-hidden="true">
          →
        </span>
        {cell(compare.after)}
      </div>
    </div>
  );
}

export function FollowUps({ items, active, choose, open, children = null }) {
  const panel = useId();
  const current = items.find((item) => item.id === active);
  return (
    <div className="followups">
      <div className="followup-row">
        <div className="followup-asks" role="group" aria-label="Ask about this change">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-expanded={item.id === active}
              aria-controls={item.id === active ? panel : undefined}
              onClick={() => choose(item.id === active ? null : item.id)}
            >
              {item.ask}
            </button>
          ))}
        </div>
        {children}
      </div>
      {current && (
        <div
          key={current.id}
          id={panel}
          className="followup-answer"
          role="region"
          aria-label={current.ask}
        >
          <p>
            {current.uncertain && <span className="followup-unsure">Not certain</span>}
            {current.text}
          </p>
          {current.list && (
            <ol className="followup-steps">
              {current.list.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ol>
          )}
          {current.extra?.length > 0 && <AsWritten asides={current.extra} open={open} />}
          {current.refs.length > 0 && (
            <div className="review-sources">
              {current.refs.map((r) => (
                <Citation key={key(r.ref)} item={r.ref} open={open} label={r.label} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
