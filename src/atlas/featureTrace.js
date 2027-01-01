// Follow evidence, not a predicted runtime. Find the control or operation someone named,
// follow named calls, ids and literal addresses, and say where the evidence stops.
// Nothing here runs, changes or sends the project's code: it reads syntax trees only.
const groups = [
  [
    'sign up',
    'signup',
    'sign_up',
    'register',
    'registration',
    'createuser',
    'create user',
    'create_user',
    'create account',
  ],
  ['log in', 'login', 'sign in', 'signin', 'sign_in', 'authenticate', 'log_in'],
  ['log out', 'logout', 'sign out', 'signout', 'sign_out'],
  ['payment', 'payments', 'checkout', 'stripe', 'charge', 'billing', 'purchase', 'pay'],
  ['search', 'filter', 'findall'],
  ['delete', 'remove', 'destroy'],
  ['upload', 'multipart', 'formdata'],
];
export const plain = (s) =>
  String(s)
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const skip = new Set(
  'a an and are at button buttons by can click clicks clicking code data did do does feature file find for from happens how i in into is it me my of on or our please project repo repository show someone somebody tap the their there they this through to trace use user users walks walkthrough we what when where which will with work works would you your'.split(
    ' ',
  ),
);

export function featureTerms(question) {
  const q = String(question).slice(0, 240);
  const quoted = /["“”‘’'`]([^"“”‘’`]{2,80})["“”‘’'`]/.exec(q)?.[1];
  // (the way the question is asked is not the control's name: "where do I change the Save button" asks for "Save",
  // and "what clicking Dark does" for "Dark". Only the first verb goes, so a "Change password" button keeps its name)
  const raw = plain(quoted || q)
    .replace(/\b(sign|log)s\s+(in|up|out)\b/g, '$1 $2')
    .replace(
      quoted
        ? /^$/
        : /^(?:(?:where|how)\s+(?:do|would|can|should|could)\s+(?:i|we|you)\s+)?(?:change|rename|edit|modify|update|tweak|alter|reword|fix|move)\s+(?:the\s+)?(?:(?:words|text|label|caption|wording|title|name)\s+(?:on|of|for|in)\s+)?/,
      '',
    );
  // Keep the object of a known phrase even if it is usually a stop word.
  // Otherwise “sign in” collapses to “sign” and can start at “Sign up”.
  const terms = raw
    .split(' ')
    .filter(
      (s, i, all) =>
        s &&
        (quoted ||
          !skip.has(s) ||
          (s === 'in' && /^(sign|log)$/.test(all[i - 1])) ||
          (s === 'user' && all[i - 1] === 'create')),
    );
  const label = terms.join(' ');
  const family =
    groups.find((g) => g.some((w) => (' ' + label + ' ').includes(' ' + plain(w) + ' '))) || [];
  const words = [
    ...new Set([
      label,
      label.replaceAll(' ', ''),
      raw,
      label.replaceAll(' ', '_'),
      ...family,
      ...terms,
    ]),
  ]
    .filter((w) => w.length >= 3 && w.length <= 100)
    .slice(0, 10);
  // Compact forms still have to start and end on a word boundary. For example
  // "design interview" contains "signin" if we strip spaces from the whole line.
  const phrase = (text) => ' ' + text + ' ';
  const similar = [...new Set(family.flatMap((w) => [plain(w), plain(w).replaceAll(' ', '')]))].map(
    phrase,
  );
  return {
    label,
    quoted: !!quoted,
    words,
    terms,
    family,
    similar,
    literal: phrase(raw),
    compact: phrase(label.replaceAll(' ', '')),
  };
}

// Test, example and build folders are not the app someone uses.
export const isCode = (p) =>
  !/(?:^|\/)(?:docs?|__tests__|__mocks__|tests?|spec|e2e|dist|vendor|node_modules|fixtures?|examples?|build|stories|mocks?)(?:\/|$)|\.(?:test|spec|min|d|stories)\.\w+$|\.(?:json|md|lock|svg|png|css|txt)$/i.test(
    p,
  );
const safe = (p) =>
  typeof p === 'string' &&
  p.length < 1024 &&
  !/^(?:[/\\]|[A-Za-z]:)|(?:^|[/\\])\.\.(?:[/\\]|$)|[\0\r\n]/.test(p);
export function relevance({ label, terms, similar, compact, literal }, s) {
  if (!label) return 0;
  const words = ' ' + plain(s) + ' ';
  if (words.includes(literal)) return 15;
  if (words.includes(' ' + label + ' ')) return 14;
  if (label.length >= 4 && words.includes(compact)) return 12;
  if (similar.some((w) => words.includes(w))) return 9;
  const count = terms.filter((w) => w.length > 2 && words.includes(' ' + w + ' ')).length;
  return count && count >= terms.length * 0.6 ? (6 * count) / terms.length : 0;
}
const EFFECT = new Set(['request', 'store', 'read', 'emit', 'outside']);
const CONTROL = new Set(['control', 'event', 'prop']);
const show = (n, via = '', evidence = 'syntax') => ({
  p: n.p,
  line: n.line,
  end: Math.max(n.line, n.end || n.line),
  // a control's whole element, when it is wider than the attribute that names its handler
  from: n.from,
  to: n.to,
  wordAt: n.wordAt || 0,
  words: n.words || '',
  captions: n.captions || [],
  code: n.code,
  kind: n.kind,
  name: n.name,
  method: n.method || '',
  element: n.element || n.tag || '',
  tag: n.tag || '',
  dynamic: !!n.dynamic,
  id: n.id || '',
  spec: n.spec || '',
  via,
  evidence,
});
const unique = (rows) => (rows.length === 1 ? rows[0] : null);
const local = (spec) => /^(?:\.|[@~]\/)/.test(spec);

function connect(files, paths, relativeFile, query) {
  const points = files.flatMap((f) => f.points);
  const routes = points.filter((n) => n.kind === 'route');
  const listeners = points.filter((n) => n.kind === 'listen');
  const functions = new Map();
  const main = new Map();
  for (const n of points) {
    if (n.kind === 'function') {
      if (!functions.has(n.name)) functions.set(n.name, []);
      functions.get(n.name).push(n);
      if (n.main) main.set(n.p, n);
    }
    // Event captions and referenced handlers both count, so “sign up” can match onSubmit={register}.
    n.score = Math.max(
      relevance(query, n.words),
      n.kind === 'event' ? relevance(query, n.refs.map((r) => r.name).join(' ')) : 0,
    );
    n.next = [];
    n.stops = [];
    n.outside = [];
  }
  /** @returns {{ target?: any, stop?: any }} */
  const definition = (file, ref) => {
    const name = ref.name;
    const imp = file.imports.get(name);
    if (!imp) {
      // (res.send = … is res's own: only this.send() can mean it, never a plain send())
      const here = (functions.get(name) || []).filter(
        (d) => d.p === file.p && (!d.member || ref.self),
      );
      if (here.length === 1) return { target: here[0] };
      if (here.length > 1) return { stop: { why: 'many', name, places: here.slice(0, 4) } };
      // A function of the same name elsewhere is not evidence that this one runs.
      const elsewhere = (functions.get(name) || []).filter((d) => !d.member);
      return elsewhere.length
        ? { stop: { why: 'unsure', name, places: elsewhere.slice(0, 3) } }
        : {};
    }
    const path = relativeFile(file.p, imp.spec, paths);
    if (!path && !local(imp.spec)) return { stop: { why: 'outside', name, spec: imp.spec } };
    if (!path) return { stop: { why: 'missing', name, spec: imp.spec } };
    const defs = (functions.get(imp.name || name) || []).filter((d) => d.p === path && !d.member);
    if (imp.main && main.has(path)) return { target: main.get(path) };
    const def = unique(defs);
    return def ? { target: def } : { stop: { why: 'missing', name, spec: imp.spec, p: path } };
  };
  // Resolve a destructured callback only when the actual component and the place
  // that supplies this prop are unambiguous. A same-named handler elsewhere is not evidence.
  const bindings = new Map();
  for (const file of files) {
    for (const n of file.points) {
      if (n.kind !== 'prop' && !(n.kind === 'event' && n.tag)) continue;
      const { target } = definition(file, { name: n.tag });
      if (!target?.props) continue;
      if (!bindings.has(target)) bindings.set(target, new Map());
      const supplied = bindings.get(target);
      if (!supplied.has(n.name)) supplied.set(n.name, []);
      supplied.get(n.name).push(n);
    }
  }
  const byId = new Map();
  for (const n of points)
    if (n.kind === 'event' && n.id) {
      if (!byId.has(n.id)) byId.set(n.id, []);
      byId.get(n.id).push(n);
    }
  const htmlIds = new Map();
  for (const n of points)
    if (n.kind === 'control' && n.id) {
      if (!htmlIds.has(n.id)) htmlIds.set(n.id, []);
      htmlIds.get(n.id).push(n);
    }
  for (const file of files) {
    for (const n of file.points) {
      const next = [];
      const add = (target, line, via, evidence = 'syntax') => {
        if (target && target !== n && !next.some((e) => e.target === target))
          next.push({ target, line, via, evidence });
      };
      if (n.kind === 'control' && n.form) add(n.form, n.form.line, 'Sends its form', 'form');
      if (n.kind === 'control' && n.id && file.html) {
        const bound = byId.get(n.id) || [];
        if (bound.length === 1) add(bound[0], bound[0].line, `Found by its id “${n.id}”`, 'id');
        else if (bound.length > 1) n.stops.push({ why: 'many', name: n.id, places: bound });
      }
      // a script that names an id in a page: the page's control comes first
      if (n.kind === 'event' && n.id) n.page = unique(htmlIds.get(n.id) || []);
      for (const target of n.children) add(target, target.line, 'Inside ' + n.name);
      if (n.kind === 'request' && n.name.startsWith('/')) {
        const same = routes.filter(
          (r) =>
            !r.dynamic && r.name === n.name && (!r.method || !n.method || r.method === n.method),
        );
        if (same.length === 1) add(same[0], n.line, 'Same address · ' + n.name, 'name');
        else if (same.length > 1) n.stops.push({ why: 'many', name: n.name, places: same });
        else n.stops.push({ why: 'no-route', name: n.name });
      }
      if (n.kind === 'request' && n.dynamic) n.stops.push({ why: 'dynamic', name: n.code });
      if (n.kind === 'emit') {
        const heard = listeners.filter((r) => r.name === n.name && r.p !== n.p);
        if (heard.length === 1) add(heard[0], n.line, `Same message · ${n.name}`, 'name');
        else if (heard.length > 1) n.stops.push({ why: 'many', name: n.name, places: heard });
        else n.stops.push({ why: 'no-listener', name: n.name });
      }
      if (n.self) add(n.self, n.self.line, 'Answers ' + n.name);
      for (const ref of n.refs.slice(0, 50)) {
        const owner = n.kind === 'function' ? n : n.owner;
        const prop = owner?.props?.get(ref.name);
        if (prop) {
          const supplied = bindings.get(owner)?.get(prop) || [];
          if (supplied.length === 1) add(supplied[0], ref.line, `${owner.name} uses ${prop}`);
          else if (supplied.length > 1)
            n.stops.push({ why: 'many', name: prop, places: supplied, line: ref.line });
          continue;
        }
        const { target, stop } = definition(file, ref);
        if (target) add(target, ref.line, `${n.name} · line ${ref.line}`, 'syntax');
        else if (stop) {
          const at = { ...stop, line: ref.line, code: ref.code, p: file.p, target: stop.p };
          if (stop.why === 'outside') n.outside.push(at);
          else n.stops.push(at);
        }
      }
      n.next = next.sort((a, b) => a.line - b.line);
    }
  }
  for (const n of points) {
    if (n.kind !== 'event' && n.kind !== 'route' && n.kind !== 'control') continue;
    n.score = Math.max(
      n.score,
      ...n.next.map((x) => (x.target.kind === 'function' ? x.target.score : 0)),
    );
  }
  return points;
}

const bonus = (n) =>
  ({
    control: 13,
    event: /^(onClick|onSubmit|onPress|onTap|click|submit)$/.test(n.name) ? 13 : 7,
    route: 6,
    request: 7,
    emit: 5,
    listen: 5,
    function: 4,
    store: 3,
    read: 3,
    call: 1,
  })[n.kind] || 0;

// One path from where someone acts to what it changes. Never chain two files just
// because both match: every link here is a call, an import, an id or an address.
function walk(start) {
  const steps = [];
  const stops = [];
  const outside = [];
  const seen = new Set();
  // At most one hop across the wire by name: a reply from the server back to a page's
  // listener is a different story.
  function visit(n, via, evidence, depth, hops = 0) {
    if (seen.has(n) || steps.length >= 14 || depth > 10) return;
    seen.add(n);
    steps.push({ ...show(n, via, evidence), score: n.score, node: n });
    stops.push(...n.stops.map((s) => ({ ...s, from: n })));
    outside.push(...n.outside.map((s) => ({ ...s, from: n })));
    const choices = n.next.filter((e) => !seen.has(e.target));
    // From a handler, keep what it does and the helpers that lead there. Leave out
    // unrelated helpers so a busy handler stays readable.
    const leads = (t, d = 0) =>
      EFFECT.has(t.kind) ||
      t.kind === 'route' ||
      t.kind === 'listen' ||
      t.score > 0 ||
      (d < 2 && t.next.some((e) => leads(e.target, d + 1)));
    // a route or a listener always leads to the function it names
    const follow =
      CONTROL.has(n.kind) || n.kind === 'route' || n.kind === 'listen'
        ? choices
        : choices.filter((e) => leads(e.target) || (depth === 0 && e.target.kind === 'function'));
    for (const edge of follow.slice(0, 4)) {
      const cross = edge.evidence === 'name';
      if (cross && hops) continue;
      visit(edge.target, edge.via, edge.evidence, depth + 1, hops + (cross ? 1 : 0));
    }
  }
  visit(start, '', 'syntax', 0);
  return { steps, stops, outside };
}

// Where a path can begin: a visible control first. A script that binds an id in a page
// starts at that page's element, and a form with one submit button starts at the button.
function beginning(n, points) {
  if (n.kind === 'event' && n.page) return n.page;
  if (n.kind === 'event' && n.name === 'onSubmit') {
    const buttons = points.filter((c) => c.kind === 'control' && c.form === n);
    if (buttons.length === 1) return buttons[0];
  }
  return n;
}

function starts(points) {
  const candidates = [];
  for (const n of points) {
    if (n.kind === 'prop' || !n.score) continue;
    candidates.push({ n, rank: n.score + bonus(n) + Math.min(n.next.length, 2) });
  }
  if (!candidates.length) return { walks: [], more: 0 };
  // Something someone can see and use comes first. A component or function that only
  // has the word in its name is a place to start only when no control matches.
  const controls = candidates.filter((c) => CONTROL.has(c.n.kind));
  const pool = controls.length ? controls : candidates;
  // Only equally strong evidence competes: exact visible words beat a handler's name,
  // and two buttons that both say “Save” are both offered.
  const top = Math.max(...pool.map((c) => c.n.score));
  const tied = pool
    .filter((c) => c.n.score >= top - 0.01)
    .sort((a, b) => b.rank - a.rank || a.n.p.localeCompare(b.n.p) || a.n.line - b.n.line);
  // A control in the tie outranks a function it reaches, and a function outranks a call.
  const best = tied[0].rank;
  const walks = [];
  const covered = new Set();
  let more = 0;
  for (const { n, rank } of tied) {
    const first = beginning(n, points);
    if (covered.has(n) || covered.has(first)) continue;
    // A bare function or a call never stands beside a control as an equal choice.
    if (walks.length && rank < best - 6) continue;
    const path = walk(first);
    // the beginning's own handler ends up in this path: one choice, not two
    for (const s of path.steps) covered.add(s.node);
    if (walks.length >= 3) {
      more++;
      continue;
    }
    walks.push(path);
  }
  return { walks, more };
}

// A walk is short-lived. No prompts, answers, file names or code go into the saved conversation.
// Keep both the number of whole-file reads and the syntax work bounded on a phone.
/** @param {{ facts:any, question:string, search?:(words:string[])=>Promise<any[]>, readFile:(p:string)=>Promise<string>, signal?: AbortSignal }} options */
export async function traceFeature({ facts, question, search, readFile, signal }) {
  signal?.throwIfAborted();
  const query = featureTerms(question);
  const empty = { walks: [], more: 0, matches: [], skipped: 0, read: 0, unread: [], query };
  if (!query.label) return empty;
  const { indexFeatureFile, relativeFile, fileRoute, HTML } = await import('./featureIndex.js');
  const paths = new Set();
  const parents = new Map();
  const pages = [];
  for (const f of facts?.files || []) {
    if (!safe(f.p) || f.vendored || f.sub === 'docs' || f.sub === 'tests' || !isCode(f.p)) continue;
    if (HTML.test(f.p)) {
      pages.push(f);
      paths.add(f.p);
      continue;
    }
    if (!f.lang) continue;
    paths.add(f.p);
    for (const i of f.imp || []) {
      const dep = facts.files[i]?.p;
      if (!dep) continue;
      if (!parents.has(dep)) parents.set(dep, []);
      parents.get(dep).push(f.p);
    }
  }
  let skipped = 0;
  const unread = [];
  const lookup = async (words) => {
    signal?.throwIfAborted();
    if (!words.length || !search) return [];
    try {
      const hits = await search(words);
      signal?.throwIfAborted();
      const exact = (h) => (h.words?.some((w) => words.slice(0, 3).includes(w)) ? 1 : 0);
      return (Array.isArray(hits) ? hits : [])
        .filter((h) => safe(h?.p) && isCode(h.p))
        .sort((a, b) => exact(b) - exact(a))
        .map((h) => h.p);
    } catch (err) {
      if (signal?.aborted) throw err;
      skipped++;
      return [];
    }
  };
  const hits = await lookup(query.words);
  for (const p of hits) paths.add(p);
  const names = [...paths].filter((p) => relevance(query, p));
  // A plain page names its buttons in HTML. Read a few small pages, the main one first.
  const html = pages
    .filter((f) => (f.lines || 0) < 3000)
    .sort(
      (a, b) =>
        Number(/(?:^|\/)index\.html?$/.test(b.p)) - Number(/(?:^|\/)index\.html?$/.test(a.p)),
    )
    .slice(0, 3)
    .map((f) => f.p);
  const initial = [...new Set([...hits.slice(0, 7), ...names, ...hits])];
  // no search, or nothing found: a small project is read whole (within the limit below)
  if (!initial.length && (!search || skipped || paths.size <= 12)) initial.push(...paths);
  initial.unshift(...html);
  const files = [];
  const seen = new Set();
  const load = async (list, limit) => {
    const todo = [...new Set(list)].filter((p) => !seen.has(p) && paths.has(p)).slice(0, limit);
    for (let i = 0; i < todo.length; i += 3) {
      signal?.throwIfAborted();
      const batch = await Promise.all(
        todo.slice(i, i + 3).map(async (p) => {
          seen.add(p);
          try {
            const src = await readFile(p);
            if (typeof src !== 'string') throw new Error('Unavailable');
            if (src.length > 140000) skipped++;
            signal?.throwIfAborted();
            // Index only whole lines that the drawer can show.
            const cut = src.length > 140000 ? src.slice(0, src.lastIndexOf('\n', 140000)) : src;
            return indexFeatureFile(p, cut);
          } catch (err) {
            if (signal?.aborted) throw err;
            skipped++;
            unread.push(p);
            return null;
          }
        }),
      );
      signal?.throwIfAborted();
      files.push(...batch.filter(Boolean));
      // Let the person type, scroll, or cancel between batches of syntax work.
      if (i + 3 < todo.length) await new Promise((resolve) => setTimeout(resolve, 0));
    }
  };
  await load(initial, 11);
  // Expand only named imports of relevant controls and their callees, never a project's entire graph.
  const links = () => {
    const todo = [];
    for (const f of files) {
      for (const point of f.points) {
        const score = relevance(query, point.words);
        if (
          score &&
          point.owner?.props &&
          point.refs.some((ref) => point.owner.props.has(ref.name))
        ) {
          for (const p of parents.get(f.p) || [])
            if (!seen.has(p)) todo.push({ p, score: score + 1 });
        }
        for (const ref of point.refs) {
          const imp = f.imports.get(ref.name);
          const p = imp && relativeFile(f.p, imp.spec, paths);
          if (p && !seen.has(p)) todo.push({ p, score: score + relevance(query, ref.name) });
        }
      }
    }
    return todo.sort((a, b) => b.score - a.score).map((t) => t.p);
  };
  await load(links(), 4);
  await load(links(), 3);
  // A page's button is bound by id in a script, and a script's id names a page's button.
  const ids = [
    ...new Set(
      files.flatMap((f) =>
        f.points
          .filter((n) => n.id && relevance(query, n.words || '') && (f.html || n.kind === 'event'))
          .map((n) => n.id),
      ),
    ),
  ].slice(0, 3);
  if (ids.length) {
    // the scripts a page itself loads, then any other script that names the id
    const own = files
      .filter((f) => f.html)
      .flatMap((f) => (f.scripts || []).map((src) => relativeFile(f.p, './' + src, paths)))
      .filter(Boolean);
    await load(own, 3);
    await load(await lookup(ids), 3);
    await load(links(), 2);
  }
  signal?.throwIfAborted();
  let points = connect(files, paths, relativeFile, query);
  let found = starts(points);
  // Follow literal addresses and message names one hop further: the server side.
  const wanted = found.walks.flatMap((w) =>
    w.steps.filter((s) => (s.kind === 'request' && s.name.startsWith('/')) || s.kind === 'emit'),
  );
  const missing = wanted.filter(
    (s) => !found.walks.some((w) => w.steps.some((r) => r.kind !== s.kind && r.name === s.name)),
  );
  if (missing.length) {
    const urls = missing.filter((s) => s.kind === 'request').map((s) => s.name);
    const routed = [...paths].filter((p) => urls.includes(fileRoute(p)?.url || ''));
    const named = await lookup([...new Set(missing.map((s) => s.name))].slice(0, 3));
    await load([...routed, ...named], 3);
    await load(links(), 1);
    signal?.throwIfAborted();
    points = connect(files, paths, relativeFile, query);
    found = starts(points);
  }
  // Other code proven to call the function that decides what happens.
  const textOf = new Map(files.map((f) => [f.p, f.lines]));
  for (const w of found.walks) {
    const fn = w.steps.find((s) => s.kind === 'function')?.node;
    const inPath = new Set(w.steps.map((s) => s.node));
    w.callers = [];
    if (!fn) continue;
    for (const n of points) {
      const edge = !inPath.has(n) && n.next.find((e) => e.target === fn && e.evidence === 'syntax');
      if (edge)
        w.callers.push({
          p: n.p,
          line: edge.line,
          code: (textOf.get(n.p)?.[edge.line - 1] || '').trim().slice(0, 160),
        });
      if (w.callers.length >= 4) break;
    }
  }
  // Lines that mention it, in files that are not part of any path. A mention is not a link.
  const matches = [];
  const used = new Set(found.walks.flatMap((w) => w.steps.map((s) => s.p)));
  for (const f of files) {
    if (used.has(f.p)) continue;
    let best = 0,
      at = -1;
    for (let i = 0; i < f.lines.length; i++) {
      const code = f.lines[i].trim().slice(0, 500);
      if (!code || /^(?:\/\/|#|\*|\/\*|<!--|import\b|from\b)/.test(code)) continue;
      const score = relevance(query, code);
      if (score > best) {
        best = score;
        at = i;
      }
      if (best >= 14) break;
    }
    if (at >= 0) matches.push({ p: f.p, line: at + 1, code: f.lines[at].trim().slice(0, 220) });
    if (matches.length >= 4) break;
  }
  return {
    walks: found.walks,
    more: found.more,
    matches,
    skipped,
    read: files.length,
    unread,
    query,
    texts: textOf,
  };
}
