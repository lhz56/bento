// A private checklist for one diff. Only a literal assignment or a complete
// comparison can match a numeric request. Similar words are reading hints.
import { held } from './reviewPrivacy.js';
import { point, wordsOf, cleanName } from './reviewEvidence.js';
import { boundaryOf } from './changeQuestions.js';
import { impactList, uncertainCase } from './reviewImpact.js';

export const PROMPT_LIMIT = 5000;
export const MAX_REQUESTS = 16;
export const labels = {
  match: 'Condition matches',
  conflict: 'Possible mismatch',
  disagree: 'Test may disagree',
  related: 'Related edit',
  check: 'Check manually',
  tests: 'Test only',
  missing: 'No match',
};

// Matches describe the evidence, never a verdict about the whole feature.
export function resultLabel(item) {
  if (item.agreed) return 'Test now agrees';
  if (item.state === 'match' && item.fact === 'zero') return 'Returns zero';
  if (item.state === 'match' && item.fact === 'value') return 'Value matches';
  return labels[item.state];
}

const quotes =
  /“([^”\n]{1,150})”|"([^"\n]{1,150})"|`([^`\n]{1,150})`|(?<!\w)'([^'\n]{1,150})'(?!\w)/gu;
const next =
  /(?:,\s*(?:and\s+)?|\s+(?:and|also|then|but)\s+)(?=(?:add|allow|build|change|check|clear|create|disable|do|don’t|don't|enable|ensure|fix|give|handle|hide|include|keep|let|limit|make|never|open|preserve|prevent|raise|reduce|remove|rename|require|retry|return|save|send|set|show|skip|stop|store|support|test|update|use|write)\b)/i;

export function requests(text) {
  const saved = [];
  const protectedText = text
    .slice(0, PROMPT_LIMIT)
    .replace(/\0/g, ' ')
    .replace(quotes, (s) => {
      saved.push(s);
      return '\0' + (saved.length - 1) + '\0';
    });
  const all = protectedText
    .split(/(?:[\n;]+|[.!?](?=\s|$))/)
    .flatMap((s) => s.split(next))
    .map((s) =>
      s
        .replace(/^\s*(?:[-•*]|\d+[.)])\s+/, '')
        .trim()
        .replace(/\0(\d+)\0/g, (_m, i) => saved[i]),
    )
    .filter((s) => s && !/^\d+$/.test(s));
  return {
    items: all.slice(0, MAX_REQUESTS),
    overflow: all.length > MAX_REQUESTS || text.length > PROMPT_LIMIT,
  };
}
const no =
  /\b(?:avoid|don['’]t|doesn['’]t|do not|never|mustn['’]t|must not|without|prevent|no longer|not|exclude|stop|unchanged|no|forbid)\b/i;
const removal = /\b(?:remove|delete|drop|strip)\b/i;
const tests = /\b(?:tests?|assertions?|specs?|unit test|coverage|regression|e2e)\b/i;
const quoted = (s) => Array.from(s.matchAll(quotes), (m) => m.slice(1).find(Boolean));
const num = /[+-]?\d+(?:\.\d+)?/g;
const opposite = { '>': '<=', '>=': '<', '<': '>=', '<=': '>' };
export function expectedRule(text) {
  const numbers = text.match(num)?.map(Number) || [];
  if (
    !numbers.length ||
    !numbers.every(Number.isSafeInteger) ||
    no.test(text) ||
    removal.test(text)
  )
    return;
  if (numbers.length !== 1 && !(numbers.length === 2 && /\bfrom\b.+\bto\b/i.test(text))) return;
  const n = numbers.at(-1);
  const directions = [
    [
      '>=',
      /(?:>=|≥|\d\s*\+|\bat least\b|\bor (?:more|higher|above)\b|\band (?:up|above)\b|\bminimum\b|\bstarting (?:at|from)\b)/i,
    ],
    ['<=', /(?:<=|≤|\bat most\b|\bor (?:less|lower|below)\b|\bup to\b|\bmaximum\b)/i],
    ['>', /(?:>(?!=)|\b(?:above|over|more than|greater than)\b)/i],
    ['<', /(?:<(?!=)|\b(?:below|under|less than|fewer than)\b)/i],
  ];
  const op = directions.find(([, r]) => r instanceof RegExp && r.test(text))?.[0];
  return { n, op };
}
// Units in a request or identifier are clues, never implicit conversions.
// "30 seconds" must not agree with TIMEOUT_MS = 30 just because 30 matches.
function unitOf(text) {
  const s = text
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/[_-]/g, ' ')
    .toLowerCase();
  if (/\b(?:ms|msecs?|milliseconds?)\b/.test(s)) return 'milliseconds';
  if (/\b(?:secs?|seconds?)\b/.test(s)) return 'seconds';
  if (/\b(?:mins|minutes?)\b/.test(s)) return 'minutes';
  if (/\b(?:hrs?|hours?)\b/.test(s)) return 'hours';
  if (/\bdays?\b/.test(s)) return 'days';
  if (/\bcents?\b/.test(s)) return 'cents';
  if (/\b(?:usd|dollars?)\b|\$\s*\d/.test(s)) return 'dollars';
  if (/\b(?:pct|percent|percentage)\b|%/.test(s)) return 'percent';
  return '';
}

function ruleCaution(request, words, anchors, rule) {
  const want = unitOf(request),
    found = unitOf(rule.name);
  if (want && found && want !== found)
    return `The request uses ${want}. The name ${rule.name} suggests ${found}. Check the units.`;
  const identifiers = wordsOf(rule.name);
  const direct = anchors.some((w) => w !== 'limit' && !unitOf(w) && identifiers.has(w));
  const amount = /(?:^|[._ ])(?:total|subtotal|amount|price|cost|balance|value|fee)$/i;
  const price = amount.test(rule.name.replace(/([a-z\d])([A-Z])/g, '$1 $2'));
  const currency = want === 'dollars' || want === 'cents';
  const money = currency || (words.has('ship') && /\bfree\b/i.test(request));
  if ((!direct && !(money && price)) || (currency && !price && !found))
    return `The edited rule checks ${rule.name}. Confirm that it measures the value you meant.`;
  if (want && !found && !money)
    return `The name ${rule.name} doesn’t specify ${want}. Check the units in the surrounding code.`;
  return '';
}

function actualRule(row) {
  // A line that may hold a password or key is never quoted as a rule.
  if (!row.code || row.test || row.ref.old || row.ref.withheld) return;
  const s = row.source;
  const guard = boundaryOf(row.file, s);
  if (guard) return { name: guard.field, op: guard.op, n: Number(guard.limit) };
  if (!['JavaScript', 'TypeScript', 'Python'].includes(row.file.lang)) return;
  const pair =
    /^(?:export\s+)?(?:(?:const|let|var)\s+)?([a-zA-Z_$][\w$]*)\s*=\s*(-?\d+)\s*;?$/.exec(s);
  if (pair && !/^-?0\d/.test(pair[2]) && Number.isSafeInteger(+pair[2]))
    return { name: pair[1], op: '=', n: Number(pair[2]) };
}
// Read only the first statement of this branch, on the new side of this
// hunk. Keep context lines (a changed cutoff often leaves the fee alone).
// Never search ahead for a convenient return, or interpret an expression.
function branchReturn(step, ref) {
  const { file, hunk } = step;
  const python = file.lang === 'Python';
  if (!python && !['JavaScript', 'TypeScript'].includes(file.lang)) return;
  const rows = hunk.rows.filter((r) => r.now != null);
  const i = rows.findIndex((r) => r.now === ref.line);
  const guard = rows[i];
  if (!guard || held(guard)) return;
  const tail = boundaryOf(file, guard.text.trim())?.tail;
  if (tail == null) return;
  // Use the raw line. Removing a block comment can hide a trailing operator.
  let braced = false;
  for (let j = i; j <= i + 4; j++) {
    const row = rows[j];
    if (!row || held(row) || row.text.length > 512 || row.now !== ref.line + j - i) return;
    let s = (j === i ? tail : row.text).trim();
    if (!s || s.startsWith(python ? '#' : '//')) continue;
    if (python && j !== i && row.text.search(/\S/) <= guard.text.search(/\S/)) return;
    if (!python && !braced && s.startsWith('{')) {
      braced = true;
      s = s.slice(1).trimStart();
      if (!s || s.startsWith('//')) continue;
    }
    const value = /^return\s+(-?(?:0|[1-9]\d{0,7})(?:\.\d{1,4})?)(.*)$/.exec(s);
    if (!value) return;
    const end = value[2].trim();
    if (python) {
      if (!/^;?\s*(?:#.*)?$/.test(end)) return;
    } else {
      // A newline by itself doesn't end a JavaScript expression.
      const closed = braced && /^;?\s*}\s*(?:\/\/.*)?$/.test(end);
      const nextCloses = /^(?:\/\/.*)?$/.test(end) && rows[j + 1]?.text.trimStart().startsWith('}');
      if (!closed && !nextCloses && !/^;\s*(?:\/\/.*)?$/.test(end)) return;
    }
    return { value: Number(value[1]), ref: point(step, ref.at, row) };
  }
}

function hits(words, haystack) {
  let count = 0;
  for (const word of words) if (haystack.has(word)) count++;
  return count;
}

function compare(index, request) {
  const wantsTest = tests.test(request);
  const negative = no.test(request);
  const remove = removal.test(request) && !negative;
  const phrases = quoted(request);
  const literal = phrases.at(-1);
  const expected = expectedRule(request);
  const words = wordsOf(request);
  if (/\bboth\b|\ball (?:cases|checks|tests)\b/i.test(request)) words.add('every');
  if (/\bpreserve\b|\bkeep .+ (?:switching|switch)\b/i.test(request)) words.add('state');
  if (remove) words.delete('delete');
  const candidates = [];
  const vague = new Set([
    'button',
    'mode',
    'page',
    'panel',
    'form',
    'link',
    'feature',
    'field',
    'data',
    'view',
    'screen',
    'list',
    'result',
    'state',
    'pass',
    'every',
    'case',
    'send',
    'save',
    'file',
    'open',
    'close',
    'number',
    'display',
    'toggle',
  ]);
  const anchors = [...words].filter((w) => !vague.has(w));
  for (const row of index.entries) {
    const { ref, source, context } = row;
    const exact = literal && source.includes(literal);
    const strings = exact ? quoted(source) : [];
    const fragment = !strings.includes(literal) && strings.some((s) => s.includes(literal));
    const direct = hits(words, row.words);
    const nearby = hits(words, context);
    const named = ref.p.length > 2 && request.includes(ref.p);
    const genericTest =
      wantsTest &&
      words.size === 0 &&
      row.test &&
      !ref.old &&
      /\b(?:it|test|check|assert|expect)\b/.test(source);
    if (!direct && !nearby && !exact && !named && !genericTest) continue;
    const strongWord = anchors.some((w) => row.words.has(w) || context.has(w));
    if (!exact && !named && !strongWord && anchors.length && direct < 2) continue;
    const rule = expected && actualRule(row);
    const matchesValue = rule && rule.n === expected.n;
    const identifiers = rule && wordsOf(rule.name);
    const specific =
      rule && anchors.some((w) => w !== 'limit' && (identifiers.has(w) || context.has(w)));
    const strong =
      rule &&
      specific &&
      (rule.op !== '=' || hits(words, identifiers) > 0) &&
      (!literal || exact) &&
      (words.size <= 3 || direct + nearby >= 2);
    if (
      !strong &&
      !exact &&
      !named &&
      !genericTest &&
      !(wantsTest && strongWord && nearby) &&
      !(
        expected &&
        strongWord &&
        nearby &&
        row.code &&
        /^(?:if|elif)\b/.test(source) &&
        /[<>]=?\s*-?\d/.test(source)
      ) &&
      (!direct || (words.size >= 2 && direct + nearby < 2 && !negative))
    )
      continue;
    let rank =
      direct * 4 +
      nearby * 2 +
      (strongWord ? 4 : 0) +
      (exact ? (fragment ? 9 : 20) : 0) +
      (named ? 6 : 0) +
      (strong ? 12 : 0) +
      (matchesValue ? 2 : 0);
    if (ref.old !== remove) rank -= 9;
    if (row.test !== wantsTest) rank -= 4;
    if (row.test && /\b(?:assert|expect)\b/.test(source)) rank += 2;
    candidates.push({ ref, rank, exact, fragment, rule, strong, test: row.test });
  }
  candidates.sort((a, b) => b.rank - a.rank);
  const code = candidates.filter((x) => !x.test);
  const test = candidates.find((x) => x.test && !x.ref.old);
  const best = (wantsTest && test) || code[0] || candidates[0];
  const refs = best ? [best.ref] : [];
  const other = best?.test ? code[0] : test;
  if (other) refs.push(other.ref);
  const answer = (state, detail) => ({ request, state, detail, refs });
  if (!best && negative)
    return answer(
      'check',
      'Absence in this diff cannot prove a restriction. Try the action that should be blocked.',
    );
  if (!best)
    return answer(
      'missing',
      index.partial
        ? 'No clear link in the part Bento could read. Check the rest of the project.'
        : 'No clear link in these edits. It might already exist or use different wording.',
    );
  if (negative)
    return answer(
      'check',
      'This is a restriction. Check the related lines and try the action that should be blocked.',
    );
  if (!code.length && !wantsTest)
    return answer('tests', 'Only test code matched. Confirm the implementation separately.');
  if (wantsTest)
    return test
      ? answer('related', 'A test file changed here. Run the relevant case to verify it.')
      : answer('check', 'Related lines changed, but no matching test addition was found.');
  if (best.fragment)
    return answer(
      'check',
      'The requested text is part of a longer value. Check the complete wording.',
    );
  if (remove) {
    if (
      !best.ref.old ||
      code.some((x) => !x.ref.old && (literal ? x.exact : x.rank >= best.rank - 9))
    )
      return answer(
        'check',
        'Related text is still being added. Check what remains after the edit.',
      );
    return answer(
      'related',
      'A matching line was removed. Check whether another path still uses it.',
    );
  }
  if (best.ref.old)
    return answer('check', 'The closest match was removed. Confirm what replaces it.');
  if (best.strong) {
    const { name, op, n } = best.rule;
    const ruleText = `${name} ${op} ${n}`;
    const free = /\bfree\b/i.test(request) && words.has('ship');
    if (
      code.some(
        (x) =>
          x !== best &&
          x.strong &&
          x.rank >= best.rank - 2 &&
          (free || x.rule.n !== n || x.rule.op !== op),
      )
    )
      return answer('check', 'More than one rule could apply. Check which path handles this case.');
    const caution = ruleCaution(request, words, anchors, best.rule);
    if (caution) return answer('check', caution);
    if (n !== expected.n)
      return answer(
        'conflict',
        `The request says ${expected.n}. The changed rule reads ${ruleText}.`,
      );
    // A guard can reject the excluded values and let the rest continue.
    // Do not infer which path means success from the operator alone.
    if (expected.op && opposite[op] === expected.op)
      return answer(
        'check',
        `This condition checks the opposite case (${ruleText}). Try both paths at the boundary.`,
      );
    if (expected.op && op !== '=' && op !== expected.op)
      return answer(
        'conflict',
        `Check the boundary. The request suggests ${expected.op} ${n} and the edit uses ${ruleText}.`,
      );
    if (free && op === '=')
      return answer('check', 'Found ' + ruleText + '. Check how the fee is calculated.');
    if (free) {
      const result = branchReturn(index.steps[best.ref.at], best.ref);
      if (!result)
        return answer(
          'check',
          'Found ' + ruleText + '. Check the shipping fee when this condition is true.',
        );
      if (result.ref.line !== best.ref.line) refs.splice(1, 0, result.ref);
      const detail = 'When ' + ruleText + ', this branch returns ' + result.value + '.';
      if (result.value !== 0)
        return { ...answer('check', detail + ' Check that shipping is free.'), fact: 'nonzero' };
      if (expected.op) return { ...answer('match', detail), fact: 'zero' };
    }
    if ((op === '=' && !expected.op) || (op !== '=' && op === expected.op))
      return {
        ...answer('match', 'The edited rule reads ' + ruleText + '.'),
        fact: op === '=' ? 'value' : 'condition',
      };
    return answer('related', `Found ${ruleText}. Check whether ${n} itself should count.`);
  }
  if (literal && !best.exact)
    return answer('check', 'Related code changed, but the requested text was not found verbatim.');
  if (expected)
    return answer('check', 'Related code changed. Verify the requested number and the boundary.');
  if (!literal && phrases.length === 0 && words.size === 0)
    return answer('check', 'Use a concrete name or a quoted label to narrow this down.');
  return answer(
    'related',
    best.exact
      ? 'The quoted text appears in an added line. Check its behavior.'
      : 'This edit uses related terms. Confirm it does what you meant.',
  );
}

// Edits no request accounts for: each run of changed lines that no answer
// cited and that shares no word with any request. "Not in your prompt" is a
// pointer to read, never a verdict that the edit is wrong.
export const MAX_UNASKED = 6;
const loose = new Set(['make', 'change', 'update', 'add', 'fix', 'code', 'value', 'return']);
export function unasked(index, items) {
  if (!items.length) return { edits: [], more: 0 };
  const asked = new Set();
  const literals = [];
  for (const item of items) {
    for (const w of wordsOf(item.request)) if (!loose.has(w)) asked.add(w);
    literals.push(...quoted(item.request));
  }
  const cited = new Set(
    items.flatMap((item) => item.refs.map((r) => r.at + ':' + r.line + ':' + r.old)),
  );
  const byRow = new Map(index.entries.map((e) => [e.row, e]));
  const edits = [];
  for (const step of index.steps) {
    const rows = step.hunk?.rows || [];
    let run = [];
    const close = () => {
      const all = run.map((row) => byRow.get(row)).filter(Boolean);
      run = [];
      // (a test whose expectations were changed, not just added to, is read one assertion at a time)
      const added = all.filter((e) => !e.ref.old);
      const changed = all[0]?.test && added.length && added.length < all.length;
      for (const found of changed ? added.map((e) => [e]) : [all]) judge(found);
    };
    const judge = (found) => {
      if (!found.length || found.some((e) => e.ref.withheld)) return;
      const file = wordsOf(cleanName(step.file.p));
      const covered = found.some((e) => {
        if (cited.has(e.ref.at + ':' + e.ref.line + ':' + e.ref.old)) return true;
        if (literals.some((l) => e.source.includes(l))) return true;
        const name = [...e.context].filter((w) => !file.has(w));
        return [...e.words, ...name].some((w) => asked.has(w));
      });
      if (covered) return;
      const shown = found.find((e) => !e.ref.old) || found[0];
      edits.push({ ref: shown.ref, test: shown.test, lines: found.length });
    };
    for (const row of rows) {
      if (row.sign === ' ') close();
      else run.push(row);
    }
    close();
  }
  // (code before tests: a test edited to agree with it is read after the code)
  edits.sort((a, b) => a.test - b.test);
  return { edits: edits.slice(0, MAX_UNASKED), more: Math.max(edits.length - MAX_UNASKED, 0) };
}

export function comparePrompt(index, text, previous = []) {
  const { items, overflow } = requests(text);
  const answers = items.map((request, i) => ({
    ...compare(index, request),
    watch: previous[i]?.watch || [],
    pending: previous[i]?.pending || '',
    comparison: null,
    agreed: false,
  }));
  // Only pair a rule with a simulation for the very same changed line.
  // A matching boundary can still disagree with a changed assertion.
  if (answers.some((a) => a.state === 'match' || a.state === 'conflict')) {
    const trials = new Map(
      impactList(index.steps, null)
        .filter((r) => r.trial)
        .map((r) => [r.at, r]),
    );
    for (const answer of answers) {
      if (answer.state !== 'match' && answer.state !== 'conflict') continue;
      const [ref] = answer.refs;
      const candidate = trials.get(ref.at);
      const trial = !ref.old && candidate?.ref?.line === ref.line ? candidate : null;
      if (trial) answer.tryFile = ref.p;
      if (answer.pending && trial?.checks.some((c) => c.example === answer.pending))
        answer.pending = '';
      const uncertain = uncertainCase(trial, answer.watch);
      if (trial?.mismatch) {
        if (answer.state === 'match') answer.state = 'disagree';
        answer.detail += ' ' + trial.mismatch.text;
        answer.refs = [...answer.refs.filter((r) => r.at === ref.at), trial.mismatch.ref];
        answer.comparison = trial.mismatch.comparison;
        const disputed = trial.checks.filter((c) => !c.agrees).map((c) => c.key);
        answer.watch = [...new Set([...answer.watch, ...disputed])];
      } else if (uncertain) {
        if (answer.state === 'match') answer.state = 'check';
        if (!answer.watch.length && !answer.pending) answer.pending = uncertain.example;
        answer.checkImport = true;
        answer.importRef = uncertain.importRef;
        answer.detail += ' ' + uncertain.text;
        answer.refs = [
          ...answer.refs.filter((r) => r.at === ref.at),
          ...[uncertain.importRef, uncertain.ref].filter(Boolean),
        ];
      } else if (answer.pending && answer.state === 'match') {
        // Removing an unverified assertion is not evidence of a correction.
        answer.state = 'check';
        answer.detail += ' Bento still can’t link a test for the earlier input to this edit.';
        answer.refs = answer.refs.filter((r) => r.at === ref.at);
      } else if (answer.watch.length && answer.state === 'match') {
        const verified = new Map(trial?.checks.filter((c) => c.agrees).map((c) => [c.key, c]));
        if (answer.watch.every((key) => verified.has(key))) {
          const same = verified.get(answer.watch[0]);
          answer.agreed = true;
          answer.refs = [...answer.refs.filter((r) => r.at === ref.at), same.ref];
          answer.comparison = same.comparison;
          answer.detail += ' The same test case now agrees with this rule. Run it to confirm.';
        } else {
          answer.state = 'check';
          answer.detail +=
            ' The earlier test case could not be verified in these edits. Check it directly.';
        }
      } else if (trial?.checks.length) {
        answer.refs = [...answer.refs.filter((r) => r.at === ref.at), trial.checks[0].ref];
      }
    }
  }
  return {
    items: answers,
    overflow,
    partial: index.partial,
    // (a prompt cut at the request limit can't say what wasn't asked)
    unasked: overflow ? { edits: [], more: 0 } : unasked(index, answers),
  };
}
