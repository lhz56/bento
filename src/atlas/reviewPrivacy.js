// Values the automatic part of a private review never repeats: a password
// typed into a field, a key or token, an authorization header, what a sign-in
// or password check is given, and every other place the same value appears in
// the change. The patch stays exact. The full diff shows every line after a
// deliberate click. Titles, questions, steps, proof lines and citations leave
// these lines out, or show where they are without their text. A line that only
// names such a field (a selector, a label, a length check) is shown as usual.
// This reads text and runs nothing. It can't recognize every secret.

/** What a citation shows instead of a line that may hold a secret. */
export const PRIVATE_LINE = 'Hidden here: may hold a password or key';

const HELD = new WeakMap(); // row → true when its text holds a private value
const FILES = new WeakMap(); // file → { values, aliases, rows }

/** Whether a row of a patch holds a value the summary must not show. */
export const held = (row) => !!row && HELD.has(row);

// Words that name a credential in an identifier, selector or label:
// validatePass, password_check, #password, API_KEY, getAccessToken.
const ONE = new Set(
  'password passwords passwd passcode passcodes passphrase passphrases pwd pw otp totp hotp secret secrets token credential credentials creds cvc cvv ssn iban authorization bearer apikey apikeys privatekey cardnumber'.split(
    ' ',
  ),
);
// Short words with other meanings count only beside a word that makes them a
// credential: a user pin or pin code, not a pinned note; validatePass, not
// passCount.
const PIN_BEFORE = /^(?:user|card|account|atm|security|sim|bank|new|old|current|confirm|enter)$/;
const PIN_AFTER = /^(?:code|codes|number|no)$/;
const PASS_AFTER = /^(?:word|code|phrase|field|input|box|value)$/;
const SIGN = /^(?:login|logon|signin|signon|authenticate|authentication|auth|oauth)$/;
const KEYS = new Set(
  'api access secret private signing client encryption master license session'.split(' '),
);
function nameWords(s) {
  return String(s)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}
// Whether word i of a name makes it a credential. In an identifier, pin is
// a credential as its last word too (VAULT_PIN), unlike in a CSS class.
function credentialWord(list, i, sign, ident = false) {
  const w = list[i];
  return (
    ONE.has(w) ||
    ((w === 'pin' || w === 'pins') &&
      (list.length === 1 ||
        PIN_AFTER.test(list[i + 1]) ||
        PIN_BEFORE.test(list[i - 1]) ||
        (ident && i === list.length - 1))) ||
    (w === 'pass' && (i === list.length - 1 || PASS_AFTER.test(list[i + 1]))) ||
    ((w === 'key' || w === 'keys') && KEYS.has(list[i - 1])) ||
    ((w === 'number' || w === 'no') && list[i - 1] === 'card') ||
    (w === 'security' && list[i - 1] === 'social') ||
    (sign && (SIGN.test(w) || ((w === 'in' || w === 'on') && /^(?:log|sign)$/.test(list[i - 1]))))
  );
}
/** A name, selector or label for a password, key, token or other credential.
 * With sign, a sign-in or log-in step counts too: it is given credentials. */
export function credential(s, sign = false) {
  const list = nameWords(s);
  const ident = IDENT.test(s);
  return list.some((_, i) => credentialWord(list, i, sign, ident));
}
const IDENT = /^[A-Za-z_$][\w$]*$/;
// A name that holds a credential itself: API_KEY, userPin, password_confirm.
// A password length, a token URL or a pin count only mentions one.
const SAME =
  /^(?:confirm|confirmation|again|repeat|value|plain|raw|text|string|encoded|b64|base64|hex)$/;
export const endsInCredential = (s) => {
  const list = nameWords(s);
  const n = list.length - 1;
  const ident = IDENT.test(s);
  return (
    n >= 0 &&
    (credentialWord(list, n, false, ident) ||
      (n > 0 && SAME.test(list[n]) && credentialWord(list, n - 1, false, ident)))
  );
};

// Values that look like a key or token on their own.
const PREFIXED =
  /(?:^|[^a-z0-9])(?:sk|pk|rk)[-_](?:live|test)?[-_]?(?=[a-z0-9]*\d)[a-z0-9]{8,}|\bgh[pousr]_[a-z0-9]{12,}|\bgithub_pat_\w{12,}|\bxox[abprs]-[a-z0-9-]{4,}|\bAKIA[0-9A-Z]{12,}|-----BEGIN [A-Z ]*PRIVATE KEY|\beyJ[a-z0-9_-]{8,}\.eyJ[a-z0-9_-]{8,}|\bAIza[0-9a-z_-]{20,}|\bnpm_[a-z0-9]{20,}|\bglpat-[a-z0-9_-]{16,}/gi;
// An authorization header: a scheme and a value that isn't an ordinary word.
const HEADER = /\b(?:Bearer|Basic|Token|Digest)\s+([A-Za-z0-9._~+/=-]{8,})/gi;
const tokenish = (s) => /[0-9._~+/=-]/.test(s) || /[a-z][A-Z]|[A-Z]{2}/.test(s.slice(1));
// A long run of letters and digits with no word breaks reads like a key. A
// 40 or 64 digit hexadecimal string, alone or in a link, reads like a commit
// or a checksum.
const RUN = /[A-Za-z0-9+/=_-]{24,}/g;
const HASH = /^(?:[0-9a-f]{40}|[0-9a-f]{64}|[0-9A-F]{40}|[0-9A-F]{64})$/;
const randomRun = (run) =>
  run
    .split(/[/_.-]+/)
    .some(
      (part) => part.length >= 20 && /\d/.test(part) && /[A-Za-z]/.test(part) && !HASH.test(part),
    );
/** Every secret-looking value in a text, by its shape alone. */
export function shapes(text) {
  const s = String(text || '');
  if (!s) return [];
  const found = [];
  for (const m of s.matchAll(PREFIXED)) found.push(m[0].replace(/^[^a-z0-9-]/i, ''));
  for (const m of s.matchAll(HEADER)) if (tokenish(m[1])) found.push(m[0], m[1]);
  for (const m of s.matchAll(RUN)) if (randomRun(m[0])) found.push(m[0]);
  return found;
}

// How a file writes comments, strings and regular expressions.
function styleOf(p) {
  const ext = /\.([^./]+)$/.exec(p)?.[1]?.toLowerCase() || '';
  const base = p.split('/').pop();
  if (/^(?:[cm]?[jt]sx?|vue|svelte|astro)$/.test(ext))
    return { line: '//', block: true, backtick: true, regex: true, code: true };
  if (/^pyw?$/.test(ext)) return { line: '#', prefixes: true, code: true };
  if (/^(?:java|kts?|go|rs|c|h|cc|cpp|hpp|cs|swift|dart|scala|php|json|jsonc|m|mm)$/.test(ext))
    return { line: '//', block: true, backtick: ext === 'go', code: true };
  if (/^(?:rb|sh|bash|zsh|ex|exs|pl|r|ps1)$/.test(ext)) return { line: '#', code: true };
  if (
    /^(?:ya?ml|toml|ini|cfg|conf|env|properties|md|mdx|txt|rst)$/.test(ext) ||
    /^(?:Dockerfile|Makefile|\.env.*|\.npmrc|\.netrc)$/.test(base)
  )
    return { line: '', config: true };
  return { line: '' };
}

const OPS =
  /^(?:===|!==|\*\*=|\?\?=|&&=|\|\|=|==|!=|<=|>=|=>|&&|\|\||\?\?|\?\.|\.\.\.|\+=|-=|\*=|\/=|%=|\+\+|--)/;
const REGEX_AFTER =
  /^(?:return|typeof|case|do|else|in|of|new|delete|void|throw|await|yield|instanceof)$/;
// Strings, numbers, names and punctuation of one line. A string that doesn't
// close on its line runs to the end of it.
function lex(text, style) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n') {
      i++;
      continue;
    }
    if (style.line && text.startsWith(style.line, i)) {
      const end = text.indexOf('\n', i);
      const stop = end < 0 ? text.length : end;
      out.push({ k: 'note', s: text.slice(i + style.line.length, stop), at: i });
      i = stop;
      continue;
    }
    if (style.block && text.startsWith('/*', i)) {
      const end = text.indexOf('*/', i + 2);
      const stop = end < 0 ? text.length : end + 2;
      out.push({ k: 'note', s: text.slice(i + 2, end < 0 ? stop : end), at: i });
      i = stop;
      continue;
    }
    let q = c;
    let j = i;
    if (style.prefixes && /[rbuf]/i.test(c)) {
      const m = /^[rbuf]{1,2}(?=['"])/i.exec(text.slice(i, i + 3));
      if (m) {
        j = i + m[0].length;
        q = text[j];
      }
    }
    if (q === '"' || q === "'" || (q === '`' && style.backtick)) {
      const close = style.prefixes && text.startsWith(q.repeat(3), j) ? q.repeat(3) : q;
      let k = j + close.length;
      let value = '';
      while (k < text.length && !text.startsWith(close, k)) {
        if (text[k] === '\\' && k + 1 < text.length) {
          value += text[k + 1];
          k += 2;
          continue;
        }
        value += text[k++];
      }
      out.push({ k: 'str', s: value, at: i });
      i = k + close.length;
      continue;
    }
    if (/[0-9]/.test(c)) {
      const m = /^(?:0[xob][\da-f_]+|\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?)n?/i.exec(text.slice(i));
      out.push({ k: 'num', s: m[0], at: i });
      i += m[0].length;
      continue;
    }
    if (/[\p{L}_$]/u.test(c)) {
      const m = /^[\p{L}\p{N}_$]+/u.exec(text.slice(i));
      out.push({ k: 'id', s: m[0], at: i });
      i += m[0].length;
      continue;
    }
    const last = out.at(-1);
    if (
      c === '/' &&
      style.regex &&
      (!last ||
        (last.k === 'op' && !/^[)\]}]$/.test(last.s)) ||
        (last.k === 'id' && REGEX_AFTER.test(last.s)))
    ) {
      let k = i + 1;
      let set = false;
      for (; k < text.length; k++) {
        const d = text[k];
        if (d === '\\') k++;
        else if (d === '[') set = true;
        else if (d === ']') set = false;
        else if (d === '/' && !set) break;
      }
      if (k < text.length) {
        out.push({ k: 'rx', s: text.slice(i + 1, k), at: i });
        i = k + 1;
        while (/[a-z]/i.test(text[i] || '')) i++;
        continue;
      }
    }
    const op = OPS.exec(text.slice(i, i + 4))?.[0] || c;
    out.push({ k: 'op', s: op, at: i });
    i += op.length;
  }
  return out;
}

const isOp = (t, ...list) => t?.k === 'op' && list.includes(t.s);
const OPEN = { ')': '(', ']': '[', '}': '{' };
// The index of the bracket that closes the one at index open.
function closing(tokens, open) {
  let depth = 0;
  for (let k = open; k < tokens.length; k++) {
    if (isOp(tokens[k], '(', '[', '{')) depth++;
    else if (isOp(tokens[k], ')', ']', '}') && --depth === 0) return k;
  }
  return tokens.length;
}
// The start of the expression that ends just before index end: a name, a
// path, a call or an index, as in page.locator('#pw') or env["API_KEY"].
function operandBefore(tokens, end) {
  let j = end - 1;
  let start = end;
  while (j >= 0) {
    const t = tokens[j];
    if (t.k === 'op' && OPEN[t.s]) {
      let depth = 0;
      let k = j;
      for (; k >= 0; k--) {
        if (tokens[k].k !== 'op') continue;
        if (OPEN[tokens[k].s]) depth++;
        else if (Object.values(OPEN).includes(tokens[k].s) && --depth === 0) break;
      }
      if (k < 0) break;
      start = k;
      j = k - 1;
      continue;
    }
    if (t.k === 'id' || t.k === 'str' || t.k === 'num') {
      start = j;
      j--;
      if (isOp(tokens[j], '.', '?.')) {
        start = j;
        j--;
        continue;
      }
      break;
    }
    break;
  }
  return start;
}
// The end of the expression that starts at index from.
function operandAfter(tokens, from) {
  let j = from;
  while (j < tokens.length) {
    const t = tokens[j];
    if (t.k === 'id' || t.k === 'str' || t.k === 'num' || isOp(t, '.', '?.')) j++;
    else if (isOp(t, '(', '[')) {
      let depth = 0;
      for (; j < tokens.length; j++) {
        if (isOp(tokens[j], '(', '[', '{')) depth++;
        else if (isOp(tokens[j], ')', ']', '}') && --depth === 0) break;
      }
      j++;
    } else break;
  }
  return j;
}

const LOCATE = new Set(
  'locator $ $$ $x get find contains within getByRole getByLabel getByLabelText getByPlaceholder getByPlaceholderText getByTestId getByText getByTitle getByAltText queryByRole queryByLabelText queryByPlaceholderText queryByTestId queryByText queryByTitle findByRole findByLabelText findByPlaceholderText findByTestId findByText getAllByRole getAllByLabelText getAllByText getAllByTestId queryAllByRole findAllByRole querySelector querySelectorAll getElementById getElementsByName getElementsByClassName waitForSelector get_by_role get_by_label get_by_placeholder get_by_test_id get_by_text get_by_title query_selector query_selector_all wait_for_selector find_element find_elements'.split(
    ' ',
  ),
);
const TITLED = /^(?:test|it|describe|context|suite|specify)$/;
const MODIFIERS = /^(?:skip|only|todo|fixme|fail|failing|concurrent|serial|parallel|each)$/;
const WRITE = new Set(
  'fill type pressSequentially setValue sendKeys send_keys insertText setInputValue typeText press_sequentially'.split(
    ' ',
  ),
);
const MATCH = new Set(
  'toBe toEqual toStrictEqual toHaveValue toHaveText toContainText toContain toMatch toHaveDisplayValue toMatchObject should equal eql equals to_have_value to_have_text to_contain_text to_be to_equal'.split(
    ' ',
  ),
);
const EQUALS = new Set(
  'equal strictEqual deepEqual deepStrictEqual notEqual notStrictEqual notDeepEqual notDeepStrictEqual assertEqual assertEquals assertNotEqual is not same'.split(
    ' ',
  ),
);
// The argument from which a check's own message starts.
const MESSAGE = {
  equal: 2,
  strictEqual: 2,
  deepEqual: 2,
  deepStrictEqual: 2,
  notEqual: 2,
  notStrictEqual: 2,
  assertEqual: 2,
  assertEquals: 2,
  assertNotEqual: 2,
  is: 2,
  ok: 1,
  assert: 1,
  must: 1,
  check: 1,
  ensure: 1,
  verify: 1,
  invariant: 1,
  expectTrue: 1,
  true: 1,
  false: 1,
};
const SETTERS = new Set('setItem set put setHeader header append setCookie cookie'.split(' '));
const KEYWORDS =
  /^(?:if|for|while|switch|catch|return|typeof|await|function|with|elif|not|and|or)$/;
const DESCRIBES = new Set(
  'type name id for htmlFor placeholder autocomplete autoComplete label role title alt className class testid inputMode ariaLabel'.split(
    ' ',
  ),
);

// The call whose argument list holds token i: its name, receiver, the
// argument index and every argument's tokens.
function callOf(tokens, i) {
  let depth = 0;
  let arg = 0;
  for (let j = i - 1; j >= 0; j--) {
    const t = tokens[j];
    if (t.k !== 'op') continue;
    if (OPEN[t.s]) depth++;
    else if (t.s === '(' || t.s === '[' || t.s === '{') {
      if (depth > 0) {
        depth--;
        continue;
      }
      if (t.s !== '(') {
        arg = 0; // an object or a list inside the arguments
        continue;
      }
      const callee = tokens[j - 1];
      if (callee?.k !== 'id' || KEYWORDS.test(callee.s)) {
        arg = 0;
        continue; // a grouping: look further out
      }
      const args = [];
      let from = j + 1;
      let d = 0;
      let k = j + 1;
      for (; k < tokens.length; k++) {
        const u = tokens[k];
        if (isOp(u, '(', '[', '{')) d++;
        else if (isOp(u, ')', ']', '}')) {
          if (d === 0) break;
          d--;
        } else if (isOp(u, ',') && d === 0) {
          args.push([from, k]);
          from = k + 1;
        }
      }
      if (k > from) args.push([from, k]);
      const dot = isOp(tokens[j - 2], '.', '?.');
      return {
        name: callee.s,
        receiver: dot ? [operandBefore(tokens, j - 2), j - 2] : null,
        arg,
        args,
      };
    } else if (t.s === ',' && depth === 0) arg++;
  }
  return null;
}

// Whether token i is a private value, from what surrounds it on its line.
function privateAt(tokens, i, named) {
  const t = tokens[i];
  const prev = tokens[i - 1];
  const next = tokens[i + 1];
  const num = t.k === 'num';
  // A key in an object names the value after it.
  if (isOp(next, ':') && (!prev || isOp(prev, '{', ',', '('))) return false;
  // typeof token === 'string' compares a kind of value, not a value.
  const typed = (from) => tokens[from]?.k === 'id' && tokens[from].s === 'typeof';
  const subject = (from, to) =>
    num
      ? tokens
          .slice(from, to)
          .filter((u) => u.k === 'id')
          .some((u, n, ids) => n === ids.length - 1 && endsInCredential(u.s))
      : named(from, to);
  // password: 'x' in an object, not cond ? 'a' : 'b'
  if (
    isOp(prev, ':') &&
    i >= 2 &&
    /^(?:id|str)$/.test(tokens[i - 2].k) &&
    (i === 2 || isOp(tokens[i - 3], '{', ','))
  )
    if (subject(i - 2, i - 1)) return true;
  // password = 'x', keyword arguments and attributes
  if (isOp(prev, '=', '??=', '||=')) {
    const from = operandBefore(tokens, i - 1);
    const name = i - 1 - from === 1 && tokens[from].k === 'id' ? tokens[from].s : '';
    if (/^(?:value|defaultValue)$/.test(name) && named(0, tokens.length, i)) return true;
    if (DESCRIBES.has(name)) return false;
    if (subject(from, i - 1)) return true;
  }
  // token === 'x' and 'x' === token
  if (isOp(prev, '===', '==', '!==', '!=')) {
    const from = operandBefore(tokens, i - 1);
    if (!typed(from - 1) && subject(from, i - 1)) return true;
  }
  if (isOp(next, '===', '==', '!==', '!=') && !typed(i + 2))
    if (subject(i + 2, operandAfter(tokens, i + 2))) return true;
  const call = callOf(tokens, i);
  if (!call) return false;
  const { name, receiver, arg, args } = call;
  const titled =
    TITLED.test(name) ||
    (MODIFIERS.test(name) && receiver && TITLED.test(tokens[receiver[0]]?.s || ''));
  if (LOCATE.has(name) || (titled && arg === 0)) return false;
  if (MESSAGE[name] != null && arg >= MESSAGE[name]) return false;
  // validatePass('x'), login(page, 'robin', 'x')
  if (credential(name, true) && !num) return true;
  if (credential(name, true) && endsInCredential(name)) return true;
  const only = (n) => {
    const a = args[n];
    return a && a[1] - a[0] === 1 && tokens[a[0]].k === 'str' ? tokens[a[0]].s : null;
  };
  // page.fill('#password', 'x'), page.locator('#password').fill('x'), box.fill('x')
  if (WRITE.has(name)) {
    const selector = only(0) != null && only(1) != null ? only(0) : null;
    if (selector != null) return arg >= 1 && credential(selector);
    if (receiver && named(receiver[0], receiver[1])) return true;
  }
  // expect(password).toHaveValue('x'), cy.get('#pw').should('have.value', 'x')
  if (MATCH.has(name) && receiver) {
    if (name === 'should' && arg === 0) return false;
    const [from, to] = receiver;
    const at = tokens.slice(from, to).findIndex((u) => u.k === 'id' && u.s === 'expect');
    const open = from + at + 1;
    if (at >= 0 && isOp(tokens[open], '(')) {
      if (named(open + 1, closing(tokens, open))) return true;
    } else if (named(from, to)) return true;
  }
  // assert.equal(user.password, 'x')
  if (EQUALS.has(name) && arg <= 1 && args.length >= 2) {
    const other = args[1 - arg];
    if (other && named(other[0], other[1])) return true;
  }
  // localStorage.setItem('token', 'x'), headers.set('Authorization', 'x')
  if (SETTERS.has(name) && arg >= 1) {
    const key = only(0);
    if (key != null && credential(key)) return true;
  }
  return false;
}

// A configuration line: password: x, API_KEY=x, "token" = "x".
const SETTING =
  /(?:^|[\s,{;(?&])["']?([A-Za-z_][\w.-]*)["']?\s*[:=]\s*(?![\s:=])["']?([^\s"',;#}&?]{4,})/g;
const NOT_A_VALUE =
  /^(?:\$|\{\{|<|%\(|env\(|process\.env|os\.environ)|^(?:string|number|boolean|null|true|false|required|optional|none|undefined|str|int|bool)$/i;

const settings = (text, found) => {
  for (const m of text.matchAll(SETTING))
    if (endsInCredential(m[1]) && !NOT_A_VALUE.test(m[2])) found.push(m[2]);
};
const COMMENT = /^\s*(?:\/\/|#|\/?\*|<!--)/;
function commentOnly(text) {
  const found = shapes(text);
  if (COMMENT.test(text)) settings(text, found);
  return found;
}
// One line, read with the earlier lines of its statement when a formatter
// wrapped it, as in expect(field).toHaveValue(⏎ 'x',⏎ ).
function secretsOf(lines, style, aliases) {
  const text = lines.at(-1);
  const found = shapes(text);
  if (text.length > 1200) return found;
  if (style.config || !style.code) {
    settings(text, found);
    if (style.config) return found;
  }
  // A comment can hold a setting too: // token: abc123
  if (COMMENT.test(text)) settings(text, found);
  const source = lines.join('\n');
  const start = source.length - text.length;
  const all = lex(source, style);
  for (const note of all) if (note.k === 'note' && note.at >= start) settings(note.s, found);
  const tokens = all.filter((u) => u.k !== 'note');
  const name = (u) =>
    (u.k === 'id' && (aliases.has(u.s) || credential(u.s))) ||
    ((u.k === 'str' || u.k === 'rx') && credential(u.s));
  // Whether tokens from..to name a credential. For a field's value
  // attribute, the other tokens on its line count, its own value excepted.
  const named = (from, to, except = -1) =>
    tokens.slice(from, to).some((u, n) => from + n !== except && name(u));
  tokens.forEach((t, i) => {
    if ((t.k !== 'str' && t.k !== 'num') || t.at < start) return;
    if (!t.s.trim() || (t.k === 'num' && t.s.length < 3)) return;
    // A string can hold a setting: 'API_KEY=abc123', '?token=abc123'.
    if (t.k === 'str') settings(t.s, found);
    // `Bearer ${token}` names a value it doesn't hold, and so does 'Bearer '.
    const fixed = t.s.replace(/\$\{[^}]*\}/g, '').trim();
    if (!fixed || /^(?:bearer|basic|token|digest)$/i.test(fixed)) return;
    if (privateAt(tokens, i, named)) {
      found.push(t.s);
      for (const m of t.s.matchAll(HEADER)) found.push(m[1]);
    }
  });
  return found;
}

// Names bound to a credential field: const box = page.locator('#password'),
// const field = form.password, const other = box. A literal on its own is a
// value, not a field.
function aliasesIn(rows, style) {
  const aliases = new Set();
  if (!style.code) return aliases;
  for (const row of rows) {
    const m =
      /^\s*(?:(?:export\s+)?(?:const|let|var)\s+)?([A-Za-z_$][\w$]*)\s*=(?![=>])\s*(?:await\s+)?(.+)$/.exec(
        row.text,
      );
    if (!m || m[2].length > 400) continue;
    const init = lex(m[2], style).filter((u) => u.k !== 'note');
    const field = init.some((u, n) => {
      if (u.k === 'id' && aliases.has(u.s)) return true;
      // form.password, this.passwordInput
      if (u.k === 'id' && isOp(init[n - 1], '.', '?.') && credential(u.s)) return true;
      // a lookup whose selector, label or role names a credential
      if (u.k !== 'id' || !LOCATE.has(u.s) || !isOp(init[n + 1], '(')) return false;
      return init
        .slice(n + 2, closing(init, n + 1))
        .some((a) => (a.k === 'str' || a.k === 'rx') && credential(a.s));
    });
    if (field) aliases.add(m[1]);
  }
  return aliases;
}

// A value shared elsewhere is private there too. Short words, such as a user
// name passed to a sign-in step, aren't followed through the change.
const spreadable = (v) => {
  const s = v.trim();
  return s.length >= 6 || (s.length >= 4 && /[^A-Za-z]/.test(s));
};
const mentions = (text, v) =>
  (v.length >= 8 && text.includes(v)) || ['"', "'", '`'].some((q) => text.includes(q + v + q));
function spread(rows, values) {
  if (!values.size) return;
  const list = [...values];
  for (const row of rows) {
    if (!HELD.has(row) && row.text.length <= 20000 && list.some((v) => mentions(row.text, v)))
      HELD.set(row, true);
  }
}

// The earlier lines of a statement that a formatter wrapped onto this one.
const OPENS_NEXT = /(?:[([,=:?+]|=>|&&|\|\|)\s*$/;
const CONTINUES = /^\s*(?:[)\].,+?:]|&&|\|\|)/;
function statementOf(list, n) {
  const lines = [list[n].text];
  let size = lines[0].length;
  for (let k = n - 1; k >= 0 && lines.length < 7; k--) {
    const prev = list[k].text;
    if (!prev.trim() || size + prev.length > 2400) break;
    if (!OPENS_NEXT.test(prev) && !CONTINUES.test(list[k + 1].text)) break;
    lines.unshift(prev);
    size += prev.length;
  }
  return lines;
}

/** Mark the private rows of one file. Safe to call again. */
export function guardFile(file, hunks) {
  const known = FILES.get(file);
  if (known) return known;
  const record = { values: new Set(), aliases: new Set(), rows: [] };
  FILES.set(file, record);
  if (file.lock || file.asset) return record;
  const style = styleOf(file.p || '');
  record.rows = hunks.flatMap((h) => h.rows);
  record.aliases = aliasesIn(record.rows, style);
  for (const hunk of hunks)
    for (const side of ['old', 'now']) {
      const list = hunk.rows.filter((r) => r[side] != null);
      list.forEach((row, n) => {
        // Code with no literal on its line holds no value to show, only names.
        const plain = style.code && !/['"`]|\d{3}/.test(row.text);
        const found = plain
          ? commentOnly(row.text)
          : secretsOf(statementOf(list, n), style, record.aliases);
        if (!found.length) return;
        HELD.set(row, true);
        for (const v of found) if (spreadable(v)) record.values.add(v.trim());
      });
    }
  spread(record.rows, record.values);
  return record;
}

/** Mark the private rows of a whole change, following values across files. */
export function guardChange(files, parsed) {
  const records = files.map((file, i) => guardFile(file, parsed[i]));
  const all = new Set(records.flatMap((r) => [...r.values]));
  for (const record of records) {
    for (const v of all) record.values.add(v);
    spread(record.rows, all);
  }
}

// Every string a note can put on screen, without its source rows.
function strings(value, out = [], depth = 0) {
  if (depth > 8 || value == null) return out;
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) strings(v, out, depth + 1);
  else if (typeof value === 'object')
    for (const [k, v] of Object.entries(value))
      if (k !== 'row' && k !== 'rows' && k !== 'def' && typeof v !== 'function')
        strings(v, out, depth + 1);
  return out;
}
/** Whether a generated note would repeat a private value of its change. */
export function exposes(note, file) {
  const values = [...(FILES.get(file)?.values || [])];
  return strings(note).some(
    (s) => shapes(s).length > 0 || values.some((v) => v.length >= 4 && s.includes(v)),
  );
}
