#!/usr/bin/env node
// bento: see your project, and what your agent changed in it.
//   bento [open]      this project, in your browser      bento changes   what changed, here in the terminal
//   bento pr          the whole branch, as a pull request shows it
//   bento mcp         the tools, for an agent            bento hook …    what Claude Code runs as you work
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as store from './store.mjs';
import * as work from './work.mjs';
import { spawn } from 'node:child_process';
import { hasGit, looking, started } from './snap.mjs';
import { VERSION, link, serve, show } from './server.mjs';
import { digest, look, mcp } from './mcp.mjs';
import { pullRequest } from './pr.mjs';
import { untold } from './memory.mjs';
import { watch } from './watch.mjs';
import { asNote, asText, card } from './card.mjs';

const self = fileURLToPath(import.meta.url);
const ui = process.env.BENTO_UI || path.join(path.dirname(self), 'ui');
const [cmd = 'open', what] = process.argv.slice(2);
const stdin = async () => {
  let s = '';
  for await (const c of process.stdin) if ((s += c).length > 4_000_000) break;
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
};

async function hook() {
  // Whatever goes wrong here must never get in the way of the person's work: it says nothing and steps aside.
  const j = await stdin();
  const cwd = j.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const session = j.session_id || 'x';
  if (!hasGit()) return;
  if (what === 'prompt') {
    const root = store.rootOf(cwd);
    if (!root) return;
    const id = store.idOf(root);
    // (so the page knows a note can travel with your next message)
    store.writeJson(path.join(store.HOME, 'plugin.json'), { at: Date.now() });
    const isNew = !store.project(id);
    let p;
    if (started(id)) p = await work.begin({ cwd, session, prompt: j.prompt });
    else if (looking(id)) return;
    else {
      // the first look at a big project takes a while: it goes on by itself, and you're never kept waiting for it
      p = store.touch(root);
      const child = spawn(process.execPath, [self, 'begin'], {
        detached: true,
        stdio: ['pipe', 'ignore', 'ignore'],
        env: process.env,
        windowsHide: true,
      });
      child.stdin.on('error', () => {});
      child.stdin.end(
        JSON.stringify({ cwd, session, prompt: String(j.prompt || '').slice(0, 4000) }),
      );
      child.unref();
      for (let i = 0; i < 36 && !store.peekOpen(id, session); i++)
        await new Promise((r) => setTimeout(r, 50));
    }
    if (!p) return;
    const out = {};
    // your rules, and what happened before in the parts you're asking about: known before it starts
    const know = await work.brief({ cwd, session, prompt: j.prompt }).catch(() => '');
    // something you sent from Bento's page goes along with your next message
    const file = path.join(store.folderOf(id), 'note.json');
    const note = store.readJson(file);
    const own = note?.text && Date.now() - note.at < 24 * 3600_000;
    if (own) fs.rmSync(file, { force: true });
    if (own || know)
      out.hookSpecificOutput = {
        hookEventName: 'UserPromptSubmit',
        additionalContext: [
          own && `From Bento, chosen by the user on its page:\n${note.text}`,
          know,
        ]
          .filter(Boolean)
          .join('\n\n'),
      };
    if (isNew && !process.env.BENTO_DRAWS)
      out.systemMessage = `◧ Bento is on for ${p.name}. See what its last change really did: ${await link(`/p/${p.id}`, self)}`;
    if (Object.keys(out).length) process.stdout.write(JSON.stringify(out));
  } else if (what === 'start') {
    // (a session that begins, is opened again, or had its history cut short is told what it needs once more)
    const root = store.rootOf(cwd);
    if (root && store.project(store.idOf(root))) untold(store.idOf(root), session);
  } else if (what === 'pr') {
    // your agent opened a pull request: the whole branch, held against what its description says
    const pr = await pullRequest({ ...j, cwd });
    if (!pr) return;
    const r = await work.branch({
      cwd,
      base: pr.base,
      words: [pr.title, pr.body].filter(Boolean).join('\n\n'),
      pr: { url: pr.url, number: pr.number, title: pr.title },
    });
    if (!r) return;
    store.openTurn(r.project.id, `${session}-pr`, { n: r.turn.n, at: Date.now() });
    const c = card(r);
    const note = asNote(c, r.turn, await link(`/p/${r.project.id}/${r.turn.n}`, self), DRAWN);
    if (note)
      process.stdout.write(
        JSON.stringify({
          hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: note },
        }),
      );
  } else if (what === 'stop' || what === 'card') {
    const r = await work.finish({ cwd, session, words: j.last_assistant_message || '' });
    const root = store.rootOf(cwd);
    if (!root) return;
    const id = store.idOf(root);
    const pr = store.takeOpen(id, `${session}-pr`);
    const t = pr && Date.now() - pr.at < 3600_000 && store.turn(id, pr.n);
    // (the last thing said is the first thing seen, when they open Bento from here)
    if (t) store.saveTurn(id, Object.assign(t, { at: Date.now() }));
    const c = card(t ? { project: store.project(id), turn: t } : r);
    if (!c) return;
    // (the plugin's own drawing asks for the card itself; anywhere else it's said in words)
    process.stdout.write(
      JSON.stringify(
        what === 'card' ? c : { systemMessage: asText(c, await link(`/p/${id}/${c.n}`, self)) },
      ),
    );
  }
}

// where Claude Code shows people what a hook says; anywhere else (another app running it), the agent has to say it
const DRAWN =
  !!process.env.BENTO_DRAWS ||
  /^(cli|claude-desktop|claude-vscode)$/.test(process.env.CLAUDE_CODE_ENTRYPOINT || 'cli');

const run = {
  hook: () =>
    hook()
      .catch((e) => process.env.BENTO_DEBUG && console.error(e))
      .finally(() => process.exit(0)),
  begin: async () => void (await work.begin(await stdin())),
  mcp: () => mcp(self),
  serve: () => serve({ ui }),
  // inside the Bento app: its page, and following what your agents do. It ends when the app does.
  async app() {
    const up = /** @type {any} */ (process).parentPort;
    if (!up) throw new Error('This part belongs to the Bento app.');
    // (your work comes first)
    try {
      os.setPriority(5);
    } catch {}
    const say = (m) => up.postMessage(m);
    if (!hasGit()) return say({ type: 'no-git' });
    const s = await serve({ ui, port: 0, own: true });
    const w = watch({ on: (e) => say(e) });
    say({ type: 'ready', port: s.port, key: s.key, agents: w.agents });
    up.on('message', async ({ data }) => {
      if (data?.type === 'file') {
        const f = await work.fileNow(String(data.id), String(data.p)).catch(() => null);
        say({
          type: 'file',
          ask: data.ask,
          file: f == null ? null : path.join(store.project(data.id).root, data.p),
        });
      }
    });
    // something to see the first time: the projects you've been working in lately
    for (const root of w.lately().reverse()) {
      const id = store.idOf(root);
      if (!started(id))
        await work.meet(root).then(
          (p) => p && say({ type: 'met', project: p }),
          () => {},
        );
    }
  },
  async open() {
    const root = store.rootOf(what || process.cwd());
    const p = root && store.touch(root);
    const where = p ? `/p/${p.id}` : '/';
    await show(where, self);
    console.log(
      `${p ? `${p.name} is open in Bento` : 'Your projects'}:\n${await link(where, self)}`,
    );
  },
  // (from the card in your session: straight to that change)
  async see() {
    await show(`/p/${what}${Number(process.argv[4]) ? `/${Number(process.argv[4])}` : ''}`, self);
  },
  async changes() {
    const r = await look({ cwd: process.cwd(), session: 'cli' });
    const url = await link(`/p/${r.id}${r.turn ? `/${r.turn.n}` : ''}`, self);
    console.log(
      r.turn
        ? digest(r.turn, url, await work.ways(r.id, r.turn.n).catch(() => ({})))
        : `Nothing has changed.\n${url}`,
    );
  },
  async pr() {
    const r = await work.branch({ cwd: process.cwd(), base: what });
    if (!r) return console.log('This branch has nothing the one it came from doesn’t.');
    console.log(asText({ ...card(r) }, await link(`/p/${r.project.id}/${r.turn.n}`, self)));
  },
  version: () => console.log(VERSION),
  help: () =>
    console.log(
      'bento            see this project in your browser\nbento changes    what changed, and what mattered\nbento pr [base]  the whole branch, against the one it goes back to\nbento mcp        the tools, for your agent',
    ),
};
const go = run[cmd.replace(/^--?/, '')] || run.help;
Promise.resolve(go()).catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
