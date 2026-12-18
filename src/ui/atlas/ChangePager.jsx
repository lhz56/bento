// Stable step navigation for both the GitHub and local change readers.
import Icon from '../Icons.jsx';
import { I } from './phone/kit.jsx';

export default function ChangePager({ steps, at, done, go, finish }) {
  const step = steps[at],
    file = step.file;
  return (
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
                  {s.note ? ` · ${s.note.side === 'before' ? 'old ' : ''}line ${s.note.line}` : ''}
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
          finish();
        }}
      >
        {done ? 'Start over' : at + 1 === steps.length ? 'Finish' : 'Next'}
        <I n={at + 1 === steps.length && !done ? 'check' : 'to'} s={17} />
      </button>
    </div>
  );
}
