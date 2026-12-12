// A small entry point beside the project box or inside the followed-project feed.
import { useEffect, useId, useRef, useState } from 'react';
import { changes, keyOf, nameOf, pickChange } from '../atlas/changeChallenges.js';
import { useSolvedChanges } from '../hooks/useSolvedChanges.js';
import { used } from '../web.js';
import Icon from './Icons.jsx';
import '../styles/app/73-change-pick.css';

export default function ChallengePick({ items = changes, onOpen, feed = false, onChoose = null }) {
  const solved = useSolvedChanges();
  const [show, setShow] = useState(false);
  const toggle = useRef(null);
  const id = useId();
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) setToday(new Date());
    };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, []);
  const pick = pickChange(items, solved, null, today);
  if (!pick) return null;
  const open = (item) => {
    used(feed ? 'challenge-feed' : 'challenge-pick');
    onChoose?.();
    onOpen(keyOf(item), { challenge: 'start' });
  };
  const count = changes.filter((item) => solved.includes(item.id)).length;
  return (
    <div
      className="change-pick"
      onKeyDown={(e) => {
        if (show && e.key === 'Escape') {
          e.stopPropagation();
          setShow(false);
          toggle.current?.focus();
        }
      }}
    >
      <div className="change-pick-top">
        <button className="change-play" type="button" onClick={() => open(pick)}>
          <span className="change-glyph">
            <Icon name="practice" size={20} />
          </span>
          <span>
            <small>
              {solved.includes(pick.id) ? 'Play again' : 'Try a change'} · {nameOf(pick)} #
              {pick.number}
            </small>
            <b>{pick.title}</b>
          </span>
          <Icon name="chevron" size={16} />
        </button>
        <button
          type="button"
          className="change-all"
          aria-expanded={show}
          aria-controls={id}
          ref={toggle}
          onClick={() => setShow(!show)}
        >
          {show ? 'Close' : `All ${changes.length}`}
          <Icon name={show ? 'up' : 'down'} size={14} />
        </button>
      </div>
      <div className="change-library" id={id} hidden={!show}>
        <div>
          {count} of {changes.length} solved
        </div>
        {changes.map((item) => (
          <button type="button" key={item.id} onClick={() => open(item)}>
            <span>
              {nameOf(item)} #{item.number}
            </span>
            <b>{item.title}</b>
            {solved.includes(item.id) ? (
              <>
                <span className="sr-only">Solved</span>
                <Icon name="tick" size={16} />
              </>
            ) : (
              <Icon name="chevron" size={15} />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
