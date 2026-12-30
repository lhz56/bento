'use strict';
// Your projects: the code you work on with Claude Code or Codex, as a city, and what each request changed in it.
// The work is done beside the app, in a process of its own (plugin/src, the same engine as Bento's plugin), so nothing
// here ever waits for it. Its page is served on city://bento, in a frame that can't reach the app. It's off until you
// turn it on, since it reads the logs those agents keep of your sessions. Nothing is sent anywhere.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, ipcMain, net, shell, utilityProcess } = require('electron');
const logger = require('../log.cjs');

const EDITORS = { code: 'vscode', cursor: 'cursor', zed: 'zed', windsurf: 'windsurf' };

/** @param {Record<string, any>} ctx what main.cjs shares with this module (see "const ctx" there) */
module.exports = function registerCity(ctx) {
  const { DIST, ENV, OFFSCREEN } = ctx;
  const PREF = path.join(app.getPath('userData'), 'city.json');
  const TESTING = !!process.env.BENTO_USERDATA;
  // (a test never sees your sessions, or what Bento remembers of your projects)
  const HOME =
    process.env.BENTO_HOME ||
    (TESTING ? path.join(app.getPath('userData'), 'city') : path.join(os.homedir(), '.bento'));
  const env = () => ({
    ...ENV,
    BENTO_HOME: HOME,
    ...(TESTING
      ? {
          BENTO_CLAUDE_LOGS: process.env.BENTO_CLAUDE_LOGS || path.join(HOME, 'none'),
          BENTO_CODEX_LOGS: process.env.BENTO_CODEX_LOGS || path.join(HOME, 'none'),
        }
      : {}),
  });
  let on = false;
  try {
    on = JSON.parse(fs.readFileSync(PREF, 'utf8')).on === true;
  } catch {}
  /** @type {null | Electron.UtilityProcess} */
  let child = null;
  let at = null; // where its page is, once it's up: { port, key }
  let trouble = '';
  let agents = [];
  let falls = 0;
  let ups = [];
  const files = new Map();
  let asks = 0;

  const state = () => ({ on, ready: !!at, trouble, agents });
  const tell = (e) => {
    if (ctx.win && !ctx.win.isDestroyed()) ctx.win.webContents.send('city:event', e);
  };
  const settle = () => {
    for (const f of ups) f();
    ups = [];
  };
  // where Bento's plugin should show things: here, while this is on (a copy run from source or in a test doesn't count)
  const mark = () => {
    if (!app.isPackaged || OFFSCREEN || TESTING) return;
    const file = path.join(HOME, 'app.json');
    try {
      if (on) {
        fs.mkdirSync(HOME, { recursive: true, mode: 0o700 });
        fs.writeFileSync(file, JSON.stringify({ on: true }), { mode: 0o600 });
      } else fs.rmSync(file, { force: true });
    } catch {}
  };

  async function start() {
    if (child || !on) return;
    await ctx.envReady;
    if (child || !on) return;
    trouble = '';
    const me = utilityProcess.fork(path.join(DIST, 'city', 'bento.mjs'), ['app'], {
      env: env(),
      serviceName: 'Bento projects',
      stdio: 'ignore',
    });
    child = me;
    me.on('message', (m) => {
      if (me !== child || !m) return;
      if (m.type === 'ready') {
        at = { port: m.port, key: m.key };
        agents = m.agents || [];
        settle();
        tell({ type: 'ready' });
      } else if (m.type === 'no-git') {
        trouble = 'git';
        settle();
        tell({ type: 'ready' });
      } else if (m.type === 'file') {
        files.get(m.ask)?.(m.file);
        files.delete(m.ask);
      } else if (m.type === 'work' || m.type === 'done' || m.type === 'pr' || m.type === 'met')
        tell({
          type: m.type,
          agent: m.agent,
          project: { id: m.project.id, name: m.project.name, copy: m.project.copy },
          card: m.card || null,
        });
    });
    me.on('exit', (code) => {
      if (me !== child) return;
      child = at = null;
      if (!on || trouble) return;
      logger.log('your projects stopped', new Error(`exit ${code}`));
      // it starts again by itself, a few times: something wrong every time is for the log, not a loop
      if (falls++ < 4) setTimeout(start, 1500 * falls);
      else {
        trouble = 'stopped';
        settle();
        tell({ type: 'ready' });
      }
    });
    setTimeout(() => {
      if (me === child) falls = 0;
    }, 60_000).unref?.();
  }
  function stop() {
    const me = child;
    child = at = null;
    me?.kill();
    settle();
  }
  const up = () => (at || !on || trouble ? Promise.resolve() : new Promise((r) => ups.push(r)));

  /** city://bento/…, from the page's frame: passed to its own process, and only from here */
  async function serve(req) {
    const url = new URL(req.url);
    const no = (status) => new Response('', { status, headers: { 'content-type': 'text/plain' } });
    if (url.host !== 'bento') return no(404);
    await up();
    if (!at) return no(503);
    try {
      const plain = req.method === 'GET' || req.method === 'HEAD';
      const r = await net.fetch(`http://127.0.0.1:${at.port}${url.pathname}${url.search}`, {
        method: req.method,
        headers: { 'x-bento-key': at.key, 'x-bento': req.headers.get('x-bento') || '' },
        body: plain ? undefined : Buffer.from(await req.arrayBuffer()),
        signal: req.signal,
      });
      const headers = new Headers(r.headers);
      const csp = headers.get('content-security-policy');
      if (csp)
        headers.set(
          'content-security-policy',
          csp.replace(
            "frame-ancestors 'none'",
            'frame-ancestors app://bento http://localhost:5199',
          ),
        );
      return new Response(r.body, { status: r.status, headers });
    } catch {
      return no(502);
    }
  }

  ipcMain.handle('city:get', async () => state());
  ipcMain.handle('city:set', async (_e, want) => {
    on = want === true;
    fs.writeFileSync(PREF, JSON.stringify({ on }), { mode: 0o600 });
    mark();
    falls = 0;
    trouble = '';
    if (on) {
      start();
      await up();
    } else stop();
    return state();
  });
  ipcMain.handle('city:open', async (_e, o) => {
    const scheme = EDITORS[o?.editor] || EDITORS.code;
    const line = Math.max(1, Number(o?.line) || 1);
    if (!child) return false;
    const ask = ++asks;
    // (its own process says where the file is: only one it has read, inside that project)
    const file = await new Promise((r) => {
      files.set(ask, r);
      child?.postMessage({ type: 'file', ask, id: String(o?.id), p: String(o?.p) });
      setTimeout(() => r(null), 5000);
    });
    files.delete(ask);
    if (!file || OFFSCREEN) return !!file;
    const link = `${scheme}://file${process.platform === 'win32' ? '/' : ''}${encodeURI(file.replace(/\\/g, '/'))}:${line}`;
    await shell.openExternal(link).catch(() => shell.showItemInFolder(file));
    return true;
  });
  app.on('before-quit', () => {
    const me = child;
    child = null;
    me?.kill();
  });
  mark();
  // (once the window is up: opening Bento never waits for this)
  app.whenReady().then(() => setTimeout(start, 2500));
  return { serveCity: serve };
};
