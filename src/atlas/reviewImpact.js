// Possible effects, not runtime findings. A prediction must come from the
// selected patch. Importers are attached only after an exact snapshot check.
import { anchor, cleanName, featureName, isTest, point, readable } from './reviewEvidence.js';
import { boundaryOf } from './changeQuestions.js';
import { held } from './reviewPrivacy.js';

export const prompts = {
  'Storage keys': [
    'Could one save replace another?',
    'Save two different items. Reload, then change one and check that the other survives.',
  ],
  'Boundary conditions': [
    'Who crosses the new limit?',
    'Try a value just below, exactly at and just above the limit.',
  ],
  'Confirmation dialogs': [
    'Can Cancel still stop the action?',
    'Try Cancel, Escape and the confirmation button. Check which one continues.',
  ],
  'Page events': [
    'Does the page come back in the right state?',
    'Navigate away and back. Repeat the action that used to fire while leaving.',
  ],
  'Handling failures': [
    'What if the request fails?',
    'Try a failure and a retry. Check which value the caller receives and whether the error stays visible.',
  ],
  'Asynchronous work': [
    'What if the second request finishes first?',
    'Try two actions quickly. Check which response ends up on screen.',
  ],
  'Error handling': [
    'What if the operation fails halfway through?',
    'Check both the error message and whether the next attempt can succeed.',
  ],
  'Optional chaining': [
    'What happens before the data arrives?',
    'Compare a missing value with a present one. Check what the next line reads.',
  ],
  'Fallback values': [
    'Is an empty value different from a missing one?',
    'Check zero, an empty string and a missing value separately.',
  ],
  'List membership': [
    'Could a new item be treated as an old one?',
    'Try one item in the list and a different item that arrives later.',
  ],
  'Conditional rendering': [
    'Can the control disappear?',
    'Try each state. Check that the next action is still reachable with the keyboard.',
  ],
  'Pointer events': [
    'Which control receives the click?',
    'Try clicking and tabbing through the covered area.',
  ],
  'Early returns': [
    'Which action might be skipped?',
    'Try the condition both ways. Check for a missing save, update or cleanup.',
  ],
  Imports: [
    'Can the project still find this file?',
    'Check which files still refer to the old path and try opening the affected screen.',
  ],
  'Regression tests': [
    'What would make this test fail?',
    'Compare the expected result with the implementation, then run this test in your usual environment.',
  ],
};

const stem = (p) =>
  cleanName(p)
    .replace(/(?:_test$|^test_)/g, '')
    .toLowerCase();
const base = (p) => readable(cleanName(p));
const isCode = (file) => !isTest(file) && file.area !== 'docs' && !file.lock && !file.asset;
function origin(step) {
  const { hunk, note } = step;
  if (!hunk) return '';
  const row = hunk.rows.findIndex((r) => (note.side === 'before' ? r.old : r.now) === note.line);
  for (let j = row; j >= Math.max(0, row - 16); j--) {
    const r = hunk.rows[j];
    if (note.side === 'before' ? r.old == null : r.now == null) continue;
    const name = featureName(r.text);
    if (name) return name;
  }
  return featureName(hunk.label);
}

// One test block can cover several functions. Link the assertion that
// matched this edit even when the opening quiz chose a different call.
function relatedPoint({ step, at }, name, file) {
  const examples = step.note?.examples || [];
  const hit =
    examples.find((s) => step.file.bindings?.[s.row.now]?.target === file.p) ||
    examples.find((s) => s.fn === name) ||
    examples.find((s) => s.fn.toLowerCase() === name.toLowerCase()) ||
    examples.find((s) => s.fn.toLowerCase() === stem(file.p));
  return hit ? point(step, at, hit.row) : anchor(step, at);
}

function scenario(step) {
  const { file, note } = step;
  if (file.status === 'conflict')
    return [
      'Which version should stay?',
      'Resolve this conflict in your editor and refresh the review before relying on it.',
    ];
  if (file.status === 'removed' || file.from)
    return [
      file.from ? 'Who still uses the old name?' : 'What still uses this file?',
      `Look for imports of ${file.from || file.p}. A remaining reference may no longer resolve.`,
    ];
  if (!note)
    return [
      'What changed outside the text diff?',
      file.reason || 'Open this file in your editor to verify it.',
    ];
  if (isTest(file)) return prompts['Regression tests'];
  if (note.trial) {
    const { field, results, initial, threshold, returns } = note.trial;
    const [before, after] = results(initial);
    return [
      `At ${field} = ${initial}, ${returns ? 'the result' : 'the check'} changes from ${before} to ${after}.`,
      `Try ${threshold - 1}, ${threshold} and ${threshold + 1}. Check which result each caller expects.`,
    ];
  }
  return prompts[note.concept] || [note.check, note.lesson];
}

// Only a direct import of this declaration can justify a comparison. Keep
// lookalikes separate so a recheck can explain why it cannot clear the case.
function boundaryChecks(step, index, tests, imports) {
  const trial = step.note?.trial;
  if (!trial || !tests.length || !['JavaScript', 'TypeScript'].includes(step.file.lang)) return [];
  const after = step.hunk.rows.filter((r) => r.now != null);
  const i = after.findIndex((r) => r.now === step.note.line);
  const fn = /^(?:export\s+)?function\s+([\w$]+)\s*\(\s*([\w$]+)\s*\)\s*\{\s*$/.exec(
    after[i - 1]?.text.trim(),
  );
  if (!fn || fn[2] !== trial.field || held(after[i - 1])) return [];
  const rule = boundaryOf(step.file, after[i].text.trim());
  if (!rule) return [];
  // The slider may model just the cutoff. Only compare a test with the
  // function if both literal returns AND its closing brace are present.
  const body = [rule.tail];
  let pair;
  for (const row of after.slice(i + 1, i + 7)) {
    if (held(row) || row.text.length > 512) return [];
    body.push(row.text.trim());
    pair =
      /^\s*(\{)?\s*return[ \t]+(0|[1-9]\d{0,7}|true|false|null);\s*(})?\s*return[ \t]+(0|[1-9]\d{0,7}|true|false|null);\s*}\s*$/.exec(
        body.join('\n'),
      );
    if (pair) break;
  }
  if (!pair || !!pair[1] !== !!pair[3]) return [];
  const returns = body.flatMap((line, n) =>
    [...line.matchAll(/\breturn\b/g)].map(() => point(step, index, after[i + n])),
  );
  const checks = [];
  for (const { step: test, at } of tests) {
    if (!['JavaScript', 'TypeScript'].includes(test.file.lang)) continue;
    for (const sample of test.note?.examples || []) {
      const call = /^([\w$]+)\(\s*(-?\d{1,9})\s*\)$/.exec(sample.call);
      if (!call || !/^(?:-?\d{1,9}|true|false|null)$/.test(sample.value)) continue;
      const binding = test.file.bindings?.[sample.row.now];
      const linked = binding?.target === step.file.p && binding.declaration === after[i - 1].now;
      if (!linked && call[1] !== fn[1]) continue;
      const ref = point(test, at, sample.row);
      if (ref.withheld || ref.old) continue;
      // Case identity survives moved lines and renamed local imports, but
      // never a different implementation, test file or numeric input.
      const key = JSON.stringify([step.file.p, test.file.p, fn[1], Number(call[2])]);
      // An unverified call might be in an unrelated test file. A direct test
      // in another file can cover this input without editing that lookalike.
      const example = JSON.stringify([step.file.p, fn[1], Number(call[2])]);
      if (!linked) {
        const other = binding && binding.target !== step.file.p;
        const importRef = imports.get(test.file)?.get(binding?.via);
        checks.push({
          key,
          example,
          ref,
          importRef,
          other,
          text: other
            ? 'This test imports from another file' +
              (importRef ? '.' : ' on line ' + binding.via + '.') +
              ' Check whether it uses the function you edited.'
            : 'Bento couldn’t tell which function this test uses. Check the test’s import.',
        });
        continue;
      }
      const passes = rule.passes(Number(call[2]));
      const now = passes ? pair[2] : pair[4];
      checks.push({
        key,
        example,
        ref,
        agrees: now === sample.value,
        comparison: {
          call: sample.call,
          input: call[2],
          expected: sample.value,
          predicted: now,
          source: returns[passes ? 0 : 1],
        },
        text:
          now === sample.value
            ? ''
            : 'The test expects ' +
              sample.value +
              ' for ' +
              sample.call +
              '. This function would return ' +
              now +
              '. Run the test and check which result you intended.',
      });
    }
  }
  return checks;
}

// An unrelated import does not outweigh verified evidence. A previously
// disputed case that changed its import still needs a manual check.
export function uncertainCase(item, watch = []) {
  return item?.unverified.find((c) => !c.other || !item.checks.length || watch.includes(c.key));
}

export function impactList(steps, focus, graph = null) {
  const tests = new Map(),
    targets = new Map(),
    imports = new Map(),
    aliases = new Map(),
    list = [];
  const best = new Map();
  for (const [at, step] of steps.entries()) {
    const { file, note } = step;
    const item = { at, step };
    if (isTest(file)) {
      if (file.bindings) {
        if (!imports.has(file))
          imports.set(file, new Map(Object.values(file.bindings).map((b) => [b.via, null])));
        const selected = imports.get(file);
        for (const row of step.hunk?.rows || [])
          if (selected.has(row.now)) selected.set(row.now, point(step, at, row));
      }
      for (const sample of note?.examples || []) {
        const path = file.bindings?.[sample.row.now]?.target;
        if (!path) continue;
        if (!targets.has(path)) targets.set(path, new Set());
        targets.get(path).add(item);
      }
      const symbols = (note?.examples || []).map((sample) => sample.fn.toLowerCase());
      for (const key of new Set(
        [stem(file.p), note?.symbol?.toLowerCase(), ...symbols].filter(Boolean),
      )) {
        if (!tests.has(key)) tests.set(key, []);
        tests.get(key).push(item);
      }
    }
    const score =
      (note?.priority || 0) + (note?.trial ? 15 : note?.play ? 6 : 0) + (note?.behavior ? 4 : 0);
    if (!best.has(file.p) || score > best.get(file.p).score) best.set(file.p, { ...item, score });
  }
  for (const link of graph?.rows || []) aliases.set(link.target, link);
  for (const { at, step, score } of best.values()) {
    const { file, note } = step;
    const code = isCode(file);
    const name = origin(step);
    const links = [aliases.get(file.p), aliases.get(file.from)].filter(Boolean);
    const related = code
      ? [
          ...new Set([
            ...(targets.get(file.p) || []),
            ...(tests.get(stem(file.p)) || []),
            ...(tests.get(name.toLowerCase()) || []),
          ]),
        ]
      : [];
    const cases = boundaryChecks(step, at, related, imports);
    const checks = cases.filter((c) => c.agrees != null);
    const unverified = cases.filter((c) => c.agrees == null);
    const mismatch = checks.find((c) => !c.agrees);
    const [title, check] = scenario(step);
    const label = readable(name || '') || base(file.p) || file.p;
    list.push({
      at,
      file,
      label,
      title,
      check,
      mismatch,
      checks,
      unverified,
      links,
      related: related.map((r) => relatedPoint(r, name, file)).filter(Boolean),
      ref: anchor(step, at),
      trial: note?.trial,
      play: note?.play,
      weight:
        score +
        (code ? 40 : 0) +
        (mismatch ? 100 : 0) +
        (file.status === 'conflict' ? 100 : 0) +
        // Arrival of the import graph must not move the selected file or its controls.
        (file.status === 'removed' || file.from ? 15 : 0) +
        (at === focus?.at ? 12 : 0),
    });
  }
  return list.sort((a, b) => b.weight - a.weight);
}
