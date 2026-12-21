// Builds the Bento MCP server for hosting: the card (card/ → one self-contained HTML page) and the server with the
// engine and everything it reads, bundled into one file for a Vercel function (deploy/api/mcp.js).
//   node build.mjs            → dist/card.html and deploy/
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = (...p) => path.join(here, ...p);

// 1. the card: its script and style inlined into one page (a host loads it with no network)
const js = await build({
  entryPoints: [out('card/card.js')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2020',
  write: false,
  legalComments: 'none',
});
const css = fs.readFileSync(out('card/card.css'), 'utf8');
const script = js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const card = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Bento</title><style>${css}</style></head>
<body><div id="bento" aria-live="polite"></div><script>${script}</script></body></html>`;
fs.mkdirSync(out('dist'), { recursive: true });
fs.writeFileSync(out('dist/card.html'), card);

// 2. the server, for Vercel: one function at /mcp (the card is built into it)
// (deploy/.vercel, the link to the Vercel project, stays)
fs.rmSync(out('deploy/api'), { recursive: true, force: true });
fs.mkdirSync(out('deploy/api'), { recursive: true });
await build({
  entryPoints: [out('api/mcp.js')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: out('deploy/api/mcp.js'),
  define: {
    'process.env.BENTO_CARD': JSON.stringify(card),
    'process.env.BENTO_SELF': JSON.stringify('https://bento-mcp.vercel.app'),
  },
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
  logLevel: 'warning',
});
fs.writeFileSync(
  out('deploy/vercel.json'),
  JSON.stringify(
    {
      rewrites: [
        { source: '/mcp', destination: '/api/mcp' },
        { source: '/', destination: '/api/mcp' },
        { source: '/pack/:owner/:name', destination: '/api/mcp' },
        { source: '/.well-known/openai-apps-challenge', destination: '/api/mcp' },
      ],
      functions: { 'api/mcp.js': { maxDuration: 60 } },
    },
    null,
    2,
  ),
);
fs.writeFileSync(
  out('deploy/package.json'),
  JSON.stringify({ name: 'bento-mcp', private: true, type: 'module' }, null, 2),
);
const kb = (f) => `${Math.round(fs.statSync(f).size / 1024)} KB`;
console.log(`card ${kb(out('dist/card.html'))} · server ${kb(out('deploy/api/mcp.js'))}`);
