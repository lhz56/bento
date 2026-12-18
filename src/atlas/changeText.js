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

// A tab title and the visible heading often share the same opening words.
// Only offer their actual text when both literals are in the same patch.
export function headingQuestion(hunk, row) {
  if (
    row.sign !== '+' ||
    row.text.length >= 512 ||
    !/^\s*<h([1-6])(?:\s[^<>]{0,240})?>[^<>{}]{1,150}<\/h\1>\s*$/i.test(row.text)
  )
    return;
  const heading = caption([row]);
  if (!heading) return;
  const title = tabTitle(hunk, row);
  const choices = [heading.value, title?.value];
  if (
    title &&
    title.value !== heading.value &&
    choices.every((s) => s.length <= 76 && !/&#?[\w]+;/i.test(s))
  )
    return {
      ask: 'Which text names the browser tab in this HTML?',
      choices,
      correct: 1,
      evidence: title.row.now,
      hint: 'Look inside the head of the document. The heading in the body labels the page content.',
      why: `The title element names the tab “${title.value}”. Readers see “${heading.value}” as the heading on the page.`,
    };
  return {
    ask: 'If only this heading changes, does it also rename the browser tab?',
    choices: ['Yes', 'No'],
    correct: 1,
    hint: 'The text in the tab comes from a different tag, called title.',
    why: 'This heading labels content on the page. The browser reads the tab name from the title element.',
  };
}

function tabTitle(hunk, heading) {
  // Keep the second line within one expansion of the diff. A partial head,
  // duplicate title, template or SVG label cannot establish the document title.
  const top = hunk.rows.slice(0, 128).filter((r) => r.now != null);
  const index = top.indexOf(heading);
  if (index < 0 || top[0].now !== 1) return;
  const before = top.slice(0, index);
  const head = before.findIndex((r) => /^\s*<head>\s*$/i.test(r.text));
  const end = before.findIndex((r) => /^\s*<\/head>\s*$/i.test(r.text));
  if (head < 0 || end <= head) return;
  const titles = before.filter((r) => /<title\b/i.test(r.text));
  if (titles.length !== 1) return;
  const [title] = titles;
  const at = before.indexOf(title);
  if (
    at <= head ||
    at >= end ||
    !/^\s*<title>[^<>{}]{1,150}<\/title>\s*$/i.test(title.text) ||
    before.slice(0, at).some((r) => /<!--|<(?:script|style|template|svg)\b/i.test(r.text))
  )
    return;
  return caption(titles);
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

// Words people see in an interface: a text child, a labelling attribute or
// a text property. A copy change replaces exactly one of them and leaves the
// rest of the line as it was, so both versions are real, readable lines.
const SEEN_ATTR = {
  'aria-label': 'label',
  placeholder: 'placeholder',
  title: 'tooltip',
  alt: 'image description',
  label: 'label',
};
const SEEN_TAG = {
  button: 'button',
  a: 'link',
  label: 'label',
  option: 'option',
  th: 'column heading',
  summary: 'summary',
};
function seen(line) {
  const out = [];
  for (const m of line.matchAll(
    /\s(aria-label|placeholder|title|alt|label)=(["'])([^"'{}<>\n]{1,80})\2/g,
  ))
    out.push({ kind: SEEN_ATTR[m[1]], raw: m[0], value: m[3].trim() });
  for (const m of line.matchAll(/<([A-Za-z][\w.]*)(?:\s[^<>]{0,200})?>([^<>{}\n]{1,80})</g)) {
    const tag = m[1].toLowerCase();
    if (!m[2].trim()) continue;
    out.push({
      kind: SEEN_TAG[tag] || (/^h[1-6]$/.test(tag) ? 'heading' : 'text'),
      raw: '>' + m[2] + '<',
      value: m[2].trim(),
    });
  }
  for (const m of line.matchAll(
    /\.(textContent|innerText|placeholder|title|ariaLabel)\s*=\s*(["'])([^"'\\\n]{1,80})\2/g,
  ))
    out.push({
      kind: m[1] === 'placeholder' ? 'placeholder' : 'text',
      raw: m[2] + m[3] + m[2],
      value: m[3].trim(),
    });
  return out.filter((x) => /[\p{L}\p{N}]/u.test(x.value));
}
export function copyChange(file, removed, added) {
  if (
    !/\.(?:[cm]?[jt]sx?|vue|svelte|astro)$/i.test(file.p) ||
    removed.length !== 1 ||
    added.length !== 1
  )
    return null;
  const [old] = removed;
  const [now] = added;
  if (old.text.length > 400 || now.text.length > 400) return null;
  const before = seen(old.text);
  const after = seen(now.text);
  if (!before.length || before.length !== after.length) return null;
  const moved = before.map((x, i) => [x, after[i]]).filter(([x, y]) => x.value !== y.value);
  if (moved.length !== 1) return null;
  const [[x, y]] = moved;
  if (x.kind !== y.kind || old.text.replace(x.raw, y.raw) !== now.text) return null;
  return { row: now, prior: old, label: x.kind, before: x.value, after: y.value };
}

// Words a person will see on a new part of a screen, read from added JSX,
// Vue, Svelte or HTML lines: headings, buttons, links, labels, fields and
// short text, each with the line it comes from. Text that a removed line of
// the same file already shows isn't new, and nothing here claims what the
// screen looked like before. A tag can span lines; an expression inside the
// text reads as “…”. Code that only looks like text is left out.
const VOID = new Set(
  'area base br col embed hr img input link meta source track wbr path circle rect line polyline polygon ellipse use stop'.split(
    ' ',
  ),
);
const INLINE = new Set(
  'em strong b i span small code kbd mark abbr u s sup sub bdi q time cite var'.split(' '),
);
const QUIET = new Set([
  'script',
  'style',
  'svg',
  'pre',
  'template',
  'textarea',
  'title',
  'noscript',
]);
function roleOfTag(tag) {
  if (/^h[1-6]$/.test(tag) || tag === 'legend') return 'heading';
  if (tag === 'button' || tag === 'summary') return 'button';
  if (tag === 'a') return 'link';
  if (tag === 'label') return 'label';
  if (/^[A-Z]/.test(tag))
    return /button/i.test(tag)
      ? 'button'
      : /link/i.test(tag)
        ? 'link'
        : /heading|title/i.test(tag)
          ? 'heading'
          : 'text';
  return 'text';
}
const decode = (s) =>
  s.replace(/&(amp|lt|gt|quot|apos|#39|nbsp|middot|rarr|larr|hellip|mdash|ndash);/g, (_, k) =>
    k === 'middot'
      ? '·'
      : k === 'rarr'
        ? '→'
        : k === 'larr'
          ? '←'
          : k === 'hellip'
            ? '…'
            : k === 'mdash'
              ? '—'
              : k === 'ndash'
                ? '–'
                : entities[k],
  );
// Words, not symbols, at either end: “Review my changes →” reads as the words.
const GAP = '\u2063';
const tidy = (s) =>
  decode(s)
    .replace(/\s+/g, ' ')
    .trim()
    .replace(new RegExp(`(?:${GAP}\\s*){2,}`, 'g'), GAP + ' ')
    .replace(new RegExp(`^${GAP}\\s*$`), '')
    // Decorations at either end go; a value shown from code stays as “…”.
    .replace(
      new RegExp(`^[^\\p{L}\\p{N}“"'(¿¡$€£${GAP}]+|[^\\p{L}\\p{N}.!?…”"')%${GAP}]+$`, 'gu'),
      '',
    )
    .replace(new RegExp(GAP, 'g'), '…')
    .trim();
const prose = (s) =>
  /\p{L}{2}/u.test(s) &&
  s.length <= 90 &&
  !/[;=<>{}]|&&|\|\||\(\)|^[\w$]+\(|[a-z]\.[a-z]|^[a-z]+[A-Z][a-z]+[A-Z]/.test(s);

// Where markup starts on a line of script: return <section>…, => (<p>…,
// = <Card…, ? <A/> : <B/>. Markup in quotes, a template or a comment, or a
// comparison such as a < b, doesn't start one.
const JSX_START = /(?:^|\breturn|=>|[=(,?:]|&&|\|\|)\s*\(?\s*(?=<[A-Za-z>])/;
function markupStart(s) {
  const lead = s.length - s.trimStart().length;
  if (s.startsWith('<', lead)) return lead;
  const m = JSX_START.exec(s);
  if (!m) return -1;
  const at = m.index + m[0].length;
  return /['"`]|\/\/|\/\*/.test(s.slice(0, at)) ? -1 : at;
}

// One line of markup at a time, carrying open elements and a tag whose
// attributes continue on the next line. An expression in braces inside text
// ends at the end of its line, so a section inside {open && (…)} still reads.
function scanMarkup(rows, hidden) {
  const items = [];
  const stack = [];
  let pending = null;
  const add = (role, value, row, name = value) =>
    value && items.push({ role, value, name, row, plain: row.sign === '+' });
  // Nothing inside a hidden or unrendered element is on the screen, however
  // deep: a heading in <section hidden>, a button in <template>.
  const unseen = () => stack.some((e) => e.quiet || e.hiddenText);
  const owner = () => {
    if (unseen()) return null;
    for (let k = stack.length - 1; k >= 0; k--) if (!INLINE.has(stack[k].tag)) return stack[k];
    return null;
  };
  const emit = (el) => {
    if (el.unseen || el.hiddenText) return;
    const value = tidy(el.text.join(''));
    if (value && prose(value) && el.row)
      items.push({ role: el.role, value, name: value, row: el.row, plain: el.plain });
    // An icon button's name is its label. A label on anything else isn't shown.
    else if (!value && el.attrs['aria-label'] && (el.role === 'button' || el.role === 'link'))
      add(el.role, el.attrs['aria-label'], el.rows['aria-label']);
  };
  // A field reads as what a person sees in it, its placeholder, and is named
  // by its label. A submit input is a button.
  const opened = (el) => {
    const a = el.attrs;
    // Words a person doesn't see: aria-hidden, the hidden attribute or
    // display: none. A condition such as hidden={!open} may show them.
    if (
      a['aria-hidden'] === 'true' ||
      /display\s*:\s*none/i.test(a.style || '') ||
      /(?:^|\s)hidden(?:\s*=\s*(?:\{\s*true\s*\})?)?(?=[\s/>]|$)/.test(el.raw) ||
      /\bdisplay\s*:\s*['"]none['"]/.test(el.raw)
    )
      el.hiddenText = true;
    if (el.unseen || el.hiddenText) return;
    const tag = el.tag.toLowerCase();
    if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') return;
    const type = (a.type || '').toLowerCase();
    if (/^(?:submit|button|reset)$/.test(type)) return add('button', a.value, el.rows.value);
    if (/^(?:hidden|checkbox|radio|file|range|color)$/.test(type)) return;
    const name = a['aria-label'] || a.placeholder;
    const shown = a.placeholder || a['aria-label'];
    if (name && prose(name))
      add('field', shown, el.rows.placeholder || el.rows['aria-label'], name);
  };
  const close = (tag) => {
    const at = stack.map((e) => e.tag).lastIndexOf(tag);
    if (at < 0) return;
    for (const el of stack.splice(at)) if (!INLINE.has(el.tag)) emit(el);
  };
  for (const row of rows) {
    if (hidden.has(row)) continue;
    const s = row.text;
    // A line of plain script between sections isn't text on the screen.
    const begin = pending || stack.length ? 0 : markupStart(s);
    if (begin < 0) continue;
    if (pending) pending.el.raw += ' '; // attributes continue on a new line
    for (let i = begin; i < s.length; i++) {
      const c = s[i];
      if (pending) {
        // Inside a tag: attributes, quoted values and {expressions}, possibly
        // over several lines. Only literal values at the top level are kept.
        if (pending.quote) {
          if (c === pending.quote) {
            pending.quote = '';
            if (pending.name) {
              pending.el.attrs[pending.name] = tidy(pending.value);
              pending.el.rows[pending.name] = row;
            }
            pending.name = '';
          } else pending.value += c;
          continue;
        }
        if ((c === '"' || c === "'") && pending.depth === 0) {
          pending.quote = c;
          pending.value = '';
          pending.name = /([\w-]+)\s*=\s*$/.exec(s.slice(Math.max(0, i - 40), i))?.[1] || '';
          continue;
        }
        // The tag's attribute text outside quoted values, for hidden and style.
        if (pending.el.raw.length < 400) pending.el.raw += c;
        if (c === '{') pending.depth++;
        else if (c === '}') pending.depth = Math.max(0, pending.depth - 1);
        else if (pending.depth === 0 && c === '>') {
          const el = pending.el;
          const host = owner();
          if (host && INLINE.has(el.tag) && /\S$/.test(host.text.join(''))) host.text.push(' ');
          opened(el);
          if (s[i - 1] !== '/' && !VOID.has(el.tag.toLowerCase())) stack.push(el);
          else if (el.role === 'button' || el.role === 'link') emit(el);
          pending = null;
        }
        continue;
      }
      if (c === '<') {
        const tag = /^<\/?\s*([A-Za-z][\w.:-]*)?/.exec(s.slice(i));
        if (s[i + 1] === '/') {
          if (tag?.[1]) close(tag[1]);
          const end = s.indexOf('>', i);
          if (end < 0) break;
          i = end;
          continue;
        }
        if (!tag?.[1]) {
          if (s[i + 1] === '>') i++; // a fragment
          continue;
        }
        const name = tag[1];
        const el = {
          tag: name,
          role: roleOfTag(name),
          text: [],
          attrs: {},
          rows: {},
          row: null,
          plain: true,
          quiet: QUIET.has(name.toLowerCase()),
          raw: ' ',
          unseen: unseen(),
        };
        pending = { el, depth: 0, quote: '', name: '', value: '' };
        i += tag[0].length - 1;
        continue;
      }
      if (c === '{') {
        // An expression inside the text, read as “…” when it ends on this line.
        let d = 0;
        let j = i;
        for (; j < s.length; j++) {
          if (s[j] === '{') d++;
          else if (s[j] === '}' && --d === 0) break;
        }
        const el = owner();
        if (j >= s.length) break;
        if (el && !/^\{\s*\/\*/.test(s.slice(i))) el.text.push(GAP);
        i = j;
        continue;
      }
      const el = owner();
      if (!el) continue;
      if (/\S/.test(c) && !el.row) el.row = row;
      if (/\S/.test(c) && row.sign !== '+') el.plain = false;
      el.text.push(c);
    }
    const el = owner();
    if (el) el.text.push(' ');
  }
  for (const el of stack.splice(0)) if (!INLINE.has(el.tag)) emit(el);
  return items;
}

export function screenOf(file, hunk, hidden, removedText = '') {
  if (!/\.(?:[cm]?[jt]sx|vue|svelte|astro|html?)$/i.test(file.p) || /\.stories\./i.test(file.p))
    return null;
  const rows = hunk.rows.filter((r) => r.now != null);
  if (!rows.some((r) => r.sign === '+')) return null;
  const seen = new Set();
  const items = scanMarkup(rows, hidden).filter((item) => {
    const key = item.role + ':' + item.value;
    if (!item.plain || seen.has(key) || item.value.length < 2) return false;
    seen.add(key);
    // A text that a removed line shows moved or was rewrapped. It isn't new.
    return !removedText.includes(item.value);
  });
  items.sort((a, b) => a.row.now - b.row.now);
  const strong = items.filter((i) => i.role !== 'text');
  if (!strong.length) return null;
  return items;
}
