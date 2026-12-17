// Whether a question's quoted lines are still the file's lines at that number.
// Questions show a statement less the indentation its lines share, so compare
// the lines less theirs: a block moved in or out as a whole still matches, but
// a line indented differently from the others never does (in Python that
// changes which statements an if runs). A moved, edited or missing line never
// counts as a match.
/** @param {string} text @param {number} line @param {string} code */
export function sameLines(text, line, code) {
  if (typeof text !== 'string' || !Number.isSafeInteger(line) || line < 1) return false;
  const want = String(code).split('\n');
  const have = text.split(/\r?\n/, line - 1 + want.length).slice(line - 1);
  if (have.length !== want.length) return false;
  const lead = (s) => s.length - s.trimStart().length;
  const pad = (lines) => Math.min(...lines.filter((l) => l.trim()).map(lead));
  const [hp, wp] = [pad(have), pad(want)];
  return want.every((l, i) =>
    l.trim() ? have[i].slice(hp).trimEnd() === l.slice(wp).trimEnd() : !have[i].trim(),
  );
}
