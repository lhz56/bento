// These short, reviewed questions use only public, merged edits. An excerpt may
// come from a test fixture. Never infer a question from a title or run the patch.
// The original hunk and head let a reader jump to the evidence even after new merges.
const react = 'react/react';
const next = 'vercel/next.js';
const bento = 'lhz56/bento';

export const changes = [
  {
    id: 'react-exit',
    full: react,
    number: 38279,
    head: 'b6d65a2e79d04fd9137e70d1fce400885a42d380',
    path: 'scripts/jest/jest-cli.js',
    part: 1,
    line: 413,
    title: 'Can a failed test look like a pass?',
    prompt:
      'React runs its tests in a separate process. Jest exits with code 2. Which code does this new line report?',
    code: 'process.exitCode = code ?? 1;',
    choices: ['0', '1', '2'],
    correct: 2,
    hint: 'The number after ?? is a backup. Is the value on the left missing?',
    why: 'The ?? operator keeps 2. It uses 1 only for null or undefined. The old wrapper only handled code 1, so other failures could look like a pass.',
  },
  {
    id: 'next-shutdown',
    full: next,
    number: 103250,
    head: 'c1a9b9138594e3af8a319ac15a89f95d2b5e1ce1',
    path: 'turbopack/crates/turbo-tasks-backend/src/backend/mod.rs',
    part: 1,
    line: 2299,
    title: 'What if the task is already gone?',
    prompt:
      'Next.js is shutting down. A task it wants to cancel has already disappeared. What happens in this version?',
    code: 'let Some(mut task) = ctx.try_task(task_id, TaskDataCategory::All) else {\n    return;\n};',
    choices: ['Retry', 'Skip this task', 'Stop with an error'],
    correct: 1,
    hint: 'If the lookup finds nothing, Rust takes the else branch. What does return end?',
    why: 'The early return ends this one cancellation. There’s no task left to update, so the rest of shutdown can keep going.',
  },
  {
    id: 'go-files',
    full: bento,
    number: 16,
    head: 'f113a9c2d881c2d8774f8ce7ea7125b3cfdd8fea',
    path: 'test/atlas.test.mjs',
    part: 1,
    line: 343,
    title: 'Which Go file does this use?',
    prompt:
      'The cart package defines Cart in cart.go and Item in item.go. Which file should Bento connect to pay?',
    code: 'func pay(items ...cart.Item) {}',
    choices: ['item.go', 'cart.go', 'Both files'],
    correct: 0,
    hint: 'The package is cart. The name after the dot tells you which type pay uses.',
    why: 'Item is declared in item.go. A Go import names a folder, so picking the first file in it used to hide which files people actually relied on.',
  },
  {
    id: 'react-native',
    full: react,
    number: 38716,
    head: '45c28d9f2869638bb7ff360cfb15aa58bb72ea59',
    path: 'packages/react-devtools-shared/src/backend/utils/index.js',
    part: 1,
    line: 259,
    title: 'What if there’s no navigator?',
    prompt: 'React DevTools runs somewhere with no navigator variable. What happens to this check?',
    code: "typeof navigator !== 'undefined' &&\n(navigator.product as string) === 'ReactNative'",
    choices: ['It throws', 'It stops at false', 'It returns true'],
    correct: 1,
    hint: 'typeof can check a missing global. If the first test fails, does && need the second one?',
    why: 'The first test is false. JavaScript skips the right side of &&, so the check never tries to read product from a missing navigator.',
  },
  {
    id: 'next-backspace',
    full: next,
    number: 102528,
    head: 'b7de3a3f7a4a3eecb049f6fb6ab0cd76b10ee95e',
    path: 'packages/next/src/lib/upgrade/secret-input.ts',
    part: 2,
    line: 75,
    title: 'Can Backspace split a smile?',
    prompt:
      'The Next.js setup prompt contains a😀. You press Backspace once. What remains after this change?',
    code: "value = [...value].slice(0, -1).join('')",
    choices: ['Nothing', 'a and half the emoji', 'Just a'],
    correct: 2,
    hint: 'Spreading this string makes two entries, one for a and one for 😀.',
    why: 'The smile takes two UTF-16 units but one Unicode code point. Spreading the string keeps that pair together, so removing the last entry leaves a. Some emoji use several code points.',
  },
  {
    id: 'path-alias',
    full: bento,
    number: 13,
    head: '98e295f92e977c3f7825ebafffeddbba635e3269',
    path: 'test/atlas.test.mjs',
    part: 1,
    line: 575,
    title: 'Is that a comment or a path?',
    prompt:
      'Bento strips comments from a TypeScript settings file. What should it do with the /* inside these quotes?',
    code: '"@lib/*": ["./packages/lib/src/*"],',
    choices: ['Keep it', 'Start a comment', 'Drop the line'],
    correct: 0,
    hint: 'The slash and star are inside a quoted string. They help match filenames.',
    why: 'Here the star stands for part of a path. Reading the quoted text first keeps the alias intact, so @lib/money can lead to the right source file.',
  },
  {
    id: 'react-cause',
    full: react,
    number: 38283,
    head: '2155efe737a2fcf4cbe51dfccd702c09e84f4f49',
    path: 'packages/react-client/src/ReactFlightClient.js',
    part: 3,
    line: 4345,
    title: 'Does an empty cause still count?',
    prompt:
      'React is in development mode. The errorInfo object has a cause property whose value is undefined. Does React enter this block?',
    code: "if (__DEV__ && 'cause' in errorInfo) {",
    choices: ['Yes', 'No'],
    correct: 0,
    hint: 'The in operator asks whether a property exists. What is the difference between a missing property and an empty one?',
    why: 'The property exists, even if its value is undefined. Checking for the property lets React handle a cause that arrives later.',
  },
  {
    id: 'next-default',
    full: next,
    number: 102520,
    head: 'b0c98f06f1b8d0324b50e7baf6995c8d0f330a2d',
    path: 'packages/next/src/server/config.ts',
    part: 2,
    line: 577,
    title: 'Can a new default override you?',
    prompt:
      'You explicitly turned this Next.js setting off. Its new default is true. What does this line leave in your settings?',
    code: 'result.experimental.turbopackMinifyBeforeChunking ??= true',
    choices: ['true', 'false', 'undefined'],
    correct: 1,
    hint: 'An explicit false and a missing value mean different things to ??=.',
    why: 'The assignment only happens if the value is null or undefined. Your false stays in place. Someone who never chose a value gets the new default.',
  },
  {
    id: 'python-roots',
    full: bento,
    number: 12,
    head: '18dbada1293b892388bceb0e5fefffb3f1f52a35',
    path: 'test/atlas.test.mjs',
    part: 1,
    line: 573,
    title: 'Where does this Python import go?',
    prompt:
      'One repository holds an app and a library. The library keeps its Python packages under packages/shared/src. Which file supplies cents here?',
    code: 'from shared.money import cents',
    choices: [
      'apps/api/money.py',
      'packages/shared/src/cents.py',
      'packages/shared/src/shared/money.py',
    ],
    correct: 2,
    hint: 'Start at the library’s src folder. Each dot in shared.money separates two parts of the path.',
    why: 'The package is shared and the module is money.py. The name cents lives inside it. Looking in each project’s source folder lets Bento find this link across the repository.',
  },
  {
    id: 'bento-tests',
    full: bento,
    number: 3,
    head: '0ec6d543d9b2e10b48fc53ecec860d61f4f49057',
    path: 'src/ui/stage/Tests.jsx',
    part: 1,
    line: 5,
    title: 'Which line crashed Bento?',
    prompt:
      'Switch lessons with the Tests tab open. The new lesson has no tests. Pick the line that breaks.',
    // This question uses the two real deleted lines from pull-example.json.
    code: '',
    choices: [],
    correct: 1,
    hint: '',
    why: '',
  },
];

export const nameOf = (item) =>
  item.full === react ? 'React' : item.full === next ? 'Next.js' : 'Bento';
export const keyOf = (item) => `${item.full}/pull/${item.number}`;
export const challengePath = (item) => `/try/challenge/${item.id}/`;
export const changeFor = (key) => changes.find((item) => keyOf(item) === key.toLowerCase());
export const changeById = (id) => changes.find((item) => item.id === id);

export function forProjects(list) {
  const projects = new Set(list.map((p) => p.full.toLowerCase()));
  return changes.filter((item) => projects.has(item.full));
}

// Prefer a new question from a followed project. Cycle the remaining picks daily.
// A replay is always possible once the set is finished.
export function pickChange(items, solved, current = null, now = new Date()) {
  const pool = items.filter((item) => item !== current);
  const unseen = pool.filter((item) => !solved.includes(item.id));
  const picks = unseen.length ? unseen : pool;
  const day = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400_000;
  return picks.length ? picks[day % picks.length] : null;
}

// Never attach a reviewed answer to a different revision, path or line.
export function evidence(pr, steps) {
  if (pr?.private !== false || pr.state !== 'Merged') return null;
  const item = changeFor(`${pr.full}/pull/${pr.number}`);
  if (!item || item.head !== pr.head) return null;
  const step = steps.find((s) => s.file.p === item.path && s.part === item.part);
  if (!step?.hunk) return null;
  const excerpt = item.code || 'const cases = lesson.tests?.cases || [];';
  const matches = excerpt
    .split('\n')
    .every((text, i) =>
      step.hunk.rows.some(
        (row) => row.sign === '+' && row.now === item.line + i && row.text.includes(text.trim()),
      ),
    );
  return matches ? { item, step } : null;
}

// Point at the exact line from the question, even when the reader's default
// would be a different assertion in the same test. Keep the host's cached PR intact.
export function withChallenge(pr, walk) {
  const match = evidence(pr, walk.steps);
  if (!match) return { ...walk, example: null };
  const { item, step } = match;
  if (!item.code) return { ...walk, example: item };
  const quiz = {
    ask: item.prompt,
    choices: item.choices,
    correct: item.correct,
    why: item.why,
    hint: item.hint,
  };
  const note = {
    ...step.note,
    line: item.line,
    side: 'after',
    what: item.title,
    check: 'Find the line behind this challenge.',
    concept: 'Predict the result',
    lesson: 'Read the highlighted change and choose what happens.',
    trial: null,
    play: null,
    quiz,
  };
  return {
    ...walk,
    example: item,
    steps: walk.steps.map((s) => (s === step ? { ...s, note } : s)),
  };
}
