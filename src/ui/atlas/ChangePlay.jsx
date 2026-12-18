// Try a different input after predicting an outcome. These are small, fixed models of
// individual expressions. They never render HTML, load a page, or run a repo's code.
import { useState } from 'react';
import '../../styles/app/77-change-play.css';

const versions = {
  pull: ['Before', 'After'],
  all: ['Last commit', 'Current edits'],
  since: ['Saved commit', 'Current file'],
  staged: ['Last commit', 'Staged'],
  unstaged: ['Staged version', 'Current file'],
  last: ['Parent', 'This commit'],
};

export function Trial({ trial, scope }) {
  const [value, setValue] = useState(trial.initial);
  const results = trial.results(value);
  return (
    <div className="quick-trial">
      <label>
        <span>
          Try another <code>{trial.field}</code> <b>{value}</b>
        </span>
        <input
          type="range"
          aria-label={`Try another ${trial.field}`}
          min={trial.min}
          max={trial.max}
          value={value}
          onChange={(e) => setValue(e.target.valueAsNumber)}
        />
      </label>
      <output>
        {versions[scope].map((label, i) => (
          <span key={label}>
            {label}
            <b>
              {trial.returns ? 'Returns ' : ''}
              {results[i]}
            </b>
          </span>
        ))}
      </output>
    </div>
  );
}

function PagePlay({ page }) {
  const [heading, setHeading] = useState(page[0]);
  return (
    <div className="change-page">
      <label>
        Change the heading
        <input value={heading} maxLength={90} onChange={(e) => setHeading(e.target.value)} />
      </label>
      <output>
        <span>Tab · {page[1]}</span>
        <b>{heading || 'No heading'}</b>
      </output>
    </div>
  );
}

export default function ChangePlay({ play }) {
  const [at, setAt] = useState(play?.initial ?? 0);
  if (!play) return null;
  return (
    <section className="change-sim" aria-label="Try a different input">
      <div className="change-sim-title">
        Try it <span>Simulation</span>
      </div>
      {play.page ? (
        <PagePlay page={play.page} />
      ) : (
        <>
          {play.cases ? (
            <div role="group" aria-label={play.field}>
              <div className="change-sim-field">{play.field}</div>
              <div className="change-sim-options">
                {play.cases.map(([label], i) => (
                  <button type="button" key={i} aria-pressed={i === at} onClick={() => setAt(i)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <label>
              <span className="change-sim-field">
                {play.field}
                <b>{at}</b>
              </span>
              <input
                type="range"
                aria-label={play.field}
                min={play.min}
                max={play.max}
                step={1}
                value={at}
                onChange={(e) => setAt(e.target.valueAsNumber)}
              />
            </label>
          )}
          <output>
            <span aria-hidden="true">↳</span> {play.cases ? play.cases[at][1] : play.show(at)}
          </output>
        </>
      )}
    </section>
  );
}
