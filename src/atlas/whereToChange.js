// “Where would I change this?” From a control someone can see to the function that
// decides what it does and what that touches, each step at an exact line. Read-only:
// nothing is run, edited, stored or sent. Where the evidence ends, say so.
import { credential, endsInCredential, shapes } from './reviewPrivacy.js';
import { asksWhereToChange, subjectOf } from './whereAsk.js';

export { asksWhereToChange };

// Show code, captions and names without values that look like keys or passwords.
// The drawer still shows the project's own file, as it always has.
export function maskSecrets(text) {
  let s = String(text ?? '');
  for (const value of shapes(s).sort((a, b) => b.length - a.length))
    if (value.length >= 6) s = s.split(value).join('••••');
  return s.replace(
    /([\w$.-]+)(['"]?\s*[:=]\s*)(['"`])([^'"`\n]{1,300})\3/g,
    (whole, name, sep, q, value) =>
      endsInCredential(name.split('.').pop()) && value.trim() ? `${name}${sep}${q}••••${q}` : whole,
  );
}
const cleanLabel = (s) => {
  const label = String(s || '')
    .replace(/\s+/g, ' ')
    .trim();
  return label && !shapes(label).length ? label : '';
};

const base = (p) => p.split('/').pop();
const short = (s, n = 40) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const NOUNS = { a: 'link', form: 'form', input: 'button' };
const nounOf = (step, hint) => {
  const el = (step.element || step.tag || '').toLowerCase();
  if (step.kind === 'event' && step.name === 'onSubmit') return 'form';
  if (/^(?:button|a|link|form|input)$/.test(el)) return NOUNS[el] || (el === 'link' ? 'link' : el);
  if (/button/i.test(step.element || '')) return 'button';
  if (/link/i.test(step.element || '')) return 'link';
  return hint || 'control';
};
// The caption someone means: of {busy ? "Saving…" : "Save"}, the one that matches the question.
const pickCaption = (step, rel) => {
  const all = (step.captions || []).filter((c) => cleanLabel(c.text));
  let best = all[0] || null;
  let top = best && rel ? rel(best.text) : 0;
  for (const c of all) {
    const score = rel ? rel(c.text) : 0;
    if (score > top) [best, top] = [c, score];
  }
  return best;
};
const caption = (step, rel) => {
  const c = pickCaption(step, rel);
  return short(cleanLabel(c ? c.text : step.words), 48);
};

function storeTitle(name) {
  if (/Storage\.setItem$/.test(name)) return 'It saves a value in the browser.';
  if (/Storage\.(?:removeItem|clear)$/.test(name)) return 'It clears saved data in the browser.';
  if (/\.commit$/.test(name)) return 'It commits pending changes to the database.';
  if (/\.(?:create|add|insert|insertOne|insertMany)$/.test(name)) return 'It adds a record.';
  if (/\.(?:update|updateOne|updateMany|upsert)$/.test(name)) return 'It updates a record.';
  if (/\.(?:delete|destroy|remove)$/.test(name)) return 'It deletes a record.';
  return `It saves data with ${name}.`;
}

// One plain sentence for each step, by what it is and where it sits in the path.
function title(step, role, hint, rel) {
  const file = base(step.p);
  switch (role) {
    case 'control': {
      // a script that listens to an element in a page Bento didn't read
      if (step.kind === 'event' && step.id)
        return `${file} listens for a ${step.name.replace(/^on/, '').toLowerCase()} on “${step.id}”.`;
      const words = caption(step, rel);
      const noun = nounOf(step, hint);
      if (step.kind === 'event' && step.name === 'onSubmit' && !words)
        return 'Sending this form starts it.';
      return words ? `The “${words}” ${noun} is drawn here.` : `The ${noun} is drawn here.`;
    }
    case 'lookup':
      return `${file} finds it by its id “${step.id}”.`;
    case 'link':
      if (step.kind === 'event' && step.name === 'onSubmit') return 'Sending the form runs this.';
      if (step.kind === 'event')
        return `${file} runs this when it gets a ${step.name.replace(/^on/, '').toLowerCase()}.`;
      return `${step.name} passes it along.`;
    case 'handler':
      return `${step.name} decides what happens.`;
    case 'server':
      if (step.kind === 'route')
        return `This project’s server code for ${step.method ? step.method + ' ' : ''}${step.name}.`;
      if (step.kind === 'listen') return `The server listens for “${step.name}” here.`;
      return `${step.name} does the server’s part.`;
    case 'effect':
      switch (step.kind) {
        case 'request':
          return step.dynamic
            ? 'It sends a request to an address built while it runs.'
            : step.method
              ? `It sends a ${step.method} request to ${step.name}.`
              : `It makes a request to ${step.name}.`;
        case 'store':
          return storeTitle(step.name);
        case 'read':
          return /Storage\./.test(step.name)
            ? 'It reads a value saved in the browser.'
            : 'It looks up saved data.';
        case 'emit':
          return `It sends a “${step.name}” message.`;
        case 'outside':
          return `It hands off to ${step.name} from ${step.spec}.`;
      }
      return `It calls ${step.name}.`;
    default:
      return `${step.name} does part of the work.`;
  }
}

function stopText(stop) {
  const name = stop.name;
  switch (stop.why) {
    case 'many':
      return `${stop.places.length} places could supply ${name}, so Bento doesn’t pick one.`;
    case 'unsure':
      return `Another file has a function called ${name}, but nothing here imports it.`;
    case 'missing':
      return `${name} comes from ${stop.spec}, which Bento couldn’t read.`;
    case 'outside':
      return `${name} comes from ${stop.spec}, outside this project.`;
    case 'no-route':
      return `No server code for ${name} was found in the files read.`;
    case 'no-listener':
      return `Nothing read here listens for “${name}”.`;
    case 'dynamic':
      return 'Its address is built while it runs, so the server side can’t be followed.';
    case 'no-script':
      return `No script read here uses the id “${name}”.`;
    case 'no-page':
      return `The page that shows “${name}” wasn’t read, so its words aren’t shown.`;
  }
  return '';
}

const lines = (texts, p) => texts.get(p) || [];
function proofOf(texts, step, from, to, focus) {
  const all = lines(texts, step.p);
  const last = Math.min(to, from + 79, all.length);
  if (!all.length || from < 1 || from > all.length) return null;
  return {
    p: step.p,
    line: from,
    code: all.slice(from - 1, last).join('\n'),
    focus: focus && focus[0] >= from && focus[1] <= last ? focus : undefined,
  };
}

function plan(walk, found, facts, hint) {
  const { texts } = found;
  const steps = [];
  let handler = -1;
  let server = false;
  const seenOut = new Set();
  // Calls into a package that match the question are part of what it touches.
  const handoffs = (node) => {
    for (const out of walk.outside) {
      if (out.from !== node || !out.name || !found.relevance(out.name)) continue;
      if (seenOut.has(out.name + out.line) || steps.length >= 10) continue;
      seenOut.add(out.name + out.line);
      const proof = proofOf(texts, { p: out.p }, out.line, out.line);
      if (!proof) continue;
      steps.push({
        role: 'effect',
        title: title({ kind: 'outside', name: out.name, spec: out.spec, p: out.p }, 'effect'),
        p: out.p,
        line: out.line,
        code: maskSecrets(out.code || ''),
        evidence: 'import',
        kind: 'outside',
        name: out.name,
        proof,
      });
    }
  };
  const walked = walk.steps;
  walked.forEach((s, i) => {
    const kind = s.kind;
    // A framework route and the function it names start on the same line: one step.
    const prev = walked[i - 1];
    if (kind === 'function' && prev?.kind === 'route' && prev.p === s.p && prev.line === s.line) {
      handoffs(s.node);
      return;
    }
    let role;
    if (i === 0 && (kind === 'control' || kind === 'event' || kind === 'prop')) role = 'control';
    else if (kind === 'route' || kind === 'listen') {
      role = 'server';
      server = true;
    } else if (server) role = 'server';
    else if (kind === 'request' || kind === 'store' || kind === 'read' || kind === 'emit')
      role = 'effect';
    else if (kind === 'function') role = handler < 0 ? 'handler' : 'step';
    else role = 'link';
    if (server && (kind === 'store' || kind === 'read' || kind === 'emit' || kind === 'request'))
      role = 'effect';
    // Past the server's door, show what it does, not every reply: the path stays short.
    if (server && role !== 'server' && kind === 'emit') return;
    if (
      server &&
      role === 'effect' &&
      steps.filter((x) => x.server && x.role === 'effect').length >= 2
    )
      return;
    if (
      server &&
      kind === 'function' &&
      steps.filter((x) => x.server && x.kind === 'function').length >= 1
    )
      return;
    if (steps.length >= 9) return;
    // A script that looks an element up by id: show the lookup, then the listener.
    if (kind === 'event' && s.node?.lookup) {
      const at = s.node.lookup;
      const proof = proofOf(texts, { p: s.p }, at.line, at.line);
      if (proof)
        steps.push({
          role: 'lookup',
          title: title({ ...s, p: s.p }, 'lookup'),
          p: s.p,
          line: at.line,
          code: maskSecrets(at.code),
          evidence: 'id',
          kind: 'lookup',
          name: s.id,
          proof,
        });
    }
    // A control's whole element, so its words and its handler are both in view.
    const next = walked[i + 1];
    const merged =
      kind === 'route' && next?.kind === 'function' && next.p === s.p && next.line === s.line;
    const from = role === 'control' ? s.from || s.line : s.line;
    const to = role === 'control' ? s.to || s.end : merged ? next.end : s.end;
    const tall = to - from + 1 > 14;
    const focus = role === 'control' ? [s.line, s.line] : tall ? [from, from] : undefined;
    const proof = proofOf(texts, s, from, to, focus);
    if (!proof) return;
    if (role === 'handler') handler = steps.length;
    steps.push({
      role,
      title: title(s, role, hint, found.relevance),
      p: s.p,
      line: from,
      code: maskSecrets(lines(texts, s.p)[s.line - 1]?.trim().slice(0, 160) || s.code),
      evidence: s.evidence,
      kind,
      name: s.name,
      method: s.method,
      dynamic: s.dynamic,
      server,
      proof,
    });
    handoffs(s.node);
  });
  const sorted = steps;
  const control = sorted.find((s) => s.role === 'control');
  const start = walk.steps[0];
  const picked =
    control && !(start.kind === 'event' && start.id) ? pickCaption(start, found.relevance) : null;
  const wordText = picked ? caption(start, found.relevance) : '';
  const wording =
    picked && wordText
      ? {
          p: start.p,
          line: picked.line,
          text: wordText,
          proof: proofOf(texts, start, picked.line, picked.line),
        }
      : null;
  const wordingNote =
    control && start.kind === 'event' && start.id
      ? 'In a page Bento didn’t read'
      : control
        ? 'No written label here'
        : 'Not a button Bento could find';
  const behaviorStep =
    sorted.find((s) => s.role === 'handler') ||
    sorted.find((s) => s.role === 'link' && s.kind === 'event') ||
    (control && start.kind === 'event' ? control : null);
  // Where the evidence ends: each in one sentence, at most two.
  const named = (stop) => !!stop.name && found.relevance(stop.name);
  const stopRows = [];
  const pushStop = (stop) => {
    const text = stopText(stop);
    if (!text || stopRows.some((r) => r.text === text) || stopRows.length >= 2) return;
    stopRows.push({
      text,
      p: stop.p || stop.from?.p,
      line: stop.line || stop.from?.line,
      places: (stop.places || []).slice(0, 3).map((x) => ({
        p: x.p,
        line: x.line,
        code: maskSecrets(x.code || ''),
      })),
    });
  };
  for (const stop of walk.stops)
    if (['many', 'dynamic', 'no-route', 'no-listener'].includes(stop.why)) pushStop(stop);
  for (const stop of walk.stops)
    if (['unsure', 'missing'].includes(stop.why) && named(stop)) pushStop(stop);
  if (!behaviorStep || (!sorted.some((s) => s.role === 'effect') && !stopRows.length)) {
    // nothing past the control: say what the handler was, if anything was named
    for (const stop of walk.stops)
      if (stop.from === start.node || stop.from?.kind === 'function') pushStop(stop);
    if (!stopRows.length)
      for (const out of walk.outside)
        if (out.from === start.node || out.from?.kind === 'function') pushStop(out);
  }
  if (
    control &&
    start.kind === 'control' &&
    start.id &&
    !walk.steps.some((s) => s.kind === 'event')
  )
    pushStop({ why: 'no-script', name: start.id, p: start.p, line: start.line });
  if (control && start.kind === 'event' && start.id)
    pushStop({ why: 'no-page', name: start.id, p: start.p, line: start.line });
  // What else is proven to depend on the code that decides behavior.
  const impact = [];
  if (behaviorStep) {
    const fileIndex = facts.files.findIndex((f) => f.p === behaviorStep.p);
    const users =
      fileIndex >= 0
        ? facts.files.filter((f) => (f.imp || []).includes(fileIndex) && f.p !== behaviorStep.p)
        : [];
    const callers = (walk.callers || []).filter(
      (c) => !sorted.some((s) => s.p === c.p && s.line === c.line),
    );
    for (const c of callers.slice(0, 3))
      impact.push({
        text: `${behaviorStep.name || 'It'} is also used in ${base(c.p)}.`,
        p: c.p,
        line: c.line,
        code: maskSecrets(c.code),
      });
    const code = users.filter((f) => f.sub !== 'tests' && !/\b(?:test|spec)s?\b/i.test(f.p));
    const tests = users.filter((f) => f.sub === 'tests' || /\b(?:test|spec)s?\b/i.test(f.p));
    if (code.length)
      impact.push({
        text:
          code.length === 1
            ? `${base(code[0].p)} imports ${base(behaviorStep.p)}.`
            : `${code.length} files import ${base(behaviorStep.p)}.`,
        files: code.slice(0, 4).map((f) => f.p),
      });
    if (tests.length)
      impact.push({
        text: `${tests.length === 1 ? 'A test file imports' : `${tests.length} test files import`} it. Bento hasn’t run ${tests.length === 1 ? 'it' : 'them'}.`,
        files: tests.slice(0, 3).map((f) => f.p),
        tests: true,
      });
  }
  // Suggestions only: things a person can try. None of them is a promise.
  const checks = [];
  const effects = sorted.filter((s) => s.role === 'effect' || s.role === 'server');
  if (wordText) checks.push(`Use “${wordText}” and see that it still does what you expect.`);
  else if (control) checks.push('Use the control and see that it still does what you expect.');
  for (const e of effects) {
    if (checks.length >= 3) break;
    if (e.kind === 'request')
      checks.push(
        e.dynamic
          ? 'Watch that its request still succeeds.'
          : `Watch that the request to ${e.name} still succeeds.`,
      );
    else if (e.kind === 'store') checks.push('Look at the saved data afterwards.');
    else if (e.kind === 'emit' && !e.server)
      checks.push(`Check that the server still gets “${e.name}”.`);
    else if (e.kind === 'outside' && !checks.some((c) => c.includes(e.name)))
      checks.push(`Check the part ${e.name} handles, such as a sign-in or a message.`);
  }
  if (impact.some((i) => !i.tests) && checks.length < 4)
    checks.push('Try the other places listed above, too.');
  const label = wordText
    ? `“${wordText}”`
    : control
      ? `${nounOf(start, hint)} in ${base(start.p)}`
      : maskSecrets(short(start.name, 40));
  return {
    key: `${start.p}:${start.line}`,
    label,
    where: start.p,
    line: start.line,
    steps: sorted.slice(0, 10),
    wording,
    wordingNote,
    behavior: behaviorStep ? sorted.indexOf(behaviorStep) : -1,
    // a handler written inline (onClick={() => …}): its own lines, not the whole element
    does:
      behaviorStep && behaviorStep === control && start.kind === 'event'
        ? {
            p: start.p,
            line: start.line,
            proof: proofOf(texts, start, start.line, Math.max(start.line, start.end)),
          }
        : null,
    stops: stopRows,
    impact,
    checks,
  };
}

/**
 * @param {{ facts: any, question: string, search?: (words: string[]) => Promise<any[]>,
 *   readFile: (p: string) => Promise<string>, signal?: AbortSignal }} options
 */
export async function whereToChange({ facts, question, search, readFile, signal }) {
  // “the Save button”, “Where do I change the login button?” or a function's name
  const asked = subjectOf(question);
  const subject = asked ? asked.subject.slice(0, 120) : '';
  const { traceFeature, relevance, featureTerms } = await import('./featureTrace.js');
  const terms = featureTerms(asked?.quoted ? `“${subject}”` : subject);
  const found = await traceFeature({
    facts,
    question: asked?.quoted ? `“${subject}”` : subject,
    search,
    readFile,
    signal,
  });
  signal?.throwIfAborted();
  const rel = (s) => relevance(terms, s);
  const options = found.walks.map((w) => plan(w, { ...found, relevance: rel }, facts, asked?.noun));
  const usable = options.filter((o) => o.steps.length);
  const matches = found.matches.map((m) => ({ ...m, code: maskSecrets(m.code) }));
  const status =
    usable.length > 1
      ? 'choices'
      : usable.length
        ? 'path'
        : matches.length
          ? 'matches'
          : found.read === 0 && found.skipped
            ? 'unreadable'
            : 'none';
  return {
    subject: maskSecrets(short(subject, 60)),
    status,
    options: usable,
    more: found.more,
    matches,
    partial: found.unread.length > 0,
    unread: found.unread.length,
    read: found.read,
  };
}

// A few real controls in this project, as first things to try. Read from a handful of
// files that look like screens; captions only, never values that look like secrets.
export async function changeSuggestions({ facts, readFile, signal }) {
  const { indexFeatureFile } = await import('./featureIndex.js');
  const { isCode } = await import('./featureTrace.js');
  const screen = (p) =>
    /\.(?:jsx|tsx|html?|vue|svelte)$/i.test(p) ||
    /(?:^|\/)(?:components?|pages?|app|ui|views?|screens?|frontend|client|public)\//i.test(p);
  const files = (facts?.files || [])
    .filter(
      (f) =>
        !f.vendored &&
        f.sub !== 'tests' &&
        f.sub !== 'docs' &&
        isCode(f.p) &&
        (f.lang || /\.html?$/i.test(f.p)) &&
        screen(f.p) &&
        (f.lines || 0) < 1500,
    )
    .map((f) => ({
      p: f.p,
      rank:
        (/(?:button|form|login|sign|auth|create|new|save|edit|search|upload|submit|delete|checkout|cart|index|app)/i.test(
          base(f.p),
        )
          ? 2
          : 0) + (/\.(?:jsx|tsx|html?)$/i.test(f.p) ? 1 : 0),
    }))
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 8);
  const found = [];
  for (const { p } of files) {
    signal?.throwIfAborted();
    let text = '';
    try {
      text = await readFile(p);
    } catch {
      continue;
    }
    signal?.throwIfAborted();
    if (typeof text !== 'string' || !text) continue;
    const { points } = indexFeatureFile(p, text.slice(0, 60000));
    for (const n of points) {
      if (n.kind !== 'control' && n.kind !== 'event') continue;
      const label = cleanLabel(n.words);
      // a short visible caption that leads somewhere: a handler, a form or a script by id
      const leads = n.kind === 'event' ? n.refs.length > 0 || !!n.owner : !!n.form || !!n.id;
      if (
        !leads ||
        !/^[\p{L}][\p{L}\p{N} '’&+-]{1,30}$/u.test(label) ||
        credential(label) ||
        /^(?:x|ok|close|cancel|menu|toggle|open|×)$/i.test(label)
      )
        continue;
      if (!found.some((f) => f.toLowerCase() === label.toLowerCase())) found.push(label);
    }
    if (found.length >= 3) break;
  }
  return found.slice(0, 3);
}
