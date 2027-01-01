// Bento's tools for your agent (the Model Context Protocol, over stdin and stdout). Five of them, and each answers in
// a few plain lines with file and line numbers, so what the agent tells you can be checked.
import readline from 'node:readline';
import * as store from './store.mjs';
import * as work from './work.mjs';
import { VERSION, link, show } from './server.mjs';

const TOOLS = [
  {
    name: 'open_project',
    title: 'Show this project in Bento',
    description:
      'Opens the project in Bento on the user’s computer: its files drawn like an architect’s model, a short walk through how it works, and every change so far. Returns what kind of project it is and where to start reading, with file and line.',
    inputSchema: {
      type: 'object',
      properties: {
        folder: {
          type: 'string',
          description: 'Absolute path of the project. The current folder if left out.',
        },
        show: { type: 'boolean', description: 'Open it in the browser (default true).' },
      },
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: false,
      title: 'Show this project in Bento',
    },
  },
  {
    name: 'what_changed',
    title: 'What changed, and what mattered',
    description:
      'Reads the real difference in the code and returns what changed, the parts that matter first: values that moved, checks that were removed, callers left behind, tests switched off, new addresses, settings and packages, each with file and line. Pass `summary` (what you told the user you did, or the pull request’s description) to see which of these it leaves out. For a whole branch or a pull request, pass `since: "branch"`. Reads only; no AI.',
    inputSchema: {
      type: 'object',
      properties: {
        folder: {
          type: 'string',
          description: 'Absolute path of the project. The current folder if left out.',
        },
        since: {
          type: 'string',
          enum: ['last', 'branch'],
          description:
            'last: since the last request (default). branch: everything on this branch, as a pull request would show it.',
        },
        base: {
          type: 'string',
          description: 'With branch: the branch it goes back to. Found by itself if left out.',
        },
        summary: {
          type: 'string',
          description: 'What the user was told about this work, to compare with the code.',
        },
        show: { type: 'boolean', description: 'Open it in the browser (default false).' },
      },
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: false,
      title: 'What changed, and what mattered',
    },
  },
  {
    name: 'explain_changes',
    title: 'Put a change in plain words',
    description:
      'Adds one plain sentence to changes from what_changed, shown beside the code in Bento and marked as yours. For someone who may never have coded: what it means for the people using the app, not how the code does it.',
    inputSchema: {
      type: 'object',
      properties: {
        folder: { type: 'string' },
        turn: { type: 'integer', description: 'The number what_changed gave.' },
        notes: {
          type: 'array',
          maxItems: 20,
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'The change, like c1.' },
              plain: { type: 'string', description: 'One sentence, under 30 words.' },
            },
            required: ['id', 'plain'],
          },
        },
      },
      required: ['turn', 'notes'],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: 'Put a change in plain words',
    },
  },
  {
    name: 'who_uses',
    title: 'Who relies on this file',
    description:
      'Which files import a file, directly and one step further: what a change to it could reach.',
    inputSchema: {
      type: 'object',
      properties: {
        folder: { type: 'string' },
        path: { type: 'string', description: 'The file, from the project’s top folder.' },
      },
      required: ['path'],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: false,
      title: 'Who relies on this file',
    },
  },
  {
    name: 'project_memory',
    title: 'What this project remembers',
    description:
      'The user’s own rules for this code (values and checks they chose to keep, and whether each still holds), and the story of a part: what was asked, what really changed there and what wasn’t mentioned to them. Call it before changing a part you haven’t worked on in this session, and for “why is this like this” or “what happened to this file”. Reads only.',
    inputSchema: {
      type: 'object',
      properties: {
        folder: {
          type: 'string',
          description: 'Absolute path of the project. The current folder if left out.',
        },
        path: { type: 'string', description: 'A file, from the project’s top folder.' },
        question: {
          type: 'string',
          description: 'Or what the work is about, in a few words: Bento finds the files.',
        },
      },
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: false,
      title: 'What this project remembers',
    },
  },
];
const plain = (s) => String(s || '').replace(/`/g, '');

/** @param {any} t @param {string} [url] @param {Record<string, any>} [ways] */
export function digest(t, url, ways = {}) {
  const out = [
    `${t.kind === 'commit' ? `Last commit (${t.sha}${t.subject ? `: ${t.subject}` : ''})` : t.kind === 'edits' ? 'Edits since the last commit' : t.kind === 'branch' ? `The whole branch ${t.branch}, against ${t.base} (${t.commits} commit${t.commits === 1 ? '' : 's'})` : 'Since the last request'}: ${t.totals.files} files, +${t.totals.plus} −${t.totals.minus}. Turn ${t.n}.`,
  ];
  const show = t.cards.filter((c) => c.level !== 'small').slice(0, 14);
  for (const c of show)
    out.push(
      `${c.id}. ${c.rule ? `BREAKS THE USER’S RULE (${plain(c.rule.say)}): ` : c.level === 'look' ? 'WORTH A LOOK: ' : ''}${plain(c.title)}${c.means || c.more ? ` — ${plain(c.means || c.more)}` : ''} (${c.p}:${c.line}${c.users?.length ? `; used by ${c.users.length} files` : ''})${c.said === false && t.unsaid.includes(c.id) ? ` [not in ${t.kind === 'branch' ? (t.told === 'commits' ? 'the commit messages' : 'the description') : 'the summary'}]` : ''}`,
    );
  // (where the first few sit: what leads to them, and what they set off, each a call read from the code)
  const sits = show.filter((c) => ways[c.id]).slice(0, 4);
  if (sits.length)
    out.push(
      `Where it sits, in the order it runs (the changed step in brackets):\n${sits
        .map(
          (c) =>
            `${c.id}. ${ways[c.id].steps
              .map((s) => {
                const at = `${s.name || s.p} (${s.p}:${s.line})`;
                return s.on ? `[${at}]` : at;
              })
              .join(' → ')}${ways[c.id].more ? `, and ${ways[c.id].more} more` : ''}`,
        )
        .join('\n')}`,
    );
  const rest = t.cards.length - show.length;
  if (rest > 0) out.push(`And ${rest} smaller.`);
  if (!show.length) out.push('Nothing that changes how it works.');
  const how = store.reading();
  if (show.length && how)
    out.push(
      how === 'plain'
        ? 'The user reads changes in plain words: say what each one means for the people using the app, and leave code out unless they ask.'
        : 'The user reads changes as code: give the exact lines, names and callers, and skip the basics.',
    );
  if (url) out.push(`See it: ${url}`);
  return out.join('\n');
}

export async function look({ cwd, summary = '', session = 'mcp' }) {
  // since the last look, when there was one; else since the last commit
  const root = store.rootOf(cwd);
  if (!root) throw new Error('That isn’t a project folder.');
  const id = store.idOf(root);
  const open = store.peekOpen(id, session);
  let r = null;
  if (open?.tree) r = await work.finish({ cwd: root, session, words: summary });
  if (!r) r = await work.sofar({ root, words: summary });
  if (!r) r = await work.sinceCommit({ cwd: root, words: summary });
  await work.begin({ cwd: root, session, prompt: '' });
  return { root, id, ...r };
}

export function mcp(self) {
  const out = (m) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
  const here = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  store.settle();
  const call = async (name, a) => {
    const cwd = typeof a.folder === 'string' && a.folder ? a.folder : here;
    if (name === 'open_project') {
      const root = store.rootOf(cwd);
      if (!root)
        throw new Error(`${cwd} isn’t a project folder. Pass its absolute path as folder.`);
      const p = store.touch(root);
      const v = await work.view(p.id);
      const url = await link(`/p/${p.id}`, self);
      if (a.show !== false) await show(`/p/${p.id}`, self);
      return [
        `${v.project.name}: ${v.kind === 'cli' ? 'a command-line tool' : v.kind === 'lib' ? 'a library' : v.kind === 'monorepo' ? 'several projects in one' : 'an app'}, mostly ${v.language}. ${v.totals.code} code files, ${v.totals.lines} lines.${v.about ? ` ${v.about}` : ''}`,
        v.stack.length ? `Built with ${v.stack.map((x) => x.name).join(', ')}.` : '',
        v.tour.length
          ? `A walk through it:\n${v.tour.map((s, i) => `${i + 1}. ${s.p}:${s.line} — ${s.why}`).join('\n')}`
          : '',
        `${a.show === false ? 'See it' : 'Open in their browser'}: ${url}`,
      ]
        .filter(Boolean)
        .join('\n');
    }
    if (name === 'what_changed') {
      const whole = a.since === 'branch';
      const r = whole
        ? await work.branch({ cwd, base: a.base, words: String(a.summary || '') })
        : await look({ cwd, summary: String(a.summary || '') });
      if (whole && !r) return 'This branch has nothing yet that the one it came from doesn’t.';
      const id = r.id || r.project.id;
      const url = await link(`/p/${id}${r.turn ? `/${r.turn.n}` : ''}`, self);
      if (a.show) await show(`/p/${id}${r.turn ? `/${r.turn.n}` : ''}`, self);
      return r.turn
        ? digest(r.turn, url, await work.ways(r.id, r.turn.n).catch(() => ({})))
        : `Nothing has changed.\n${url}`;
    }
    if (name === 'explain_changes') {
      const id = store.idOf(store.rootOf(cwd) || cwd);
      const t = store.turn(id, a.turn);
      if (!t) throw new Error('No such turn. Call what_changed first.');
      let n = 0;
      for (const x of a.notes || []) {
        const c = t.cards.find((y) => y.id === x.id);
        if (c && x.plain) {
          c.plain = String(x.plain).slice(0, 260);
          n++;
        }
      }
      store.saveTurn(id, t);
      return `${n} in plain words, beside the code: ${await link(`/p/${id}/${t.n}`, self)}`;
    }
    if (name === 'who_uses') {
      const root = store.rootOf(cwd);
      if (!root) throw new Error('That isn’t a project folder.');
      const p = store.touch(root);
      const { facts } = await work.read(p.id, root);
      const i = facts.files.findIndex((f) => f.p === String(a.path).replace(/^\.?\//, ''));
      if (i < 0) throw new Error(`${a.path} isn’t a file Bento read here.`);
      const one = facts.files.filter((f) => f.imp?.includes(i)).map((f) => f.p);
      const set = new Set(one);
      const two = facts.files
        .filter(
          (f) => !set.has(f.p) && f.p !== a.path && f.imp?.some((j) => set.has(facts.files[j].p)),
        )
        .map((f) => f.p);
      return one.length
        ? `${one.length} import it: ${one.slice(0, 40).join(', ')}${one.length > 40 ? '…' : ''}\n${two.length} more, one step further${two.length ? `: ${two.slice(0, 20).join(', ')}${two.length > 20 ? '…' : ''}` : ''}`
        : 'No file imports it, as far as Bento can follow (it follows imports in JavaScript, TypeScript, Python and Go).';
    }
    if (name === 'project_memory') {
      const root = store.rootOf(cwd);
      if (!root) throw new Error('That isn’t a project folder.');
      store.touch(root);
      return work.recall({
        root,
        p: String(a.path || '').replace(/^\.?\//, ''),
        question: String(a.question || '').slice(0, 600),
      });
    }
    throw Object.assign(new Error(`No tool called ${name}.`), { code: -32602 });
  };
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', async (s) => {
    let m;
    try {
      m = JSON.parse(s);
    } catch {
      return;
    }
    if (m.id === undefined) return;
    const reply = (result) => out({ id: m.id, result });
    try {
      if (m.method === 'initialize')
        reply({
          protocolVersion: m.params?.protocolVersion || '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'bento', title: 'Bento', version: VERSION },
          instructions:
            'Bento shows people their own project and what changed in it. Use open_project for "show me this project" or "how does this work". Use what_changed for "what did you change", "review this", or before a commit; with since "branch" for a pull request; quote its file and line, and say plainly anything it marks as not in the summary, and first anything that breaks a rule of the user’s. Use project_memory before changing a part you don’t know yet. It reads code on this computer and sends nothing anywhere.',
        });
      else if (m.method === 'ping') reply({});
      else if (m.method === 'tools/list') reply({ tools: TOOLS });
      else if (m.method === 'tools/call') {
        try {
          reply({
            content: [
              { type: 'text', text: await call(m.params?.name, m.params?.arguments || {}) },
            ],
          });
        } catch (e) {
          reply({ content: [{ type: 'text', text: String(e.message || e) }], isError: true });
        }
      } else out({ id: m.id, error: { code: -32601, message: 'Not something Bento does.' } });
    } catch (e) {
      out({ id: m.id, error: { code: -32603, message: String(e?.message || e) } });
    }
  });
  rl.on('close', () => process.exit(0));
}
