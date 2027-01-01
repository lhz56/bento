// Read the same syntax trees as the editor. Only named functions, event bindings, calls and
// literal routes become links. A word inside a comment or string can never call a function.
// Every point keeps its exact place: the line it starts on and the line it ends on.
import {
  javascriptLanguage,
  jsxLanguage,
  typescriptLanguage,
  tsxLanguage,
} from '@codemirror/lang-javascript';
import { pythonLanguage } from '@codemirror/lang-python';

const JS = /\.[cm]?[jt]sx?$/i;
const PY = /\.pyw?$/i;
export const HTML = /\.html?$/i;
const NAME = /^[\w$]+$/;
const http = /^(?:app|router|server|api|fastify|bp|blueprint)\.(get|post|put|delete|patch|route)$/i;
const send = /^(?:fetch|(?:axios|requests|http|client|api)\.(get|post|put|delete|patch))$/i;
const store =
  /^(?:(?:window\.)?(?:localStorage|sessionStorage)\.(?:setItem|removeItem|clear)|(?:\w+\.)*(?:insert|insertOne|insertMany|upsert|updateOne|updateMany|save|commit|addDoc|setDoc|putItem)|(?:\w+\.)*(?:db|database|prisma|supabase|session|collection|users?|model|store|repository|repo)(?:\.\w+)*\.(?:create|add|write|put|set|delete|update|execute|query|exec))$/i;
const get =
  /^(?:(?:window\.)?(?:localStorage|sessionStorage)\.getItem|(?:\w+\.)*(?:findOne|findMany|findUnique|findById|select|getDoc|getDocs))$/i;
// A message sent over a socket or an event bus, and the code that listens for it.
const emit = /^(?:\w+\.)*emit$/;
const listen =
  /^(?:socket|client|io|ws|channel|bus|emitter|events?|conn(?:ection)?)\.(?:on|once)$/i;
const VERBS = /^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/;
const unquote = (s) => (/^(['"])[^'"\n]+\1$/.test(s) ? s.slice(1, -1) : '');
const part = (s) => s.split('.').pop();
const HANDLES = /^([\w$]+|.+\))\.on(click|submit|change|input|keydown|keyup)$/;
// The element an id names: getElementById('x'), querySelector('#x') or $('#x').
const byId =
  /^(?:document\.)?(?:getElementById\(\s*(['"])([\w-]+)\1\s*\)|querySelector\(\s*(['"])#([\w-]+)\3\s*\)|\$\(\s*(['"])#([\w-]+)\5\s*\))$/;
const idOf = (s) => {
  const m = byId.exec(s.replace(/\s+/g, ''));
  return m ? m[2] || m[4] || m[6] : '';
};

// Read only a control’s own label and text. Nearby siblings, other handlers, and
// properties on an unrelated component must not become a button's caption.
// Returns the words and where the first of them is written.
function controlWords(tag, src) {
  const parts = [];
  const ats = [];
  const add = (text, from) => {
    if (!text.trim()) return;
    parts.push(text);
    ats.push(from);
  };
  for (const prop of tag.getChildren('JSXAttribute')) {
    if (/^(?:aria-label|title|label|placeholder|children|alt|value)$/.test(src(prop.firstChild))) {
      const value = prop.lastChild;
      add(unquote(src(value)), value.from + 1);
    }
  }
  function caption(el, depth) {
    if (depth > 4 || !el || parts.length > 10) return;
    for (let child = el.firstChild; child; child = child.nextSibling) {
      if (child.from > el.from + 2400 || parts.length > 10) break;
      if (child.name === 'JSXText') {
        const text = src(child);
        const lead = text.length - text.trimStart().length;
        add(text, child.from + lead);
      }
      if (child.name === 'JSXEscape') {
        // {busy ? "Saving…" : "Save"}: visible words, never class names like "mr-2 h-4"
        const text = src(child);
        for (const m of text.matchAll(/['"]([^'"\n]{1,100})['"]/g)) {
          const tokens = m[1].trim().split(/\s+/);
          if (/\p{L}/u.test(m[1]) && !tokens.every((t) => /[-:/[]/.test(t)))
            add(m[1], child.from + m.index);
        }
      }
      if (
        child.name === 'JSXElement' &&
        !child.firstChild
          ?.getChildren('JSXAttribute')
          .some((a) => /^on[A-Z]/.test(src(a.firstChild)))
      )
        caption(child, depth + 1);
    }
  }
  // A form's own words are its label. Its buttons and fields are separate controls.
  const own = src(tag.getChild('JSXIdentifier') || tag.getChild('JSXBuiltin'));
  if (tag.name === 'JSXOpenTag' && !/^(?:form|Form)$/.test(own)) caption(tag.parent, 0);
  // each caption with where it is written: {busy ? "Saving" : "Save"} has two
  const captions = [];
  parts.forEach((text, i) => {
    const clean = text.trim().replace(/\s+/g, ' ');
    if (clean && !captions.some((c) => c.text === clean))
      captions.push({ text: clean, at: ats[i] });
  });
  return {
    words: captions
      .map((c) => c.text)
      .join(' ')
      .slice(0, 600),
    captions: captions.slice(0, 6),
    at: captions[0]?.at ?? -1,
  };
}

function parserFor(p) {
  if (PY.test(p)) return pythonLanguage.parser;
  if (!JS.test(p)) return null;
  if (/\.tsx$/i.test(p)) return tsxLanguage.parser;
  if (/\.[cm]?ts$/i.test(p)) return typescriptLanguage.parser;
  return /\.cjs$/i.test(p) ? javascriptLanguage.parser : jsxLanguage.parser;
}

/** A repo of several packages imports its own by name: @acme/lib/money is packages/lib/money.ts. Only when exactly one
 *  file here fits that name, so an outside library is never taken for this project's code. */
export function ownPackageFile(spec, paths) {
  const inside = /^@[\w.-]+\/([\w.-]+\/.+)$/.exec(spec)?.[1];
  if (!inside) return '';
  const stem = inside.replace(/\.[cm]?js$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const fits = new RegExp(
    `(?:^|/)(?:packages|libs|apps|modules)/${stem}(?:/index)?\\.[cm]?[jt]sx?$`,
  );
  const found = [...(paths.keys?.() || paths)].filter((p) => fits.test(p));
  return found.length === 1 ? found[0] : '';
}

// The search service also finds files beyond the sample in the map. Keep relative imports so
// a handler can still be followed there. Don't guess which package owns a bare name. A
// project alias (@/ or ~/) counts only when it names exactly one file in the project.
export function relativeFile(from, spec, paths) {
  let dir;
  if (spec.startsWith('.')) dir = from.split('/').slice(0, -1);
  else if (/^[@~]\//.test(spec)) {
    const found = ['', 'src/']
      .map((top) => relativeFile(top + 'x', './' + spec.slice(2), paths))
      .filter(Boolean);
    return found.length === 1 ? found[0] : '';
  } else return ownPackageFile(spec, paths);
  for (const segment of spec.split('/')) {
    if (segment === '..') {
      if (!dir.length) return '';
      dir.pop();
    } else if (segment && segment !== '.') dir.push(segment);
  }
  const stem = dir.join('/');
  if (paths.has(stem)) return stem;
  // TypeScript source commonly names the future JavaScript output in its imports.
  if (/\.[cm]?js$/.test(stem)) {
    const ts = stem.replace(/js$/, 'ts');
    if (paths.has(ts)) return ts;
    if (paths.has(ts + 'x')) return ts + 'x';
  }
  for (const suffix of [
    '.js',
    '.jsx',
    '.ts',
    '.tsx',
    '.mjs',
    '.cjs',
    '.py',
    '/index.js',
    '/index.jsx',
    '/index.ts',
    '/index.tsx',
    '/__init__.py',
  ]) {
    if (paths.has(stem + suffix)) return stem + suffix;
  }
  return '';
}

// A file the framework itself turns into an address: Next.js app/**/route.ts exports
// GET, POST… and pages/api/** exports one handler. A [segment] is filled in at run
// time, so such a route never matches a literal address.
export function fileRoute(p) {
  const app = /(?:^|\/)app\/((?:[^/]+\/)*)route\.[cm]?[jt]sx?$/.exec(p);
  const pages = /(?:^|\/)pages\/(api(?:\/[^/]+)*?)(?:\/index)?\.[cm]?[jt]sx?$/.exec(p);
  const parts = app
    ? app[1].split('/').filter((s) => s && !/^\(.*\)$/.test(s) && !s.startsWith('@'))
    : pages
      ? pages[1].split('/')
      : null;
  if (!parts) return null;
  return { url: '/' + parts.join('/'), dynamic: parts.some((s) => /^\[/.test(s)), app: !!app };
}

const lineStarts = (text) => {
  const offsets = [0];
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) offsets.push(i + 1);
  return offsets;
};
const lineAt = (offsets, at) => {
  let lo = 0,
    hi = offsets.length;
  while (hi > lo + 1) {
    const mid = (lo + hi) >>> 1;
    if (offsets[mid] <= at) lo = mid;
    else hi = mid;
  }
  return lo + 1;
};

const blank = () => ({
  main: false,
  refs: [],
  children: [],
  props: null,
  tag: '',
  owner: null,
  method: '',
});

/** Buttons, links and forms in a plain HTML page, with their id and caption. */
export function indexHtml(p, text) {
  const lines = text.split('\n');
  const offsets = lineStarts(text);
  const points = [];
  // Comments and scripts are not part of the page anyone sees.
  const hidden = [];
  for (const m of text.matchAll(/<!--[\s\S]*?(?:-->|$)|<script\b[\s\S]*?(?:<\/script>|$)/gi))
    hidden.push([m.index, m.index + m[0].length]);
  const inHidden = (at) => hidden.some(([a, b]) => at >= a && at < b);
  for (const m of text.matchAll(/<(button|a|form|input)\b([^>]{0,1200})>/gi)) {
    if (inHidden(m.index) || points.length >= 300) continue;
    const tag = m[1].toLowerCase();
    const attrs = m[2];
    const attr = (name) =>
      new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(attrs);
    const id = attr('id');
    const type = (attr('type')?.[1] || attr('type')?.[2] || '').toLowerCase();
    if (tag === 'input' && !/^(?:submit|button)$/.test(type)) continue;
    let words = '',
      at = -1,
      end = m.index + m[0].length;
    if (tag === 'button' || tag === 'a' || tag === 'form') {
      const close = text.toLowerCase().indexOf(`</${tag}>`, end);
      const inner = close >= 0 && close - end < 4000 ? text.slice(end, close) : '';
      if (tag !== 'form') {
        const plain = inner.replace(/<[^>]*>/g, ' ');
        const first = plain.search(/\S/);
        words = plain.trim().replace(/\s+/g, ' ').slice(0, 200);
        if (first >= 0) {
          // the caption's own position, ignoring tags before it
          const lead = inner.replace(/<[^>]*>/g, (s) => ' '.repeat(s.length)).search(/\S/);
          at = end + lead;
        }
      }
      if (close >= 0) end = close + tag.length + 3;
    }
    const label = attr('aria-label') || attr('value') || attr('title');
    if (!words && label) {
      words = label[1] ?? label[2];
      at = m.index + m[0].indexOf(label[0]);
    }
    const line = lineAt(offsets, m.index);
    points.push({
      ...blank(),
      captions: words && at >= 0 ? [{ text: words, line: lineAt(offsets, at) }] : [],
      p,
      line,
      end: lineAt(offsets, Math.max(m.index, end - 1)),
      code: lines[line - 1].trim().slice(0, 220),
      kind: 'control',
      tag,
      name: tag,
      words,
      wordAt: at >= 0 ? lineAt(offsets, at) : 0,
      id: id ? (id[1] ?? id[2]) : '',
      submit: tag === 'form' || type === 'submit',
    });
  }
  // the page's own scripts, by the address it gives them (never one from another site)
  const scripts = [];
  for (const m of text.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"'?#]+)["']/gi)) {
    const src = m[1].replace(/^\.\//, '');
    if (!/^(?:[a-z]+:)?\/\//i.test(src) && !src.startsWith('/') && scripts.length < 8)
      scripts.push(src);
  }
  return { p, points, imports: new Map(), lines, html: true, scripts };
}

/** @param {string} p @param {string} text */
export function indexFeatureFile(p, text) {
  if (HTML.test(p)) return indexHtml(p, text);
  const parser = parserFor(p);
  const points = [];
  const imports = new Map();
  const lines = text.split('\n');
  const offsets = lineStarts(text);
  const position = (at) => {
    const line = lineAt(offsets, at);
    return { p, line, code: lines[line - 1].trim().slice(0, 220) };
  };
  const file = { p, points, imports, lines };
  if (!parser) return file;
  const stack = [];
  const src = (n) => (n ? text.slice(n.from, Math.min(n.to, n.from + 300)) : '');
  const route = fileRoute(p);
  // variables that hold one element of the page: const button = document.getElementById('x')
  const elements = new Map();
  function point(n, kind, name, words = name, method = '') {
    /** @type {any} */
    const item = {
      ...position(n.from),
      ...blank(),
      end: lineAt(offsets, Math.max(n.from, n.to - 1)),
      kind,
      name,
      words,
      method,
    };
    points.push(item);
    return item;
  }
  function bind(owner, n) {
    if (!n) return;
    const name = src(n);
    if (NAME.test(name)) owner.refs.push({ name, ...position(n.from) });
  }
  const tree = parser.parse(text);
  tree.iterate({
    enter(ref) {
      if (points.length >= 1200) return false;
      const type = ref.name;
      if (
        !/^(?:ImportDeclaration|ImportStatement|VariableDeclaration|FunctionDeclaration|FunctionDefinition|ArrowFunction|FunctionExpression|JSXAttribute|JSXElement|CallExpression|Decorator|Property|MethodDeclaration|AssignmentExpression)$/.test(
          type,
        )
      )
        return;
      const n = ref.node;
      const parent = stack.at(-1)?.item;
      const push = (item) => stack.push({ item, from: n.from, to: n.to, type });
      if (type === 'ImportDeclaration') {
        const spec = unquote(src(n.getChild('String')));
        const group = n.getChild('ImportGroup');
        for (const v of group?.getChildren('VariableDefinition') || []) {
          const name = src(v.prevSibling?.name === 'as' ? v.prevSibling.prevSibling : v);
          imports.set(src(v), { name, spec });
        }
        const main = n.getChild('VariableDefinition');
        if (main) imports.set(src(main), { name: src(main), spec, main: true });
      } else if (type === 'ImportStatement') {
        const m = /^from\s+([.\w]+)\s+import\s+(.+)/.exec(src(n));
        if (m) {
          const dots = m[1].match(/^\.+/)?.[0].length || 0;
          const spec = dots
            ? './' + '../'.repeat(Math.max(0, dots - 1)) + m[1].slice(dots).replaceAll('.', '/')
            : m[1];
          for (const entry of m[2].split(',')) {
            const [name, as] = entry.trim().split(/\s+as\s+/);
            if (NAME.test(name)) imports.set(as || name, { name, spec });
          }
        }
      } else if (type === 'VariableDeclaration') {
        const whole = src(n);
        const m = /^(?:const|let|var)\s*\{([$\w,\s]+)\}\s*=\s*require\(\s*['"]([^'"]+)['"]/.exec(
          whole,
        );
        if (m)
          for (const word of m[1].split(',')) {
            const name = word
              .trim()
              .split(/\s*:\s*/)
              .pop();
            if (NAME.test(name))
              imports.set(name, { name: word.trim().split(/\s*:/)[0], spec: m[2] });
          }
        const el = /^(?:const|let|var)\s+([\w$]+)\s*=\s*([^;\n]+)/.exec(whole);
        const id = el && idOf(el[2].trim());
        if (id) elements.set(el[1], { id, ...position(n.from) });
      } else if (type === 'JSXElement') {
        // A button with no handler of its own: inside a form, it sends that form.
        const open = n.firstChild;
        const tag = src(open?.getChild('JSXIdentifier') || open?.getChild('JSXBuiltin'));
        if (!/^(?:button|Button)$/.test(tag) || !open) return;
        const attrs = open.getChildren('JSXAttribute');
        if (attrs.some((a) => /^on[A-Z]/.test(src(a.firstChild)))) return;
        const kindAttr = attrs.find((a) => src(a.firstChild) === 'type');
        const typed = kindAttr ? unquote(src(kindAttr.lastChild)) : '';
        if (typed && typed !== 'submit') return;
        const { words, captions, at } = controlWords(open, src);
        const item = point(n, 'control', tag, words);
        item.captions = captions.map((c) => ({ text: c.text, line: lineAt(offsets, c.at) }));
        item.tag = tag;
        item.submit = true;
        item.elFrom = n.from;
        item.wordAt = at >= 0 ? lineAt(offsets, at) : 0;
      } else if (type === 'JSXAttribute') {
        const event = src(n.firstChild);
        const expr = n.getChild('JSXEscape')?.firstChild?.nextSibling;
        const tag = src(n.parent?.getChild('JSXIdentifier'));
        const prop = /^[A-Z]/.test(tag);
        const handler = /^on[A-Z]/.test(event);
        if (
          !handler &&
          !(
            prop &&
            (expr?.name === 'ArrowFunction' ||
              (expr?.name === 'VariableName' &&
                /^(on[A-Z]|handle|open|submit|save)/.test(src(expr))))
          )
        )
          return;
        const open = n.parent;
        const element = open?.name === 'JSXOpenTag' ? open.parent : open;
        const { words, captions, at } = handler
          ? controlWords(open, src)
          : { words: '', captions: [], at: -1 };
        const item = point(n, handler ? 'event' : 'prop', event, words);
        item.captions = captions.map((c) => ({ text: c.text, line: lineAt(offsets, c.at) }));
        item.tag = prop ? tag : '';
        item.element = tag || src(open?.getChild('JSXBuiltin'));
        item.owner = parent;
        item.wordAt = at >= 0 ? lineAt(offsets, at) : 0;
        if (element) {
          item.elFrom = element.from;
          item.elTo = element.to;
          item.from = lineAt(offsets, element.from);
          item.to = lineAt(offsets, Math.max(element.from, element.to - 1));
        }
        if (expr?.name === 'VariableName') bind(item, expr);
        // onSubmit={handleSubmit(onSubmit)}: a wrapper from a library calls the named function
        if (expr?.name === 'CallExpression')
          for (const arg of expr.getChild('ArgList')?.getChildren('VariableName') || [])
            bind(item, arg);
        push(item);
      } else if (type === 'AssignmentExpression') {
        // button.onclick = handler
        const left = src(n.firstChild);
        const m = HANDLES.exec(left);
        if (!m) return;
        const item = point(n, 'event', m[2], left);
        const id = elements.get(m[1])?.id || idOf(m[1]);
        if (id) {
          item.id = id;
          item.lookup = elements.get(m[1]) || null;
        }
        const right = n.lastChild;
        if (right?.name === 'VariableName') bind(item, right);
        push(item);
      } else if (type === 'CallExpression' || type === 'Decorator') {
        const args = n.getChild('ArgList');
        let callee = type === 'Decorator' ? src(n).slice(1).split('(')[0] : src(n.firstChild);
        if (!args) return;
        const first = unquote(src(args.firstChild?.nextSibling));
        const firstNode = args.firstChild?.nextSibling;
        // document.getElementById('x').addEventListener(…) and $('#x').on('click', …)
        const listener = /^(.+)\.(addEventListener|on|click|submit)$/s.exec(callee);
        if (listener && (listener[2] === 'addEventListener' || /\)$/.test(listener[1]))) {
          const receiver = listener[1].trim();
          const id = elements.get(receiver)?.id || idOf(receiver);
          const isEvent = listener[2] === 'addEventListener' || /^\$\(/.test(receiver);
          if (isEvent && (first || /^(?:click|submit)$/.test(listener[2]))) {
            const item = point(n, 'event', first || listener[2], callee);
            if (id) {
              item.id = id;
              item.lookup = elements.get(receiver) || null;
            }
            const handlerArg =
              listener[2] === 'addEventListener' || listener[2] === 'on'
                ? args.getChild(',')?.nextSibling
                : args.firstChild?.nextSibling;
            bind(item, handlerArg);
            push(item);
            return;
          }
        }
        if (!/^[\w$.]+$/.test(callee)) return;
        const last = args.lastChild?.prevSibling;
        const routeCall = http.exec(callee);
        const request = send.exec(callee);
        if (
          routeCall &&
          first.startsWith('/') &&
          (!request || type === 'Decorator' || /Function/.test(last?.name))
        ) {
          const method = routeCall[1].toLowerCase() === 'route' ? '' : routeCall[1].toUpperCase();
          const item = point(n, 'route', first, first, method);
          if (type === 'Decorator') {
            bind(item, n.parent?.getChild('FunctionDefinition')?.getChild('VariableName'));
          } else bind(item, last);
          push(item);
        } else if (listen.test(callee) && first) {
          const item = point(n, 'listen', first, callee + ' ' + first);
          bind(item, args.getChild(',')?.nextSibling);
          push(item);
        } else if (emit.test(callee) && first && parent) {
          const item = point(n, 'emit', first, callee + ' ' + first);
          parent.children.push(item);
        } else if (request || (callee.includes('.') && (store.test(callee) || get.test(callee)))) {
          // an address built at run time can't be matched to a server route
          const dynamic =
            !!request && !first && /TemplateString|BinaryExpression/.test(firstNode?.name || '');
          const method = request
            ? (
                request[1] ||
                /\bmethod\s*:\s*['"](\w+)['"]/i.exec(src(args))?.[1] ||
                (first && !args.getChild(',') ? 'GET' : '')
              ).toUpperCase()
            : '';
          const item = point(
            n,
            request ? 'request' : get.test(callee) ? 'read' : 'store',
            request && first ? first.split('?')[0] : callee,
            callee + ' ' + first,
            method,
          );
          item.dynamic = dynamic;
          parent?.children.push(item);
        } else if (NAME.test(callee) || /^this\.[\w$]+$/.test(callee)) {
          // (this.send() can be something's own send; a plain send() never is)
          const self = callee.startsWith('this.');
          callee = part(callee);
          if (parent) parent.refs.push({ name: callee, self, ...position(n.from) });
          else {
            const item = point(n, 'call', callee);
            item.refs.push({ name: callee, self, ...position(n.from) });
          }
        }
      } else {
        let name = src(n.getChild('VariableDefinition') || n.getChild('VariableName'));
        let on = '';
        if (type === 'FunctionExpression' || type === 'ArrowFunction') {
          const wrapper =
            n.parent?.name === 'ArgList' &&
            /^(?:React\.)?useCallback$/.test(src(n.parent.parent?.firstChild))
              ? n.parent.parent
              : null;
          const declaration = wrapper?.parent || n.parent;
          if (declaration?.name === 'VariableDeclaration')
            name = src(declaration.getChild('VariableDefinition'));
          else if (n.parent?.name === 'Property')
            name = src(n.parent.getChild('PropertyDefinition'));
          else if (
            declaration?.name === 'AssignmentExpression' &&
            declaration.firstChild?.name === 'MemberExpression'
          ) {
            // res.sendFile = function () {…}: that's where sendFile is written (button.onclick = … is an event, above)
            on = src(declaration.firstChild);
            if (!/^[\w$.]+$/.test(on) || HANDLES.test(on)) return;
            name = part(on);
          } else return;
        } else if (type === 'Property' || type === 'MethodDeclaration') {
          if (!n.getChild('ParamList')) return;
          name = src(n.getChild('PropertyDefinition'));
        }
        if (!NAME.test(name)) return;
        const item = point(n, 'function', name, on ? `${on} ${name}` : name);
        item.member = !!on && !/^(?:module\.)?exports\./.test(on);
        const exported = n.parent?.name === 'ExportDeclaration';
        item.main = exported && !!n.parent.getChild('default');
        // a framework route file: the exported GET or POST answers that address
        if (route && exported && type === 'FunctionDeclaration') {
          const verb = route.app ? (VERBS.test(name) ? name : '') : item.main ? 'ANY' : '';
          if (verb) {
            const at = point(n, 'route', route.url, route.url, verb === 'ANY' ? '' : verb);
            at.dynamic = route.dynamic;
            at.end = at.line;
            at.refs.push({ name, ...position(n.from) });
            at.self = item;
          }
        }
        if (JS.test(p) && /^[A-Z]/.test(name)) {
          const params = n.getChild('ParamList')?.getChild('ObjectPattern');
          if (params) {
            item.props = new Map();
            for (const prop of params.getChildren('PatternProperty')) {
              const local = src(prop.getChild('VariableDefinition'));
              const passed = src(prop.getChild('PropertyName')) || local;
              if (local) item.props.set(local, passed);
            }
          }
        }
        push(item);
      }
    },
    leave(ref) {
      const last = stack.at(-1);
      if (last && last.from === ref.from && last.to === ref.to && last.type === ref.name)
        stack.pop();
    },
  });
  // A submit button belongs to the nearest form around it that says what sending does.
  const forms = points.filter(
    (x) => x.kind === 'event' && x.name === 'onSubmit' && x.elFrom != null,
  );
  for (const control of points) {
    if (control.kind !== 'control' || control.elFrom == null) continue;
    const form = forms
      .filter((f) => f.elFrom < control.elFrom && f.elTo > control.elFrom)
      .sort((a, b) => b.elFrom - a.elFrom)[0];
    if (form) control.form = form;
  }
  return file;
}

// Keep the original line numbers, but ignore examples in comments, strings, JSX text and
// regular expressions when looking for a plain word on a line.
export function operationLines(p, text) {
  const parser = parserFor(p);
  if (!parser) return text.split('\n');
  let from = 0;
  const chunks = [];
  parser.parse(text).iterate({
    enter(node) {
      if (
        !/^(?:String|FormatString|RegExp|TemplateString|LineComment|BlockComment|Comment|JSXText|JSXAttributeValue)$/.test(
          node.name,
        )
      )
        return;
      chunks.push(
        text.slice(from, node.from),
        text.slice(node.from, node.to).replace(/[^\n]/g, ' '),
      );
      from = node.to;
      return false;
    },
  });
  chunks.push(text.slice(from));
  return chunks.join('').split('\n');
}
