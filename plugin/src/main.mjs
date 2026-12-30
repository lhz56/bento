#!/usr/bin/env node
// bento: see your project, and what your agent changed in it.
//   bento [open]      this project, in your browser      bento changes   what changed, here in the terminal
//   bento mcp         the tools, for an agent            bento hook …    what Claude Code runs as you work
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as store from './store.mjs';
import * as work from './work.mjs';
import { spawn } from 'node:child_process';
import { hasGit, looking, started } from './snap.mjs';
import { VERSION, link, openBrowser, serve } from './server.mjs';
import { digest, look, mcp } from './mcp.mjs';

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
    const isNew = !store.project(id);
    let p;
    if (started(id)) p = await work.begin({ cwd, session, prompt: j.prompt });
    else if (looking(id)) return;
    else {
      // the first look at a big project takes a while: it goes on by itself, and you're never kept waiting for it
      p = store.touch(root);
      const child = spawn(process.execPath, [self, 'begin'], { detached: true, stdio: ['pipe', 'ignore', 'ignore'], env: process.env, windowsHide: true });
      child.stdin.on('error', () => {});
      child.stdin.end(JSON.stringify({ cwd, session, prompt: String(j.prompt || '').slice(0, 4000) }));
      child.unref();
      for (let i = 0; i < 36 && !store.peekOpen(id, session); i++) await new Promise((r) => setTimeout(r, 50));
    }
    if (!p) return;
    const out = {};
    // something you sent from Bento's page goes along with your next message
    const file = path.join(store.folderOf(id), 'note.json');
    const note = store.readJson(file);
    if (note?.text && Date.now() - note.at < 24 * 3600_000) {
      out.hookSpecificOutput = { hookEventName: 'UserPromptSubmit', additionalContext: `From Bento, chosen by the user on its page:\n${note.text}` };
      fs.rmSync(file, { force: true });
    }
    if (isNew) out.systemMessage = `◧ Bento can see ${p.name} now. Your city: ${await link(`/p/${p.id}`, self)}`;
    if (Object.keys(out).length) process.stdout.write(JSON.stringify(out));
  } else if (what === 'stop') {
    const r = await work.finish({ cwd, session, words: j.last_assistant_message || '' });
    if (!r?.turn.headline) return;
    process.stdout.write(JSON.stringify({ systemMessage: `◧ Bento · ${r.turn.headline}\n  See it: ${await link(`/p/${r.project.id}/${r.turn.n}`, self)}` }));
  }
}

const run = {
  hook: () => hook().catch((e) => process.env.BENTO_DEBUG && console.error(e)).finally(() => process.exit(0)),
  begin: async () => void (await work.begin(await stdin())),
  mcp: () => mcp(self),
  serve: () => serve({ ui }),
  async open() {
    const root = store.rootOf(what || process.cwd());
    const p = root && store.touch(root);
    const url = await link(p ? `/p/${p.id}` : '/', self);
    openBrowser(url);
    console.log(p ? `${p.name} is open in Bento:\n${url}` : `Your projects:\n${url}`);
  },
  async changes() {
    const r = await look({ cwd: what || process.cwd(), session: 'cli' });
    const url = await link(`/p/${r.id}${r.turn ? `/${r.turn.n}` : ''}`, self);
    console.log(r.turn ? digest(r.turn, url) : `Nothing has changed.\n${url}`);
  },
  version: () => console.log(VERSION),
  help: () => console.log('bento            see this project in your browser\nbento changes    what changed, and what mattered\nbento mcp        the tools, for your agent'),
};
const go = run[cmd.replace(/^--?/, '')] || run.help;
Promise.resolve(go()).catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
