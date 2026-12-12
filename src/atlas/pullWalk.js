// Turn a GitHub patch into a reading order, exact before/after line numbers and a review question tied to the code.
// All inferences here are local. The author's description stays separate from what Bento can verify in the diff.
export const AREAS = {
  ui: ['Interface', 'screen', 'accent'],
  server: ['Server', 'door', 'sky'],
  desktop: ['Desktop', 'screen', 'sky'],
  logic: ['Logic', 'cog', 'violet'],
  data: ['Data', 'data', 'mint'],
  tests: ['Tests', 'check', 'mint'],
  docs: ['Docs', 'book', 'sky'],
  setup: ['Setup', 'sliders', 'butter'],
  assets: ['Assets', 'blocks', 'accent'],
};
export const STATUS = {
  added: 'Added',
  removed: 'Deleted',
  renamed: 'Renamed',
  copied: 'Copied',
  modified: 'Edited',
  changed: 'Edited',
};
export const area = (f) =>
  f.asset
    ? 'assets'
    : f.sub === 'tests' || f.sub === 'docs'
      ? f.sub
      : f.layer === 'support'
        ? 'setup'
        : f.p.startsWith('electron/')
          ? 'desktop'
          : f.layer;
const base = (p) => p.split('/').pop();
const num = (n, thing) => `${n} ${thing}${n === 1 ? '' : 's'}`;
const change = (row) => row.sign === '+' || row.sign === '-';

// A hunk can be all deletions or all additions. A zero count (e.g. +0,0) never invents a line 0 or a row on the other side.
/** @param {string} patch */
export function hunksOf(patch) {
  const hunks = [];
  let h,
    before = 0,
    after = 0;
  for (const line of String(patch || '').split('\n')) {
    const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/.exec(line);
    if (header) {
      before = +header[1];
      after = +header[3];
      h = {
        header: line,
        label: header[5].slice(0, 256).trim(),
        rows: [],
        plus: 0,
        minus: 0,
        oldEnd: before + Number(header[2] ?? 1),
        newEnd: after + Number(header[4] ?? 1),
      };
      hunks.push(h);
      continue;
    }
    if (!h || !/^[+ -]/.test(line)) continue; // includes "\ No newline at end of file"
    const sign = line[0];
    if ((sign !== '+' && before >= h.oldEnd) || (sign !== '-' && after >= h.newEnd)) continue;
    const old = sign === '+' ? null : before++;
    const now = sign === '-' ? null : after++;
    if (sign === '+') h.plus++;
    if (sign === '-') h.minus++;
    h.rows.push({ sign, old, now, text: line.slice(1) });
  }
  return hunks.filter((part) => part.plus || part.minus);
}

const source = (row) => {
  const text = row.text.trim();
  return text && !/^(?:\/\/|\/?\*|# |\{\/\*)/.test(text) && !text.endsWith('*/}');
};
const named = (s) =>
  /(?:\b(?:function|def|class|func|fn)\s+|\b(?:const|let|var)\s+)([\w$]{2,60})\b/.exec(s)?.[1];
const short = (s) => (s.length > 90 ? `${s.slice(0, 88)}…` : s);
const excerpt = (s) => short(s.trim().replace(/\s+/g, ' '));

// Each note cites a real edit. Prefer a condition or result over imports and comments. Questions aren't findings.
export function reviewOf(file, hunk) {
  // Don't run language heuristics over a whole minified bundle. The diff still contains the original text.
  const edits = hunk.rows
    .filter(change)
    .map((r) => (r.text.length > 512 ? { ...r, text: r.text.slice(0, 512) } : r));
  const added = edits.filter((r) => r.sign === '+' && source(r));
  const removed = edits.filter((r) => r.sign === '-' && source(r));
  const rows = added.length ? added : removed.length ? removed : edits;
  const first = rows.find((r) => r.text.trim()) || rows[0];
  const find = (rx) => rows.find((r) => rx.test(r.text));
  const note = (row, what, check, concept, lesson, priority = 2, quiz = null) => ({
    line: row.now ?? row.old,
    side: row.now == null ? 'before' : 'after',
    what,
    check,
    concept,
    lesson,
    priority,
    quiz,
  });
  const verb = first.sign === '-' ? 'Removes' : !hunk.minus ? 'Adds' : 'Changes';
  if (file.area === 'tests') {
    const proof =
      find(/\b(?:it|test|check)\s*\(\s*['"`]/) ||
      find(/\b(?:assert\w*|expect|check|it|test)\s*[.(]/) ||
      first;
    const title = /\b(?:it|test|check)\s*\(\s*['"`]([^'"`]{3,90})/.exec(proof.text)?.[1];
    return note(
      proof,
      title
        ? `${proof.sign === '-' ? 'Removes' : 'Checks'} “${title}”.`
        : `${verb} a test in ${base(file.p)}.`,
      'Would this test catch the old behavior?',
      'Regression tests',
      'A useful regression test fails on the old code and passes after the fix. Find the input and the expected result here.',
    );
  }
  if (file.area === 'docs')
    return note(
      first,
      `${verb} the text in ${base(file.p)}.`,
      'Does the wording still match what the project does?',
      'Documentation',
      'Look for a promise, example or command in this text. It should agree with the version of the code being described.',
    );
  if (file.lock)
    return note(
      first,
      'Updates the exact versions installed by the project.',
      'Does the dependency list explain these version changes?',
      'Lockfiles',
      'A lockfile records the exact packages an install picked, including the packages those packages need.',
    );
  const pair = added.length === 1 && removed.length === 1;
  const old = pair ? removed[0].text.trim() : '';
  const now = pair ? added[0].text.trim() : '';
  if (pair && old !== now) {
    const limits = (s) => /(?:^|\s)([\w$.]+)\s*(<=|>=|<|>)\s*(-?\d+(?:\.\d+)?)(?![\w.])/.exec(s);
    const a = limits(' ' + old.replace(/[([]/g, ' ')),
      b = limits(' ' + now.replace(/[([]/g, ' '));
    if (a && b && a[1] === b[1] && (a[2] !== b[2] || a[3] !== b[3]))
      return note(
        first,
        `Changes the check on ${b[1]} from “${a[2]} ${a[3]}” to “${b[2]} ${b[3]}”.`,
        `What happens when ${b[1]} is exactly ${b[3]}?`,
        'Boundary conditions',
        'A single equals sign can move a value from one side of a rule to the other. Try the value at the boundary, then one on either side.',
        6,
        {
          ask: `When ${b[1]} is exactly ${b[3]}, does the new check pass?`,
          choices: ['Yes', 'No'],
          correct: b[2].includes('=') ? 0 : 1,
          why: `${b[2]} ${b[3]} ${b[2].includes('=') ? 'includes' : 'excludes'} ${b[3]}.`,
        },
      );
    const value = (s) =>
      /^(?:export\s+)?(?:(?:const|let|var)\s+)?["']?([\w.$@/-]+)["']?\s*[:=]\s*(["'][^"']{0,40}["']|-?\d+(?:\.\d+)?|true|false|null)[;,]?$/.exec(
        s,
      );
    const left = value(old),
      right = value(now);
    if (left && right && left[1] === right[1] && left[2] !== right[2])
      return note(
        first,
        `Changes ${left[1]} from ${left[2]} to ${right[2]}.`,
        `Who still expects ${left[2]}?`,
        'Changing a value',
        'Look for readers of this value. Follow one input through both versions to see whether it produces a different result.',
        3,
        /(?:^|_)version$/i.test(right[1])
          ? null
          : {
              ask: `Which value does ${right[1]} have after the edit?`,
              choices: [left[2], right[2]],
              correct: 1,
              why: `The line marked + sets ${right[1]} to ${right[2]}.`,
            },
      );
  }
  // A rendering guard is particularly useful to a beginner: identify both what is checked and what appears.
  const guardExpr = /(?:^|[^\w$.?!])([\w$.]{1,64}(?:\?\.\w{1,60})?)\s*&&\s*<([A-Z]\w{0,60})\b/;
  const guard = find(guardExpr);
  if (guard && guard.sign === '+') {
    const [, value, component] = guardExpr.exec(guard.text);
    const field = value.replaceAll('?.', '.');
    if (!removed.some((r) => r.text.includes(value + ' &&')))
      return note(
        guard,
        `Checks ${field} before showing ${component}.`,
        `What should appear if ${field} is missing?`,
        'Conditional rendering',
        `The && checks the left side first. If ${field} is missing or false, it stops before reaching ${component}.`,
        6,
        {
          ask: `If ${field} is missing, will this line show ${component}?`,
          choices: ['Yes', 'No'],
          correct: 1,
          why: `The check stops before it reaches ${component}.`,
        },
      );
  }
  const javascript = ['JavaScript', 'TypeScript', 'Vue', 'Svelte', 'Astro'].includes(file.lang);
  const pattern = javascript && find(/\bnew RegExp\(|\.replace(?:All)?\(\//);
  if (pattern) {
    const replacement = find(/\.replace(?:All)?\(/);
    return note(
      replacement || pattern,
      replacement
        ? 'Changes which parts of a string get replaced.'
        : 'Changes the pattern used to match text.',
      'What similar-looking text should stay untouched?',
      'Pattern matching',
      'A regular expression describes a pattern in text. Compare one input that should match with one that looks similar but should be left alone.',
      5,
    );
  }
  // C#, Swift and Kotlin also use ?. but don't share JavaScript's undefined semantics.
  let row = javascript && find(/\?\.(?:\w|\[)|\?\?/);
  if (row) {
    const opt = row.text.includes('?.');
    const lookup = /(?:^|[^\w$.])([\w$.]{1,64})\?\.([\w$]{1,60})\b/.exec(row.text);
    const what =
      lookup && row.sign === '+'
        ? `Reads ${lookup[2]} only when ${lookup[1]} is present.`
        : `${verb} a check for a missing value.`;
    return note(
      row,
      what,
      lookup
        ? `What happens if ${lookup[1]} is missing?`
        : 'What happens if that value is missing or empty?',
      opt ? 'Optional chaining' : 'Fallback values',
      opt
        ? 'The ?. operator stops a lookup when the value on its left is null or undefined. The expression then gives undefined instead of throwing.'
        : 'The ?? operator uses the right side only for null or undefined. Values like zero and an empty string pass through.',
      5,
    );
  }
  row = find(/\b(?:if|elif|unless|case|switch)\b|&&|\|\|/);
  if (row) {
    const condition = /\b(?:if|elif|unless|switch)\s*\(?([^{}:;]{1,65}?)(?:\)\s*\{?|\s*[:{])\s*$/
      .exec(row.text)?.[1]
      ?.trim();
    return note(
      row,
      condition
        ? `${verb} the check “${condition}”.`
        : `${verb} a condition in ${named(hunk.label) || base(file.p)}.`,
      'Which input takes a different path now?',
      'Branching',
      'A condition splits execution into paths. Pick one input that passes the check and one that fails it. Compare what each version does next.',
      5,
    );
  }
  row = find(/\b(?:catch|throw|except|raise|finally)\b/);
  if (row)
    return note(
      row,
      `${verb} how a failure is handled.`,
      'What will the caller see when this fails?',
      'Error handling',
      'Trace the path taken after something goes wrong. Find where the error is caught or passed back, and what cleanup still takes place.',
      5,
    );
  row = find(/\b(?:await|Promise\.all|async)\b/);
  if (row)
    return note(
      row,
      `${verb} work that can finish later.`,
      'What if two operations finish out of order?',
      'Asynchronous work',
      'An asynchronous operation can be unfinished while other code runs. Check what has to finish before this result is used.',
      4,
    );
  row = find(/\breturn\b/);
  if (row) {
    const value = (r) => /^\s*return\s+([^;]{1,38});?\s*$/.exec(r.text)?.[1];
    const prior = pair && value(removed[0]);
    const next = value(row);
    const what =
      prior && next && prior !== next
        ? `Returns “${next}” instead of “${prior}”.`
        : `${verb} a return in ${named(hunk.label) || base(file.p)}.`;
    return note(
      row,
      what,
      'Do the callers still get the result they expect?',
      'Return values',
      'A return ends this call and hands control back. Look at the next place the result is used and compare the two versions.',
      4,
    );
  }
  row = find(/\b(?:function|def|class|func|fn)\s+[\w$]+/);
  if (row)
    return note(
      row,
      `${row.sign === '-' ? 'Removes a declaration for' : 'Defines'} ${named(row.text) || 'a new name'}.`,
      'Do existing uses still match this definition?',
      'Public interfaces',
      'A definition tells other code how to use it. Look for any change in the name, inputs or defaults that a caller relies on.',
      4,
    );
  row = find(/\b(?:import|require\(|from\s+['"])/);
  if (row) {
    const spec = /(?:from\s+|import\s+|require\(\s*)['"]([^'"]{1,75})/.exec(row.text)?.[1];
    return note(
      row,
      spec ? `${verb} an import from ${spec}.` : `${verb} what ${base(file.p)} imports.`,
      'Is the imported name available where this runs?',
      'Imports',
      'An import lets one file use something another file provides. Follow that link to see what the first file depends on.',
    );
  }
  if (file.area === 'ui')
    return note(
      first,
      `${verb} part of the interface in ${base(file.p)}.`,
      'How will this look on a narrow screen?',
      'Interface states',
      'Try the same screen with a long label, with no content and with a small window. The layout must handle each state.',
    );
  const name = named(hunk.label) || named(first.text);
  const summary = name
    ? `${verb} code around ${name}.`
    : pair && old && now && old.length + now.length < 92 && old !== now
      ? `Replaces “${excerpt(old)}” with “${excerpt(now)}”.`
      : `${hunk.plus ? `Adds ${num(hunk.plus, 'line')}` : ''}${hunk.plus && hunk.minus ? ' and removes ' : hunk.minus ? 'Removes ' : ''}${hunk.minus ? num(hunk.minus, 'line') : ''} in ${base(file.p)}.`;
  return note(
    first,
    summary,
    first.sign === '-'
      ? 'Does another file still depend on what was removed?'
      : 'Which input would show the difference?',
    'Reading a change',
    'Start at a changed line. Follow its input and its result, then compare those with the earlier version.',
    1,
  );
}

/** A stable file order independent of when the network finishes tracing imports. */
export function orderFiles(files) {
  const rank = (f) =>
    !f.patch || f.lock
      ? 5
      : f.area === 'docs'
        ? 4
        : f.area === 'tests'
          ? 2
          : f.area === 'setup'
            ? 3
            : 1;
  return files
    .map((f) => ({ ...f, area: area(f) }))
    .sort((a, b) => rank(a) - rank(b) || b.plus + b.minus - a.plus - a.minus);
}

/** Named, directed links observed in the PR head. Imports are evidence of a dependency, not a claim about runtime coverage. */
export function relationships(impact, p) {
  const links = impact?.links || [];
  const me = links.find((f) => f.p === p);
  const users = links.filter((f) => f.imports.includes(p));
  const callers = users.filter((f) => f.sub !== 'tests').map((f) => f.p);
  const tests = users.filter((f) => f.sub === 'tests').map((f) => f.p);
  return {
    loaded: !!me?.loaded,
    callers,
    tests,
    imports: me?.imports || [],
    packages: me?.packages || [],
  };
}

/** One sentence based on the changed files, plus a concrete note for each step. */
export function overview(files) {
  if (!files.length) return 'There are no file changes to walk through.';
  const counts = new Map();
  for (const f of files) counts.set(f.area, (counts.get(f.area) || 0) + 1);
  const parts = [...counts].map(([id, n]) =>
    num(n, `${AREAS[id][0].toLowerCase().replace(/s$/, '')} file`),
  );
  const list = new Intl.ListFormat('en').format(parts);
  const verb = files.every((f) => f.status === 'added')
    ? 'Adds'
    : files.every((f) => f.status === 'removed')
      ? 'Deletes'
      : files.every((f) => f.status === 'renamed')
        ? 'Renames'
        : 'Changes';
  return `${verb} ${list}.`;
}

// Each edited region is one stop. Lead with the strongest review question in each file. The position in
// the original patch (part) stays stable for links even if the reading order changes.
export function walkthrough(raw) {
  const files = orderFiles(raw);
  const groups = new Map();
  const steps = [];
  for (const file of files) {
    if (!groups.has(file.area)) groups.set(file.area, []);
    groups.get(file.area).push(file);
    file.start = steps.length;
    const hunks = hunksOf(file.patch);
    file.parts = hunks.length;
    file.incomplete =
      file.clipped ||
      (hunks.length > 0 &&
        (hunks.reduce((n, h) => n + h.plus, 0) !== file.plus ||
          hunks.reduce((n, h) => n + h.minus, 0) !== file.minus));
    const parts = hunks.map((h, i) => ({ file, part: i + 1, hunk: h, note: reviewOf(file, h) }));
    if (!parts.length) steps.push({ file, part: 1, hunk: null, note: null });
    else {
      const best = parts.reduce((a, b) => (b.note.priority > a.note.priority ? b : a));
      steps.push(best, ...parts.filter((s) => s !== best));
    }
  }
  return { files, groups: [...groups], steps };
}

// A shared link names the path and original hunk, never a numbered position in an evolving list.
export function startAt(steps, initial, head) {
  if (!initial?.path) return { index: 0, warning: '' };
  const stale = !!initial.rev && initial.rev !== head;
  const part = Number.isSafeInteger(initial.part) && initial.part > 0 ? initial.part : 1;
  const match = steps.findIndex((s) => s.file.p === initial.path && (stale || s.part === part));
  return {
    index: Math.max(0, match),
    warning: stale
      ? 'This pull request has changed since the link was made. Showing the latest revision.'
      : match < 0
        ? 'That change isn’t in this revision. Showing the first change.'
        : '',
  };
}

// Filter first. A long replacement can have hundreds of removed lines before its first addition.
// Slicing the mixed diff before choosing a side would incorrectly make Before look empty.
export function diffWindow(rows, note, mode, around) {
  const side = mode === 'Before' ? 'old' : mode === 'After' ? 'now' : null;
  const visible = side ? rows.filter((r) => r[side] != null) : rows;
  const pivot = rows.findIndex((r) => r[note.side === 'before' ? 'old' : 'now'] === note.line);
  let anchor = rows[pivot];
  if (side && anchor && anchor[side] == null) {
    let i = pivot;
    while (i > 0 && change(rows[i - 1])) i--;
    while (i < rows.length && rows[i][side] == null) i++;
    anchor = rows[i] || visible.at(-1);
  }
  const index = Math.max(0, visible.indexOf(anchor));
  const start = Math.max(0, index - 32 - around);
  const end = Math.min(visible.length, index + 48 + around);
  return { shown: visible.slice(start, end), earlier: start > 0, later: end < visible.length };
}

export function lessonFor(pr, step) {
  const { file, hunk, note } = step;
  const index = hunk.rows.findIndex((r) => (note.side === 'before' ? r.old : r.now) === note.line);
  const sample = hunk.rows.slice(Math.max(0, index - 12), index + 18);
  const code = sample.map((r) => r.sign + r.text.slice(0, 350)).join('\n');
  return {
    question: `Teach me this change in ${base(file.p)} (PR #${pr.number})`,
    options: {
      mode: 'code',
      lang: /\.py$/.test(file.p)
        ? 'python'
        : /\.[cm]?tsx?$/.test(file.p)
          ? 'typescript'
          : 'javascript',
      context: {
        repo: `${pr.full} #${pr.number}`,
        repoKey: `${pr.full}/pull/${pr.number}`,
        path: file.p,
        code,
        pull: {
          head: pr.head,
          part: step.part,
          language: file.lang || 'text',
          side: note.side,
          line: note.line,
          concept: note.concept,
        },
      },
    },
  };
}

// In a small replacement, show exactly which characters changed. Keep unpaired lines whole and leave the
// source untouched. Compare Unicode code points so a pair of emoji never splits into invalid halves.
export function highlights(rows) {
  const ranges = new Map();
  const mark = (row, letters, start, end) => {
    if (end > start)
      ranges.set(row, [
        letters.slice(0, start).join(''),
        letters.slice(start, end).join(''),
        letters.slice(end).join(''),
      ]);
  };
  for (let i = 0; i < rows.length;) {
    if (!change(rows[i])) {
      i++;
      continue;
    }
    const block = [];
    while (i < rows.length && change(rows[i])) block.push(rows[i++]);
    const old = block.filter((r) => r.sign === '-' && source(r));
    const after = block.filter((r) => r.sign === '+' && source(r));
    if (old.length !== after.length || old.length > 40) continue;
    old.forEach((r, j) => {
      const other = after[j];
      if (r.text.length + other.text.length > 1600) return;
      const a = [...r.text],
        b = [...other.text];
      let left = 0,
        right = 0;
      while (left < Math.min(a.length, b.length) && a[left] === b[left]) left++;
      while (
        right < Math.min(a.length, b.length) - left &&
        a[a.length - 1 - right] === b[b.length - 1 - right]
      )
        right++;
      if (left + right < 3) return;
      mark(r, a, left, a.length - right);
      mark(other, b, left, b.length - right);
    });
  }
  return ranges;
}
