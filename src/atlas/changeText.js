// Prefer the literal label a reader will recognize. Never insert markup into
// a document, load a resource or run code in order to describe a change.
const labels = {
  h1: 'heading',
  title: 'page title',
  h2: 'heading',
  h3: 'heading',
  h4: 'heading',
  h5: 'heading',
  h6: 'heading',
  button: 'button',
  label: 'label',
  dt: 'term',
  a: 'link',
  p: 'paragraph',
  span: 'text',
};
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' };
const tags = Object.keys(labels);

function caption(rows) {
  let best;
  for (const row of rows) {
    if (!/^\s*</.test(row.text) || /^\s*<(?:!--|(?:script|style)\b)/i.test(row.text)) continue;
    const matches = row.text.matchAll(
      /<(h[1-6]|title|button|label|dt|a|p|span)(?:\s[^<>]{0,240})?>([^<>{}]{1,150})<\/\1\s*>/gi,
    );
    for (const [, tag, raw] of matches) {
      const value = raw
        .replace(/&(amp|lt|gt|quot|apos|#39|nbsp);/g, (_, k) => entities[k])
        .replace(/\s+/g, ' ')
        .trim();
      const key = tag.toLowerCase();
      const rank = tags.indexOf(key);
      if (value && (!best || rank < best.rank)) best = { row, rank, label: labels[key], value };
    }
    if (best?.rank === 0) break;
  }
  return best;
}

export function markupChange(rows, removed, verb, fileName) {
  const current = caption(rows);
  if (!current)
    return {
      row: rows[0],
      what: `${verb} the page markup in ${fileName}.`,
      check: 'Which part of the page does this element belong to?',
      lesson:
        'Match the changed tags with the content inside them. Their attributes can change the way a page looks or responds.',
    };
  const { label, value, row } = current;
  const old = rows.length === 1 && removed.length === 1 && verb === 'Changes' && caption(removed);
  const paired =
    old && old.label === label && old.value !== value && old.value.length + value.length < 80;
  const text = value.length > 78 ? value.slice(0, 76).trimEnd() + '…' : value;
  return {
    row,
    what: paired
      ? `Changes the ${label} from “${old.value}” to “${value}”.`
      : `${verb} the ${label} “${text}”.`,
    check:
      label === 'page title'
        ? 'What will someone see on the browser tab?'
        : label === 'heading'
          ? 'What will a reader expect to find under this heading?'
          : 'What will someone reading this page expect to happen next?',
    lesson:
      label === 'page title'
        ? 'A page title identifies the document in browser tabs and bookmarks. The main heading can be different.'
        : label === 'heading'
          ? 'Heading levels give the page an outline. Readers can scan that outline or navigate it with a screen reader.'
          : 'Read the words inside the changed tag, then check how the surrounding elements use them.',
  };
}

// Require the beginning of a real declaration in the file's language. A word
// like “function” in a string, comment, or paragraph is not a definition.
const declarations = {
  JavaScript:
    /^(?:export\s+(?:default\s+)?)?(?:(?:async\s+)?function\s*\*?\s+([\w$]+)\s*(?:<[^<>]+>\s*)?\(|(?:abstract\s+)?class\s+([\w$]+)\s*(?:[<{]|extends\b|implements\b))/,
  Python: /^(?:(?:async\s+)?def\s+(\w+)\s*\(|class\s+(\w+)\s*[:(])/,
  Go: /^func\s+(?:\([^)]+\)\s*)?(\w+)\s*[([]/,
  Rust: /^(?:pub(?:\([^)]+\))?\s+)?(?:async\s+)?(?:unsafe\s+)?fn\s+(\w+)\s*[(<]/,
  Swift: /^(?:(?:public|private|static|override)\s+)*func\s+(\w+)\s*[(<]/,
  Kotlin: /^(?:(?:public|private|suspend|override)\s+)*fun\s+(\w+)\s*\(/,
  Ruby: /^def\s+(?:self\.)?(\w+[!?]?)\s*(?:\(|$)/,
  PHP: /^(?:(?:public|private|protected|static)\s+)*function\s+(\w+)\s*\(/,
};

export function declaration(lang, text) {
  const kind = ['TypeScript', 'Vue', 'Svelte', 'Astro'].includes(lang) ? 'JavaScript' : lang;
  const match = Object.hasOwn(declarations, kind) && declarations[kind].exec(text.trim());
  const id = match && (match[1] || match[2]);
  if (id && id.length <= 60 && !/^\d/.test(id)) return id;
}

// Keep quoted examples, inline comments and literal UI text out of broad
// keyword matches. Return the original row so the evidence stays exact.
export function codeFinder(lang, rows) {
  if (!lang || ['CSS', 'Markdown', 'Text'].includes(lang)) return () => undefined;
  const code = rows.map(({ text }) =>
    /^\s*(?:<|#|\/\/|\/?\*|['"`])/.test(text)
      ? ''
      : text.replace(/(?:\/\/.*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)/g, ' '),
  );
  return (rx) => rows[code.findIndex((s) => rx.test(s))];
}
