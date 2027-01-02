// Bento as an MCP server, for ChatGPT (as an app), Claude (as a connector) and any MCP client: take apart a public
// repo, walk it a step at a time, find where to change something, read a file at a line, and today's puzzle. Each
// answer is plain text the AI reads and a card the chat can show (MCP Apps: the ui://bento/card.html resource, made
// by build.mjs from card/). There is no AI here: the answers come from Bento's own reading of the code (engine.js).
//
// It speaks MCP's Streamable HTTP without sessions: every POST is one JSON-RPC message (or a batch) and gets its
// answer as JSON. handle() is the whole protocol; api/mcp.js and dev.mjs only carry requests to it.
import * as engine from './engine.js';

export const VERSION = '1.5.1';
const PROTOCOLS = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
export const CARD_URI = 'ui://bento/card.html';
export const CARD_MIME = 'text/html;profile=mcp-app';

const MAX_BATCH = 20;

const INSTRUCTIONS = [
  'Bento reads public GitHub projects with no AI and answers with facts from the code: what a project is, its layers, a short walk through the files that matter, the exact lines behind a feature, a question that checks understanding, and a daily coding puzzle.',
  'Use take_apart first for any "how does <repo> work / where do I start reading / explain this codebase" question, then walk_step to go through it a step at a time. Use where_to_change when someone asks where something is handled or would be changed. Use explain_file for a file (and line) they name. Use daily_puzzle when they want to practise (hints, not the answer, unless they ask).',
  'How to teach with it: Bento shows the user a card with the facts, so don’t repeat the card. Start with the plain picture Bento gives (“In plain words”), then one or two real details from the lines it found, quoted with their file and line, then one question or a next step. Keep it short. Use real terms only when the user sounds experienced or asks; eli5: false asks Bento for real terms first.',
  'Bento only reads public repos by name: never send private code or secrets to it.',
].join('\n\n');

const REPO_ARG = {
  type: 'string',
  description:
    'A public GitHub project: "owner/name" or its github.com URL, e.g. "expressjs/express".',
};
const ELI5_ARG = {
  type: 'boolean',
  description:
    'Explain like I’m new (default true): plain pictures first. false for real terms first, for someone experienced.',
};
const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  openWorldHint: true,
  idempotentHint: true,
};
const withCard = (invoking, invoked) => ({
  ui: { resourceUri: CARD_URI },
  'openai/outputTemplate': CARD_URI,
  'openai/toolInvocation/invoking': invoking,
  'openai/toolInvocation/invoked': invoked,
  'openai/widgetAccessible': true,
});

export const TOOLS = [
  {
    name: 'take_apart',
    title: 'Take a project apart',
    description:
      'Read a public GitHub repo and explain it: what it is (in plain words and real terms), its layers (what you see, the front door, the brains, memory) with their files, the tools it is built with, a short walk (3–5 files, in order) opened at the first step with the line that matters, and a question about its own code to check understanding. For understanding, learning from or starting to read a codebase.',
    inputSchema: {
      type: 'object',
      properties: { repo: REPO_ARG, eli5: ELI5_ARG },
      required: ['repo'],
      additionalProperties: false,
    },
    annotations: { title: 'Take a project apart', ...READ_ONLY },
    _meta: withCard('Taking it apart…', 'Taken apart'),
  },
  {
    name: 'walk_step',
    title: 'Next step of the walk',
    description:
      'One step of the short walk through a repo: the file, the line that matters, what that line makes, and why this file is on the walk. Step 1 is where the project starts.',
    inputSchema: {
      type: 'object',
      properties: {
        repo: REPO_ARG,
        step: { type: 'integer', minimum: 1, maximum: 5, description: 'Which step, 1 to 5.' },
        eli5: ELI5_ARG,
      },
      required: ['repo', 'step'],
      additionalProperties: false,
    },
    annotations: { title: 'Next step of the walk', ...READ_ONLY },
    _meta: withCard('Opening the step…', 'Step opened'),
  },
  {
    name: 'where_to_change',
    title: 'Where would I change…?',
    description:
      'Find where something is handled in a public repo, from what you see or call it to the code behind it: for an app, a path from the button or page to the function that decides what happens; otherwise the places in the code that define it. Every step names a real file and line.',
    inputSchema: {
      type: 'object',
      properties: {
        repo: REPO_ARG,
        question: {
          type: 'string',
          description:
            'What to find, in the user’s words, e.g. "the Sign In button" or "how cookies are set".',
        },
        eli5: ELI5_ARG,
      },
      required: ['repo', 'question'],
      additionalProperties: false,
    },
    annotations: { title: 'Where would I change…?', ...READ_ONLY },
    _meta: withCard('Following it through the code…', 'Found it'),
  },
  {
    name: 'explain_file',
    title: 'Read a file at a line',
    description:
      'Open one file of a public repo at a line (or where its main thing is defined), with notes read from the code itself: what each part brings in, makes and returns.',
    inputSchema: {
      type: 'object',
      properties: {
        repo: REPO_ARG,
        path: {
          type: 'string',
          description: 'The file’s path in the repo, e.g. "lib/response.js".',
        },
        line: { type: 'integer', minimum: 1, description: 'The line to open at (optional).' },
        eli5: ELI5_ARG,
      },
      required: ['repo', 'path'],
      additionalProperties: false,
    },
    annotations: { title: 'Read a file at a line', ...READ_ONLY },
    _meta: withCard('Reading the file…', 'File read'),
  },
  {
    name: 'daily_puzzle',
    title: 'Today’s coding puzzle',
    description:
      'Today’s Bento puzzle, the same one for everyone: a short coding problem with working starter code (each line in plain words), example tests and hints, and a link to solve and check it in the browser.',
    inputSchema: {
      type: 'object',
      properties: {
        n: { type: 'integer', minimum: 1, description: 'A past puzzle’s number (optional).' },
      },
      additionalProperties: false,
    },
    annotations: {
      title: 'Today’s coding puzzle',
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: false,
    },
    _meta: withCard('Getting today’s puzzle…', 'Today’s puzzle'),
  },
];

// ---------------------------------------------------------------- what each answer says to the AI
// (longer than any run of ` in the code itself, so a file can't end its own block and speak as Bento)
const fence = (code, lang = '') => {
  const runs = String(code).match(/`{3,}/g) || [];
  const f = '`'.repeat(Math.max(3, ...runs.map((r) => r.length + 1)));
  return `${f}${lang}\n${code}\n${f}`;
};
const numbered = (c) =>
  c ? c.lines.map((l, i) => `${String(c.from + i).padStart(4)}  ${l}`).join('\n') : '';

const at = (p, line) => `\`${p}\`${line ? `:${line}` : ''}`;

function textOf(r, plain = true) {
  switch (r.kind) {
    case 'take_apart': {
      const picture = [
        `In plain words: ${r.picture}`,
        // (a guide tells its own story: a second picture beside it would only muddle it)
        !r.guided &&
          r.layers.length > 1 &&
          `${r.what === 'app' ? 'Its parts, as a shop' : 'Its parts'}: ${r.layers.map((l) => `${l.eli5} (${l.does}): ${l.top.map((p) => `\`${p}\``).join(', ')}`).join('; ')}.`,
      ];
      const real = [
        r.summary,
        r.layers.length > 1 &&
          `Layers: ${r.layers.map((l) => `${l.real}, ${l.files} files (${l.top.map((p) => `\`${p}\``).join(', ')})`).join('; ')}.`,
        r.tools.length && `Built with: ${r.tools.join(', ')}.`,
        r.starts && `Starts at ${at(r.starts.p, r.starts.line)} (${r.starts.why}).`,
      ];
      return [
        `# ${r.repo}${r.stars != null ? ` (${r.stars.toLocaleString('en-US')} stars)` : ''}`,
        ...(plain ? [...picture, ...real] : [...real, ...picture]),
        r.walk.length &&
          `The walk, in order (the card shows it; the user can press Next there):\n${r.walk
            .map(
              (s) =>
                `${s.n}. ${s.name ? `${s.name}, ` : ''}\`${s.p}\`${s.role ? ` (${s.role})` : ''}: ${plain ? s.eli5 : s.why}`,
            )
            .join('\n')}`,
        r.first?.code &&
          `Step 1, ${at(r.first.p, r.first.line)}${r.first.note ? `: ${plain && r.first.noteEli5 ? r.first.noteEli5 : r.first.note}` : ''}\n${fence(numbered(r.first.code))}`,
        r.quiz &&
          `A question to check understanding (from ${at(r.quiz.p, r.quiz.line)}; the card asks it, don’t give the answer away): ${r.quiz.ask} Choices: ${r.quiz.choices.join(' / ')}.`,
        `${r.note} Open it in Bento: ${r.url}`,
      ]
        .filter(Boolean)
        .join('\n\n');
    }
    case 'walk_step': {
      const s = r.step;
      return [
        `Step ${s.n} of ${s.of} in ${r.repo}${s.name ? ` (${s.name})` : ''}: ${at(s.p, s.line)}${s.role ? ` (${s.role})` : ''}.`,
        plain ? `In plain words: ${s.eli5}` : s.why,
        plain ? s.why : `In plain words: ${s.eli5}`,
        s.note && `That line: ${plain && s.noteEli5 ? s.noteEli5 : s.note}`,
        s.code && fence(numbered(s.code)),
        s.also?.length &&
          `Also in this file: ${s.also.map((a) => `${a.name} (line ${a.line})`).join(', ')}.`,
        s.next ? `Next: \`${s.next}\` (walk_step ${s.n + 1}).` : 'That’s the last step.',
        `This step in Bento: ${s.url}`,
      ]
        .filter(Boolean)
        .join('\n\n');
    }
    case 'where_to_change':
      return [...whereText(r, plain), `Open it in Bento: ${r.url}`].filter(Boolean).join('\n\n');
    case 'explain_file': {
      // (what a line's symbols mean is for someone new, and only for the lines shown; the rest is what the file makes)
      const shown = (n) => n.from >= r.code.from && n.from < r.code.from + r.code.lines.length;
      const lesson = (n) => /\bLike [^.]+\.\s*$/.test(n.text);
      const notes = r.notes.filter((n) => !lesson(n) || (plain && shown(n)));
      return [
        `${at(r.p, r.line)} in ${r.repo} (${s_(r.lines, 'line')}${r.used ? `, used by ${s_(r.used, 'file')}` : ''})${r.role ? `: ${r.role}` : ''}.`,
        fence(numbered(r.code)),
        notes.length &&
          `Read from its code:\n${[...notes]
            .sort((x, y) => Math.abs(x.from - r.line) - Math.abs(y.from - r.line))
            .slice(0, 14)
            .sort((x, y) => x.from - y.from)
            .map(
              (n) =>
                `- line ${n.from}${n.to && n.to !== n.from ? `–${n.to}` : ''}: ${plain && n.eli5 ? n.eli5 : n.text}`,
            )
            .join('\n')}`,
        `Open it in Bento: ${r.url}`,
      ]
        .filter(Boolean)
        .join('\n\n');
    }
    case 'daily_puzzle':
      return [
        `Bento Daily #${r.n}: ${r.title} (${r.tier}${r.station ? `, ${r.station}` : ''})`,
        r.picture && `In plain words: ${r.picture}`,
        r.task,
        `Starter code (Python), each line in plain words:\n${fence(r.start.map((l) => (l.plain ? `${l.code.padEnd(36)}# ${l.plain}` : l.code)).join('\n'), 'python')}`,
        r.tests.length && `Examples:\n${r.tests.map((t) => `- ${t.call} → ${t.want}`).join('\n')}`,
        r.hints.length &&
          `Hints, in order (give one at a time, only when asked):\n${r.hints.map((h, i) => `${i + 1}. ${h}`).join('\n')}`,
        `Solve and check it (tests, edge cases, speed) in the browser: ${r.url}`,
      ]
        .filter(Boolean)
        .join('\n\n');
    default:
      return JSON.stringify(r);
  }
}

const DOES = {
  call: 'calls it',
  mention: 'names it',
  import: 'imports it',
  comment: 'in a comment',
};
const s_ = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;
const lined = (x) =>
  `- ${at(x.p, x.line)}${x.in ? ` in \`${x.in}\`` : ''} (${DOES[x.what]}): \`${x.code.replace(/`/g, "'")}\``;

/** "who uses …?", "where is … handled?": the answer first, then what proves it, and how sure Bento is */
function whereText(r, plain) {
  // (how much of the project this answer comes from: said whenever it isn't all of it)
  const read = r.read?.part
    ? 'Bento could only read part of this project, so there may be more than it lists here.'
    : r.read?.files
      ? `Looked up in the whole project (${s_(r.read.files, 'file')}), with no AI.`
      : '';
  const close = r.close?.length
    ? `Close to it: ${r.close.map((c) => `\`${c.name}\` (${at(c.p, c.line)})`).join(', ')}.`
    : '';
  if (r.uses) {
    const u = r.uses;
    if (!u.total) return [`Nothing in ${r.repo}'s code is called \`${u.name}\`.`, close, read];
    const made = u.made
      ? ` It's made at ${at(u.made.p, u.made.line)}.`
      : ' It isn’t made in this project.';
    if (!u.used) return [`Nothing else in ${r.repo} uses \`${u.name}\`.${made}`, read];
    const groups = [
      ['The project’s own code', u.list.filter((x) => x.kind === 'own')],
      ['Tests', u.list.filter((x) => x.kind === 'tests')],
      [
        'Examples, scripts and generated code',
        u.list.filter((x) => x.kind !== 'own' && x.kind !== 'tests'),
      ],
    ];
    const shown = u.list.length;
    return [
      `\`${u.name}\` is named on ${s_(u.used, 'line')} in ${s_(u.files, 'file')} of ${r.repo}, besides where it's made: ${s_(u.own, 'line')} in the project's own code, ${u.tests} in tests.${made}`,
      ...groups.map(([name, xs]) => xs.length && `${name}:\n${xs.map(lined).join('\n')}`),
      shown < u.used && `(The first ${shown} of ${u.used}.)`,
      u.madeIn > 1 &&
        `${u.madeIn} things here share this name, so some lines may mean another one: check the file before changing them.`,
      u.docs > 0 && `Its docs name it on ${s_(u.docs, 'more line')}.`,
      read,
    ];
  }
  if (r.steps.length)
    return [
      plain && `In plain words: ${r.picture}`,
      `Where “${r.subject || r.question}” is handled in ${r.repo}, step by step:`,
      r.steps
        .map((s) => `${s.n}. ${s.title} ${at(s.p, s.line)}${s.code ? `\n${fence(s.code)}` : ''}`)
        .join('\n'),
      read,
    ];
  const found = r.found?.length ? r.found : r.matches || [];
  if (!found.length)
    return [
      `Bento found nothing in ${r.repo} for “${r.question}”. Try the words it shows on screen, or a function’s name.`,
      close,
      read,
    ];
  const place = (f) =>
    `${f.name ? `\`${f.name}\`, ` : ''}${at(f.p, f.line)}${f.code?.lines ? `\n${fence(numbered(f.code))}` : f.code ? `\n${fence(f.code)}` : ''}${f.proof ? `\nFurther in, line ${f.proof.line}: \`${f.proof.code.replace(/`/g, "'")}\`` : ''}`;
  const [first, ...rest] = found;
  return [
    r.status === 'named'
      ? `It's here: ${place(first)}`
      : r.status === 'unsure'
        ? `Bento isn’t sure about this one${r.missing?.length ? `: ${r.missing.map((w) => `“${w}”`).join(' and ')} ${r.missing.length === 1 ? 'isn’t' : 'aren’t'} anywhere in this code, so it may not do that at all` : ''}. The closest it found is ${place(first)}`
        : r.status === 'close'
          ? `A few places in ${r.repo} fit “${r.subject || r.question}” about equally, so compare them. First: ${place(first)}`
          : `Best match for “${r.subject || r.question}” in ${r.repo}: ${place(first)}`,
    rest.length &&
      `${r.status === 'named' ? 'Also made with this name' : 'Next best'}:\n\n${rest.map(place).join('\n\n')}`,
    r.also?.length &&
      `Also close: ${r.also.map((a) => `\`${a.name}\` (${at(a.p, a.line)})`).join(', ')}.`,
    r.status !== 'named' &&
      found[0].name &&
      'These are ranked by their names, comments and code, so read the first one before relying on it; to see who uses one, ask “who uses <its name>”.',
    read,
  ];
}

const argRepo = (args) => {
  const full = engine.repoOf(args?.repo);
  if (!full)
    throw new engine.BentoError(
      'Give a public GitHub project as owner/name, e.g. expressjs/express.',
      'badrepo',
    );
  return full;
};

/** run one tool: the AI's text, the card's data */
export async function callTool(name, args = {}) {
  let r;
  let carry = null; // what only the card needs: the rest of the walk and its files, so moving on is instant
  if (name === 'take_apart') ({ answer: r, carry } = await engine.takeApart(argRepo(args)));
  else if (name === 'walk_step')
    ({ answer: r, carry } = await engine.walkStep(argRepo(args), args.step));
  else if (name === 'where_to_change') {
    const q = (typeof args.question === 'string' ? args.question : '').trim().slice(0, 300);
    if (!q)
      throw new engine.BentoError(
        'This needs a question: what to look for, e.g. "the Sign In button", "how cookies are set" or "who uses parseCookie".',
        'noquestion',
      );
    r = await engine.whereToChangeIn(argRepo(args), q);
  } else if (name === 'explain_file')
    r = await engine.explainFile(argRepo(args), args.path, args.line);
  else if (name === 'daily_puzzle') r = engine.dailyPuzzle(args.n);
  else throw new RpcError(-32602, `No tool named ${name}`);
  // (plain pictures first unless asked for real terms; the card starts the same way)
  const plain = args.eli5 !== false;
  const data = { ...r, eli5: plain };
  return {
    content: [{ type: 'text', text: textOf(r, plain) }],
    structuredContent: data,
    // (_meta goes to the card and not to the AI, so it costs no one any tokens)
    ...(carry ? { _meta: { 'bento/carry': carry } } : {}),
  };
}

export class RpcError extends Error {
  /** @param {number} code @param {string} message */
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/**
 * One JSON-RPC message in, its answer out (null for a notification).
 * @param {any} msg @param {{ card: () => string }} ctx
 */
export async function handle(msg, ctx) {
  const reply = (result) => ({ jsonrpc: '2.0', id: msg.id, result });
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string')
    return {
      jsonrpc: '2.0',
      id: msg?.id ?? null,
      error: { code: -32600, message: 'Invalid request' },
    };
  const isNote = msg.id === undefined || msg.id === null;
  if (isNote) return null; // (nobody is waiting for an answer, so there's nothing to work out)
  try {
    switch (msg.method) {
      case 'initialize': {
        const asked = msg.params?.protocolVersion;
        return reply({
          protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
          capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
          serverInfo: {
            name: 'bento',
            title: 'Bento',
            version: VERSION,
            websiteUrl: engine.SITE,
            // (a PNG first: some chat apps can't show an .ico)
            icons: [
              {
                src: `${engine.SITE}/img/apple-touch-icon.png`,
                mimeType: 'image/png',
                sizes: ['180x180'],
              },
              { src: `${engine.SITE}/img/icon-96.png`, mimeType: 'image/png', sizes: ['96x96'] },
              { src: `${engine.SITE}/favicon.ico`, mimeType: 'image/x-icon' },
            ],
          },
          instructions: INSTRUCTIONS,
        });
      }
      case 'ping':
        return reply({});
      case 'tools/list':
        return reply({ tools: TOOLS });
      case 'tools/call': {
        try {
          return reply(await callTool(msg.params?.name, msg.params?.arguments || {}));
        } catch (e) {
          if (e instanceof RpcError) throw e;
          // (a fault of Bento's own: in the server's log, without what was asked)
          if (!(e instanceof engine.BentoError)) console.error(msg.params?.name, e);
          // (a project that can't be read is an answer, not a broken server: the AI says so)
          const why =
            e instanceof engine.BentoError
              ? e.message
              : 'Bento couldn’t read that just now. Try again in a minute.';
          return reply({
            content: [{ type: 'text', text: why }],
            structuredContent: { kind: 'error', message: why },
            isError: true,
          });
        }
      }
      case 'resources/list':
        return reply({
          resources: [
            {
              uri: CARD_URI,
              name: 'Bento card',
              mimeType: CARD_MIME,
              description: 'The card Bento’s answers show in the chat.',
            },
          ],
        });
      case 'resources/templates/list':
        return reply({ resourceTemplates: [] });
      case 'resources/read': {
        if (msg.params?.uri !== CARD_URI) throw new RpcError(-32602, 'No such resource');
        return reply({
          contents: [
            {
              uri: CARD_URI,
              mimeType: CARD_MIME,
              text: ctx.card(),
              _meta: {
                ui: {
                  prefersBorder: false,
                  csp: {
                    connectDomains: [],
                    resourceDomains: ['https://avatars.githubusercontent.com'],
                  },
                },
                'openai/widgetDescription':
                  'Shows what Bento read from the code: a project’s parts and its walk, the lines behind a feature, or today’s puzzle.',
                'openai/widgetPrefersBorder': false,
                'openai/widgetCSP': {
                  connect_domains: [],
                  resource_domains: ['https://avatars.githubusercontent.com'],
                },
              },
            },
          ],
        });
      }
      case 'prompts/list':
        return reply({ prompts: [] });
      default:
        throw new RpcError(-32601, `Method not found: ${msg.method}`);
    }
  } catch (e) {
    if (!(e instanceof RpcError)) console.error(msg.method, e);
    return {
      jsonrpc: '2.0',
      id: msg.id,
      error: {
        code: e instanceof RpcError ? e.code : -32603,
        message: e instanceof RpcError ? e.message : 'Internal error',
      },
    };
  }
}

/**
 * An HTTP request to /mcp, as a Fetch API Request → Response (Vercel, Cloudflare, Deno and dev.mjs all speak it).
 * @param {Request} req @param {{ card: () => string }} ctx
 */
export async function serve(req, ctx) {
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'POST, GET, OPTIONS',
    'access-control-allow-headers':
      'content-type, accept, mcp-protocol-version, mcp-session-id, authorization',
    'access-control-expose-headers': 'mcp-session-id, mcp-protocol-version',
  };
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const pack = /^\/pack\/([\w.-]+\/[\w.-]+)$/.exec(new URL(req.url).pathname);
  if (pack && (req.method === 'GET' || req.method === 'HEAD')) return servePack(pack[1]);
  // (no server-sent stream to open: every answer comes back with its request)
  if (req.method !== 'POST')
    return new Response(
      JSON.stringify({ name: 'Bento MCP', mcp: 'POST JSON-RPC here', site: engine.SITE }),
      {
        status: 405,
        headers: { ...cors, 'content-type': 'application/json', allow: 'POST, OPTIONS' },
      },
    );
  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json(
      { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } },
      { status: 400, headers: cors },
    );
  }
  const many = Array.isArray(body);
  if (many && (!body.length || body.length > MAX_BATCH))
    return Response.json(
      {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: `A batch holds 1 to ${MAX_BATCH} messages` },
      },
      { status: 400, headers: cors },
    );
  const answers = (await Promise.all((many ? body : [body]).map((m) => handle(m, ctx)))).filter(
    Boolean,
  );
  if (!answers.length) return new Response(null, { status: 202, headers: cors });
  return Response.json(many ? answers : answers[0], { headers: cors });
}

// A project's pack, kept by the CDN for a day (and served while a newer one is made): engine.js packOf asks for it
// here, so however many people open a project, its code is read about once a day.
async function servePack(name) {
  const keep = (secs, stale = 0) => ({
    'cache-control': 'public, max-age=0',
    'vercel-cdn-cache-control': `max-age=${secs}${stale ? `, stale-while-revalidate=${stale}` : ''}`,
  });
  const full = engine.repoOf(name);
  if (!full)
    return Response.json(
      { why: 'badrepo', message: 'No such project.' },
      { status: 404, headers: keep(3600) },
    );
  try {
    const made = await engine.makePack(full);
    return Response.json(made, { headers: made.thin ? keep(900) : keep(86400, 6 * 86400) });
  } catch (e) {
    if (!(e instanceof engine.BentoError)) throw e;
    // (a project that isn't there stays gone for a few minutes; "GitHub is busy" is never kept)
    const gone = e.why === '404' || e.why === 'empty' || e.why === 'private';
    return Response.json(
      { why: e.why, message: e.message },
      { status: gone ? 404 : 503, headers: gone ? keep(300) : { 'cache-control': 'no-store' } },
    );
  }
}
