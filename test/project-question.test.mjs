// The import question uses the map's short excerpts. These tests never run a
// project's code or reach out to the network, including for the real snapshots.
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import core from '../electron/atlas-core.cjs';
import { projectQuestion } from '../src/atlas/projectQuestion.js';

const cut = 'if (total >= 80) return 0;';
const imports = "import { save } from './store.js';\nimport { validate } from './rules.js';";
const preview = (text, p = 'app.js', lang = 'JavaScript') => ({
  heads: [{ p, head: text }],
  files: [{ p, lang, lines: text.split('\n').length }],
});
const pick = (...args) => projectQuestion(preview(...args));
const answer = (q) => q.choices[q.correct];

test('a real comparison wins over project structure and retains its exact line', () => {
  const facts = preview(imports + '\r\n\r\n  ' + cut + '\r\n');
  const before = structuredClone(facts);
  const q = projectQuestion(facts);
  assert.equal(q.kind, 'predict');
  assert.equal(q.p, 'app.js');
  assert.equal(q.line, 4);
  assert.equal(q.code, cut);
  assert.equal(answer(q), 'Yes');
  assert.match(q.why, /includes 80/);
  assert.equal(q.play.show(79), 'Skips this return');
  assert.equal(q.play.show(80), 'Returns 0');
  assert.deepEqual(facts, before);
  assert.equal(answer(pick(cut.replace('>=', '>'))), 'No');
  assert.equal(JSON.stringify(projectQuestion(facts)), JSON.stringify(q));
});

test('only complete comparisons and guards, never part of the next line', () => {
  const q = pick('if (ready) {\n  send();\n}');
  assert.equal(q.code, 'if (ready) {\n  send();\n}');
  assert.equal(q.line, 1);
  assert.equal(pick('if (ready) {\n  send();\n  finish();\n}'), null);
  assert.equal(pick('if (total >= 80) return 0\n  + extra;'), null);
  assert.equal(pick('const add = (x,y) => x + y\n * 2;'), null);
  assert.equal(pick(' '.repeat(3200 - cut.length) + cut + ' more'), null);
  assert.equal(pick('x'.repeat(3199 - cut.length) + '\n' + cut + ' more'), null);
  assert.equal(pick('\n'.repeat(70) + cut), null);
  const check = pick('if score > 10:', 'quiz.py', 'Python');
  assert.equal(answer(check), 'No');
  assert.doesNotMatch(check.ask, /new|change/i);
});

test('examples with fixed operands use only the visible arithmetic', () => {
  for (const [op, value] of [
    ['+', '5'],
    ['-', '1'],
    ['*', '6'],
  ]) {
    const q = pick(`export const blend = (x, y) => x ${op} y;`);
    assert.equal(answer(q), value);
    assert.match(q.ask, /blend\(3, 2\)/);
  }
  assert.equal(pick('const swap = (x, y) => y - x;'), null);
  assert.equal(pick('const sum = (a, b) => a + b + collect();'), null);
  assert.equal(pick('const sum = (a, b) => a + import("outside");'), null);
});

test('both choices are visible in the actual imports, with no guessed paths', () => {
  for (const [p, lang, text] of [
    ['app.js', 'JavaScript', imports],
    [
      'app.ts',
      'TypeScript',
      "const { price } = require('./fees');\nconst { ship } = require('./shipping');",
    ],
    ['shop.py', 'Python', 'from .mail import send_receipt\nfrom .basket import total'],
    ['lib.rs', 'Rust', 'use crate::cart::add;\nuse crate::shipping::calculate;'],
  ]) {
    const q = pick(text, p, lang);
    assert.equal(q.kind, 'import');
    assert.notEqual(q.line, q.other.line);
    for (const ref of [q, q.other]) assert.equal(text.split('\n')[ref.line - 1], ref.code);
    assert(q.code.includes(answer(q)));
    assert(q.other.code.includes(q.choices[1 - q.correct]));
  }
  assert.equal(
    pick(
      'if TYPE_CHECKING:\n    from .app import App\nfrom sys import version',
      'shop.py',
      'Python',
    ),
    null,
  );
  assert.equal(pick("import { first } from './same';\nimport { second } from './same';"), null);
  assert.equal(pick("const app = require('a');\nconst other = require(getPath());"), null);
});

test('declarations and complete platform guards make sense on their own', () => {
  assert.equal(answer(pick('func Open(path string) error {', 'main.go', 'Go')), 'Defines it');
  assert.equal(answer(pick('void save(char*);', 'save.h', 'C')), 'No value');
  assert.equal(answer(pick('int count(void);', 'count.c', 'C')), 'An integer');
  const ifdef = '#ifdef WITH_UI\n#include <ui.h>\n#endif';
  assert.equal(answer(pick(ifdef, 'lib.c', 'C')), 'No');
  assert.equal(answer(pick(ifdef.replace('ifdef', 'ifndef'), 'lib.c', 'C')), 'Yes');
  assert.equal(pick(ifdef.replace('#endif', '#else'), 'lib.c', 'C'), null);
  assert.equal(pick(ifdef.replace('<ui.h>', '<ui.h"'), 'lib.c', 'C'), null);
});

test('skip comments, examples, generated code, vendor files and unknown maps', () => {
  for (const s of [
    '/*\n' + cut + '\n*/',
    'const str = \u0060\n' + cut + '\n\u0060;',
    '// ' + cut,
    '/*\n' + imports + '\n*/',
  ])
    assert.equal(pick(s), null);
  assert.equal(pick('"""\nif score > 0:\n"""', 'app.py', 'Python'), null);
  assert.equal(pick('/*\nvoid fn(void);\n*/', 'app.c', 'C'), null);
  for (const path of [
    'src/app.test.js',
    'src/app.min.js',
    'fixtures/app.js',
    'bench/run.js',
    './vendor/read.js',
    '../outside.js',
    'src/secret.js',
  ]) {
    assert.equal(pick(cut, path), null, path);
  }
  const facts = preview(cut);
  facts.files[0].vendored = true;
  assert.equal(projectQuestion(facts), null);
  assert.equal(projectQuestion({ heads: facts.heads, files: [] }), null);
  for (const missing of [undefined, null, {}, { files: [] }, preview('')])
    assert.equal(projectQuestion(missing), null);
});

test('sensitive literals and repeated values do not surface in the answer or the alternative', () => {
  for (const secret of [
    'if (userPin >= 1234) return 0;',
    'if (password.length > 8) return 1;',
    'if (value) return "ghp_0123456789abcdefghijk";',
  ])
    assert.equal(pick(secret), null);
  const facts = preview("const password = 'privateSample';", 'credentials.js');
  const candidate = preview(
    "import { lookup } from './privateSample.js';\nimport { start } from './start';\nif (privateSample) return 1;",
  );
  facts.heads.push(...candidate.heads);
  facts.files.push(...candidate.files);
  assert.equal(projectQuestion(facts), null);
});

test('every question on the pinned offline projects quotes a real line, even in a sparse snapshot', () => {
  const root = new URL('./bench/snapshots/', import.meta.url);
  let seen = 0;
  for (const name of fs.readdirSync(root).filter((n) => n.endsWith('.json.gz'))) {
    const { all, texts, full } = JSON.parse(gunzipSync(fs.readFileSync(new URL(name, root))));
    const sizes = new Map(all);
    const facts = core.analyzeFiles({
      all: [...sizes.keys()],
      read: (p) => texts[p] ?? null,
      size: (p) => sizes.get(p) || 0,
      root: 'gh:' + full,
      name: full,
      max: 400,
    });
    const q = projectQuestion(facts);
    if (!q) continue;
    seen++;
    assert.equal(new Set(q.choices).size, q.choices.length);
    assert.ok(answer(q), full);
    for (const ref of [q, q.other].filter(Boolean)) {
      const lines = texts[q.p].split(/\r?\n/);
      assert.equal(
        lines
          .slice(ref.line - 1, ref.line - 1 + ref.code.split('\n').length)
          .join('\n')
          .trim(),
        ref.code,
        full,
      );
    }
  }
  assert.ok(seen > 0);
});
