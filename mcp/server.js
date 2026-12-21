// Bento as an MCP server, for ChatGPT (as an app), Claude (as a connector) and any MCP client: take apart a public
// repo, walk it a step at a time, find where to change something, read a file at a line, and today's puzzle. Each
// answer is plain text the AI reads and a card the chat can show (MCP Apps: the ui://bento/card.html resource, made
// by build.mjs from card/). There is no AI here: the answers come from Bento's own reading of the code (engine.js).
//
// It speaks MCP's Streamable HTTP without sessions: every POST is one JSON-RPC message (or a batch) and gets its
// answer as JSON. handle() is the whole protocol; api/mcp.js and dev.mjs only carry requests to it.
import * as engine from './engine.js';

export const VERSION = '1.0.0';
const PROTOCOLS = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
export const CARD_URI = 'ui://bento/card.html';
export const CARD_MIME = 'text/html;profile=mcp-app';

const INSTRUCTIONS = [
  'Bento reads public GitHub projects with no AI and answers with facts from the code: what a project is, where it starts, its main parts, a short walk through the files that matter, the exact lines behind a feature, and a daily coding puzzle.',
  'Use take_apart first for any "how does <repo> work / where do I start reading" question, then walk_step to go through it a step at a time. Use where_to_change when someone asks where something in a project is handled or would be changed. Use explain_file for a file (and line) they name. Use daily_puzzle when they want something to practise.',
  'Each result shows a card to the user; add your own explanation in plain words, quoting the lines Bento found. Bento only reads public repos by name: never send private code or secrets to it.',
].join('\n\n');

const REPO_ARG = {
  type: 'string',
  description:
    'A public GitHub project: "owner/name" or its github.com URL, e.g. "expressjs/express".',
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
      'Read a public GitHub repo and show what it is, where it starts, its main parts, the tools it is built with, and a short walk (3–5 files, in order) through the code that matters, opened at the first step. Use it whenever someone wants to understand, learn from or start reading a codebase.',
    inputSchema: {
      type: 'object',
      properties: { repo: REPO_ARG },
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
      'One step of the walk through a repo (from take_apart): the file, the line that matters, what that line makes, and why this file is on the walk. Step 1 is where the project starts.',
    inputSchema: {
      type: 'object',
      properties: {
        repo: REPO_ARG,
        step: { type: 'integer', minimum: 1, maximum: 5, description: 'Which step, 1 to 5.' },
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
      'Today’s Bento puzzle, the same one for everyone: a short coding problem with working starter code (each line in plain words), example tests and hints, and a link to solve and check it in the browser. Give hints, not the answer, unless asked.',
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
const fence = (code, lang = '') => `\`\`\`${lang}\n${code}\n\`\`\``;
const numbered = (c) =>
  c ? c.lines.map((l, i) => `${String(c.from + i).padStart(4)}  ${l}`).join('\n') : '';

function textOf(r) {
  switch (r.kind) {
    case 'take_apart':
      return [
        `# ${r.repo}${r.stars != null ? ` (${r.stars.toLocaleString('en-US')} stars)` : ''}`,
        r.summary,
        r.starts && `Starts at \`${r.starts.p}\`${r.starts.line ? `, line ${r.starts.line}` : ''}.`,
        r.parts.length &&
          `Main parts: ${r.parts.map((p) => `${p.area} (${p.files} files, ${p.lines} lines, mainly \`${p.top}\`)`).join('; ')}.`,
        r.tools.length && `Built with: ${r.tools.join(', ')}.`,
        r.walk.length &&
          `A walk through it, in order:\n${r.walk.map((s) => `${s.n}. \`${s.p}\`: ${s.why}`).join('\n')}`,
        r.first?.code &&
          `Step 1, \`${r.first.p}\` at line ${r.first.line}${r.first.note ? ` (${r.first.note})` : ''}:\n${fence(numbered(r.first.code))}`,
        `${r.note} Open it in Bento: ${r.url}`,
      ]
        .filter(Boolean)
        .join('\n\n');
    case 'walk_step': {
      const s = r.step;
      return [
        `Step ${s.n} of ${s.of} in ${r.repo}: \`${s.p}\`, line ${s.line}.`,
        s.why,
        s.note && `That line: ${s.note}`,
        s.code && fence(numbered(s.code)),
        s.next ? `Next: \`${s.next}\` (walk_step ${s.n + 1}).` : 'That’s the last step.',
        `This step in Bento: ${s.url}`,
      ]
        .filter(Boolean)
        .join('\n\n');
    }
    case 'where_to_change':
      if (r.steps.length)
        return [
          `Where “${r.subject || r.question}” is handled in ${r.repo}, step by step:`,
          r.steps
            .map(
              (s) =>
                `${s.n}. ${s.title} \`${s.p}\`${s.line ? `:${s.line}` : ''}${s.code ? `\n${fence(s.code)}` : ''}`,
            )
            .join('\n'),
          `Follow it in Bento: ${r.url}`,
        ].join('\n\n');
      if (r.found?.length || r.matches?.length)
        return [
          `Places in ${r.repo}'s code that define “${r.subject || r.question}”:`,
          (r.found?.length ? r.found : r.matches)
            .map(
              (f) =>
                `- \`${f.p}\`:${f.line}${f.code?.lines ? `\n${fence(numbered(f.code))}` : f.code ? `\n${fence(f.code)}` : ''}`,
            )
            .join('\n'),
        ].join('\n\n');
      return `Bento found nothing in ${r.repo} for “${r.question}”. Try the words it shows on screen, or a function’s name.`;
    case 'explain_file':
      return [
        `\`${r.p}\` in ${r.repo} (${r.lines} lines${r.used ? `, ${r.used} files use it` : ''}), at line ${r.line}:`,
        fence(numbered(r.code)),
        r.notes.length &&
          `Read from its code:\n${r.notes.map((n) => `- line ${n.from}${n.to && n.to !== n.from ? `–${n.to}` : ''}: ${n.text}`).join('\n')}`,
        `Open it in Bento: ${r.url}`,
      ]
        .filter(Boolean)
        .join('\n\n');
    case 'daily_puzzle':
      return [
        `Bento Daily #${r.n}: ${r.title} (${r.tier})`,
        r.task,
        `Starter code (Python), each line in plain words:\n${fence(r.start.map((l) => (l.plain ? `${l.code.padEnd(36)}# ${l.plain}` : l.code)).join('\n'), 'python')}`,
        r.tests.length && `Examples:\n${r.tests.map((t) => `- ${t.call} → ${t.want}`).join('\n')}`,
        r.hints.length &&
          `Hints, in order (give one at a time):\n${r.hints.map((h, i) => `${i + 1}. ${h}`).join('\n')}`,
        `Solve and check it (tests, edge cases, speed) in the browser: ${r.url}`,
      ]
        .filter(Boolean)
        .join('\n\n');
    default:
      return JSON.stringify(r);
  }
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
  if (name === 'take_apart') r = await engine.takeApart(argRepo(args));
  else if (name === 'walk_step') r = await engine.walkStep(argRepo(args), args.step);
  else if (name === 'where_to_change') {
    const q = String(args.question || '')
      .trim()
      .slice(0, 300);
    if (!q)
      throw new engine.BentoError('Say what to look for, e.g. "the Sign In button".', 'noquestion');
    r = await engine.whereToChangeIn(argRepo(args), q);
  } else if (name === 'explain_file')
    r = await engine.explainFile(argRepo(args), args.path, args.line);
  else if (name === 'daily_puzzle') r = engine.dailyPuzzle(args.n);
  else throw new RpcError(-32602, `No tool named ${name}`);
  return { content: [{ type: 'text', text: textOf(r) }], structuredContent: r };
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
            icons: [{ src: `${engine.SITE}/favicon.ico`, mimeType: 'image/x-icon' }],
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
        if (isNote) return null;
        throw new RpcError(-32601, `Method not found: ${msg.method}`);
    }
  } catch (e) {
    if (isNote) return null;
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
  // (no server-sent stream to open: every answer comes back with its request)
  if (req.method !== 'POST')
    return new Response(
      JSON.stringify({ name: 'Bento MCP', mcp: 'POST JSON-RPC here', site: engine.SITE }),
      {
        status: req.method === 'GET' ? 405 : 405,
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
  const answers = (await Promise.all((many ? body : [body]).map((m) => handle(m, ctx)))).filter(
    Boolean,
  );
  if (!answers.length) return new Response(null, { status: 202, headers: cors });
  return Response.json(many ? answers : answers[0], { headers: cors });
}
