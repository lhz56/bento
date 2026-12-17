// The built-in Snake map's first question: both players run into the left wall
// on the same move. Who wins? The answer comes from the server's own lines,
// quoted below exactly as they are at SNAKE_COMMIT. Nothing is run: the order of
// the checks and what each one returns are read from the quote itself, so the
// picture can never disagree with the code it cites.

export const SNAKE = 'HungryTurtleCode/multiplayerSnake';
export const SNAKE_COMMIT = '75d49a13193bf85398b858c4aa7c00f9aeb6740a';

// server/game.js, lines 59–71: both players move, then each is checked against
// the board's edges, Player 1 first. The first check that finds a player off the
// board returns at once, so the second never runs.
const LOOP = [
  '  playerOne.pos.x += playerOne.vel.x;',
  '  playerOne.pos.y += playerOne.vel.y;',
  '',
  '  playerTwo.pos.x += playerTwo.vel.x;',
  '  playerTwo.pos.y += playerTwo.vel.y;',
  '',
  '  if (playerOne.pos.x < 0 || playerOne.pos.x > GRID_SIZE || playerOne.pos.y < 0 || playerOne.pos.y > GRID_SIZE) {',
  '    return 2;',
  '  }',
  '',
  '  if (playerTwo.pos.x < 0 || playerTwo.pos.x > GRID_SIZE || playerTwo.pos.y < 0 || playerTwo.pos.y > GRID_SIZE) {',
  '    return 1;',
  '  }',
].join('\n');

// server/server.js, lines 79–86: the number gameLoop returns is the winner.
const WINNER = [
  '    const winner = gameLoop(state[roomName]);',
  '',
  '    if (!winner) {',
  '      emitGameState(roomName, state[roomName])',
  '    } else {',
  '      emitGameOver(roomName, winner);',
  '      state[roomName] = null;',
  '      clearInterval(intervalId);',
].join('\n');

// (focus: the lines that decide it, Player 1's check and its `return 2;`, shown
// first when the whole quote doesn't fit the code's view; all of it stays marked)
export const SOURCES = {
  loop: { p: 'server/game.js', line: 59, code: LOOP, focus: [65, 66] },
  winner: { p: 'server/server.js', line: 79, code: WINNER },
};

/** the last line a quote covers */
export const lastLine = (src) => src.line + src.code.split('\n').length - 1;

const PLAYER = { One: 1, Two: 2 };
const GRID_SIZE = 20; // server/constants.js at SNAKE_COMMIT

/**
 * Each wall check in the quoted loop, in the order the server runs them: which
 * player it looks at, what it returns, and its line in the file.
 * @param {{ code: string, line: number }} [src]
 * @returns {{ player: number, returns: number, line: number }[]}
 */
export function wallChecks(src = SOURCES.loop) {
  const lines = src.code.split('\n');
  const checks = [];
  lines.forEach((text, i) => {
    const m = /^\s*if \(player(One|Two)\.pos\.x < 0 \|\| player\1\.pos\.x > GRID_SIZE/.exec(text);
    const back = /^\s*return (\d+);\s*$/.exec(lines[i + 1] || '');
    if (m && back)
      checks.push({ player: PLAYER[m[1]], returns: Number(back[1]), line: src.line + i });
  });
  return checks;
}

/** the line where each player moves, from the quote */
export function moveLines(src = SOURCES.loop) {
  const out = {};
  src.code.split('\n').forEach((text, i) => {
    const m = /^\s*player(One|Two)\.pos\.x \+= player\1\.vel\.x;/.exec(text);
    if (m && !(PLAYER[m[1]] in out)) out[PLAYER[m[1]]] = src.line + i;
  });
  return out;
}

const off = ({ x, y }) => x < 0 || x > GRID_SIZE || y < 0 || y > GRID_SIZE;

/**
 * One move of the game, as the quoted loop makes it: every player moves first,
 * then the checks run in order and the first player found off the board ends
 * the move with that check's return value.
 * @param {{ player: number, returns: number, line: number }[]} checks
 * @param {Record<number, { x: number, y: number, vx: number, vy: number }>} players
 */
export function playMove(checks, players) {
  const moved = Object.fromEntries(
    Object.entries(players).map(([n, p]) => [n, { x: p.x + p.vx, y: p.y + p.vy }]),
  );
  const checked = [];
  for (const check of checks) {
    checked.push(check.player);
    if (off(moved[check.player])) {
      const skipped = checks.slice(checked.length).map((c) => c.player);
      return { winner: check.returns, out: check.player, checked, skipped, moved };
    }
  }
  return { winner: 0, out: 0, checked, skipped: [], moved };
}

// The question's starting position: both heads on the left edge (x = 0) on
// separate rows, both heading left.
export const START = {
  1: { x: 0, y: 5, vx: -1, vy: 0 },
  2: { x: 0, y: 14, vx: -1, vy: 0 },
};

export const CHOICES = [
  { label: 'Player 1', value: 1 },
  { label: 'Player 2', value: 2 },
  { label: 'Draw', value: 0 },
];

/**
 * The real order, or the made-up one with the two checks swapped (each keeps
 * its own return value). Only the real one is the project's code.
 * @param {'real' | 'swapped'} order
 */
export function outcome(order) {
  const real = wallChecks();
  const checks = order === 'swapped' ? [...real].reverse() : real;
  return { checks, ...playMove(checks, START) };
}

/** Whether this open map is the built-in Snake snapshot (never an import or a local copy). */
export function isBuiltInSnake(atlas, featured) {
  return !!(
    atlas?.featured === true &&
    atlas.key === SNAKE &&
    atlas.src?.kind === 'github' &&
    featured?.[SNAKE] &&
    atlas.facts === featured[SNAKE].facts
  );
}
