// Studying a project: ways to learn from it, from a guided read to building a mini version.
import { useState } from 'react';
import { asksFor } from '../../atlas/asks.js';
import { Detective } from './Detective.jsx';
import Md from '../Md.jsx';
import { TourPreview } from './Tour5.jsx';

export function Study({
  facts,
  readFile,
  onOpen,
  atlas,
  narration,
  onAsk,
  onFeature,
  narrating,
  tour = [],
  onTour,
  five = null,
  onFive,
}) {
  const [feat, setFeat] = useState('');
  // (an AI's own questions are just words; the ones every project gets carry what they ask)
  /** @type {{ q: string, intent?: string }[]} */
  const qs = narration?.learn?.length ? narration.learn.map((q) => ({ q })) : asksFor(facts?.kind);
  return (
    <section className="asec" id="sec-study">
      <div className="sec-head">
        <div>
          <div className="kicker">study it</div>
          <h2>Go deeper</h2>
          <p className="sec-sub">
            Each question opens a lesson built on the real files, with the code on the right.
          </p>
        </div>
      </div>
      {!tour.length && five && <TourPreview steps={five} facts={facts} onStart={onFive} />}
      {tour.length > 0 && (
        <div className="tour">
          <div className="tour-h">
            <span className="mini-h">read it in this order</span>
            <button className="btn" onClick={() => onTour(0)}>
              Start the tour →
            </button>
          </div>
          <ol>
            {tour.map((stop, i) => (
              <li key={stop.p}>
                <button onClick={() => onTour(i)}>
                  <span className="tour-n">{i + 1}</span>
                  <span className="tour-p">{stop.p}</span>
                  <span className="tour-w">
                    <Md text={stop.why} />
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
      {!narrating && readFile && (
        <Detective facts={facts} narration={narration} readFile={readFile} onOpen={onOpen} />
      )}
      <div className="study">
        <div className="nexts">
          {qs.map(({ q, intent }, i) => (
            <button key={i} className="next" onClick={() => onAsk(q, undefined, intent)}>
              {q}
              <span>→</span>
            </button>
          ))}
          {narrating && !narration?.learn?.length && (
            <div className="muted small" style={{ marginTop: 8 }}>
              Better questions arrive when the reading is done.
            </div>
          )}
        </div>
        <form
          className="cv-feature"
          onSubmit={(e) => {
            e.preventDefault();
            if (feat.trim()) {
              onFeature(feat.trim());
              setFeat('');
            }
          }}
        >
          <span className="cv-fi">⌁</span>
          <input
            value={feat}
            onChange={(e) => setFeat(e.target.value)}
            placeholder={`Build a feature in ${atlas.name.split('/').pop()}: “add a dark mode toggle”…`}
          />
          <button className="btn" disabled={!feat.trim()}>
            Show me how
          </button>
        </form>
      </div>
    </section>
  );
}
