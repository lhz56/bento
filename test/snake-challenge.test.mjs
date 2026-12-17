// The built-in Snake map's first question: its answer, its quotes against the project's code at the pinned commit,
// which maps it appears on, and that it never counts or runs anything.
// node test/snake-challenge.test.mjs
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import FEATURED from '../src/atlas-featured.json' with { type: 'json' };
import {
  CHOICES,
  SNAKE,
  SNAKE_COMMIT,
  SOURCES,
  START,
  isBuiltInSnake,
  lastLine,
  moveLines,
  outcome,
  playMove,
  wallChecks,
} from '../src/atlas/snakeChallenge.js';
import { sameLines } from '../src/atlas/sourceMatch.js';
import { PINNED, PINNED_COMMIT } from './fixtures/snake-pinned.mjs';
import { pinnedText } from '../scripts/web-snake-challenge.mjs';

let fail = 0;
const check = (ok, label, extra = '') => {
  if (!ok) fail++;
  console.log(`${ok ? '✓' : '✗'} ${label}${ok ? '' : ` → ${extra}`}`);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- the pinned source
check(SNAKE_COMMIT === PINNED_COMMIT, 'the question and its fixture cite the same commit');
for (const [p, pin] of Object.entries(PINNED)) {
  const text = pinnedText(p);
  const sha = createHash('sha256').update(text).digest('hex');
  check(
    sha === pin.sha256,
    `${p} rebuilds byte for byte from the map's head and the pinned lines`,
    sha,
  );
  check(text.split('\n').length === pin.lines, `${p} has all ${pin.lines} lines`);
}
// (the hash the earlier playable Snake checked server/game.js against at the same commit)
check(
  PINNED['server/game.js'].sha256 ===
    'bf11c3a14cd6f1f8c5a3307cd8649c9339d847ee81954ae2925a7ca8e2410616',
  'server/game.js is the copy pinned before',
);

// ---- the part of game.js shown first on a small screen is Player 1's check and the return that ends the game
{
  const [from, to] = SOURCES.loop.focus;
  const file = pinnedText(SOURCES.loop.p).split('\n');
  check(
    from === wallChecks()[0].line &&
      to === from + 1 &&
      /^\s*return 2;$/.test(file[to - 1]) &&
      from > SOURCES.loop.line &&
      to <= lastLine(SOURCES.loop),
    'the code opens on Player 1’s check and its return 2 when the whole quote doesn’t fit',
    JSON.stringify(SOURCES.loop.focus),
  );
}

// ---- every quote is the file's own lines at its line numbers, including the ones past the map's 70-line head
for (const [name, src] of Object.entries(SOURCES)) {
  const file = pinnedText(src.p).split('\n');
  const want = src.code.split('\n');
  const have = file.slice(src.line - 1, src.line - 1 + want.length);
  check(
    want.every((l, i) => l === have[i].trimEnd()),
    `the ${name} quote is ${src.p} lines ${src.line}–${lastLine(src)} exactly`,
    JSON.stringify(have),
  );
  check(
    sameLines(pinnedText(src.p), src.line, src.code),
    `the drawer's check accepts the ${name} quote`,
  );
  check(
    !sameLines(pinnedText(src.p), src.line + 1, src.code),
    `the drawer's check refuses the ${name} quote one line off`,
  );
}
const head = FEATURED[SNAKE].facts.heads.find((h) => h.p === 'server/game.js').head.split('\n');
check(
  head.length === 70 && lastLine(SOURCES.loop) === 71,
  'the loop quote ends on line 71, past the 70 lines the map keeps',
);
check(
  pinnedText('server/game.js').split('\n')[70] === '  }' &&
    PINNED['server/game.js'].after[0] === '  }',
  'line 71 comes from the pinned file, not the head',
);
const changed = pinnedText('server/game.js').replace('    return 2;', '    return 1;');
check(
  !sameLines(changed, SOURCES.loop.line, SOURCES.loop.code),
  'an edited line is stale evidence',
);

// ---- what the quote says happens
const checks = wallChecks();
check(
  same(checks, [
    { player: 1, returns: 2, line: 65 },
    { player: 2, returns: 1, line: 69 },
  ]),
  'the server checks Player 1 (line 65, returns 2), then Player 2 (line 69, returns 1)',
  JSON.stringify(checks),
);
const moves = moveLines();
check(
  moves[1] === 59 && moves[2] === 62 && Math.max(moves[1], moves[2]) < checks[0].line,
  'both players move (lines 59, 62) before any wall check',
  JSON.stringify(moves),
);
check(
  /const winner = gameLoop\(/.test(SOURCES.winner.code) &&
    /emitGameOver\(roomName, winner\)/.test(SOURCES.winner.code),
  "server.js sends gameLoop's number as the winner",
);
const real = outcome('real');
check(
  real.winner === 2 && same(real.checked, [1]) && same(real.skipped, [2]),
  'real order: Player 2 wins, Player 2 never checked',
  JSON.stringify(real),
);
check(
  real.moved[1].x === -1 && real.moved[2].x === -1 && START[1].x === 0 && START[2].x === 0,
  'both go from x = 0 to −1 on the same move',
);
check(START[1].y !== START[2].y, 'on separate rows');
const swapped = outcome('swapped');
check(
  swapped.winner === 1 && same(swapped.checked, [2]) && same(swapped.skipped, [1]),
  'swapped order: Player 1 wins, Player 1 never checked',
  JSON.stringify(swapped),
);
check(same(wallChecks(), checks), 'swapping never changes the real checks');
check(
  playMove(checks, { 1: { x: 3, y: 5, vx: -1, vy: 0 }, 2: { x: 3, y: 9, vx: -1, vy: 0 } })
    .winner === 0,
  'nobody wins while both are on the board',
);
check(
  playMove(checks, { 1: { x: 3, y: 5, vx: -1, vy: 0 }, 2: { x: 0, y: 9, vx: -1, vy: 0 } })
    .winner === 1,
  'only Player 2 off the board: Player 1 wins',
);
check(
  same(
    CHOICES.map((c) => c.label),
    ['Player 1', 'Player 2', 'Draw'],
  ) && CHOICES.some((c) => c.value === real.winner),
  'three choices, one of them right',
);

// ---- which maps ask it
const F = FEATURED[SNAKE];
const built = { key: SNAKE, featured: true, src: { kind: 'github', full: SNAKE }, facts: F.facts };
check(isBuiltInSnake(built, FEATURED), 'the built-in Snake map asks it');
check(
  !isBuiltInSnake({ ...built, featured: undefined }, FEATURED),
  'not a map that isn’t marked built in',
);
check(
  !isBuiltInSnake({ ...built, facts: structuredClone(F.facts) }, FEATURED),
  'not a fresh reading of the same project',
);
check(
  !isBuiltInSnake({ ...built, key: `local:/tmp/${SNAKE}`, src: { kind: 'local' } }, FEATURED),
  'not a local copy',
);
check(!isBuiltInSnake({ ...built, key: 'someone/multiplayerSnake' }, FEATURED), 'not a fork');
for (const other of Object.keys(FEATURED).filter((k) => k !== SNAKE))
  check(
    !isBuiltInSnake(
      { key: other, featured: true, src: { kind: 'github' }, facts: FEATURED[other].facts },
      FEATURED,
    ),
    `not ${other}`,
  );

// ---- nothing run, nothing fetched; the card counts only four fixed clicks, the logic none
for (const file of ['src/ui/atlas/SnakeChallenge.jsx', 'src/atlas/snakeChallenge.js']) {
  const code = fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  check(
    !/\bused\(|\bcount\(|countOnce|fetch\(|eval\(|new Function|Worker\(|import\(|localStorage|sessionStorage|indexedDB/.test(
      code,
    ),
    `${file} fetches, stores and runs nothing`,
  );
}
{
  const logic = fs.readFileSync(new URL('../src/atlas/snakeChallenge.js', import.meta.url), 'utf8');
  check(!/web\.js|usedOnce/.test(logic), 'the Snake logic counts nothing');
  const card = fs.readFileSync(
    new URL('../src/ui/atlas/SnakeChallenge.jsx', import.meta.url),
    'utf8',
  );
  const calls = [...card.matchAll(/usedOnce\(([^)]*)\)/g)].map((m) => m[1]);
  check(
    JSON.stringify(calls) ===
      JSON.stringify(["'snake-view'", "'snake-source'", "'snake-swap'", "'snake-guess'"]),
    'the card counts only snake-view, -guess, -swap and -source, each a fixed word with no key',
    calls.join(' '),
  );
  check(
    /import \{ usedOnce, WEB \} from '\.\.\/\.\.\/web\.js';/.test(card) &&
      /if \(!WEB \|\| !el\) return undefined;/.test(card),
    'counted only on the web, through the once-per-page usedOnce',
  );
}

console.log(fail ? `\n${fail} failed` : '\nall passed');
process.exit(fail ? 1 : 0);
