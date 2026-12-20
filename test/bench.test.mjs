// How often Bento's answers with no AI are right, on real repos read the way the browser reads them (offline: the
// snapshots in test/bench/snapshots, made by scripts/bench-snapshot.mjs). Each repo's right answers were written by
// hand in test/bench/labels.json after reading its code. Three questions are asked of each, exactly as the project
// page asks them (src/atlas/questions.js answerFromCode):
//   start  where does it start?        right: the first file named is one of entryAnyOf
//   first  which files to read first?  right: two of its three files are in readFirstPool
//   flow   how does it fit together?   right: a chain of files when the label says chain, no chain when abstain
// and the 5-step walk (structure.js guidedTour): when it's offered, its first step is one of entryAnyOf and no step
// is a forbidden file, except a library's last step, which is meant to be a test or an example that uses it (that
// one must import the library's own door instead).
// and no answer may ever name a file the label forbids (tests, docs, examples, copied-in code). The tuning repos are
// what the engine was tuned on; the holdout repos never were, so their numbers say how it does on repos it hasn't seen.
//
//   node test/bench.test.mjs            prints the table; fails when the tuning set misses the gate
//   node test/bench.test.mjs --verbose  also every answer
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { asksFor } from '../src/atlas/asks.js';
import { answerFromCode, withEntries } from '../src/atlas/questions.js';
import { guidedTour } from '../src/atlas/structure.js';

const require = createRequire(import.meta.url);
const core = require('../electron/atlas-core.cjs');
const here = path.dirname(fileURLToPath(import.meta.url));
const LABELS = JSON.parse(fs.readFileSync(path.join(here, 'bench/labels.json'), 'utf8'));
const verbose = process.argv.includes('--verbose');
// the gate, on the tuning set (holdout is reported, never gated: it would be tuned on otherwise)
const GATE = { top1: 0.9, confidentWrong: 0.05, forbidHits: 0, on: true };

// the questions as the project page's suggested chips ask them (an intent id, and the words on the chip, which
// follow what kind of project it is)
const askOf = (kind) => Object.fromEntries(asksFor(kind).map(({ intent, q }) => [intent, q]));

const started = Date.now();
const rows = [];
for (const label of LABELS.repos) {
  const file = path.join(here, 'bench/snapshots', `${label.full.replace('/', '__')}.json.gz`);
  if (!fs.existsSync(file)) {
    console.log(
      `✗ no snapshot for ${label.full}: run node scripts/bench-snapshot.mjs ${label.full}`,
    );
    process.exit(1);
  }
  const snap = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'));
  if (snap.sha !== label.sha) {
    console.log(
      `✗ ${label.full}: the snapshot is of ${snap.sha.slice(0, 7)}, the label of ${label.sha.slice(0, 7)}`,
    );
    process.exit(1);
  }
  const sizes = new Map(snap.all);
  const all = snap.all.map(([p]) => p);
  const root = `gh:${label.full}`;
  const facts = core.analyzeFiles({
    all,
    read: (p) => snap.texts[p] ?? null,
    size: (p) => sizes.get(p) || 0,
    root,
    name: label.full,
    max: 400,
  });
  const atlas = {
    key: label.full,
    name: label.full,
    src: { kind: 'github', root, full: label.full },
    facts,
  };
  const texts = Object.keys(snap.texts);
  const readFile = async (_root, p) => snap.texts[p] ?? '';
  const search = async (_root, words) =>
    core.searchFiles(texts, words, (p) => snap.texts[p] ?? null);
  const forbid = label.forbid.map((rx) => new RegExp(rx));
  const forbidden = (p) => forbid.some((rx) => rx.test(p));
  const answers = {};
  for (const [intent, question] of Object.entries(askOf(facts.kind)))
    answers[intent] = await answerFromCode({ atlas, question, intent, readFile, search });

  // start: the first file named, how sure it said it was
  const start = answers.start;
  const named = (start.found || []).map((f) => f.p);
  const conf = start.conf || 'sure'; // (an answer that doesn't say how sure it is reads as sure)
  const top1 = label.entryAnyOf.includes(named[0]);
  const top3 = named.slice(0, 3).some((p) => label.entryAnyOf.includes(p));
  const abstain = conf === 'unsure';
  const confidentWrong = conf === 'sure' && !top1;
  // first: two of the three (or what the label asks for, for a one-file project)
  const firstFiles = (answers.first.found || []).map((f) => f.p).slice(0, 3);
  const inPool = firstFiles.filter((p) => label.readFirstPool.includes(p)).length;
  const firstOk = inPool >= (label.readFirstMin || 2);
  // flow: a chain of files, or saying it can't trace one
  const chain = answers.flow.chain || [];
  const flowOk =
    label.flow === 'abstain'
      ? chain.length === 0
      : chain.length >= 3 &&
        chain.every((p) => !forbidden(p)) &&
        [...label.entryAnyOf, ...label.readFirstPool].includes(chain[0]);
  // never a forbidden file, in any answer
  const everyFile = [
    ...named.slice(0, 3),
    ...firstFiles,
    ...chain,
    ...(answers.start.found || []).map((f) => f.then).filter(Boolean),
  ];
  // the walk
  const tour = guidedTour(/** @type {any} */ (withEntries(facts)));
  // (a start that only hands on: the walk begins where it hands on to)
  const handedOn = facts.entries?.[0]?.then;
  const tourOk =
    !tour.length ||
    label.entryAnyOf.includes(tour[0].p) ||
    (tour[0].p === handedOn && label.entryAnyOf.includes(facts.entries[0].p));
  const doorIdx = new Set(
    [tour[0]?.p, facts.entries?.[0]?.p, facts.entries?.[0]?.then].map((p) =>
      facts.files.findIndex((f) => f.p === p),
    ),
  );
  const tourHits = tour
    .filter((s) =>
      s.kind === 'caller'
        ? !(facts.files.find((f) => f.p === s.p)?.imp || []).some((j) => doorIdx.has(j))
        : forbidden(s.p),
    )
    .map((s) => s.p);
  const hits = [...new Set([...everyFile.filter(forbidden), ...tourHits])];
  rows.push({
    full: label.full,
    set: label.set,
    top1,
    top3,
    abstain,
    confidentWrong,
    firstOk,
    flowOk,
    hits,
    got: named[0] || '—',
    conf,
    firstFiles,
    chain,
    kind: facts.kind,
    tour: tour.map((s) => s.p),
    tourKinds: tour.map((s) => s.kind),
    tourOffered: tour.length >= 3,
    tourOk,
    kindOk: facts.kind === label.kind,
    // (the engine's own ranking, whatever the answer makes of it)
    engineTop1: label.entryAnyOf.includes(facts.entries?.[0]?.p),
  });
  if (verbose)
    console.log(
      `${label.full} [${facts.kind || '?'}/${label.kind}] start: ${named.slice(0, 3).join(', ') || '—'} (${conf})\n   first: ${firstFiles.join(', ')}\n   flow: ${chain.join(' → ') || '(none)'}\n   walk: ${tour.map((s, i) => `${i + 1}.${s.kind} ${s.p}`).join(' · ') || '(none)'}`,
    );
}

const pct = (n, of) => (of ? `${Math.round((n / of) * 100)}%` : '—');
let failed = false;
for (const set of ['tuning', 'holdout']) {
  const rs = rows.filter((r) => r.set === set);
  const n = rs.length;
  const count = (k) => rs.filter((r) => r[k]).length;
  const forbidHits = rs.reduce((a, r) => a + r.hits.length, 0);
  const offered = rs.filter((r) => r.tourOffered);
  const steps = offered.reduce((a, r) => a + r.tour.length, 0);
  console.log(
    `\n${set} (${n} repos): start top-1 ${pct(count('top1'), n)} · top-3 ${pct(count('top3'), n)} · abstain ${pct(count('abstain'), n)} · confident-wrong ${pct(count('confidentWrong'), n)} · read-first ${pct(count('firstOk'), n)} · flow ${pct(count('flowOk'), n)} · kind ${pct(count('kindOk'), n)} · engine top-1 ${pct(count('engineTop1'), n)} · forbidden files named ${forbidHits}\n   5-step walk: offered ${pct(offered.length, n)} · ${offered.length ? (steps / offered.length).toFixed(1) : 0} steps on average · first step right ${pct(offered.filter((r) => r.tourOk).length, offered.length)}`,
  );
  for (const r of rs.filter(
    (x) => !x.top1 || !x.firstOk || !x.flowOk || x.hits.length || !x.tourOk,
  ))
    console.log(
      `   ${r.full}: ${[
        !r.top1 && `start → ${r.got} (${r.conf})`,
        !r.firstOk && `first → ${r.firstFiles.join(', ') || '—'}`,
        !r.flowOk && `flow → ${r.chain.join(' → ') || '(none)'}`,
        r.hits.length && `forbidden: ${r.hits.join(', ')}`,
        !r.tourOk && `walk starts at ${r.tour[0]}`,
      ]
        .filter(Boolean)
        .join(' · ')}`,
    );
  if (set === 'tuning' && GATE.on) {
    const top1 = count('top1') / n;
    const cw = count('confidentWrong') / n;
    const walkWrong = offered.filter((r) => !r.tourOk).length;
    if (
      top1 < GATE.top1 ||
      cw > GATE.confidentWrong ||
      forbidHits > GATE.forbidHits ||
      walkWrong > 0
    ) {
      console.log(
        `✗ the tuning set misses the gate: top-1 ≥ ${GATE.top1 * 100}%, confident-wrong ≤ ${GATE.confidentWrong * 100}%, no forbidden files, every walk starts where it starts`,
      );
      failed = true;
    }
  }
}
console.log(`\n${rows.length} repos in ${((Date.now() - started) / 1000).toFixed(1)} s`);
process.exit(failed ? 1 : 0);
