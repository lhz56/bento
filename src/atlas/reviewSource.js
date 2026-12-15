// On either side of a change, a line that looks like an assertion or an
// if-statement may just be text inside a comment, template or docstring.
import { tokenizer } from 'acorn';

// Whether a hidden row sits in a comment, in a string or template, or past a
// quote or comment that doesn't close in the patch ('unsure': a patch can
// start inside a template, which makes its closing quote look like an opening).
const KIND = new WeakMap();
export const hiddenKind = (row) => KIND.get(row) || '';

export function hiddenRows(file, hunk) {
  const hidden = new Set();
  const python = /\.pyw?$/i.test(file.p);
  if (!python && !/\.[cm]?[jt]sx?$/i.test(file.p)) return hidden;
  const marker = python ? /"""|'''/ : /\/\*|`|\\$/;
  if (!hunk.rows.some((r) => marker.test(r.text))) return hidden;
  for (const side of ['now', 'old']) {
    const rows = hunk.rows.filter((r) => r[side] != null);
    if (python) {
      let quote = '';
      for (const row of rows) {
        if (!quote && row.text.trimStart().startsWith('#')) continue;
        if (quote) {
          hidden.add(row);
          KIND.set(row, 'string');
        }
        for (const [q] of row.text.matchAll(/'''|"""/g))
          quote = !quote ? q : quote === q ? '' : quote;
      }
      continue;
    }
    // Only mark known ranges. Incomplete patches and JSX can end the
    // readable prefix early. Other lines stay available for manual review.
    const ranges = [];
    const source = rows.map((r) => r.text).join('\n');
    try {
      for (const t of tokenizer(source, {
        ecmaVersion: 2024,
        sourceType: 'module',
        onComment(block, _text, start, end) {
          if (block) ranges.push({ start, end, kind: 'comment' });
        },
      })) {
        if (['template', 'invalidTemplate', 'string'].includes(t.type.label))
          ranges.push({ start: t.start, end: t.end, kind: 'string' });
      }
    } catch (e) {
      if (/^Unterminated (?:template|string|comment)/i.test(e.message))
        ranges.push({ start: e.pos, end: source.length, kind: 'unsure' });
    }
    let offset = 0,
      j = 0;
    for (const row of rows) {
      const start = offset;
      const first = offset + row.text.length - row.text.trimStart().length;
      offset += row.text.length + 1;
      while (j < ranges.length && ranges[j].end <= first) j++;
      const range = ranges[j];
      if (range && range.start <= first && range.start < start) {
        hidden.add(row);
        KIND.set(row, range.kind);
      }
    }
  }
  return hidden;
}
