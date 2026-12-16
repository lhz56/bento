// One question on the map, with the original line one click away. Keep the
// selection in this view only, including when switching to the phone layout.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usedOnce, WEB } from '../../web.js';
import { optionalPart } from '../../web/fresh.js';
import Icon from '../Icons.jsx';
import ChangePlay from './ChangePlay.jsx';
import '../../styles/app/project-question.css';

export function useProjectQuestion(atlas, onOpen) {
  const { facts, src, featured } = atlas;
  const enabled = !!(
    facts?.heads?.length &&
    !featured &&
    src?.root &&
    (src.kind === 'github' || src.kind === 'local')
  );
  const [state, setState] = useState(null);
  // Load the readers only after an import. A missing chunk or an unreadable
  // excerpt must never keep someone out of the rest of their project.
  useEffect(() => {
    if (!enabled) return;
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
  }, [enabled, facts]);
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

  useLayoutEffect(() => {
    if (exploring) feedback.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [exploring]);
  return (
    <section ref={root} className="project-question" aria-labelledby="pq-prompt">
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
      </div>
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
              {item.play && (
                <button
                  type="button"
                  className="pq-try"
                  aria-expanded={exploring}
                  onClick={() => setExploring((v) => !v)}
                >
                  {exploring ? 'Hide input' : 'Try another input'}
                </button>
              )}
            </div>
            {exploring && <ChangePlay play={item.play} />}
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
