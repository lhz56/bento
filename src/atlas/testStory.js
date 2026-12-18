// Read what a changed test does and expects, as data. Three shapes qualify:
// the same check with a different expected literal on each side of the edit,
// a short run of UI actions ending in an explicit check of the same field, and
// a single check whose own message states the expectation. Nothing here runs a
// test, a helper or a selector. A helper Bento cannot read stays as written.
// String contents are compared and shown exactly as the test writes them.
import { parse } from 'acorn';
import { held } from './reviewPrivacy.js';

/** @type {import('acorn').Options} */
const options = {
  ecmaVersion: 2024,
  sourceType: 'module',
  allowAwaitOutsideFunction: true,
  allowReturnOutsideFunction: true,
};
const control = /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u;
const compact = (s, max = 64) => s.length <= max && !control.test(s);
const squash = (s) => s.replace(/\s+/g, ' ').trim();
const indent = (s) => s.length - s.trimStart().length;

// Secrets, payment details and credentials don't belong in a headline, even
// in a private review. A field or value that looks like one is left alone,
// and so is every step of a test that touches one, a sign-in helper included.
const SENSITIVE_FIELD =
  /pass(?:word|wd|code|phrase)?\b|\bpin\b|otp|one[-_ ]?time|secret|token|api[-_ ]?key|credential|card[-_ ]?(?:number|no)|\bcvc\b|\bcvv\b|\bssn\b|\biban\b|social[-_ ]?security|private[-_ ]?key/i;
// A step that signs in passes whatever it is given, so its text stays out.
const SIGN_IN =
  /(?:^|[^a-z])(?:log|sign)[-_ ]?(?:in|on)(?:[^a-z]|$)|authenticat|(?:^|[^a-z])auth(?:[^a-z]|$)/;
const signsIn = (code) =>
  !!code && SIGN_IN.test(code.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase());
const SENSITIVE_VALUE =
  /(?:^|[^a-z])(?:sk|pk|rk)[-_](?:live|test)?[-_]?[a-z0-9]{8,}|\bghp_[a-z0-9]{10,}|\bxox[abpr]-|\bAKIA[0-9A-Z]{12,}|-----BEGIN|\bBearer\s+\S{8,}|\bpassword\b|\bsecret\b/i;
export function sensitive(text) {
  if (!text) return false;
  if (SENSITIVE_VALUE.test(text) || SENSITIVE_FIELD.test(text)) return true;
  // A long unbroken run of letters and digits reads like a key or a token.
  return /[A-Za-z0-9+/=_-]{24,}/.test(text) && /\d/.test(text) && /[A-Za-z]/.test(text);
}

export function statement(text) {
  if (text.length > 420) return null;
  try {
    const { body } = parse(text, options);
    return body.length === 1 ? body[0] : null;
  } catch {
    return null; // A fragment of a longer statement, TypeScript or another language.
  }
}

const path = (node) => {
  if (node?.type === 'Identifier') return node.name;
  if (node?.type === 'ThisExpression') return 'this';
  if (node?.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier') {
    const base = path(node.object);
    return base && base + '.' + node.property.name;
  }
  return '';
};
// The exact identity of an expression, read from its syntax tree. Spacing
// between tokens doesn't count. Spacing inside a string does: 'A  B' and
// 'A B' are different inputs. Anything else that isn't plain data is null.
export function keyOf(node) {
  if (!node) return null;
  switch (node.type) {
    case 'ParenthesizedExpression':
      return keyOf(node.expression);
    case 'Identifier':
      return node.name;
    case 'ThisExpression':
      return 'this';
    case 'Literal':
      return node.regex || node.bigint || (typeof node.value === 'object' && node.value !== null)
        ? null
        : JSON.stringify(node.value);
    case 'TemplateLiteral':
      return node.expressions.length ? null : JSON.stringify(node.quasis[0].value.cooked);
    case 'UnaryExpression': {
      const inner = keyOf(node.argument);
      return inner && node.operator + ' ' + inner;
    }
    case 'AwaitExpression': {
      const inner = keyOf(node.argument);
      return inner && 'await ' + inner;
    }
    case 'MemberExpression': {
      const base = keyOf(node.object);
      const prop = node.computed ? keyOf(node.property) : node.property.name;
      if (!base || !prop) return null;
      const dot = node.optional ? '?.' : '.';
      return node.computed ? `${base}${node.optional ? '?.' : ''}[${prop}]` : base + dot + prop;
    }
    case 'CallExpression': {
      const callee = keyOf(node.callee);
      const args = node.arguments.map(keyOf);
      if (!callee || args.some((a) => a == null)) return null;
      return `${callee}${node.optional ? '?.' : ''}(${args.join(',')})`;
    }
    case 'ArrayExpression': {
      const items = node.elements.map(keyOf);
      return items.some((a) => a == null) ? null : `[${items.join(',')}]`;
    }
    default:
      return null;
  }
}
const callName = (node) =>
  node?.type === 'CallExpression' && !node.optional ? path(node.callee) : '';
const stringOf = (node) => {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral' && !node.expressions.length)
    return node.quasis[0].value.cooked;
  return null;
};
// A literal a reader can compare at a glance: never a call, regular expression or template with values.
function literal(node) {
  if (node?.type === 'UnaryExpression' && node.operator === '-' && node.prefix) {
    const inner = literal(node.argument);
    return inner && typeof inner.value === 'number'
      ? { value: -inner.value, raw: '-' + inner.raw }
      : null;
  }
  if (node?.type === 'TemplateLiteral') {
    const value = stringOf(node);
    return value != null && compact(value) ? { value, raw: JSON.stringify(value) } : null;
  }
  if (node?.type !== 'Literal' || node.regex || node.bigint) return null;
  const { value } = node;
  if (value === null || typeof value === 'boolean') return { value, raw: String(value) };
  if (typeof value === 'number' && Number.isFinite(value) && node.raw.length <= 16)
    return { value, raw: node.raw };
  if (typeof value === 'string' && compact(value)) return { value, raw: JSON.stringify(value) };
  return null;
}
const show = (lit) => (typeof lit.value === 'string' ? `“${lit.value}”` : lit.raw);
const unwrap = (node) =>
  node?.type === 'ExpressionStatement'
    ? node.expression.type === 'AwaitExpression'
      ? node.expression.argument
      : node.expression
    : null;

// Selectors and accessible names stay strings. Nothing is queried or matched.
const LOCATORS = new Set([
  'locator',
  'getByRole',
  'getByLabel',
  'getByPlaceholder',
  'getByText',
  'getByTestId',
  'getByTitle',
  'getByAltText',
  '$',
]);
function chain(node) {
  const root = path(node);
  if (root) return { key: root, label: '' };
  if (node?.type !== 'CallExpression' || node.optional) return null;
  const callee = node.callee;
  if (
    callee.type !== 'MemberExpression' ||
    callee.computed ||
    callee.property.type !== 'Identifier'
  )
    return null;
  const method = callee.property.name;
  const base = chain(callee.object);
  if (!base) return null;
  if ((method === 'first' || method === 'last') && !node.arguments.length)
    return base.label ? { ...base, key: base.key + '>' + method } : null;
  if (method === 'nth' && node.arguments.length === 1 && Number.isInteger(node.arguments[0].value))
    return base.label ? { ...base, key: `${base.key}>nth(${node.arguments[0].value})` } : null;
  if (!LOCATORS.has(method) || !node.arguments.length || node.arguments.length > 2) return null;
  const [first, extra] = node.arguments;
  const value = stringOf(first);
  if (value == null || !compact(value, 90)) return null;
  let name = '';
  if (extra) {
    // getByRole('button', { name: 'Save' }) and exact: true. Nothing else.
    if (extra.type !== 'ObjectExpression') return null;
    for (const prop of extra.properties) {
      if (prop.type !== 'Property' || prop.computed || prop.key.type !== 'Identifier') return null;
      if (prop.key.name === 'name' && stringOf(prop.value) != null) name = stringOf(prop.value);
      else if (prop.key.name !== 'exact' || typeof prop.value.value !== 'boolean') return null;
    }
  }
  const label = method === 'getByRole' ? (name ? `${value} “${name}”` : value) : value;
  // How the test names it: a role and its name, a label, a placeholder or a selector.
  const how = method === '$' ? 'locator' : method;
  const shown = method === 'getByRole' ? name : how === 'locator' ? '' : value;
  return {
    key: `${base.key}>${method}(${JSON.stringify([value, name])})`,
    label,
    how,
    role: method === 'getByRole' ? value : '',
    text: shown,
  };
}

// Every visible const that names a locator once and is never assigned again.
// A name assigned anywhere, or declared with let or var, is never a target.
// A const declared in more than one visible scope keeps its name but no label.
// A const that holds a parameterless arrow function with one action, such as
// const focusAsk = () => page.keyboard.press('Meta+l'), is a helper Bento
// can read. Lines inside comments, strings and templates never count.
export function aliasesOf(rows, hidden = new Set()) {
  const seen = new Map();
  for (const row of rows) {
    if (hidden.has(row)) continue;
    const text = row.text.trim();
    const decl = /^(const|let|var)\s+([\w$]+)\s*=/.exec(text);
    const assign = /^([\w$]+)\s*(?:=(?!=)|\+=|-=|\*=|\/=|\|\|=|&&=|\?\?=|\+\+|--)/.exec(text);
    if (decl) {
      const prior = seen.get(decl[2]);
      if (decl[1] !== 'const' || prior?.mutable) {
        seen.set(decl[2], { mutable: true });
        continue;
      }
      if (prior) {
        seen.set(decl[2], { repeated: true });
        continue;
      }
      const node = statement(text);
      const init = node?.type === 'VariableDeclaration' ? node.declarations[0]?.init : null;
      const helper = helperBody(init);
      if (helper) {
        seen.set(decl[2], { helper, line: row.now, row, text });
        continue;
      }
      const target = init && chain(init);
      seen.set(
        decl[2],
        target?.label
          ? { ...target, line: row.now, indent: indent(row.text) }
          : { repeated: false, other: true },
      );
    } else if (assign && !/^(?:if|for|while|return|await|const|let|var)$/.test(assign[1])) {
      seen.set(assign[1], { mutable: true });
    }
  }
  return seen;
}
// The single statement inside () => …, or null for anything with parameters.
function helperBody(init) {
  if (init?.type !== 'ArrowFunctionExpression' || init.params.length) return null;
  if (init.body.type !== 'BlockStatement')
    return { type: 'ExpressionStatement', expression: init.body };
  return init.body.body.length === 1 && init.body.body[0].type === 'ExpressionStatement'
    ? init.body.body[0]
    : null;
}

function target(node, aliases) {
  if (node?.type === 'Identifier') {
    const alias = aliases.get(node.name);
    if (alias?.mutable || alias?.other || alias?.helper) return null;
    return alias?.label
      ? {
          key: alias.key,
          label: alias.label,
          how: alias.how,
          role: alias.role,
          text: alias.text,
          name: node.name,
          line: alias.line,
        }
      : { key: 'var:' + node.name, label: node.name, how: 'name', name: node.name };
  }
  const found = chain(node);
  return found?.label ? found : null;
}

const CLICKS = new Set(['click', 'dblclick', 'tap', 'check', 'uncheck', 'hover', 'focus', 'blur']);
// Steps a person takes. Other known steps are observations or waits.
export const ACTS = new Set(['key', 'click', 'fill', 'write', 'nav']);
// cond ? 'Meta+l' : 'Control+l' names one key on one system and another elsewhere.
function either(node) {
  if (node?.type !== 'ConditionalExpression') return null;
  const a = stringOf(node.consequent);
  const b = stringOf(node.alternate);
  return a && b && a !== b ? [a, b] : null;
}
const WRITES = new Set(['clear', 'selectOption', 'setInputFiles', 'type', 'pressSequentially']);
// page.click('#save') takes a selector first. field.click() does not. A
// string first argument to fill, press or type then needs a second one.
function pageLevel(method, args) {
  const first = stringOf(args[0]);
  if (first == null || !compact(first, 90)) return false;
  if (method === 'fill' || method === 'press' || method === 'type')
    return stringOf(args[1]) != null;
  return CLICKS.has(method) || method === 'selectOption';
}
// Classify one complete statement. An unknown call is a step Bento shows as
// written. A call to a helper defined in the patch counts as the one action
// its body takes, never as anything more, and only one level deep.
export function actionOf(node, aliases, nested = false) {
  if (node?.type === 'VariableDeclaration')
    return { kind: 'code', names: node.declarations.map((d) => path(d.id)) };
  const call = unwrap(node);
  if (call?.type === 'AssignmentExpression' || call?.type === 'UpdateExpression')
    return { kind: 'assign', name: path(call.left || call.argument) };
  if (call?.type !== 'CallExpression' || call.optional) return node ? { kind: 'code' } : null;
  const callee = call.callee;
  const args = call.arguments;
  if (!nested && callee.type === 'Identifier' && !args.length) {
    const helper = aliases.get(callee.name);
    if (helper?.helper) {
      const inner = actionOf(helper.helper, aliases, true);
      return inner && ACTS.has(inner.kind)
        ? { ...inner, via: callee.name, def: helper.row }
        : { kind: 'code', via: callee.name };
    }
  }
  if (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.property.type === 'Identifier'
  ) {
    const method = callee.property.name;
    const owner = path(callee.object);
    if (owner.endsWith('.keyboard') || owner === 'keyboard') {
      if (method === 'press' && args.length === 1 && stringOf(args[0]))
        return { kind: 'key', key: stringOf(args[0]) };
      const keys = method === 'press' && args.length === 1 && either(args[0]);
      if (keys) return { kind: 'key', key: keys[0], alt: keys[1] };
      if (['type', 'insertText', 'down', 'up'].includes(method)) return { kind: 'typing' };
      return { kind: 'code' };
    }
    // Leaving the page and coming back is an action a person takes.
    if (owner && !args.length && /^(?:reload|goBack|goForward)$/.test(method))
      return { kind: 'nav', verb: method };
    const url = stringOf(args[0]);
    if (owner && method === 'goto' && url && compact(url, 90))
      return { kind: 'nav', verb: 'goto', url };
    if (owner && method === 'waitForTimeout' && args.length === 1 && Number.isFinite(args[0].value))
      return { kind: 'pause', ms: args[0].value };
    if (owner && method === 'waitForSelector' && url && compact(url, 90) && args.length <= 2)
      return seeing(css(owner, url), args[1]);
    // page.fill('#draft', 'Hi') is page.locator('#draft').fill('Hi').
    if (owner && pageLevel(method, args)) {
      const where = css(owner, stringOf(args[0]));
      if (method === 'fill') return { kind: 'fill', target: where, value: stringOf(args[1]) };
      if (method === 'press') return { kind: 'key', key: stringOf(args[1]), target: where };
      if (method === 'type' || method === 'selectOption')
        return { kind: 'write', verb: method, target: where, value: stringOf(args[1]) };
      return { kind: 'click', verb: method, target: where };
    }
    const at = target(callee.object, aliases);
    if (at) {
      if (method === 'fill' && args.length >= 1 && stringOf(args[0]) != null)
        return { kind: 'fill', target: at, value: stringOf(args[0]) };
      if (method === 'fill' || WRITES.has(method))
        return { kind: 'write', verb: method, target: at, value: stringOf(args[0]) };
      if (method === 'press' && args.length >= 1 && stringOf(args[0]))
        return { kind: 'key', key: stringOf(args[0]), target: at };
      if (CLICKS.has(method) && !args.some((a) => stringOf(a) != null))
        return { kind: 'click', verb: method, target: at };
      if (method === 'waitFor' && args.length <= 1) return seeing(at, args[0]);
      return { kind: 'code', target: at };
    }
  }
  return observed(call, aliases) || { kind: 'code' };
}
const css = (owner, selector) => ({
  key: `${owner}>locator(${JSON.stringify([selector, ''])})`,
  label: selector,
  how: 'locator',
  role: '',
  text: '',
});
// waitFor() and waitForSelector() wait for an element, or with { state:
// 'hidden' } for it to go. Any other option is shown as written.
function seeing(at, options) {
  if (!options) return { kind: 'see', what: 'present', target: at };
  if (options.type !== 'ObjectExpression') return { kind: 'code' };
  let what = 'present';
  for (const prop of options.properties) {
    if (prop.type !== 'Property' || prop.computed || prop.key.type !== 'Identifier')
      return { kind: 'code' };
    if (prop.key.name === 'timeout' && literal(prop.value)) continue;
    const state = prop.key.name === 'state' && stringOf(prop.value);
    if (state === 'hidden' || state === 'detached') what = 'hidden';
    else if (state !== 'visible' && state !== 'attached') return { kind: 'code' };
  }
  return { kind: 'see', what, target: at };
}
// Playwright's own checks that look and change nothing: focus and visibility.
function observed(call, aliases) {
  const member = call.callee;
  if (member?.type !== 'MemberExpression' || member.computed || call.arguments.length) return null;
  let subject = member.object;
  let negated = false;
  if (
    subject?.type === 'MemberExpression' &&
    !subject.computed &&
    subject.property.name === 'not'
  ) {
    negated = true;
    subject = subject.object;
  }
  if (callName(subject) !== 'expect' || subject.arguments.length !== 1) return null;
  const at = target(subject.arguments[0], aliases);
  const name = member.property.name;
  if (!at) return null;
  if (name === 'toBeFocused' && !negated) return { kind: 'see', what: 'focused', target: at };
  if (name === 'toBeVisible')
    return { kind: 'see', what: negated ? 'hidden' : 'visible', target: at };
  if (name === 'toBeHidden' && !negated) return { kind: 'see', what: 'hidden', target: at };
  return null;
}

// An observable value of one target: await field.inputValue() and the like.
const READS = new Set(['inputValue', 'textContent', 'innerText']);
function read(node, aliases) {
  const call = node?.type === 'AwaitExpression' ? node.argument : null;
  const callee =
    call?.type === 'CallExpression' && !call.optional && !call.arguments.length && call.callee;
  if (callee?.type !== 'MemberExpression' || callee.computed || !READS.has(callee.property.name))
    return null;
  const at = target(callee.object, aliases);
  return at && { target: at, property: callee.property.name };
}

const HELPERS =
  /^(?:assert|assert\.ok|ok|must|check|ensure|verify|invariant|expectTrue|t\.(?:ok|true|assert)|console\.assert)$/;
const EQUAL = /^assert\.(?:equal|strictEqual|deepEqual|deepStrictEqual)$/;
const MATCH = /^(?:toBe|toEqual|toStrictEqual)$/;

// Literal checks in one statement: [actual node, expected literal, message, form].
export function checkOf(node) {
  const call = unwrap(node);
  if (call?.type !== 'CallExpression' || call.optional) return null;
  const name = callName(call);
  const args = call.arguments;
  if (EQUAL.test(name) && (args.length === 2 || args.length === 3)) {
    const expected = literal(args[1]);
    const message = args[2] ? stringOf(args[2]) : null;
    if (expected && (!args[2] || message != null))
      return { actual: args[0], expected, message, op: '===', form: 'equal' };
    return null;
  }
  if (HELPERS.test(name) && (args.length === 1 || args.length === 2)) {
    const message = args[1] ? stringOf(args[1]) : null;
    if (args[1] && message == null) return null;
    let cond = args[0];
    while (cond?.type === 'ParenthesizedExpression') cond = cond.expression;
    if (cond?.type !== 'BinaryExpression' || !/^(?:[!=]==?|[<>]=?)$/.test(cond.operator))
      return null;
    const right = literal(cond.right);
    const left = literal(cond.left);
    if (!!right === !!left) return null;
    return {
      actual: right ? cond.left : cond.right,
      expected: right || left,
      message,
      op: right ? cond.operator : flip[cond.operator],
      form: 'helper',
      helper: name,
    };
  }
  // expect(actual).toBe(literal), possibly awaited inside expect.
  const member = call.callee;
  if (
    member?.type === 'MemberExpression' &&
    !member.computed &&
    MATCH.test(member.property.name) &&
    callName(member.object) === 'expect' &&
    member.object.arguments.length === 1 &&
    args.length === 1
  ) {
    const expected = literal(args[0]);
    return (
      expected && {
        actual: member.object.arguments[0],
        expected,
        message: null,
        op: '===',
        form: 'expect',
      }
    );
  }
  return null;
}
const flip = {
  '===': '===',
  '==': '==',
  '!==': '!==',
  '!=': '!=',
  '<': '>',
  '>': '<',
  '<=': '>=',
  '>=': '<=',
};

// Playwright's web-first checks name the target directly.
function webCheck(node, aliases) {
  const call = unwrap(node);
  const member = call?.type === 'CallExpression' && call.callee;
  if (
    member?.type !== 'MemberExpression' ||
    member.computed ||
    !/^(?:toHaveValue|toHaveText)$/.test(member.property.name) ||
    callName(member.object) !== 'expect' ||
    member.object.arguments.length !== 1 ||
    call.arguments.length !== 1
  )
    return null;
  const expected = literal(call.arguments[0]);
  const at = target(member.object.arguments[0], aliases);
  return expected && typeof expected.value === 'string' && at ? { target: at, expected } : null;
}

// A short, readable subject: a name, a property path or a call with literal
// arguments, shown exactly as written on its line.
function subjectOf(node, text) {
  let inner = node;
  while (inner?.type === 'ParenthesizedExpression') inner = inner.expression;
  if (path(inner)) return path(inner);
  if (inner?.type === 'AwaitExpression') inner = inner.argument;
  if (inner?.type === 'CallExpression' && !inner.optional) {
    const fn = path(inner.callee);
    const plain = inner.arguments.every((a) => literal(a) || path(a));
    const source = text.slice(node.start, node.end);
    if (fn && plain && inner.arguments.length <= 4 && compact(source) && !/\n/.test(source))
      return source;
  }
  return '';
}

// A check that may never run, or is expected to fail, states no behavior.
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
export function enclosing(rows, row) {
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

// The expected value moved while the check itself stayed the same. Both lines
// are real, so both answers in the question come from this patch. The two
// lines must replace each other in one run of edits, inside the same visible
// block, and neither may sit in a skipped or conditional block. The call is
// compared exactly, string contents included.
export function pairedCheck(hunk, hidden, python = false) {
  const sides = { old: [], now: [] };
  const lines = {
    old: hunk.rows.filter((r) => r.old != null),
    now: hunk.rows.filter((r) => r.now != null),
  };
  let run = 0;
  let changing = false;
  for (const row of hunk.rows) {
    if (row.sign === ' ') {
      changing = false;
      continue;
    }
    if (!changing) run++;
    changing = true;
    if (hidden.has(row) || held(row) || row.text.length >= 420) continue;
    const side = row.sign === '-' ? 'old' : 'now';
    const found = python ? pyCheck(row.text.trim()) : jsCheck(row.text.trim());
    if (found) sides[side].push({ row, run, ...found });
  }
  const pairs = [];
  for (const after of sides.now) {
    const before = sides.old.filter((c) => c.key === after.key);
    const twins = sides.now.filter((c) => c.key === after.key);
    if (before.length !== 1 || twins.length !== 1) continue;
    const [prior] = before;
    if (prior.run !== after.run || prior.op !== after.op) continue;
    if (Object.is(prior.expected.value, after.expected.value)) continue;
    if (String(prior.expected.value) === String(after.expected.value)) continue;
    // Values that differ only in spacing can't be told apart at a glance.
    const spaced = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : v);
    if (spaced(prior.expected.value) === spaced(after.expected.value)) continue;
    if (sensitive(after.actual) || sensitive(String(after.expected.value))) continue;
    if (sensitive(String(prior.expected.value)) || sensitive(after.message)) continue;
    if (indent(prior.row.text) !== indent(after.row.text)) continue;
    const around = (side, row) => {
      const list = lines[side];
      const at = list.indexOf(row);
      for (let j = at - 1; j >= 0; j--) {
        const t = list[j].text;
        if (t.trim() && indent(t) < indent(row.text)) return t.trim();
      }
      return '';
    };
    if (around('old', prior.row) !== around('now', after.row)) continue;
    if (enclosing(lines.old, prior.row) || enclosing(lines.now, after.row)) continue;
    pairs.push({ before: prior, after });
  }
  return pairs.length === 1 ? pairs[0] : null;
}
function jsCheck(text) {
  if (!/^(?:await\s+)?[\w$.]+\(/.test(text)) return null;
  const node = statement(text);
  const check = node && checkOf(node);
  if (!check || !['===', '=='].includes(check.op)) return null;
  const actual = subjectOf(check.actual, text);
  const key = actual && keyOf(check.actual);
  if (!key) return null;
  return {
    key,
    actual,
    expected: check.expected,
    op: '===',
    message: check.message,
  };
}
const PY_LIT = String.raw`(True|False|None|-?\d{1,12}(?:\.\d{1,6})?|'[^'\\\n]{0,64}'|"[^"\\\n]{0,64}")`;
const PY_ASSERT = new RegExp(
  String.raw`^assert\s+([\w.]+(?:\([^()]{0,60}\))?)\s*==\s*${PY_LIT}\s*(?:,\s*(?:'[^'\\\n]*'|"[^"\\\n]*"))?$`,
);
const PY_EQUAL = new RegExp(
  String.raw`^self\.assertEqual\(\s*([\w.]+(?:\([^()]{0,60}\))?)\s*,\s*${PY_LIT}\s*\)$`,
);
// The exact identity of a Python call: spacing between tokens doesn't count,
// spacing and every other character inside a string does.
function pyKey(source) {
  let out = '';
  for (let i = 0; i < source.length;) {
    const c = source[i];
    if (c === '"' || c === "'") {
      const end = source.indexOf(c, i + 1);
      if (end < 0) return null;
      const body = source.slice(i + 1, end);
      if (body.includes('\\')) return null;
      out += JSON.stringify(body);
      i = end + 1;
    } else {
      if (!/\s/.test(c)) out += c;
      i++;
    }
  }
  return out;
}
function pyCheck(text) {
  const match = PY_ASSERT.exec(text) || PY_EQUAL.exec(text);
  if (!match || !compact(match[1])) return null;
  const key = pyKey(match[1]);
  if (!key) return null;
  const raw = match[2];
  const constants = { True: true, False: false, None: null };
  const value = /^['"]/.test(raw)
    ? raw.slice(1, -1)
    : Object.hasOwn(constants, raw)
      ? constants[raw]
      : Number(raw);
  return {
    key,
    actual: match[1],
    expected: { value, raw: /^['"]/.test(raw) ? JSON.stringify(value) : raw },
    op: '===',
    message: null,
  };
}

// Statements on the current side. A statement may continue on deeper lines
// and close on its own depth, as formatters write a call with an object.
// Anything else that doesn't parse ends a story instead of being guessed.
export function statementsOf(rows, hidden) {
  const list = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const text = row.text.trim();
    if (comment(text)) {
      list.push({ row, rows: [row], text, node: null, skip: true });
      continue;
    }
    const entry = { row, rows: [row], text, node: null, skip: false };
    list.push(entry);
    if (hidden.has(row)) continue;
    if (/[;)]$/.test(text) || /^(?:const|let|var)\s/.test(text)) entry.node = statement(text);
    if (entry.node) continue;
    // Join deeper continuation lines and one closing line at the same depth,
    // for a call or literal that spans lines. A block body stays open: its
    // lines are statements of their own.
    if (!/(?:[([,]|[([,=:]\s*\{)$/.test(text)) continue;
    const depth = indent(row.text);
    const group = [row];
    for (let j = i + 1; j < rows.length && group.length < 14; j++) {
      const next = rows[j];
      if (hidden.has(next) || !next.text.trim()) break;
      const d = indent(next.text);
      if (d > depth) group.push(next);
      else {
        if (d === depth && /^[)\]}]/.test(next.text.trim())) group.push(next);
        break;
      }
    }
    if (group.length < 2) continue;
    const joined = group.map((r) => r.text).join('\n');
    if (joined.length > 1400) continue;
    const node = statement(joined.trim());
    if (!node) continue;
    entry.node = node;
    entry.rows = group;
    entry.text = joined.trim();
    i += group.length - 1;
  }
  return list;
}

// Where a step belongs in the picture: an action a person takes, something
// the test looks at, or a line shown as written under the steps.
const roleOf = (step) => (ACTS.has(step.kind) ? 'act' : step.kind === 'see' ? 'see' : 'aside');
// The field itself, as the test names it, or the same selector with :focus.
const sameField = (at, field) =>
  !!at &&
  (at.key === field.key ||
    (at.how === 'locator' && field.label && at.label === field.label + ':focus'));
// Every word a step would put on screen: its code, target, value, address
// and the helper it calls. One that looks like a secret, or a line that
// holds a private value, ends the story.
const risky = (frame) =>
  held(frame.row) ||
  held(frame.def) ||
  [
    frame.code,
    frame.target?.label,
    frame.target?.name,
    frame.target?.text,
    frame.value,
    frame.url,
    frame.via,
    frame.def?.text,
  ].some((s) => typeof s === 'string' && sensitive(s)) ||
  signsIn(frame.code) ||
  signsIn(frame.def?.text);

// A field gets text, then other steps happen, then the test reads the same
// field and expects exactly that text. The story starts at the last write to
// that field, which must be a fill with the same text, or an earlier check of
// the same text. Anything that could rewrite the field ends the story.
export function storyboard(rows, hidden, aliases, changed) {
  const entries = statementsOf(rows, hidden);
  let best = null;
  for (const [i, entry] of entries.entries()) {
    if (!entry.node || !changed(entry.row)) continue;
    const final = finalCheck(entry, aliases);
    if (!final) continue;
    const frames = [];
    let start = null;
    const depth = indent(entry.row.text);
    for (let j = i - 1, n = 0; j >= 0 && n < 14; j--) {
      const e = entries[j];
      if (e.skip) continue;
      n++;
      if (!e.node || indent(e.row.text) !== depth || e.rows.some(held)) break;
      const seen = finalCheck(e, aliases);
      if (seen?.target.key === final.target.key) {
        if (seen.expected.value === final.expected.value) start = { e, kind: 'seen' };
        break;
      }
      const step = actionOf(e.node, aliases);
      if (!step || step.kind === 'typing') break;
      if (step.kind === 'assign' && (step.name === final.target.name || !step.name)) break;
      if (step.kind === 'code' && step.names?.includes(final.target.name)) break;
      if (
        step.target?.key === final.target.key &&
        (step.kind === 'fill' || step.kind === 'write')
      ) {
        if (step.kind === 'fill' && step.value === final.expected.value)
          start = { e, kind: 'fill' };
        break;
      }
      const code = e.rows.length > 1 ? e.row.text.trim() : e.text;
      frames.unshift({
        ...step,
        role: roleOf(step),
        self: sameField(step.target, final.target),
        row: e.row,
        code,
      });
    }
    if (!start || !changed(start.e.row) || !frames.length || frames.length > 8) continue;
    if ([...start.e.rows, ...entry.rows].some(held)) continue;
    const value = final.expected.value;
    if (!value.trim() || !compact(value, 80) || sensitive(value)) continue;
    if (sensitive(final.target.label) || sensitive(final.target.name || '')) continue;
    if (enclosing(rows, start.e.row) || enclosing(rows, entry.row)) continue;
    const field = {
      key: final.target.key,
      label: final.target.label,
      name: final.target.name || '',
      line: final.target.line,
      how: final.target.how || '',
      role: final.target.role || '',
      text: final.target.text || '',
    };
    const all = [
      {
        kind: start.kind,
        role: 'start',
        self: true,
        row: start.e.row,
        code: start.e.text,
        value,
        target: field,
      },
      ...frames,
      {
        kind: 'check',
        role: 'check',
        self: true,
        row: entry.row,
        code: entry.text,
        value,
        target: field,
      },
    ];
    if (all.some(risky)) continue;
    // Returning to the field is only “back” after a step that could take a
    // person away from it.
    let moved = false;
    for (const frame of all) {
      if (frame.self && (frame.verb === 'focus' || frame.what === 'focused')) frame.back = moved;
      if (frame.role === 'act') moved = true;
    }
    const story = { start: start.kind, target: field, value, frames: all };
    const rank = (s) => (s.start === 'fill' ? 0 : 100) + s.frames.length;
    if (!best || rank(story) < rank(best)) best = story;
  }
  return best;
}
function finalCheck(entry, aliases) {
  const web = webCheck(entry.node, aliases);
  if (web) return web;
  const check = checkOf(entry.node);
  if (!check || !['===', '=='].includes(check.op) || typeof check.expected.value !== 'string')
    return null;
  let actual = check.actual;
  while (actual?.type === 'ParenthesizedExpression') actual = actual.expression;
  const seen = read(actual, aliases);
  return seen && { target: seen.target, expected: check.expected };
}

// A single new check with a message written as an expectation, for example
// must(count === 1, 'opening a file should share one download'). A message
// that describes a failure ("no loading state") is not an expectation.
const EXPECTS = /\b(?:should|must|needs? to|has to|have to|(?:is|are) expected to)\b/i;
export function messageCheck(rows, hidden, changed) {
  let best = null;
  for (const row of rows) {
    if (!changed(row) || hidden.has(row)) continue;
    const text = row.text.trim();
    if (!/^(?:await\s+)?[\w$.]+\(/.test(text)) continue;
    const node = statement(text);
    const check = node && checkOf(node);
    if (!check?.message || check.form !== 'helper') continue;
    const message = squash(check.message);
    if (message.length < 8 || message.length > 140 || !EXPECTS.test(message) || sensitive(message))
      continue;
    const subject = subjectOf(check.actual, text);
    if (!subject || subject.length > 40 || sensitive(subject)) continue;
    // The expected literal is shown beside the message, so it has to be safe too.
    if (sensitive(String(check.expected.value)) || sensitive(check.expected.raw)) continue;
    if (signsIn(subject) || signsIn(message) || enclosing(rows, row)) continue;
    const claim = {
      row,
      subject,
      op: check.op,
      expected: check.expected,
      message,
      helper: check.helper,
    };
    if (!best) best = claim;
  }
  return best;
}

// Supported comparisons, evaluated on the literal only. Never on project values.
export const compare = {
  '===': (a, b) => a === b,
  '==': (a, b) => a === b,
  '!==': (a, b) => a !== b,
  '!=': (a, b) => a !== b,
  '<': (a, b) => a < b,
  '>': (a, b) => a > b,
  '<=': (a, b) => a <= b,
  '>=': (a, b) => a >= b,
};
// A nearby value that tests the boundary of the comparison, with its real result.
export function probe({ op, expected }) {
  const v = expected.value;
  if (typeof v === 'boolean') return { value: !v, raw: String(!v) };
  if (typeof v === 'number' && Number.isSafeInteger(v)) {
    const at = op === '>=' || op === '<=' || op === '>' || op === '<' ? v : v + 1;
    return { value: at, raw: String(at) };
  }
  if (typeof v === 'string' && (op === '===' || op === '==')) {
    const other = v ? '' : 'ok';
    return { value: other, raw: JSON.stringify(other) };
  }
  return null;
}
export { show as showLiteral };
