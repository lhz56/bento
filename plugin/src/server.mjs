// Bento's page, served by this computer to itself: 127.0.0.1 only, and only to a browser you opened it in from your
// agent or terminal (a key in the link becomes a cookie). It reads projects and never changes one.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import * as store from './store.mjs';
import * as work from './work.mjs';

export const VERSION = process.env.BENTO_V || '0.1.0';
const INFO = path.join(store.HOME, 'server.json');
const PORT = Number(process.env.BENTO_PORT) || 4747;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png' };
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const same = (a, b) => {
  const [x, y] = [Buffer.from(String(a || '')), Buffer.from(String(b || ''))];
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

const cookieOf = (req) => /(?:^|;\s*)bento=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
const OLD = '<!doctype html><meta charset="utf-8"><title>Bento</title><body style="font:18px/1.5 system-ui;display:grid;place-items:center;height:90vh;background:#fbf8f3;color:#1f1b16"><p style="max-width:26em;text-align:center">Open Bento from your agent, so it knows it’s you.<br>In Claude Code: <b>/bento:open</b></p>';
// a link works for a day; the cookie it leaves works from then on
const pass = (key, at = Date.now()) => {
  const t = Math.floor(at / 1000).toString(36);
  return `${t}-${crypto.createHmac('sha256', key).update(t).digest('base64url').slice(0, 22)}`;
};
const passes = (key, k) => {
  const t = String(k).split('-')[0];
  const at = parseInt(t, 36) * 1000;
  return same(k, pass(key, at)) && Date.now() - at < 26 * 3600_000 && at < Date.now() + 60_000;
};

export function serve({ ui, port = PORT, idle = 6 * 3600_000 }) {
  // (one key for good, so a link from yesterday still opens)
  const keyFile = path.join(store.HOME, 'key');
  let key = '';
  try {
    key = fs.readFileSync(keyFile, 'utf8').trim();
  } catch {}
  if (!/^[\w-]{30,}$/.test(key)) {
    key = crypto.randomBytes(24).toString('base64url');
    fs.mkdirSync(store.HOME, { recursive: true, mode: 0o700 });
    fs.writeFileSync(keyFile, key, { mode: 0o600 });
  }
  let last = Date.now();
  const live = new Set();
  const server = http.createServer(async (req, res) => {
    last = Date.now();
    const send = (status, body, type = 'application/json', more = {}) => {
      res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': CSP, ...more });
      res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };
    try {
      // (a website that points its own name at this computer is turned away here)
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) return send(403, 'No.', 'text/plain');
      const url = new URL(req.url, `http://${req.headers.host}`);
      if (url.pathname === '/health') return send(200, { bento: VERSION });
      const k = url.searchParams.get('k');
      if (k != null) {
        if (!passes(key, k) && !same(cookieOf(req), key)) return send(403, OLD, 'text/html; charset=utf-8');
        url.searchParams.delete('k');
        return send(302, '', 'text/plain', { location: url.pathname + url.search, 'set-cookie': `bento=${key}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000` });
      }
      if (!same(cookieOf(req), key)) return send(403, OLD, 'text/html; charset=utf-8');
      const from = req.headers['sec-fetch-site'];
      if (from && !['same-origin', 'none'].includes(from) && url.pathname.startsWith('/api/')) return send(403, { error: 'No.' });
      if (!url.pathname.startsWith('/api/')) {
        const p = path.normalize(url.pathname);
        const file = /\.[a-z0-9]+$/.test(p) ? path.join(ui, p) : path.join(ui, 'index.html');
        if (!file.startsWith(ui) || !fs.existsSync(file)) return send(404, 'Not here.', 'text/plain');
        return send(200, fs.readFileSync(file), TYPES[path.extname(file)] || 'application/octet-stream');
      }
      const parts = url.pathname.slice(5).split('/').map(decodeURIComponent);
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        if (req.headers['x-bento'] !== '1') return send(403, { error: 'No.' });
        const pic = parts[0] === 'p' && parts[2] === 'picture';
        const bits = [];
        let size = 0;
        for await (const c of req) if ((size += c.length) > (pic ? 600_000 : 20_000)) return send(413, { error: 'Too long.' });
          else bits.push(c);
        const body = Buffer.concat(bits);
        if (pic) {
          // (its city, as it looked last time: for the list of your projects)
          if (!store.project(parts[1]) || body.toString('latin1', 0, 4) !== 'RIFF' || !/^(day|night)$/.test(parts[3])) return send(400, { error: 'No.' });
          fs.writeFileSync(path.join(store.folderOf(parts[1]), `${parts[3]}.webp`), body, { mode: 0o600 });
          return send(200, { ok: true });
        }
        const data = body.length ? JSON.parse(body.toString('utf8')) : {};
        if (parts[0] === 'p' && parts[2] === 'forget') return store.forget(parts[1]), send(200, { ok: true });
        if (parts[0] === 'p' && parts[2] === 'tell') {
          const p = store.project(parts[1]);
          if (!p) return send(404, { error: 'No such project.' });
          store.writeJson(path.join(store.folderOf(p.id), 'note.json'), { at: Date.now(), text: String(data.text || '').slice(0, 3000) });
          return send(200, { ok: true });
        }
        return send(404, { error: 'Not here.' });
      }
      if (parts[0] === 'live') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
        res.write(': hi\n\n');
        live.add(res);
        req.on('close', () => live.delete(res));
        return;
      }
      if (parts[0] === 'projects')
        return send(200, store.projects().map((p) => ({ id: p.id, name: p.name, root: p.root, at: p.at, turns: p.turns || 0, last: work.turnsOf(p.id).at(-1) || null, mark: store.readJson(path.join(store.folderOf(p.id), 'mark.json')), day: drawn(p.id, 'day'), night: drawn(p.id, 'night') })));
      if (parts[0] === 'p') {
        const id = parts[1];
        if (!store.project(id)) return send(404, { error: 'No such project.' });
        if (!parts[2]) {
          const v = await work.view(id);
          // (its skyline, for the list of projects)
          store.writeJson(path.join(store.folderOf(id), 'mark.json'), work.skyline(v.files));
          return send(200, v);
        }
        if (parts[2] === 't') {
          const n = Number(parts[3]);
          if (parts[4] === 'patch') return send(200, (await work.patch(id, n, url.searchParams.get('p') || '')) || {});
          const t = store.turn(id, n);
          return t ? send(200, t) : send(404, { error: 'That one isn’t kept any more.' });
        }
        if (parts[2] === 'picture' && /^(day|night)$/.test(parts[3])) {
          const f = path.join(store.folderOf(id), `${parts[3]}.webp`);
          return fs.existsSync(f) ? send(200, fs.readFileSync(f), 'image/webp') : send(404, 'None yet.', 'text/plain');
        }
        if (parts[2] === 'file') return send(200, { text: await work.fileNow(id, url.searchParams.get('p') || '') });
      }
      return send(404, { error: 'Not here.' });
    } catch (e) {
      send(500, { error: String(e?.message || e).slice(0, 300) });
    }
  });
  server.keepAliveTimeout = 5000;
  // tell the open pages when a project moves on
  let seen = '';
  const tick = setInterval(() => {
    if (live.size) {
      last = Date.now();
      const now = store.projects().map((p) => `${p.id}:${store.turnIds(p.id).at(-1) ?? ''}:${mtime(p.id)}`).join('|');
      if (seen && now !== seen) for (const r of live) r.write(`data: ${JSON.stringify({ at: Date.now() })}\n\n`);
      seen = now;
    } else seen = '';
    if (Date.now() - last > idle) stop();
  }, 700);
  const stop = () => {
    clearInterval(tick);
    if (store.readJson(INFO)?.pid === process.pid) fs.rmSync(INFO, { force: true });
    server.close();
    for (const r of live) r.end();
    setTimeout(() => process.exit(0), 200).unref();
  };
  return new Promise((resolve, reject) => {
    let p = port;
    server.on('error', (e) => {
      if (/** @type {any} */ (e).code === 'EADDRINUSE' && p < port + 20) server.listen(++p, '127.0.0.1');
      else reject(e);
    });
    server.on('listening', () => {
      store.writeJson(INFO, { port: p, pid: process.pid, v: VERSION, at: Date.now() });
      resolve({ port: p, key, stop, server });
    });
    server.listen(p, '127.0.0.1');
  });
}
const drawn = (id, k) => {
  try {
    return Math.round(fs.statSync(path.join(store.folderOf(id), `${k}.webp`)).mtimeMs);
  } catch {
    return 0;
  }
};
const mtime = (id) => {
  const n = store.turnIds(id).at(-1);
  try {
    return fs.statSync(path.join(store.folderOf(id), 'turns', `${n}.json`)).mtimeMs;
  } catch {
    return 0;
  }
};
/** is a server up, and ours? @returns {Promise<null | { port: number }>} */
async function up() {
  const i = store.readJson(INFO);
  if (!i?.port) return null;
  try {
    const r = await fetch(`http://127.0.0.1:${i.port}/health`, { signal: AbortSignal.timeout(500) });
    const j = await r.json();
    if (j.bento === VERSION) return i;
    // an older Bento is still running: let the new one take over
    try {
      process.kill(i.pid);
    } catch {}
  } catch {}
  return null;
}
/** makes sure the page can be opened, and gives the link to a place in it */
export async function link(where = '/', self) {
  let i = await up();
  if (!i) {
    const child = spawn(process.execPath, [self, 'serve'], { detached: true, stdio: 'ignore', env: process.env, windowsHide: true });
    child.unref();
    for (let n = 0; n < 60 && !i; n++) {
      await new Promise((r) => setTimeout(r, 60));
      i = await up();
    }
  }
  if (!i) throw new Error('Bento couldn’t open its page.');
  const key = fs.readFileSync(path.join(store.HOME, 'key'), 'utf8').trim();
  return `http://127.0.0.1:${i.port}${where}?k=${pass(key)}`;
}
export function openBrowser(url) {
  if (process.env.BENTO_NO_OPEN) return;
  const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]] : ['xdg-open', [url]];
  const c = spawn(cmd, args, { detached: true, stdio: 'ignore' });
  c.on('error', () => {});
  c.unref();
}
