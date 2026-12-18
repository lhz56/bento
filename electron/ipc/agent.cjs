'use strict';
// Your own AI agent uses Bento (agent.cjs)
// Claude Code, Codex and other agents start `Bento --mcp`, which reaches this copy through a socket only your user can
// open. Each tool call goes to the window, which does it (App.jsx) and answers in words for the agent. Showing a lesson
// or pointing at lines brings Bento forward; looking and running don't.
const path = require('node:path');
const { EventEmitter, once } = require('node:events');
const logger = require('../log.cjs');
const { app, ipcMain } = require('electron');

/** @param {Record<string, any>} ctx what main.cjs shares with this module (see "const ctx" there) */
module.exports = function registerAgent(ctx) {
  const { MAC, OFFSCREEN } = ctx;
  const agentApi = require('../agent.cjs');
  const AGENT_SOCK = agentApi.socketPath(app.getPath('userData'));
  const agentWaits = new Map();
  let agentSeq = 0,
    agentServer = null;
  ipcMain.on('agent:reply', (_e, id, r) => {
    const w = agentWaits.get(id);
    if (w) {
      agentWaits.delete(id);
      w(r && typeof r === 'object' ? r : { error: 'Bento couldn’t do that.' });
    }
  });
  const renderer = new EventEmitter();
  let receiver = null;
  let awaitingReview = false;
  function showWindow() {
    if (OFFSCREEN) return;
    if (ctx.win.isMinimized()) ctx.win.restore();
    ctx.win.show();
    if (MAC) app.focus({ steal: true });
    else ctx.win.focus();
  }
  async function agentCall(tool, args, client) {
    if (tool === 'review_changes') {
      if (awaitingReview) throw new Error('Another review is waiting for approval in Bento.');
      awaitingReview = true;
      try {
        if (MAC) await ctx.reopenWindow();
        const target = ctx.win.webContents;
        if (receiver !== target)
          await once(renderer, 'ready', { signal: AbortSignal.timeout(15_000) });
        if (target.isDestroyed() || receiver !== target) throw new Error('Window closed');
        showWindow();
        const src = await ctx.agentReview(args.folder, args.scope);
        if (!src) return 'The learner cancelled the review. Do not retry.';
        if (target.isDestroyed() || ctx.win?.webContents !== target)
          throw new Error('Window closed');
        // Neither a filesystem path nor any renderer response crosses back
        // through the agent socket, including on error.
        await sendToWindow(tool, { ...src, scope: args.scope }, '');
        return 'Bento opened the private review screen.';
      } catch {
        throw new Error('Bento couldn’t open this review. Choose the Git folder in Bento.');
      } finally {
        awaitingReview = false;
      }
    }
    if (!ctx.win || ctx.win.isDestroyed())
      throw new Error('Bento’s window is closed. Click Bento in the Dock, then try again.');
    if (['show_lesson', 'highlight_code'].includes(tool)) showWindow();
    return sendToWindow(tool, args, client);
  }
  function sendToWindow(tool, args, client) {
    const id = ++agentSeq;
    return new Promise((res, rej) => {
      const timer = setTimeout(() => {
        agentWaits.delete(id);
        rej(new Error('Bento took too long to answer. Is a lesson still loading? Try again.'));
      }, 90_000);
      agentWaits.set(id, (r) => {
        clearTimeout(timer);
        r.error ? rej(new Error(String(r.error))) : res(String(r.text ?? ''));
      });
      ctx.win.webContents.send('agent:call', id, tool, args, client);
    });
  }
  ipcMain.handle('agent:info', () => {
    // the command an agent runs to start Bento's tool server: this very app, with --mcp
    const cmd = app.isPackaged
      ? [process.execPath]
      : [process.execPath, path.resolve(__dirname, '../..')];
    return { cmd: [...cmd, '--mcp'], on: !!agentServer };
  });
  // A cold MCP launch may reach the socket before React has subscribed.
  // Advertise it only when the desktop can actually receive a request.
  ipcMain.on('agent:ready', (e) => {
    if (e.sender !== ctx.win?.webContents || process.env.BENTO_NO_AGENT || ctx.secondCopy) return;
    receiver = e.sender;
    renderer.emit('ready');
    if (agentServer) return;
    try {
      agentServer = agentApi.serve({
        sock: AGENT_SOCK,
        call: agentCall,
        log: (...a) => logger.log(...a),
      });
    } catch (e) {
      logger.log('agent socket failed', e);
    }
  });
  app.on('will-quit', () => agentServer?.close());
};
