// The Bento MCP server on this computer, for trying it: http://localhost:8787/mcp (and the card at /card.html).
//   node build.mjs && node dev.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './server.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const card = () => fs.readFileSync(path.join(here, 'dist/card.html'), 'utf8');
const port = Number(process.env.PORT || 8787);

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    if (url.pathname === '/card.html' || url.pathname.startsWith('/harness')) {
      const f =
        url.pathname === '/card.html'
          ? path.join(here, 'dist/card.html')
          : path.join(here, 'harness', url.pathname.replace('/harness', '') || 'index.html');
      if (!fs.existsSync(f)) return res.writeHead(404).end();
      res.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html' });
      return res.end(fs.readFileSync(f));
    }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const answer = await serve(
      new Request(url, { method: req.method, headers: req.headers, body }),
      { card },
    );
    res.writeHead(answer.status, Object.fromEntries(answer.headers));
    res.end(Buffer.from(await answer.arrayBuffer()));
  })
  .listen(port, () => console.log(`Bento MCP on http://localhost:${port}/mcp`));
