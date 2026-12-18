// Connect changed assertions to declarations in the exact same Git view.
// No module loading or lookup on disk. Only line numbers and paths already
// in the patch can leave the worker, even when the import is far above it.
const { parse } = require('acorn');
const { simple } = require('acorn-walk');

function targetOf(path, specifier) {
  // No search for extensions, aliases, index files or re-exports. A plausible
  // basename is not enough to choose between two implementations.
  if (
    !/^\.\.?\//.test(specifier) ||
    !/\.(?:m?[jt]s|[jt]sx)$/.test(specifier) ||
    /[\\%?#\p{Cc}]/u.test(specifier)
  )
    return;
  const parts = path.split('/').slice(0, -1);
  for (const part of specifier.split('/')) {
    if (part === '.') continue;
    if (part === '..') {
      if (!parts.pop()) return;
    } else if (part) parts.push(part);
    else return;
  }
  return parts.join('/');
}

// A single expression in module scope or a plain test block. Skip wrappers
// with parameters, local declarations or branches that could shadow the name
// or prevent a test from running, including outside the displayed hunk.
function assertions(body, imports, changed, record, depth = 0) {
  for (const stmt of body) {
    if (stmt.type !== 'ExpressionStatement') continue;
    let expr = stmt.expression;
    if (expr.type === 'AwaitExpression') expr = expr.argument;
    if (expr.type !== 'CallExpression') continue;
    const fn = expr.callee;
    if (depth < 6 && fn.type === 'Identifier' && /^(?:test|it|describe)$/.test(fn.name)) {
      const [title, block] = expr.arguments;
      if (
        expr.arguments.length === 2 &&
        title.type === 'Literal' &&
        (block.type === 'ArrowFunctionExpression' || block.type === 'FunctionExpression') &&
        !block.id &&
        !block.generator &&
        !block.params.length &&
        block.body.type === 'BlockStatement' &&
        block.body.body.every((s) => s.type === 'ExpressionStatement')
      )
        assertions(block.body.body, imports, changed, record, depth + 1);
      continue;
    }
    const line = stmt.loc.start.line;
    if (!changed.has(line) || stmt.loc.end.line !== line || fn.type !== 'MemberExpression')
      continue;
    const obj = fn.object;
    const call =
      obj.type === 'CallExpression' && obj.callee.name === 'expect'
        ? obj.arguments[0]
        : obj.name === 'assert'
          ? expr.arguments[0]
          : null;
    if (call?.type !== 'CallExpression' || call.callee.type !== 'Identifier') continue;
    const from = imports.get(call.callee.name);
    if (from) record(line, from);
  }
}

function moduleFacts(p, source, changed) {
  // Acorn and Git must count lines the same way. Unsupported syntax, including
  // TS-specific constructs, leaves the test open for a person to check.
  if (!source || /[\r\u2028\u2029]/.test(source)) return;
  const { body } = parse(source, { ecmaVersion: 'latest', sourceType: 'module', locations: true });
  const imports = new Map(),
    definitions = new Map(),
    writes = new Set();
  let unknown = false;
  function write(node) {
    if (node.type === 'Identifier') writes.add(node.name);
    else if (node.type !== 'MemberExpression') unknown = true;
  }
  for (const stmt of body) {
    if (stmt.type === 'ImportDeclaration') {
      const target = targetOf(p, stmt.source.value);
      if (!target) continue;
      for (const spec of stmt.specifiers) {
        if (spec.type === 'ImportSpecifier' && spec.imported.type === 'Identifier')
          imports.set(spec.local.name, {
            target,
            name: spec.imported.name,
            via: stmt.loc.start.line,
          });
      }
    }
    if (
      stmt.type === 'ExportNamedDeclaration' &&
      stmt.declaration?.type === 'FunctionDeclaration'
    ) {
      const fn = stmt.declaration;
      if (!fn.async && !fn.generator) definitions.set(fn.id.name, fn.loc.start.line);
    }
    simple(stmt, {
      AssignmentExpression: (node) => write(node.left),
      UpdateExpression: (node) => write(node.argument),
      ForOfStatement: (node) => write(node.left),
      ForInStatement: (node) => write(node.left),
      CallExpression({ callee }) {
        if (callee.type === 'Identifier' && callee.name === 'eval') unknown = true;
        if (callee.type !== 'MemberExpression') return;
        const prop = callee.property;
        const method =
          prop.type === 'Identifier'
            ? prop.name
            : prop.type === 'Literal'
              ? String(prop.value)
              : '';
        if (/^(?:mock|doMock|unstable_mockModule|spyOn|module|replaceProperty)$/.test(method))
          unknown = true;
      },
    });
  }
  if (unknown) return;
  for (const name of writes) {
    definitions.delete(name);
    imports.delete(name);
  }
  const calls = new Map();
  if (imports.size && changed.size)
    assertions(body, imports, changed, (line, from) => calls.set(line, from));
  return { definitions, calls };
}

// Only record added assertion lines. Other text, including other imports,
// stays inside this comparison and never gets attached to the returned files.
function addedChecks(patch) {
  const rows = new Set();
  let line;
  for (const s of patch.split('\n')) {
    if (s.startsWith('@@')) line = Number(/ \+(\d+)/.exec(s)?.[1]);
    else if (s[0] === '+' || s[0] === ' ') {
      if (/^\+\s*(?:await )?(?:assert\.|expect\()/.test(s)) rows.add(line);
      line++;
    }
  }
  return rows;
}

function bindTests(files, read) {
  const paths = new Map(files.map((f) => [f.p, f]));
  const facts = new Map();
  let budget = 4 << 20;
  function inspect(file) {
    if (!file?.patch || file.clipped || file.lock || file.asset) return;
    if (facts.has(file.p)) return facts.get(file.p);
    const text = read(file.p);
    if (!text || text.length > Math.min(200000, budget)) return;
    budget -= text.length;
    let result;
    try {
      result = moduleFacts(file.p, text, addedChecks(file.patch));
    } catch {
      // Syntax errors or very deeply nested input cannot establish a link.
    }
    facts.set(file.p, result);
    return result;
  }
  return files.map((file) => {
    if (
      file.bindings ||
      !['JavaScript', 'TypeScript'].includes(file.lang) ||
      !/^\+\s*(?:await )?(?:assert\.|expect\()/m.test(file.patch)
    )
      return file;
    const bindings = {};
    for (const [line, { via, target, name }] of inspect(file)?.calls || []) {
      const other = paths.get(target);
      const declaration = inspect(other)?.definitions.get(name);
      bindings[line] = other ? { via, target, declaration } : { via };
    }
    return { ...file, bindings };
  });
}

module.exports = { bindTests };
