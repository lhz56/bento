// The built-in Snake map opens on one question about its real server: both
// players hit the wall on the same move, so who wins? After a guess the move
// plays out (both heads leave the board together), then the server's two wall
// checks run in their real order. Player 1 is checked first, so that check ends
// the game and Player 2's never runs. A what-if swaps the two checks to show the
// order is the whole story. It's a picture of the quoted lines, never the game
// running, and the real code is one press away, unchanged.
//
// On the web (never in the desktop app) four fixed clicks are counted, each at
// most once per page load, whatever is replayed, reset, swapped back and forth,
// reopened or re-laid out: try:snake-view (the card first comes into view),
// try:snake-guess (the first answer picked, Draw included), try:snake-swap (the
// first time the checks are swapped to Player 2 first) and try:snake-source (the
// first press of either real-code link once the code is in). Nothing else goes
// with them: not the answer, whether it was right, the project, a file or a line.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import FEATURED from '../../atlas-featured.json';
import {
  CHOICES,
  SOURCES,
  isBuiltInSnake,
  lastLine,
  outcome,
  wallChecks,
} from '../../atlas/snakeChallenge.js';
import Icon from '../Icons.jsx';
import { usedOnce, WEB } from '../../web.js';
import '../../styles/app/snake-challenge.css';

const NAME = { 1: 'Player 1', 2: 'Player 2' };
const REAL = outcome('real');
const SWAPPED = outcome('swapped');
const LINES = wallChecks().map((c) => c.line);

// What plays after a guess or a replay (both players move again, then the
// checks in whichever order is on), and after a swap (the move has already
// happened: only the checks run again). Each step: [phase, ms from the start].
const FULL = [
  ['move', 60],
  ['c0', 720],
  ['c1', 1000],
  ['c2', 1480],
  ['done', 1860],
];
const CHECKS = [
  ['c1', 320],
  ['c2', 800],
  ['done', 1180],
];
const ORDER = ['ask', 'start', 'move', 'c0', 'c1', 'c2', 'done'];
const atLeast = (phase, step) => ORDER.indexOf(phase) >= ORDER.indexOf(step);
const still = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The challenge for the built-in Snake map, or null for any other project. The
 * guess and the order live here, so switching between the phone and computer
 * layouts keeps them.
 */
export function useSnakeChallenge(atlas, onOpen) {
  const on = isBuiltInSnake(atlas, FEATURED);
  const [state, setState] = useState({ guess: null, swapped: false });
  if (!on) return null;
  return (
    <SnakeChallenge
      guess={state.guess}
      swapped={state.swapped}
      ready={!!atlas.src?.root || !!atlas.fetchError}
      onGuess={(guess) => setState({ guess, swapped: false })}
      onSwap={(swapped) => setState((s) => ({ ...s, swapped }))}
      onReset={() => setState({ guess: null, swapped: false })}
      onOpen={onOpen}
    />
  );
}

function SnakeChallenge({ guess, swapped, ready, onGuess, onSwap, onReset, onOpen }) {
  const answered = guess != null;
  const [phase, setPhase] = useState(answered ? 'done' : 'ask');
  const [run, setRun] = useState(/** @type {{ n: number, steps: any[] } | null} */ (null));
  const root = useRef(null);
  const feedback = useRef(null);
  const firstChoice = useRef(null);
  const focusNext = useRef(/** @type {'feedback' | 'choices' | null} */ (null));
  const now = swapped ? SWAPPED : REAL;

  // Every press starts its own run and cancels the last, so quick presses
  // always settle on the state of the last one.
  const play = (steps, from) => {
    if (still()) {
      setPhase('done');
      setRun(null);
      return;
    }
    setPhase(from);
    setRun((r) => ({ n: (r?.n || 0) + 1, steps }));
  };
  // (counted once per page load: usedOnce keeps each of these four in this tab)
  useEffect(() => {
    const el = root.current;
    if (!WEB || !el) return undefined;
    const seen = () => usedOnce('snake-view');
    if (!window.IntersectionObserver) {
      seen();
      return undefined;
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
  }, []);
  useEffect(() => {
    if (!run) return undefined;
    const timers = run.steps.map(([step, ms]) => setTimeout(() => setPhase(step), ms));
    return () => timers.forEach(clearTimeout);
  }, [run]);

  useLayoutEffect(() => {
    const to = focusNext.current;
    focusNext.current = null;
    if (to === 'feedback') feedback.current?.focus({ preventScroll: true });
    if (to === 'choices') firstChoice.current?.focus({ preventScroll: true });
    // The move plays in the picture: where the card is narrow (the picture above the question), bring its top
    // into view, else keep what was pressed in view.
    const card = root.current;
    if (to === 'feedback' && card && card.offsetWidth <= 640)
      card.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    else if (to) {
      const el = to === 'feedback' ? feedback.current : firstChoice.current;
      el?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
    }
  }, [guess]);

  const moved = atLeast(phase, 'move');
  const checking = atLeast(phase, 'c0');
  const done = phase === 'done';
  const shown = (step) => atLeast(phase, step);
  // where each player stands in the story: checked and out, never checked, and who won
  const stateOf = (n) => {
    if (!checking) return '';
    const first = now.checks[0].player;
    if (n === first) return shown('c1') ? 'out' : '';
    return shown('c2') ? 'unchecked' : '';
  };
  const said = (n) => {
    const s = stateOf(n);
    if (done && now.winner === n) return s === 'unchecked' ? 'Not checked · wins' : 'Wins';
    if (s === 'out') return 'Checked: out';
    if (s === 'unchecked') return 'Not checked';
    return '';
  };
  const picture =
    'Two snakes on separate rows. Player 1 and Player 2 both have their heads at x = 0, against the left wall, and both are heading left, so on the next move both go to x = −1, off the board.' +
    (done
      ? ` ${swapped ? 'What if, with the checks swapped' : 'The real order'}: ${NAME[now.checks[0].player]} is checked first and is out, so ${NAME[now.winner]} wins and ${NAME[now.checks[1].player]} is never checked.`
      : '');
  const openAt = (src) => (e) => {
    if (!ready) return;
    usedOnce('snake-source');
    e.currentTarget.focus({ preventScroll: true });
    onOpen(src);
  };
  const loop = SOURCES.loop;
  const winner = SOURCES.winner;

  const swap = () => {
    if (!swapped) usedOnce('snake-swap');
    onSwap(!swapped);
    play(CHECKS, 'c0');
  };
  const replay = () => play(FULL, 'start');

  return (
    <section
      ref={root}
      className={`snake-q${answered ? ' sq-answered' : ''}${swapped ? ' sq-whatif' : ''}`}
      aria-labelledby="sq-prompt"
      data-phase={phase}
    >
      <div className="sq-stage">
        <div className="sq-board" role="img" aria-label={picture}>
          {[1, 2].map((n) => (
            <div
              key={n}
              className={`sq-row sq-p${n}${stateOf(n) ? ` sq-${stateOf(n)}` : ''}${done && now.winner === n ? ' sq-won' : ''}`}
            >
              <span className="sq-lane" aria-hidden="true">
                <span className="sq-off">{!moved && <span className="sq-dir">←</span>}</span>
                <span className="sq-cells">
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
                <span
                  className={`sq-snake${moved ? ' sq-moved' : ''}${phase === 'start' ? ' sq-snap' : ''}`}
                >
                  <b className="sq-head">
                    {n}
                    {checking && <em className="sq-mark">{stateOf(n) === 'out' ? '✕' : '!'}</em>}
                  </b>
                  <b />
                  <b />
                </span>
              </span>
              <span className="sq-who">
                <span className="sq-name">{NAME[n]}</span>
                <span className="sq-said" aria-hidden="true">
                  {said(n)}
                </span>
              </span>
            </div>
          ))}
          <span className="sq-wall" aria-hidden="true" />
          <span className="sq-axis" aria-hidden="true">
            <span>−1</span>
            <span>x = 0</span>
          </span>
        </div>
        {answered && (
          // The server's two checks, in the order it runs them, with the what-if and the replay beside them, so
          // what they change stays in view on a phone too.
          <div className="sq-checks">
            <div className="sq-ch-h">
              {swapped ? (
                <>
                  <span className="sq-tag">What if</span> Made-up order
                </>
              ) : (
                <>
                  The server’s order <span className="sq-lines">game.js {LINES.join(', ')}</span>
                </>
              )}
            </div>
            <ol
              aria-label={swapped ? 'Made-up order of the checks' : 'The order the server checks'}
            >
              {now.checks.map((c, i) => {
                const lit = shown(i === 0 ? 'c1' : 'c2');
                return (
                  <li
                    key={c.player}
                    className={`sq-p${c.player}${lit ? (i === 0 ? ' sq-hit' : ' sq-skip') : ''}`}
                  >
                    <span className="sq-ord">{i ? '2nd' : '1st'}</span>
                    <span className="sq-chip" aria-hidden="true">
                      {c.player}
                    </span>
                    <span className="sq-qq">{NAME[c.player]} off the board?</span>
                    <span className="sq-ans">
                      {lit ? (i === 0 ? `Yes · ${NAME[c.returns]} wins` : 'Never asked') : '…'}
                    </span>
                  </li>
                );
              })}
            </ol>
            <div className="sq-tools">
              <button type="button" className="sq-swap" onClick={swap}>
                <span aria-hidden="true">⇅</span>{' '}
                {swapped ? 'Back to the real order' : 'Check Player 2 first'}
              </button>
              <button
                type="button"
                className="sq-replay"
                aria-label="Replay the move"
                title="Replay"
                onClick={replay}
              >
                <Icon name="refresh" size={16} />
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="sq-body">
        <div className="sq-kicker">
          <Icon name="practice" size={16} /> Snake puzzle
        </div>
        <h2 id="sq-prompt">Both hit the wall on the same move. Who wins?</h2>
        {!answered ? (
          <div className="sq-options" role="group" aria-labelledby="sq-prompt">
            {CHOICES.map((c, i) => (
              <button
                key={c.value}
                ref={i === 0 ? firstChoice : null}
                type="button"
                className={c.value ? `sq-p${c.value}` : 'sq-draw'}
                onClick={() => {
                  focusNext.current = 'feedback';
                  usedOnce('snake-guess');
                  onGuess(c.value);
                  play(FULL, 'start');
                }}
              >
                {c.value > 0 && (
                  <span className="sq-chip" aria-hidden="true">
                    {c.value}
                  </span>
                )}
                {c.label}
              </button>
            ))}
          </div>
        ) : (
          <div
            ref={feedback}
            className="sq-feedback"
            role="group"
            tabIndex={-1}
            aria-label="Answer"
            aria-describedby="sq-status"
          >
            <p className="sq-guess">
              Your guess <strong>{CHOICES.find((c) => c.value === guess)?.label}</strong>
              {done &&
                !swapped &&
                (guess === REAL.winner ? (
                  <span className="sq-right">
                    <Icon name="tick" size={15} /> Right
                  </span>
                ) : (
                  <span className="sq-not">Not quite</span>
                ))}
            </p>
            <p id="sq-status" role="status" className={`sq-result${done ? '' : ' sq-wait'}`}>
              {done ? (
                <>
                  {swapped && <span className="sq-tag">What if</span>}
                  <strong>{NAME[now.winner]} wins.</strong>{' '}
                  {swapped
                    ? 'Checked first, Player 2 is out, so Player 1 is never checked. The real code still checks Player 1 first.'
                    : 'Both are off the board, but the server checks Player 1 first and stops there. Player 2 is never checked.'}
                </>
              ) : (
                'Watch the move…'
              )}
            </p>
            <div className="sq-actions">
              <button
                type="button"
                className="sq-source"
                aria-disabled={!ready || undefined}
                aria-label={
                  ready
                    ? `See the real code: lines ${loop.line}–${lastLine(loop)} in ${loop.p}`
                    : 'Getting the real code'
                }
                onClick={openAt(loop)}
              >
                {ready ? 'See the real code' : 'Getting the code…'}{' '}
                <span aria-hidden="true">→</span>
              </button>
              <span className="sq-more">
                <button
                  type="button"
                  className="sq-link"
                  aria-disabled={!ready || undefined}
                  aria-label={`Where the winner is sent: lines ${winner.line}–${lastLine(winner)} in ${winner.p}`}
                  onClick={openAt(winner)}
                >
                  Where the winner is sent
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  className="sq-link"
                  onClick={() => {
                    focusNext.current = 'choices';
                    setRun(null);
                    setPhase('ask');
                    onReset();
                  }}
                >
                  Start over
                </button>
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
