// Optional online check before publishing new questions. Uses the usual GitHub
// CLI to read the named public merges. No checkout, code execution or AI calls.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readPull } from '../electron/pull.cjs';
import { changes, evidence, keyOf, withChallenge } from '../src/atlas/changeChallenges.js';
import { startAt, walkthrough } from '../src/atlas/pullWalk.js';

const get = async (endpoint) =>
  JSON.parse(
    execFileSync('gh', ['api', endpoint], {
      encoding: 'utf8',
      timeout: 30000,
      maxBuffer: 16 * 1024 * 1024,
    }),
  );

for (const item of changes) {
  const pr = await readPull(item.full, item.number, get);
  const walk = withChallenge(pr, walkthrough(pr.files));
  const proof = evidence(pr, walk.steps);
  assert(proof && proof.item === item, `${item.id} no longer matches its public merge`);
  const at = startAt(walk.steps, { path: item.path, part: item.part, rev: item.head }, pr.head);
  assert(!at.warning && walk.steps[at.index] === proof.step);
  if (item.code) {
    assert.equal(proof.step.note.line, item.line);
    assert.equal(proof.step.note.quiz.ask, item.prompt);
  }
  console.log(`✓ ${keyOf(item)} → ${item.path}:${item.line}`);
}
