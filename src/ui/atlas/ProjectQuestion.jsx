// One question on the map, with the original line one click away. Keep the
// selection in this view only, including when switching to the phone layout.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usedOnce, WEB } from '../../web.js';
import { optionalPart } from '../../web/fresh.js';
import Icon from '../Icons.jsx';
import ChangePlay from './ChangePlay.jsx';
import { AltRun, SampleVisual } from './BehaviorSample.jsx';
import '../../styles/app/project-question.css';

/** @param {any} atlas @param {(item: any) => void} onOpen @param {any} [given] a question written for this project */
export function useProjectQuestion(atlas, onOpen, given = null) {
  const { facts, src, featured } = atlas;
  const enabled = !!(
    (given || facts?.heads?.length) &&
    !featured &&
    src?.root &&
    (src.kind === 'github' || src.kind === 'local')
  );
  const [state, setState] = useState(null);
  // Load the readers only after an import. A missing chunk or an unreadable
  // excerpt must never keep someone out of the rest of their project.
  useEffect(() => {
    if (!enabled) return;
    if (given) {
      setState({ facts, item: given, picked: null });
      return;
    }
    let live = true;
    optionalPart(() => import('../../atlas/projectQuestion.js'))
      .then((reader) => {
        if (live) setState({ facts, item: reader?.projectQuestion(facts), picked: null });
      })
      .catch(() => {
        if (live) setState({ facts, item: null, picked: null });
      });
    return () => {
      live = false;
    };
  }, [enabled, facts, given]);
  const pending = enabled && state?.facts !== facts;
  if (!enabled || pending || !state?.item) return { question: null, pending };
  const publicWeb = WEB && src.kind === 'github' && atlas.meta?.isPrivate === false;
  const { item, picked } = state;
  const question = (
    <ProjectQuestion
      key={JSON.stringify([item.p, item.line, item.code])}
      item={item}
      picked={picked}
      countKey={publicWeb ? atlas.key : null}
      onPick={(i) => setState({ ...state, picked: i })}
      onOpen={onOpen}
    />
  );
  return { question, pending: false };
}

function ProjectQuestion({ item, picked, countKey, onPick, onOpen }) {
  const root = useRef(null);
  const feedback = useRef(null);
  const alt = useRef(null);
  const moved = useRef(false);
  const [exploring, setExploring] = useState(false);
  const solved = picked != null;
  const correct = picked === item.correct;
  const lastLine = item.line + item.code.split('\n').length - 1;
  const excerpts =
    !solved && item.other ? [item, item.other].sort((a, b) => a.line - b.line) : [item];
  // The per-project deduplication key stays in this tab. Only these three
  // fixed actions can leave it, never the source, path, selection or score.
  useEffect(() => {
    if (!countKey) return;
    const el = root.current;
    const seen = () => usedOnce('project-question', countKey);
    if (!window.IntersectionObserver) {
      seen();
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          seen();
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -64px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [countKey]);
  useLayoutEffect(() => {
    if (!solved || !moved.current) return;
    moved.current = false;
    feedback.current?.focus({ preventScroll: true });
    feedback.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [solved]);

  // A second run with one value changed opens below the answer. Move focus to it
  // and bring its top into view, so what's read and what's seen stay together on
  // a phone. Closing it leaves focus on the button that closed it.
  const opened = useRef(false);
  useLayoutEffect(() => {
    if (!exploring || !opened.current) return;
    opened.current = false;
    if (alt.current) {
      alt.current.focus({ preventScroll: true });
      alt.current.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    } else feedback.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [exploring]);
  return (
    <section ref={root} className="project-question" aria-labelledby="pq-prompt">
      {/* (a guide's question is about how it works: a drawing first, its line of code once you've answered) */}
      {item.icon && !solved ? (
        <div className="pq-sample pq-draw" style={{ '--c': item.tone }} aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d={item.icon} />
          </svg>
        </div>
      ) : (
        <div className="pq-sample">
          <span className="pq-file" title={item.p}>
            <span aria-hidden="true">&lt;/&gt;</span>
            {item.p.split('/').pop()}
            {excerpts.length === 1 && (
              <span>
                {lastLine === item.line ? `Line ${item.line}` : `Lines ${item.line}–${lastLine}`}
              </span>
            )}
          </span>
          {excerpts.map(({ line, code }) => (
            <div key={line} className="pq-line">
              {excerpts.length > 1 && <span aria-label={`Line ${line}`}>{line}</span>}
              <code>{code}</code>
            </div>
          ))}
          {item.cases && <SampleVisual c={item.cases[0]} revealed={solved} caption />}
        </div>
      )}
      <div className="pq-body">
        <div className="pq-kicker">
          <Icon name="practice" size={16} /> Quick question
        </div>
        <h2 id="pq-prompt">{item.ask}</h2>
        {solved ? (
          <div
            ref={feedback}
            className="pq-feedback"
            role="group"
            tabIndex={-1}
            aria-labelledby="pq-result"
            aria-describedby="pq-why"
          >
            <p id="pq-result">
              {correct && <Icon name="tick" size={17} />}
              {correct ? 'Correct' : 'Answer'} <strong>{item.choices[item.correct]}</strong>
            </p>
            <p id="pq-why">{item.why}</p>
            <div className="pq-actions">
              <button
                className="pq-source"
                type="button"
                aria-label={`Open line ${item.line} in ${item.p}`}
                onClick={(e) => {
                  if (countKey) usedOnce('project-source', countKey);
                  e.currentTarget.focus({ preventScroll: true });
                  onOpen(item);
                }}
              >
                Open line {item.line} <span aria-hidden="true">→</span>
              </button>
              {(item.play || item.cases) && (
                <button
                  type="button"
                  className="pq-try"
                  aria-expanded={exploring}
                  onClick={() => {
                    opened.current = !exploring && !!item.cases;
                    setExploring((v) => !v);
                  }}
                >
                  {exploring
                    ? item.cases
                      ? 'Hide this run'
                      : 'Hide input'
                    : item.cases
                      ? `Try ${item.cases[1].label}`
                      : 'Try another input'}
                </button>
              )}
            </div>
            {exploring &&
              (item.cases ? <AltRun boxRef={alt} item={item} /> : <ChangePlay play={item.play} />)}
          </div>
        ) : (
          <div className="pq-options" role="group" aria-labelledby="pq-prompt">
            {item.choices.map((choice, i) => (
              <button
                key={choice}
                type="button"
                onClick={() => {
                  if (countKey) usedOnce('project-answer', countKey);
                  moved.current = true;
                  onPick(i);
                }}
              >
                {choice}
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
