// Find a short chain of page events and a guard in the same lexical block.
// Only read the patch. No project code is evaluated or called.
import { parse } from 'acorn';

const method = (node) => {
  if (node?.type === 'Identifier') return node.name;
  if (node?.type === 'MemberExpression' && !node.computed && node.object.type === 'Identifier')
    return node.object.name + '.' + node.property.name;
  return '';
};

function listener(node) {
  const call = node?.expression;
  if (
    call?.type !== 'CallExpression' ||
    !['addEventListener', 'window.addEventListener'].includes(method(call.callee)) ||
    call.arguments.length !== 2
  )
    return;
  const [event, fn] = call.arguments;
  if (
    event.type !== 'Literal' ||
    typeof event.value !== 'string' ||
    fn.type !== 'ArrowFunctionExpression' ||
    fn.async
  )
    return;
  return { event: event.value, fn };
}

function pageGuard(rows) {
  const text = rows.map((r) => r.text).join('\n');
  if (text.length > 4096) return;
  let body;
  try {
    body = parse(text, { ecmaVersion: 2024, locations: true }).body;
  } catch {
    return; // Other languages, partial functions and unrecognized syntax.
  }
  const perLine = (node) => rows[node.loc.start.line - 1];
  const init = body[0];
  if (init?.type !== 'VariableDeclaration' || init.kind !== 'let' || init.declarations.length !== 1)
    return;
  const [{ id, init: initial }] = init.declarations;
  if (
    id.type !== 'Identifier' ||
    id.name.length > 32 ||
    initial?.type !== 'Literal' ||
    typeof initial.value !== 'boolean'
  )
    return;
  const events = new Map();
  for (const n of body.slice(1, -1)) {
    const change = listener(n);
    if (
      !change ||
      change.fn.params.length ||
      events.has(change.event) ||
      !['beforeunload', 'pagehide', 'pageshow'].includes(change.event)
    )
      return;
    const expr = change.fn.body;
    const set =
      expr.type === 'BlockStatement' && expr.body.length === 1 ? expr.body[0].expression : expr;
    if (
      set?.type !== 'AssignmentExpression' ||
      set.operator !== '=' ||
      set.left.type !== 'Identifier' ||
      set.left.name !== id.name ||
      typeof set.right.value !== 'boolean'
    )
      return;
    events.set(change.event, { value: set.right.value, row: perLine(set) });
  }
  const hide = events.get('pagehide');
  const show = events.get('pageshow');
  if (!hide || !show || show.value === hide.value || show.value !== initial.value) return;
  const next = listener(body.at(-1));
  if (
    !next ||
    next.fn.body.type !== 'BlockStatement' ||
    events.has(next.event) ||
    !/^[\w:.-]{1,42}$/.test(next.event) ||
    next.fn.params.some((p) => p.type !== 'Identifier' || p.name === id.name)
  )
    return;
  const actions = next.fn.body.body;
  if (!actions || actions.length < 2) return;
  const guard = actions[0];
  if (
    guard.type !== 'IfStatement' ||
    guard.alternate ||
    guard.consequent.type !== 'ReturnStatement' ||
    guard.consequent.argument ||
    perLine(guard).sign !== '+'
  )
    return;
  const negated = guard.test.type === 'UnaryExpression' && guard.test.operator === '!';
  const flag = negated ? guard.test.argument : guard.test;
  if (flag.type !== 'Identifier' || flag.name !== id.name) return;
  const reload = actions.some(
    (s) =>
      s.expression?.type === 'CallExpression' && method(s.expression.callee) === 'location.reload',
  );
  const handler =
    next.event === 'vite:preloadError' ? 'A file fails to load.' : `The ${next.event} event fires.`;
  const question = reload
    ? 'Does this check let the handler continue toward a reload?'
    : 'Does the handler get past this check?';
  const scenario = (label, situation, event, value, row) => {
    const stop = negated ? !value : value;
    return {
      label,
      evidence: row.now,
      ask: `${situation} ${handler} ${question}`,
      choices: ['Yes', 'No'],
      correct: stop ? 1 : 0,
      hint: `Follow ${id.name} from ${event || 'the first assignment'} to the return.`,
      why: `${event ? event + ' sets ' + id.name + ' to' : id.name + ' starts as'} ${value}. ${
        stop
          ? reload
            ? 'The handler returns before the reload.'
            : 'The handler returns here.'
          : 'The handler continues past this check.'
      }`,
    };
  };
  const first = scenario('Leaving', 'You just left the page.', 'pagehide', hide.value, hide.row);
  const alternatives = [
    scenario('Staying', 'The page has stayed open.', '', initial.value, perLine(init)),
    scenario('Back again', 'You left the page and came back.', 'pageshow', show.value, show.row),
  ];
  return {
    row: perLine(guard),
    what: reload
      ? 'Checks whether you’re leaving before a reload.'
      : `Checks the page state inside the ${next.event} handler.`,
    check: first.ask,
    concept: 'Page events',
    lesson:
      'A page can be hidden and shown again. Follow the latest value of the flag into the return check. Later checks can still stop the handler.',
    priority: 11,
    play: {
      field: handler,
      cases: [first, ...alternatives].map((s) => [
        s.label,
        s.correct === 1 ? 'Stops at the guard' : 'Continues past the guard',
      ]),
    },
    quiz: { ...first, alternatives },
  };
}

export function eventQuestion(hunk) {
  const rows = hunk.rows.filter((r) => r.now != null);
  if (!rows.some((r) => r.text.length < 512 && r.text.includes('pagehide'))) return;
  let attempts = 0;
  for (const [i, row] of rows.entries()) {
    if (row.text.length >= 512 || !/^\s*let\s+[\w$]+\s*=\s*(true|false)\b/.test(row.text)) continue;
    const block = rows.slice(i, i + 30);
    const end = block.findIndex((r) => /^\s*}\);?\s*$/.test(r.text));
    if (end === -1 || !block.slice(0, end).some((r) => r.text.includes('pagehide'))) continue;
    const match = pageGuard(block.slice(0, end + 1));
    if (match) return match;
    if (++attempts === 4) break;
  }
}

// A native dialog returns the index of the chosen button. Only join the two
// lines when the guard reads that exact result, with no intervening statements.
export function dialogQuestion(hunk) {
  const rows = hunk.rows.filter((r) => r.now != null);
  const begin = rows.findIndex(
    (r) =>
      r.text.length < 512 &&
      /^\s*const\s*\{\s*response\s*\}\s*=\s*await\s+dialog\.showMessageBox\(/.test(r.text),
  );
  if (begin < 0) return;
  const block = rows.slice(begin, begin + 18);
  const end = block.findIndex((r) =>
    /^\s*if\s*\(\s*response\s*!==\s*[01]\s*\)\s*return(?:\s+null)?;?\s*$/.test(r.text),
  );
  if (end < 1 || block[end].sign !== '+') return;
  const text = block
    .slice(0, end + 1)
    .map((r) => r.text)
    .join('\n');
  if (text.length > 4096) return;
  let body;
  try {
    body = parse(text, {
      ecmaVersion: 2024,
      sourceType: 'module',
      allowReturnOutsideFunction: true,
      locations: true,
    }).body;
  } catch {
    return;
  }
  const [declaration, guard] = body;
  if (
    body.length !== 2 ||
    declaration.type !== 'VariableDeclaration' ||
    declaration.declarations.length !== 1 ||
    guard.type !== 'IfStatement' ||
    guard.loc.start.line !== end + 1 ||
    guard.test.type !== 'BinaryExpression' ||
    guard.test.right.type !== 'Literal' ||
    typeof guard.test.right.value !== 'number'
  )
    return;
  const init = declaration.declarations[0].init;
  if (init?.type !== 'AwaitExpression') return;
  const call = init.argument;
  if (
    call?.type !== 'CallExpression' ||
    method(call.callee) !== 'dialog.showMessageBox' ||
    ![1, 2].includes(call.arguments.length)
  )
    return;
  return dialogChoice(call.arguments.at(-1), block, end, guard.test.right.value);
}

function dialogChoice(options, block, end, correct) {
  if (
    options.type !== 'ObjectExpression' ||
    options.properties.some((p) => p.type !== 'Property' || p.computed || p.kind !== 'init')
  )
    return;
  const named = (key) => options.properties.filter((p) => (p.key.name ?? p.key.value) === key);
  const buttons = named('buttons');
  const array = buttons[0]?.value;
  if (
    buttons.length !== 1 ||
    array.type !== 'ArrayExpression' ||
    array.elements.length !== 2 ||
    array.loc.start.line !== array.loc.end.line
  )
    return;
  const choices = array.elements.map((el) => el?.type === 'Literal' && el.value);
  if (
    choices.some(
      (s) => typeof s !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{N} .…'-]{0,35}$/u.test(s),
    ) ||
    choices[0].trim() === choices[1].trim()
  )
    return;
  const message = named('message')[0]?.value;
  const title =
    named('message').length === 1 &&
    message?.type === 'Literal' &&
    typeof message.value === 'string' &&
    /^[^\n\r]{2,68}$/.test(message.value)
      ? message.value
      : '';
  const ask = 'Which button lets the function continue past this check?';
  return {
    row: block[end],
    what: title ? `Asks “${title}”` : 'Checks your choice in a confirmation dialog.',
    concept: 'Confirmation dialogs',
    check: ask,
    lesson:
      'The first button has index 0. Follow the chosen index into the return statement to see whether the next line can run.',
    priority: 12,
    play: {
      field: 'Choose a button',
      cases: choices.map((s, i) => [
        s,
        `response = ${i} · ${i === correct ? 'Continue' : 'Return early'}`,
      ]),
    },
    quiz: {
      ask,
      choices,
      correct,
      evidence: block[array.loc.start.line - 1].now,
      hint: 'The first button is 0. The second is 1. Read !== as “is different from”.',
      why: `“${choices[correct]}” is button ${correct}, so it skips the return. “${choices[1 - correct]}” ends the function here.`,
    },
  };
}
