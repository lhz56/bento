// Follows the work you do with your agents, for the Bento app: Claude Code and Codex each keep a log of every session
// on this computer, whichever app you run them in. Bento reads the new lines as they're written to know three things:
// when you asked, which project is being worked in, and when the agent finished. Nothing is sent anywhere, and the logs
// are never changed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from './store.mjs';
import * as work from './work.mjs';
import { card } from './card.mjs';
import { opensPr, pullRequest } from './pr.mjs';

const HOME = os.homedir();
const PLACES = () => [
  {
    agent: 'claude',
    dir:
      process.env.BENTO_CLAUDE_LOGS ||
      path.join(process.env.CLAUDE_CONFIG_DIR || path.join(HOME, '.claude'), 'projects'),
  },
  {
    agent: 'codex',
    dir:
      process.env.BENTO_CODEX_LOGS ||
      path.join(process.env.CODEX_HOME || path.join(HOME, '.codex'), 'sessions'),
  },
];
const TAIL = 512 * 1024;
const FRESH = 36 * 3600_000;

/** the project a path is in, when it's a real one: it has Git or a manifest, and isn't somewhere temporary */
export function projectAt(p) {
  let dir = p;
  // (a file about to be made: the closest folder that's there)
  for (let i = 0; i < 12 && !isDir(dir); i++) dir = path.dirname(dir);
  const root = store.rootOf(dir);
  if (
    !root ||
    (!process.env.BENTO_WATCH_ANY &&
      [os.tmpdir(), '/tmp', '/private/tmp', '/private/var/folders'].some(
        (t) => root === t || root.startsWith(`${t}${path.sep}`),
      ))
  )
    return null;
  return [
    '.git',
    'package.json',
    'pyproject.toml',
    'Cargo.toml',
    'go.mod',
    'requirements.txt',
    'index.html',
    'Gemfile',
    'composer.json',
    'pom.xml',
  ].some((f) => fs.existsSync(path.join(root, f)))
    ? root
    : null;
}
const isDir = (p) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
};
/** the places a command or an edit names: absolute, or from where the session is */
function placesIn(input, cwd) {
  if (!input) return [];
  const out = [];
  if (typeof input === 'object')
    for (const k of ['file_path', 'notebook_path', 'path', 'workdir', 'cwd'])
      if (typeof input[k] === 'string') out.push(input[k]);
  const text =
    typeof input === 'string'
      ? input
      : [input.command, input.cmd]
          .flat()
          .filter((x) => typeof x === 'string')
          .join(' ');
  for (const m of text
    .slice(0, 20_000)
    .matchAll(
      /(?:^|[\s;&|("'`])(?:cd|git -C)\s+(?:"([^"]+)"|'([^']+)'|([^\s;&|)"'`]+))|\*\*\* (?:Update|Add|Delete) File: (.+)|"(?:workdir|cwd)"\s*:\s*"([^"]+)"/g,
    ))
    out.push(m[1] || m[2] || m[3] || m[4] || m[5]);
  return out
    .map((p) =>
      p
        .trim()
        .replace(/^~(?=\/|$)/, HOME)
        .replace(/\\ /g, ' '),
    )
    .map((p) => (path.isAbsolute(p) ? p : cwd ? path.resolve(cwd, p) : ''))
    .filter((p) => p && !/[$*`]/.test(p));
}
const textOf = (content) =>
  typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content
          .filter(
            (x) => x?.type === 'text' || x?.type === 'input_text' || x?.type === 'output_text',
          )
          .map((x) => x.text)
          .join('\n')
      : '';

/**
 * What a session is doing, from its log. `act` is told: start(prompt), at(path), say(words), done(words), pr(call).
 * @param {{ start(p: string): void, place(p: string): void, asked(p: string): void, done(words: string): void, pr(c: any): void }} act
 */
export function reader(agent, act) {
  const s = {
    id: '',
    cwd: '',
    open: false,
    prompt: '',
    words: '',
    msg: '',
    calls: new Map(),
    skip: false,
  };
  const start = (prompt) => {
    s.open = true;
    s.prompt = prompt;
    s.words = '';
    act.start(prompt);
  };
  const call = (id, tool, input) => {
    if (!s.open) start(s.prompt);
    for (const p of placesIn(input, s.cwd)) act.place(p);
    if (opensPr(tool, input)) s.calls.set(id, input);
  };
  const answer = (id, text) => {
    const input = s.calls.get(id);
    if (input === undefined) return;
    s.calls.delete(id);
    act.pr({ tool_input: input, tool_response: text, cwd: s.cwd });
  };
  const done = (words) => {
    if (!s.open) return;
    s.open = false;
    act.done(words);
  };
  const claude = (j) => {
    if (j.isSidechain || (j.type !== 'user' && j.type !== 'assistant')) return;
    if (j.sessionId) s.id = j.sessionId;
    if (j.cwd) s.cwd = j.cwd;
    const m = j.message || {};
    if (j.type === 'user') {
      const results = Array.isArray(m.content)
        ? m.content.filter((x) => x?.type === 'tool_result')
        : [];
      for (const r of results) answer(r.tool_use_id, textOf(r.content));
      if (results.length || j.isMeta) return;
      const text = textOf(m.content).trim();
      if (/^\[Request interrupted/.test(text)) return done('');
      // (a command that runs in Claude Code itself, like /clear, asks nobody for anything)
      if (
        !text ||
        /^<(local-command|command-name|command-message|bash-)/.test(text) ||
        j.isCompactSummary
      )
        return;
      start(j.origin?.kind && j.origin.kind !== 'human' ? s.prompt : text);
    } else {
      if (m.id !== s.msg) {
        s.msg = m.id;
        s.words = '';
      }
      const blocks = Array.isArray(m.content) ? m.content : [];
      s.words = [s.words, textOf(blocks)].filter(Boolean).join('\n');
      for (const b of blocks) if (b?.type === 'tool_use') call(b.id, b.name, b.input);
      if (
        ['end_turn', 'stop_sequence', 'max_tokens', 'refusal'].includes(m.stop_reason) &&
        textOf(blocks)
      )
        done(s.words);
    }
  };
  const codex = (j) => {
    const p = j.payload || {};
    if (j.type === 'session_meta') {
      s.id = p.id || p.session_id || s.id;
      s.cwd = p.cwd || s.cwd;
      // (a helper another session started: its work is part of that one's)
      if (p.source && typeof p.source === 'object' && 'subagent' in p.source) s.skip = true;
    } else if (j.type === 'turn_context') s.cwd = p.cwd || s.cwd;
    else if (j.type === 'event_msg') {
      if (p.type === 'task_started') start('');
      else if (p.type === 'user_message') ask(p.message);
      else if (p.type === 'task_complete') done(p.last_agent_message || '');
      else if (p.type === 'turn_aborted') done('');
    } else if (j.type === 'response_item') {
      if (p.type === 'message' && p.role === 'user') ask(textOf(p.content));
      else if (
        p.type === 'function_call' ||
        p.type === 'custom_tool_call' ||
        p.type === 'local_shell_call'
      ) {
        let input = p.input ?? p.arguments ?? p.action ?? '';
        if (typeof input === 'string' && input[0] === '{')
          try {
            input = JSON.parse(input);
          } catch {}
        call(p.call_id, p.name, input);
      } else if (p.type === 'function_call_output' || p.type === 'custom_tool_call_output')
        answer(p.call_id, typeof p.output === 'string' ? p.output : JSON.stringify(p.output || ''));
    }
  };
  const ask = (text) => {
    const t = String(text || '').trim();
    if (!t || t[0] === '<' || /^# AGENTS\.md/.test(t) || !s.open || s.prompt) return;
    s.prompt = t;
    act.asked(t);
  };
  return {
    s,
    line(text) {
      let j;
      try {
        j = JSON.parse(text);
      } catch {
        return;
      }
      if (!s.skip) (agent === 'codex' ? codex : claude)(j);
    },
  };
}

/** @param {{ on?: (e: { type: 'work' | 'done' | 'pr', project: any, card?: any, agent: string }) => void }} [opt] */
export function watch({ on = () => {} } = {}) {
  const files = new Map();
  const watchers = [];
  let stopped = false;
  const quiet = (e) => process.env.BENTO_DEBUG && console.error(e);

  function follow(agent, file) {
    const f = {
      agent,
      file,
      at: 0,
      rest: '',
      roots: new Map(),
      line: Promise.resolve(),
      live: false,
      timer: null,
      reading: false,
      again: false,
      used: Date.now(),
      prs: [],
      told: new Map(),
    };
    // one thing at a time in a session, in the order it happened
    const next = (fn) => (f.line = f.line.then(() => (stopped ? null : fn())).catch(quiet));
    const begin = (root) =>
      next(async () => {
        const p = await work.begin({ cwd: root, session: r.s.id, prompt: r.s.prompt, agent });
        if (p) on({ type: 'work', project: p, agent });
      });
    const use = (p, tell = true) => {
      const root = projectAt(p);
      if (!root) return;
      const known = f.roots.has(root);
      f.roots.delete(root);
      f.roots.set(root, Date.now());
      if (f.roots.size > 6) f.roots.delete(f.roots.keys().next().value);
      if (!known && tell && f.live && r.s.open) begin(root);
    };
    const r = reader(agent, {
      start() {
        clearTimeout(f.timer);
        f.timer = null;
        // (one beginning each: the loop below is for all of them)
        if (r.s.cwd) use(r.s.cwd, false);
        if (f.live) for (const root of f.roots.keys()) begin(root);
      },
      place: (p) => use(p),
      asked(prompt) {
        if (f.live)
          next(() =>
            [...f.roots.keys()].forEach((root) => store.ask(store.idOf(root), r.s.id, prompt)),
          );
      },
      pr(c) {
        if (f.live) f.prs.push(c);
      },
      done(words) {
        if (!f.live) return;
        // (it may go straight on, when something of yours asks it to: wait for quiet)
        clearTimeout(f.timer);
        f.timer = setTimeout(() => {
          f.timer = null;
          const prs = f.prs.splice(0);
          for (const root of f.roots.keys())
            next(async () => {
              // (Bento's plugin, in the session itself, may have been first: it's the same news)
              const id = store.idOf(root);
              const had = f.told.get(root);
              const t =
                (await work.finish({ cwd: root, session: r.s.id, words }))?.turn ||
                store.justDone(id, r.s.id);
              const d = t && t.at !== had ? { project: store.project(id), turn: t } : null;
              if (d) f.told.set(root, t.at);
              if (d) on({ type: 'done', project: d.project, card: card(d), agent });
            });
          for (const c of prs)
            next(async () => {
              const root = projectAt(placesIn(c.tool_input, c.cwd).at(-1) || c.cwd);
              const pr = root && (await pullRequest(c));
              const d =
                pr &&
                (await work.branch({
                  cwd: root,
                  base: pr.base,
                  words: [pr.title, pr.body].filter(Boolean).join('\n\n'),
                  pr: { url: pr.url, number: pr.number, title: pr.title },
                }));
              if (d) on({ type: 'pr', project: d.project, card: card(d), agent });
            });
        }, 900);
      },
    });
    f.r = r;
    files.set(file, f);
    return f;
  }

  /** reads what's new in one log */
  function read(f) {
    if (f.reading) return void (f.again = true);
    f.reading = true;
    try {
      const size = fs.statSync(f.file).size;
      if (size < f.at) f.at = 0;
      const fd = fs.openSync(f.file, 'r');
      try {
        const buf = Buffer.allocUnsafe(1 << 20);
        while (f.at < size) {
          const n = fs.readSync(fd, buf, 0, Math.min(buf.length, size - f.at), f.at);
          if (!n) break;
          f.at += n;
          f.rest = f.rest.length
            ? Buffer.concat([f.rest, buf.subarray(0, n)])
            : Buffer.from(buf.subarray(0, n));
          for (let i; (i = f.rest.indexOf(10)) >= 0; f.rest = f.rest.subarray(i + 1))
            if (i) f.r.line(f.rest.toString('utf8', 0, i));
          // (a line that never ends isn't one of theirs)
          if (f.rest.length > 64 << 20) f.rest = '';
        }
      } finally {
        fs.closeSync(fd);
      }
      f.used = Date.now();
    } catch (e) {
      quiet(e);
    }
    f.reading = false;
    if (f.again) {
      f.again = false;
      read(f);
    }
  }
  /** a session that was going before Bento looked: where it is, from the end of its log */
  function join(agent, file) {
    const f = follow(agent, file);
    let size = 0;
    try {
      size = fs.statSync(file).size;
      if (agent === 'codex' && size > TAIL) {
        // (who and where a Codex session is, is only in its first line)
        const fd = fs.openSync(file, 'r');
        const b = Buffer.alloc(TAIL);
        const n = fs.readSync(fd, b, 0, TAIL, 0);
        fs.closeSync(fd);
        const i = b.subarray(0, n).indexOf(10);
        if (i > 0) f.r.line(b.toString('utf8', 0, i));
      }
    } catch {}
    f.at = Math.max(0, size - TAIL);
    read(f);
    f.live = true;
    // it's in the middle of something: from here on is what can be told
    if (f.r.s.open)
      for (const root of f.roots.keys())
        work
          .begin({ cwd: root, session: f.r.s.id, prompt: f.r.s.prompt, agent })
          .then((p) => p && on({ type: 'work', project: p, agent }), quiet);
    return f;
  }
  const since = Date.now();
  function changed(agent, file) {
    if (stopped || !file.endsWith('.jsonl') || /[\\/]subagents[\\/]/.test(file)) return;
    let f = files.get(file);
    if (!f) {
      let st;
      try {
        st = fs.statSync(file);
      } catch {
        return;
      }
      if ((st.birthtimeMs || st.ctimeMs) >= since) {
        f = follow(agent, file);
        f.live = true;
      } else return void join(agent, file);
    }
    read(f);
  }
  /** the logs written to lately */
  function recent(dir, ms) {
    const out = [];
    const walk = (d, deep) => {
      let list = [];
      try {
        list = fs.readdirSync(d, { withFileTypes: true });
      } catch {}
      for (const e of list) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) {
          if (deep < 4 && e.name !== 'subagents') walk(p, deep + 1);
        } else if (e.name.endsWith('.jsonl'))
          try {
            const at = fs.statSync(p).mtimeMs;
            if (Date.now() - at < ms) out.push([p, at]);
          } catch {}
      }
    };
    walk(dir, 0);
    return out.sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  }

  const seen = [];
  for (const { agent, dir } of PLACES()) {
    if (!isDir(dir)) continue;
    seen.push(agent);
    for (const f of recent(dir, 2 * 3600_000).slice(0, 40)) join(agent, f);
    let told = false;
    try {
      const w = fs.watch(
        dir,
        { recursive: true, persistent: true },
        (_e, name) => name && changed(agent, path.join(dir, String(name))),
      );
      w.on('error', quiet);
      watchers.push(w);
      told = true;
    } catch (e) {
      quiet(e);
    }
    // (and look now and then all the same: a computer waking up can miss some)
    const t = setInterval(
      () => recent(dir, told ? 90_000 : 600_000).forEach((f) => changed(agent, f)),
      told ? 20_000 : 2500,
    );
    watchers.push({ close: () => clearInterval(t) });
  }
  const tidy = setInterval(() => {
    for (const [k, f] of files) if (Date.now() - f.used > FRESH) files.delete(k);
  }, 3600_000);

  return {
    /** the agents that keep logs here */
    agents: seen,
    /** the projects worked on lately, newest first: so there's something to see the first time you look */
    lately(max = 6) {
      const roots = [];
      for (const f of files.values()) for (const [root, at] of f.roots) roots.push([root, at]);
      return [...new Set(roots.sort((a, b) => b[1] - a[1]).map((x) => x[0]))].slice(0, max);
    },
    stop() {
      stopped = true;
      clearInterval(tidy);
      for (const f of files.values()) clearTimeout(f.timer);
      for (const w of watchers) w.close();
    },
    /** everything asked for so far is done (for tests) */
    settled: () => Promise.all([...files.values()].map((f) => f.line)),
  };
}
