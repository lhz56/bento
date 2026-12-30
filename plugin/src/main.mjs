#!/usr/bin/env node
// bento: see your project, and what your agent changed in it.
//   bento [open]      this project, in your browser      bento changes   what changed, here in the terminal
//   bento pr          the whole branch, as a pull request shows it
//   bento mcp         the tools, for an agent            bento hook …    what Claude Code runs as you work
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as store from './store.mjs';
import * as work from './work.mjs';
import { execFile, spawn } from 'node:child_process';
import { hasGit, looking, started } from './snap.mjs';
import { VERSION, link, openBrowser, serve } from './server.mjs';
import { digest, look, mcp } from './mcp.mjs';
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
    if (isNew && !process.env.BENTO_DRAWS) out.systemMessage = `◧ Bento can see ${p.name} now. Your city: ${await link(`/p/${p.id}`, self)}`;
    if (Object.keys(out).length) process.stdout.write(JSON.stringify(out));
  } else if (what === 'pr') {
    // your agent opened a pull request: the whole branch, held against what its description says
    const pr = await pullRequest(j, cwd);
    if (!pr) return;
    const r = await work.branch({ cwd, base: pr.base, words: [pr.title, pr.body].filter(Boolean).join('\n\n'), pr: { url: pr.url, number: pr.number, title: pr.title } });
    if (!r) return;
    store.openTurn(r.project.id, `${session}-pr`, { n: r.turn.n, at: Date.now() });
    const c = card(r);
    const note = asNote(c, r.turn, await link(`/p/${r.project.id}/${r.turn.n}`, self), DRAWN);
    if (note) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: note } }));
  } else if (what === 'stop' || what === 'card') {
    const r = await work.finish({ cwd, session, words: j.last_assistant_message || '' });
    const root = store.rootOf(cwd);
    if (!root) return;
    const id = store.idOf(root);
    const pr = store.takeOpen(id, `${session}-pr`);
    const t = pr && Date.now() - pr.at < 3600_000 && store.turn(id, pr.n);
    const c = card(t ? { project: store.project(id), turn: t } : r);
    if (!c) return;
    // (the plugin's own drawing asks for the card itself; anywhere else it's said in words)
    process.stdout.write(JSON.stringify(what === 'card' ? c : { systemMessage: asText(c, await link(`/p/${id}/${c.n}`, self)) }));
  }
}

// where Claude Code shows people what a hook says; anywhere else (another app running it), the agent has to say it
const DRAWN = !!process.env.BENTO_DRAWS || /^(cli|claude-desktop|claude-vscode)$/.test(process.env.CLAUDE_CODE_ENTRYPOINT || 'cli');

/** the pull request a tool call has just opened, from what it printed @returns {Promise<null | { url: string, number: number, title: string, body: string, base: string }>} */
async function pullRequest(j, cwd) {
  const said = typeof j.tool_response === 'string' ? j.tool_response : JSON.stringify(j.tool_response || '');
  const input = j.tool_input || {};
  const m = /https:\/\/[^\s"'\\<>]+\/(?:pull|pulls|merge_requests)\/(\d+)/.exec(said);
  if (!m) return null;
  const pr = { url: m[0], number: Number(m[1]), title: String(input.title || ''), body: String(input.body || input.description || ''), base: String(input.base || input.baseBranch || input.target_branch || '') };
  if (pr.title || !/\bgh\b/.test(String(input.command || ''))) return pr;
  // (its words are often in a file or a script, so ask the same tool that opened it)
  const out = await new Promise((r) => execFile('gh', ['pr', 'view', pr.url, '--json', 'title,body,baseRefName'], { cwd, timeout: 8000, windowsHide: true, env: { ...process.env, GH_PROMPT_DISABLED: '1' } }, (e, o) => r(e ? '' : o)));
  try {
    const v = JSON.parse(String(out));
    return { ...pr, title: v.title || '', body: v.body || '', base: v.baseRefName || '' };
  } catch {
    return pr;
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
  // (from the card in your session: straight to that change)
  async see() {
    openBrowser(await link(`/p/${what}/${Number(process.argv[4]) || ''}`, self));
  },
  async changes() {
    const r = await look({ cwd: process.cwd(), session: 'cli' });
    const url = await link(`/p/${r.id}${r.turn ? `/${r.turn.n}` : ''}`, self);
    console.log(r.turn ? digest(r.turn, url) : `Nothing has changed.\n${url}`);
  },
  async pr() {
    const r = await work.branch({ cwd: process.cwd(), base: what });
    if (!r) return console.log('This branch has nothing the one it came from doesn’t.');
    console.log(asText({ ...card(r) }, await link(`/p/${r.project.id}/${r.turn.n}`, self)));
  },
  version: () => console.log(VERSION),
  help: () => console.log('bento            see this project in your browser\nbento changes    what changed, and what mattered\nbento pr [base]  the whole branch, against the one it goes back to\nbento mcp        the tools, for your agent'),
};
const go = run[cmd.replace(/^--?/, '')] || run.help;
Promise.resolve(go()).catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
