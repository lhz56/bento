// Bento's page, served by this computer to itself: 127.0.0.1 only, and only to a browser you opened it in from your
// agent or terminal (a key in the link becomes a cookie). It reads projects and never changes one.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import * as store from './store.mjs';
import * as work from './work.mjs';
import { drop, keep, offers } from './memory.mjs';

export const VERSION = process.env.BENTO_V || '0.1.0';
const INFO = path.join(store.HOME, 'server.json');
const PORT = Number(process.env.BENTO_PORT) || 4747;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.png': 'image/png',
};
const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const same = (a, b) => {
  const [x, y] = [Buffer.from(String(a || '')), Buffer.from(String(b || ''))];
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

const cookieOf = (req) => /(?:^|;\s*)bento=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
const OLD =
  '<!doctype html><meta charset="utf-8"><title>Bento</title><body style="font:18px/1.5 system-ui;display:grid;place-items:center;height:90vh;background:#fbf8f3;color:#1f1b16"><p style="max-width:26em;text-align:center">Open Bento from your agent, so it knows it’s you.<br>In Claude Code: <b>/bento:open</b></p>';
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

/**
 * @param {{ ui: string, port?: number, idle?: number, own?: boolean }} opt `own`: for the Bento app alone. It has a key
 *   of its own for as long as the app is open, nobody else is told where it is, and it stays up.
 */
export function serve({ ui, port = PORT, idle = 6 * 3600_000, own = false }) {
  store.settle();
  // (one key for good, so a link from yesterday still opens)
  const keyFile = path.join(store.HOME, 'key');
  let key = '';
  try {
    key = fs.readFileSync(keyFile, 'utf8').trim();
  } catch {}
  if (own) key = crypto.randomBytes(24).toString('base64url');
  else if (!/^[\w-]{30,}$/.test(key)) {
    key = crypto.randomBytes(24).toString('base64url');
    fs.mkdirSync(store.HOME, { recursive: true, mode: 0o700 });
    fs.writeFileSync(keyFile, key, { mode: 0o600 });
  }
  let last = Date.now();
  const live = new Set();
  const server = http.createServer(async (req, res) => {
    last = Date.now();
    const send = (status, body, type = 'application/json', more = {}) => {
      res.writeHead(status, {
        'content-type': type,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
        'content-security-policy': CSP,
        ...more,
      });
      res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };
    try {
      // (a website that points its own name at this computer is turned away here)
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || ''))
        return send(403, 'No.', 'text/plain');
      const url = new URL(req.url, `http://${req.headers.host}`);
      if (url.pathname === '/health') return send(200, { bento: VERSION });
      // (the app passes its page's requests on with the key itself: no website can add that)
      const trusted = own && same(req.headers['x-bento-key'], key);
      if (own && !trusted) return send(403, 'No.', 'text/plain');
      const k = own ? null : url.searchParams.get('k');
      if (k != null) {
        if (!passes(key, k) && !same(cookieOf(req), key))
          return send(403, OLD, 'text/html; charset=utf-8');
        url.searchParams.delete('k');
        return send(302, '', 'text/plain', {
          location: url.pathname + url.search,
          'set-cookie': `bento=${key}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000`,
        });
      }
      if (!trusted && !same(cookieOf(req), key)) return send(403, OLD, 'text/html; charset=utf-8');
      const from = req.headers['sec-fetch-site'];
      if (
        !trusted &&
        from &&
        !['same-origin', 'none'].includes(from) &&
        url.pathname.startsWith('/api/')
      )
        return send(403, { error: 'No.' });
      if (!url.pathname.startsWith('/api/')) {
        const p = path.normalize(url.pathname);
        const file = /\.[a-z0-9]+$/.test(p) ? path.join(ui, p) : path.join(ui, 'index.html');
        if (!file.startsWith(ui) || !fs.existsSync(file))
          return send(404, 'Not here.', 'text/plain');
        return send(
          200,
          fs.readFileSync(file),
          TYPES[path.extname(file)] || 'application/octet-stream',
        );
      }
      const parts = url.pathname.slice(5).split('/').map(decodeURIComponent);
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        if (req.headers['x-bento'] !== '1') return send(403, { error: 'No.' });
        const pic = parts[0] === 'p' && parts[2] === 'picture';
        const bits = [];
        let size = 0;
        for await (const c of req)
          if ((size += c.length) > (pic ? 600_000 : 20_000))
            return send(413, { error: 'Too long.' });
          else bits.push(c);
        const body = Buffer.concat(bits);
        if (pic) {
          // (its city, as it looked last time: for the list of your projects)
          if (
            !store.project(parts[1]) ||
            body.toString('latin1', 0, 4) !== 'RIFF' ||
            !/^(day|night)$/.test(parts[3])
          )
            return send(400, { error: 'No.' });
          fs.writeFileSync(path.join(store.folderOf(parts[1]), `city-${parts[3]}.webp`), body, {
            mode: 0o600,
          });
          return send(200, { ok: true });
        }
        const data = body.length ? JSON.parse(body.toString('utf8')) : {};
        if (parts[0] === 'read') {
          if (!/^(plain|code)$/.test(data.read)) return send(400, { error: 'No.' });
          store.readAs(data.read);
          return send(200, { read: store.reading() });
        }
        if (parts[0] === 'p' && parts[2] === 'forget')
          return (store.forget(parts[1]), send(200, { ok: true }));
        if (parts[0] === 'p' && parts[2] === 'tell') {
          const p = store.project(parts[1]);
          if (!p) return send(404, { error: 'No such project.' });
          store.writeJson(path.join(store.folderOf(p.id), 'note.json'), {
            at: Date.now(),
            text: String(data.text || '').slice(0, 3000),
          });
          return send(200, {
            ok: true,
            carried: carries(),
          });
        }
        // a rule of yours: one press on a change, and one to take it back
        if (parts[0] === 'p' && (parts[2] === 'keep' || parts[2] === 'drop')) {
          const p = store.project(parts[1]);
          if (!p) return send(404, { error: 'No such project.' });
          const rule =
            parts[2] === 'keep'
              ? await keep(p.id, {
                  n: Number(data.n),
                  card: String(data.card),
                  side: data.side === 'was' ? 'was' : 'now',
                })
              : drop(p.id, String(data.rule));
          return send(200, { rule: rule?.id, rules: work.rulesOf(p.id), carried: carries() });
        }
        return send(404, { error: 'Not here.' });
      }
      if (parts[0] === 'live') {
        res.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-store',
          connection: 'keep-alive',
        });
        res.write(': hi\n\n');
        // (from this moment on, so nothing between the page opening and the first look is missed)
        seen ??= stateOf(store.projects());
        live.add(res);
        req.on('close', () => live.delete(res));
        return;
      }
      if (parts[0] === 'projects')
        return send(
          200,
          store.projects().map((p) => ({
            id: p.id,
            name: p.name,
            copy: p.copy,
            now: work.working(p.id),
            root: p.root,
            at: p.at,
            turns: p.turns || 0,
            last: work.turnsOf(p.id).at(-1) || null,
            mark: store.readJson(path.join(store.folderOf(p.id), 'mark.json')),
            day: drawn(p.id, 'day'),
            night: drawn(p.id, 'night'),
          })),
        );
      if (parts[0] === 'p') {
        const id = parts[1];
        if (!store.project(id)) return send(404, { error: 'No such project.' });
        if (!parts[2]) {
          // (met for the first time: its last change is here already, so there's something real to see)
          if (!store.turnIds(id).length)
            await work.sinceCommit({ cwd: store.project(id).root }).catch(() => {});
          const v = await work.view(id);
          // (its skyline, for the list of projects)
          store.writeJson(path.join(store.folderOf(id), 'mark.json'), work.skyline(v.files));
          return send(200, { ...v, carried: carries(), read: store.reading() });
        }
        if (parts[2] === 't') {
          const n = Number(parts[3]);
          if (parts[4] === 'patch')
            return send(200, (await work.patch(id, n, url.searchParams.get('p') || '')) || {});
          if (parts[4] === 'ways') return send(200, await work.ways(id, n));
          const t = store.turn(id, n);
          if (t)
            for (const c of t.cards)
              c.keep = offers(c).map(({ side, kind, name, asks, text, line }) => ({
                side,
                kind,
                name,
                asks,
                text,
                line,
              }));
          return t ? send(200, t) : send(404, { error: 'That one isn’t kept any more.' });
        }
        if (parts[2] === 'picture' && /^(day|night)$/.test(parts[3])) {
          const f = path.join(store.folderOf(id), `city-${parts[3]}.webp`);
          return fs.existsSync(f)
            ? send(200, fs.readFileSync(f), 'image/webp')
            : send(404, 'None yet.', 'text/plain');
        }
        if (parts[2] === 'story')
          return send(200, await work.storyOf(id, url.searchParams.get('p') || ''));
        if (parts[2] === 'file')
          return send(200, { text: await work.fileNow(id, url.searchParams.get('p') || '') });
      }
      return send(404, { error: 'Not here.' });
    } catch (e) {
      send(500, { error: String(e?.message || e).slice(0, 300) });
    }
  });
  server.keepAliveTimeout = 5000;
  // tell the open pages when a project moves on
  const stateOf = (list) =>
    list
      .map(
        (p) =>
          `${p.id}:${store.turnIds(p.id).at(-1) ?? ''}:${mtime(p.id)}:${mtime(p.id, 0)}:${work.working(p.id)?.at || ''}`,
      )
      .join('|');
  let seen = null;
  let beats = 0;
  const tick = setInterval(() => {
    if (live.size) {
      last = Date.now();
      const list = store.projects();
      const now = stateOf(list);
      if (seen != null && now !== seen)
        for (const r of live) r.write(`data: ${JSON.stringify({ at: Date.now() })}\n\n`);
      seen = now;
      build(list);
    } else seen = null;
    // (two may start at once on a slow computer: the one nobody is sent to any more bows out)
    if (!own && ++beats % 12 === 0 && !live.size) {
      const now = store.readJson(INFO);
      if (now?.pid && now.pid !== process.pid) return stop();
    }
    if (!own && Date.now() - last > idle) stop();
  }, 700);
  // while an agent is still at it and somebody is looking: the city as it stands so far, never taking much of the computer
  let rest = 0;
  let building = false;
  const build = async (list) => {
    if (building || Date.now() < rest) return;
    const p = list.find((x) => work.working(x.id));
    if (!p) return;
    building = true;
    const t0 = Date.now();
    await work.sofar({ root: p.root }).catch(() => {});
    rest = Date.now() + Math.max(2500, (Date.now() - t0) * 12);
    building = false;
  };
  const stop = () => {
    clearInterval(tick);
    if (!own && store.readJson(INFO)?.pid === process.pid) fs.rmSync(INFO, { force: true });
    server.close();
    for (const r of live) r.end();
    setTimeout(() => process.exit(0), 200).unref();
  };
  return new Promise((resolve, reject) => {
    let p = port;
    server.on('error', (e) => {
      if (/** @type {any} */ (e).code === 'EADDRINUSE' && p < port + 20)
        server.listen(++p, '127.0.0.1');
      else reject(e);
    });
    server.on('listening', () => {
      if (!own) store.writeJson(INFO, { port: p, pid: process.pid, v: VERSION, at: Date.now() });
      resolve({ port: /** @type {any} */ (server.address()).port, key, stop, server });
    });
    server.listen(p, '127.0.0.1');
  });
}
/** is the plugin at work in Claude Code, so what's chosen here travels with your next message? */
const carries = () =>
  Date.now() - (store.readJson(path.join(store.HOME, 'plugin.json'))?.at || 0) < 3 * 86400_000;
const drawn = (id, k) => {
  try {
    return Math.round(fs.statSync(path.join(store.folderOf(id), `city-${k}.webp`)).mtimeMs);
  } catch {
    return 0;
  }
};
const mtime = (id, n = store.turnIds(id).at(-1)) => {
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
    const r = await fetch(`http://127.0.0.1:${i.port}/health`, {
      signal: AbortSignal.timeout(500),
    });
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
    const child = spawn(process.execPath, [self, 'serve'], {
      cwd: store.HOME,
      detached: true,
      stdio: 'ignore',
      env: process.env,
      windowsHide: true,
    });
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
/** shows a place in Bento: in the Bento app when it's following your projects, else in your browser */
export async function show(where, self) {
  if (process.env.BENTO_NO_OPEN) return void (await link(where, self));
  const inApp = store.readJson(path.join(store.HOME, 'app.json'));
  const at = /^\/p\/([a-z0-9-]+)(?:\/(\d+))?$/.exec(where);
  if (inApp?.on && process.platform !== 'linux') {
    const url = `bento://project/${at ? `${at[1]}${at[2] ? `/${at[2]}` : ''}` : ''}`;
    const [cmd, args] =
      process.platform === 'darwin'
        ? ['open', [url]]
        : ['rundll32', ['url.dll,FileProtocolHandler', url]];
    // (the app may have been thrown away since: then nothing opens the link, and the browser does)
    const ok = await new Promise((r) => {
      const c = spawn(cmd, args, { stdio: 'ignore', cwd: store.HOME });
      c.on('error', () => r(false));
      c.on('exit', (code) => r(code === 0));
    });
    if (ok) return;
  }
  openBrowser(await link(where, self));
}
function openBrowser(url) {
  const [cmd, args] =
    process.platform === 'darwin'
      ? ['open', [url]]
      : process.platform === 'win32'
        ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
        : ['xdg-open', [url]];
  const c = spawn(cmd, args, { detached: true, stdio: 'ignore', cwd: store.HOME });
  c.on('error', () => {});
  c.unref();
}
