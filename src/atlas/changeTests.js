// Avoid grading inactive tests or previewing sensitive text.
const indent = (s) => s.length - s.trimStart().length;
const SENSITIVE_FIELD =
  /pass(?:word|wd|code|phrase)?\b|\bpin\b|otp|one[-_ ]?time|secret|token|api[-_ ]?key|credential|card[-_ ]?(?:number|no)|\bcvc\b|\bcvv\b|\bssn\b|\biban\b|social[-_ ]?security|private[-_ ]?key/i;
const SENSITIVE_VALUE =
  /(?:^|[^a-z])(?:sk|pk|rk)[-_](?:live|test)?[-_]?[a-z0-9]{8,}|\bghp_[a-z0-9]{10,}|\bxox[abpr]-|\bAKIA[0-9A-Z]{12,}|-----BEGIN|\bBearer\s+\S{8,}|\bpassword\b|\bsecret\b/i;
export function sensitive(text) {
  if (!text) return false;
  if (SENSITIVE_VALUE.test(text) || SENSITIVE_FIELD.test(text)) return true;
  // A long unbroken run of letters and digits reads like a key or a token.
  return /[A-Za-z0-9+/=_-]{24,}/.test(text) && /\d/.test(text) && /[A-Za-z]/.test(text);
}
const SKIPPED =
  /\b(?:it|test|describe|context|suite)\.(?:skip|todo|fixme|fail|failing)\s*\(|\bx(?:it|test|describe)\s*\(|@(?:pytest\.mark\.(?:skip|skipif|xfail)|unittest\.(?:skip|skipIf|skipUnless|expectedFailure))\b/;
// Marked to fail rather than skipped: the test runs and should fail.
const FAILING = /\.(?:fail|failing)\s*\(|\bxfail\b|\bexpectedFailure\b/;
const marked = (s) => (FAILING.test(s) ? 'fail' : 'skip');
const opener = (text) => {
  const s = text.trim();
  if (SKIPPED.test(s)) return marked(s);
  if (/^(?:\}\s*)?(?:if|elif|else|switch|case|default|catch|except)\b/.test(s)) return 'branch';
  if (/^(?:\}\s*)?(?:for|while|do)\b/.test(s)) return 'loop';
  return '';
};
// An earlier line in the same block that can end or skip it before the check.
const EXIT =
  /^(?:return|continue|break|throw|raise)\b|^if\b.*\b(?:return|continue|break|throw|raise)\b|\b(?:test|it|describe)\.(?:skip|fixme|fail)\s*\(|\bpytest\.(?:skip|xfail)\s*\(|\bself\.skipTest\s*\(/;
// Python decorators sit just above the def they apply to, at the same depth.
function decorated(rows, j) {
  if (!/^(?:async\s+)?(?:def|class)\s/.test(rows[j].text.trim())) return '';
  const depth = indent(rows[j].text);
  for (let k = j - 1; k >= 0; k--) {
    const s = rows[k].text.trim();
    if (!s.startsWith('@') || indent(rows[k].text) !== depth) break;
    if (SKIPPED.test(s)) return marked(s);
  }
  return '';
}
// Every visible line that opens a block around this row, out to the file's
// top level, and the earlier lines of its own block. A skipped, conditional
// or expected-to-fail block makes a check unreliable as a statement of
// behavior, however far out it is. The answer is 'skip', 'fail', 'branch'
// (a condition or an earlier exit), 'loop' or '' for a check that runs once.
function enclosing(rows, row) {
  const i = rows.indexOf(row);
  let depth = indent(row.text);
  let own = true;
  for (let j = i - 1; j >= 0; j--) {
    const text = rows[j].text;
    const s = text.trim();
    if (!s || comment(s)) continue;
    const d = indent(text);
    if (d > depth) continue;
    if (d === depth) {
      if (own && EXIT.test(s)) return 'branch';
      continue;
    }
    const kind = opener(s) || decorated(rows, j);
    if (kind) return kind;
    depth = d;
    own = false;
  }
  return '';
}
const comment = (s) =>
  !s || s.startsWith('//') || s.startsWith('/*') || s.startsWith('*') || s.startsWith('#');

// Whether a line of a test runs as an ordinary check: '' when it does, or
// why it may not. The line itself can be the marker: test.skip('…', …).
export function inactive(rows, row) {
  const s = row.text.trim();
  if (SKIPPED.test(s)) return marked(s);
  if (/^(?:async\s+)?def\s/.test(s)) {
    const kind = decorated(rows, rows.indexOf(row));
    if (kind) return kind;
  }
  return enclosing(rows, row);
}
