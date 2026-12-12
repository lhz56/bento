// Use the actual deleted lines from the merged PR, in render order. The rest of the
// walkthrough still opens through the normal live reader, with its saved fallback.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { EXAMPLE_PULL } from '../../atlas/githubLinks.js';
import { highlights, hunksOf } from '../../atlas/pullWalk.js';
import { usedOnce } from '../../web.js';
import example from '../../web/pull-example.json';
import Icon from '../Icons.jsx';
import AfterAnswer from './AfterAnswer.jsx';

const options = example.files.map((file) => {
  const rows = hunksOf(file.patch)[0].rows;
  const before = rows.find((row) => row.sign === '-');
  const fix = file.p.endsWith('/Tests.jsx')
    ? highlights(rows).get(rows.find((row) => row.sign === '+'))
    : null;
  return { file: file.p.split('/').pop(), line: before.old, code: before.text.trim(), fix };
});
const [left, change, right] = options.find((option) => option.fix).fix;

// Just the tokens in the two original lines. Opening the challenge shouldn't load the editor.
const colors = { const: 'kw', "'tests'": 'str', Tests: 'fn', '.tests': 'prop', '.cases': 'prop' };
function snippet(code) {
  return code.split(/(const|'tests'|Tests|\.tests|\.cases)/).map((part, i) =>
    colors[part] ? (
      <span key={i} style={{ color: `var(--syn-${colors[part]})` }}>
        {part}
      </span>
    ) : (
      part
    ),
  );
}

export default function ReadmeChallenge({ solved, openRepo, onUpdates }) {
  const [hint, setHint] = useState(false);
  const feedback = useRef(null);
  useLayoutEffect(() => {
    if (hint && !solved) feedback.current?.scrollIntoView({ block: 'nearest' });
  }, [hint, solved]);
  useEffect(() => {
    usedOnce('readme-start');
  }, []);
  const answer = (correct) => {
    if (solved) return;
    usedOnce('readme-check');
    if (!correct) {
      usedOnce('readme-hint');
      return setHint(true);
    }
    usedOnce('readme-solved');
    openRepo(EXAMPLE_PULL, { challenge: 'solved' });
  };

  return (
    <div className="pull-page">
      <div className="crash-challenge">
        <div className="crash-byline">
          <Icon name="pull" size={17} /> Bento #{example.number}
          <span>Bug challenge</span>
        </div>
        <h1>Which line crashed Bento?</h1>
        <p>
          You switch lessons with the <strong>Tests</strong> tab open. The new lesson has no tests.
          Pick the line that breaks.
        </p>
        <div className="crash-choices" role="group" aria-label="Pick a line">
          {options.map(({ file, line, code, fix }, i) => {
            const correct = !!fix;
            const active = solved ? correct : hint && !correct;
            return (
              <button
                key={file}
                type="button"
                aria-pressed={active}
                aria-disabled={solved}
                className={active ? (solved ? 'solved' : 'retry') : ''}
                onClick={() => answer(correct)}
              >
                <span className="crash-letter">
                  {active && solved ? <Icon name="tick" size={18} /> : i === 0 ? 'A' : 'B'}
                </span>
                <span>
                  <span className="crash-file">
                    {file} · Line {line}
                  </span>
                  <code dir="ltr">{snippet(code)}</code>
                </span>
              </button>
            );
          })}
        </div>
        <div className="crash-answer" role="status" ref={feedback}>
          {solved ? (
            <>
              <strong>That’s right.</strong> Reading <code>.cases</code> fails when{' '}
              <code>lesson.tests</code> is missing. The <code>?</code> skips that lookup so{' '}
              <code>|| []</code> gives Bento an empty list.
              <code className="crash-fix" dir="ltr">
                {left.trimStart()}
                <mark>{change}</mark>
                {right}
              </code>
            </>
          ) : hint ? (
            <>
              This line checks which tab is open. Which line tries to read the missing test cases?
            </>
          ) : null}
        </div>
        {solved && (
          <AfterAnswer
            full={example.full}
            number={example.number}
            openRepo={openRepo}
            onUpdates={onUpdates}
          />
        )}
        <button
          type="button"
          className="crash-walk"
          onClick={() => {
            usedOnce(solved ? 'readme-fix' : 'readme-skip');
            openRepo(EXAMPLE_PULL);
          }}
        >
          {solved ? 'Walk through both changes' : 'Skip to the full walkthrough'}{' '}
          <Icon name="chevron" size={15} />
        </button>
      </div>
    </div>
  );
}
