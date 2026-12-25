// One question at the end of a story on the web version: did it make sense? One tap, asked once, and only the word
// tapped is counted.
import { useState } from 'react';
import { load, save } from '../../../store.js';
import { used, WEB } from '../../../web.js';

const KEY = 'bento.eli5.sense';

export default function Sense() {
  const [ask] = useState(() => WEB && !load(KEY, false));
  const [said, setSaid] = useState(false);
  if (!ask) return null;
  const say = (word) => {
    used(`eli5-sense-${word}`);
    save(KEY, true);
    setSaid(true);
  };
  return (
    <div className="e5-sense" role="group" aria-label="Did that make sense?">
      {said ? (
        <p role="status">Thanks. That helps make it clearer.</p>
      ) : (
        <>
          <b>Did that make sense?</b>
          <button type="button" onClick={() => say('yes')}>
            Yes
          </button>
          <button type="button" onClick={() => say('some')}>
            Sort of
          </button>
          <button type="button" onClick={() => say('no')}>
            No
          </button>
        </>
      )}
    </div>
  );
}
