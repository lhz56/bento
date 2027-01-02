'use strict';
// Providers
// Each AI's adapter (finding it, checking it, running it as a writer only, reading its stream and its plan's limits)
// is in providers.cjs; the names and commands people see are in ai-catalog.json.
const path = require('node:path');
const fsp = require('node:fs').promises;
const logger = require('../log.cjs');
const { app, ipcMain, nativeTheme, safeStorage } = require('electron');
const endpoint = require('../endpoint.cjs');
const { writeSafeAsync } = require('../safewrite.cjs');
const { spawn, execFile } = require('node:child_process');

/** @param {Record<string, any>} ctx what main.cjs shares with this module (see "const ctx" there) */
module.exports = function registerConnections(ctx) {
  const { ENV, MAC, OFFSCREEN, TEST_BUILD, WIN, WORKDIR, envReady, launch, workdirReady } = ctx;
  const providers = require('../providers.cjs');
  const AI_FILES = () =>
    (aiFiles ??= providers.setupFilesAsync(path.join(app.getPath('userData'), 'ai')));
  let aiFiles = null;
  // BENTO_PRETEND_MISSING=claude,codex,gemini,copilot,gh hides CLIs, to test what a brand-new user sees.
  const HIDDEN = new Set(
    String(process.env.BENTO_PRETEND_MISSING || '')
      .split(',')
      .filter(Boolean),
  );
  // BENTO_FAKE_AI=test/fixtures/fake-ai.mjs: tests stand in pretend CLIs that stream a canned lesson in each AI's own
  // format, so the whole ask → stream → run path is checked without using anyone's plan. BENTO_FAKE_AS says which AIs
  // are pretend (Claude by default). Only honoured in hidden test mode, and only by a test build or a copy run from source:
  // a release ignores it.
  // (testhooks.cjs decides; a release asked for them hides every AI rather than use your real ones)
  const HOOKS = require('../testhooks.cjs').testHooks({
    packaged: app.isPackaged,
    testBuild: TEST_BUILD,
    offscreen: OFFSCREEN,
    env: process.env,
  });
  const FAKE_AI = HOOKS.fakeAI ? path.resolve(HOOKS.fakeAI) : null;
  const FAKE_AS = new Set(HOOKS.fakeAs);
  if (HOOKS.hideAllAIs)
    logger.log(
      'BENTO_FAKE_AI is set, but this build doesn’t use pretend AIs: every AI is hidden, so none of your real ones runs',
    );
  // an AI can be named by its id ("antigravity") or its program ("agy")
  const idOfBin = (cmd) => providers.IDS.find((id) => providers.BY[id].bin === cmd) || cmd;
  // "Continue without AI" (the welcome) or AI off (Settings): every AI counts as missing, exactly as on a Mac without
  // one, so nothing can start one and use a plan the person didn't want used (a work account, say). GitHub stays.
  // Only a message that says so changes it: a paired phone's settings leave it be. The setup screen alone still sees
  // the real AIs (evenOff), so "Connect an AI" there can turn one back on.
  let aiOff = false;
  // and one AI turned off on the connections screen (a work Mac where only one may be used): missing the same way, for
  // every way in (the picker, "ask another AI", Retry with another AI), so it can't be reached by any button
  let offIds = new Set();
  ipcMain.on('prefs', (_e, p) => {
    let changed = false;
    if (typeof p?.noAI === 'boolean' && p.noAI !== aiOff) {
      aiOff = p.noAI;
      changed = true;
    }
    if (Array.isArray(p?.aiOffIds)) {
      const next = new Set(p.aiOffIds.filter((id) => typeof id === 'string'));
      if ([...next].sort().join() !== [...offIds].sort().join()) {
        offIds = next;
        changed = true;
      }
    }
    if (!changed) return;
    scanGen++;
    scans.clear(); // a look started before the switch counted the AIs the old way
  });
  const isHidden = (cmd, evenOff = false) =>
    HIDDEN.has(cmd) ||
    HIDDEN.has(idOfBin(cmd)) ||
    (!evenOff && offIds.has(idOfBin(cmd))) ||
    ((HOOKS.hideAllAIs || (aiOff && !evenOff)) &&
      (providers.IDS.includes(idOfBin(cmd)) || providers.isEndpoint(cmd)));
  const isFake = (cmd) => !!FAKE_AI && (FAKE_AS.has(cmd) || FAKE_AS.has(idOfBin(cmd)));
  const viaFake = (cmd, args) =>
    isFake(cmd) ? ['node', [FAKE_AI, '--as', cmd, ...args]] : [cmd, args];
  async function which(cmd, evenOff = false) {
    if (isHidden(cmd, evenOff)) return null;
    if (isFake(cmd)) return FAKE_AI;
    await envReady;
    // Windows: read PATH ourselves rather than trust where.exe's output (see findOnPath)
    if (WIN)
      return require('../wincmd.cjs').findOnPath(cmd, { pathVar: ENV.PATH, pathext: ENV.PATHEXT });
    return new Promise((res) =>
      execFile('which', [cmd], { env: ENV, windowsHide: true }, (e, out) =>
        res(e ? null : String(out).split(/\r?\n/)[0].trim() || null),
      ),
    );
  }
  // Onboarding: find what the person already has. Nothing is installed or signed in for them.
  async function runQuiet(cmd, args, timeout = 8000) {
    await envReady;
    let command, argv, opts;
    try {
      [command, argv, opts] = await launch(...viaFake(cmd, args));
    } catch (e) {
      return { ok: false, out: '', err: e.message, timedOut: false };
    }
    return new Promise((res) =>
      execFile(command, argv, { env: ENV, timeout, maxBuffer: 4 << 20, ...opts }, (e, out, err) =>
        res({ ok: !e, out: String(out || ''), err: String(err || ''), timedOut: !!e?.killed }),
      ),
    );
  }
  // the GitHub CLI's sign-in, which Copilot accepts; read when needed, kept in memory for 10 minutes, never saved
  let ghTok = { v: null, at: 0 };
  async function ghToken() {
    if (HIDDEN.has('gh') || process.env.BENTO_NO_GH) return null;
    // (no sign-in found is only remembered for a few seconds, so signing in works right away)
    if (Date.now() - ghTok.at < (ghTok.v ? 600000 : 5000)) return ghTok.v;
    const result = await runQuiet('gh', ['auth', 'token'], 5000);
    const text = result.out.trim();
    ghTok = {
      v: result.ok && /^(gh[opsu]_|github_pat_)[\w-]+$/.test(text) ? text : null,
      at: Date.now(),
    };
    return ghTok.v;
  }
  const ghApi = async (route) => {
    if (HIDDEN.has('gh') || process.env.BENTO_NO_GH) return null;
    const result = await runQuiet('gh', ['api', route], 8000);
    try {
      return result.ok ? JSON.parse(result.out) : null;
    } catch {
      return null;
    }
  };
  // a short JSON-RPC exchange with a CLI's own server mode (Codex's app server answers "how much of my plan is used"
  // without asking a model): send the messages, wait for the reply with the given id, then stop it
  async function spawnJson(cmd, args, messages, waitId, timeout = 12000) {
    await envReady;
    await workdirReady;
    if (isHidden(cmd)) return null;
    let command, argv, opts;
    try {
      [command, argv, opts] = await launch(...viaFake(cmd, args));
    } catch {
      return null;
    }
    return new Promise((res) => {
      let child;
      try {
        child = spawn(command, argv, {
          cwd: WORKDIR,
          env: ENV,
          stdio: ['pipe', 'pipe', 'ignore'],
          ...opts,
        });
      } catch {
        return res(null);
      }
      const done = (v) => {
        clearTimeout(timer);
        try {
          child.kill();
        } catch {}
        res(v);
      };
      const timer = setTimeout(() => done(null), timeout);
      let buf = '';
      child.on('error', () => done(null));
      child.stdout.setEncoding('utf8');
      child.stdin.on('error', () => {}); // it quit before reading: 'close' and the timer say so
      child.on('close', () => done(null));
      child.stdout.on('data', (chunk) => {
        buf += chunk;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 1);
          try {
            const o = JSON.parse(line);
            if (o.id === waitId) done(o.result ?? null);
          } catch {}
        }
      });
      for (const m of messages) child.stdin.write(JSON.stringify(m) + '\n');
    });
  }
  // a tool that didn't answer in time (a busy Mac, a cold start, five tools starting at once) is asked once more with
  // more patience: no answer isn't "not signed in"
  const runPatient = async (bin, args, t = 8000) => {
    const r = await runQuiet(bin, args, t);
    return r.timedOut ? runQuiet(bin, args, t * 3) : r;
  };
  const aiCtx = (id) => ({
    run: (args, t) => runPatient(providers.BY[id].bin, args, t),
    env: ENV,
    ghToken,
    ghApi,
    spawnJson: (args, msgs, wait) => spawnJson(providers.BY[id].bin, args, msgs, wait),
  });

  // A model you run yourself: the address of its server, which model to ask for, and a key if the server wants one.
  // Kept in Bento's own folder, readable only by you; the key is encrypted with this computer's keychain when it has
  // one. Only this computer's Bento window can read or change it (a paired phone uses it, but can't see or set it).
  const LOCAL_FILE = path.join(app.getPath('userData'), 'local-ai.json');
  /** @type {Promise<{ base: string, model: string, key: string } | null> | null} */
  let localCfg = null;
  const loadLocal = () =>
    (localCfg ??= fsp
      .readFile(LOCAL_FILE, 'utf8')
      .then((text) => {
        const j = JSON.parse(text);
        if (typeof j?.base !== 'string' || typeof j?.model !== 'string' || !j.model) return null;
        let key = '';
        try {
          if (typeof j.keyEnc === 'string' && safeStorage.isEncryptionAvailable())
            key = safeStorage.decryptString(Buffer.from(j.keyEnc, 'base64'));
          else if (typeof j.key === 'string') key = j.key;
        } catch {}
        return { base: endpoint.cleanBase(j.base), model: j.model.slice(0, 200), key };
      })
      .catch(() => null));
  // what the app asks with (null when none is set up, or when AI is off or hidden, exactly as for the other AIs)
  const localAI = async (evenOff = false) => (isHidden('local', evenOff) ? null : loadLocal());
  const forgetScans = () => {
    scanGen++;
    scans.clear();
  };
  ipcMain.handle('local:get', async () => {
    const c = await loadLocal();
    return c ? { base: c.base, model: c.model, hasKey: !!c.key } : null;
  });
  // the key the person typed, or (when they typed none) the saved one, but only for the saved address: a key is never
  // sent to an address it wasn't given for
  const keyFor = async (base, key) => {
    if (typeof key === 'string') return key.trim().slice(0, 500);
    const c = await loadLocal();
    return c && c.base === base ? c.key : '';
  };
  ipcMain.handle('local:models', async (_e, o) => {
    const base = endpoint.cleanBase(typeof o?.base === 'string' ? o.base.slice(0, 500) : '');
    return { base, models: await endpoint.listModels(base, await keyFor(base, o?.key)) };
  });
  ipcMain.handle('local:save', async (_e, o) => {
    const base = endpoint.cleanBase(typeof o?.base === 'string' ? o.base.slice(0, 500) : '');
    const model = typeof o?.model === 'string' ? o.model.trim().slice(0, 200) : '';
    if (!model) throw new Error('Pick the model to use.');
    const key = await keyFor(base, o?.key);
    /** @type {Record<string, string>} */
    const saved = { base, model };
    if (key) {
      let enc = null;
      try {
        if (safeStorage.isEncryptionAvailable())
          enc = safeStorage.encryptString(key).toString('base64');
      } catch {}
      if (enc) saved.keyEnc = enc;
      else saved.key = key;
    }
    if (await writeSafeAsync(LOCAL_FILE, JSON.stringify(saved)))
      throw new Error('Bento couldn’t save that. Check that your disk isn’t full.');
    await fsp.chmod(LOCAL_FILE, 0o600).catch(() => {});
    localCfg = Promise.resolve({ base, model, key });
    forgetScans();
    return { base, model, hasKey: !!key };
  });
  ipcMain.handle('local:forget', async () => {
    await fsp.rm(LOCAL_FILE, { force: true }).catch(() => {});
    localCfg = Promise.resolve(null);
    forgetScans();
    return true;
  });

  // what each AI tool says about itself: installed, a version Bento can talk to, signed in (and with which plan).
  // evenOff: the setup screen, which shows the real AIs even while AI is off, so one can be picked to turn it on.
  async function scanConnections(evenOff = false) {
    await ctx.limitsReady;
    const bins = [
      ...providers.IDS.map((id) => providers.BY[id].bin),
      'gh',
      'npm',
      'brew',
      ...(WIN ? ['winget'] : []),
    ];
    const at = Object.fromEntries(
      await Promise.all(bins.map(async (b) => [b, await which(b, evenOff)])),
    );
    // which installers this Mac already has, so the welcome only suggests commands that will work here
    /** @type {Record<string, any>} what is installed and signed in, per AI and tool */
    const report = {
      tools: { npm: !!at.npm, brew: !!at.brew, winget: !!at.winget },
      gh: { installed: !!at.gh },
    };
    await Promise.all(
      [
        ...providers.IDS.map(async (id) => {
          const adapter = providers.ADAPTERS[id],
            bin = providers.BY[id].bin,
            x = (report[id] = /** @type {Record<string, any>} */ ({ installed: !!at[bin] }));
          if (!at[bin]) return;
          x.brew = /\/(Cellar|Caskroom)\//.test(await fsp.realpath(at[bin]).catch(() => at[bin])); // updates go the way it was installed
          const [versionOut, h] = await Promise.all([
            runPatient(bin, ['--version']),
            runPatient(bin, adapter.compat.help),
          ]);
          x.version = adapter.version(versionOut.out || '') || null;
          x.outdated = providers.missingFlags(h, adapter.compat.flags);
          // a pretend CLI in tests only knows the commands real ones have; sign-in that's read from files is assumed
          Object.assign(
            x,
            isFake(bin) && !['claude', 'codex', 'antigravity'].includes(id)
              ? { loggedIn: true, method: 'test' }
              : await adapter.auth(aiCtx(id)),
          );
          const limits = ctx.limitsAll()[id];
          if (limits?.plan && !x.plan) x.plan = limits.plan;
        }),
        // a model server of your own: set up means "installed", answering right now means "ready"
        ...providers.ENDPOINT_IDS.map(async (id) => {
          const c = await localAI(evenOff);
          const x = (report[id] = /** @type {Record<string, any>} */ ({ installed: !!c }));
          if (!c) return;
          x.method = `${c.model} at ${endpoint.hostOf(c.base)}`;
          x.model = c.model;
          x.loggedIn = await endpoint.listModels(c.base, c.key, { timeout: 2500 }).then(
            () => true,
            () => false,
          );
        }),
        at.gh &&
          (async () => {
            const a = await runQuiet('gh', ['api', 'user', '--jq', '.login']);
            report.gh.loggedIn = a.ok && !!a.out.trim();
            report.gh.user = a.out.trim() || null;
          })(),
      ].filter(Boolean),
    );
    ctx.refreshLimits().catch(() => {});
    return report;
  }
  // one look at a time per way of counting; switching AI off or on forgets the look in flight (scanGen)
  /** @type {Map<string, Promise<Record<string, any>>>} */
  const scans = new Map();
  let scanGen = 0;
  function scanOnce(evenOff = false) {
    const key = evenOff || (!aiOff && !offIds.size) ? 'all' : 'off';
    let pending = scans.get(key);
    if (!pending) {
      pending = scanConnections(key === 'all').finally(() => {
        if (scans.get(key) === pending) scans.delete(key);
      });
      scans.set(key, pending);
    }
    return pending;
  }
  ipcMain.handle('scan', () => scanOnce(true));
  ipcMain.handle('providers', async () => {
    let scan, gen;
    do {
      gen = scanGen;
      scan = await scanOnce();
    } while (gen !== scanGen); // AI turned off or on while looking: look again the new way
    const ready = {},
      accounts = {};
    for (const id of [...providers.IDS, ...providers.ENDPOINT_IDS]) {
      const state = scan[id];
      ready[id] = !!(state.installed && state.loggedIn && !state.outdated);
      accounts[id] = [state.method, state.plan].filter(Boolean).join(' · ');
    }
    return {
      ...ready,
      accounts,
      gh: scan.gh.loggedIn === true,
      dark: nativeTheme.shouldUseDarkColors,
    };
  });

  // One click from the welcome: run the install, sign-in or update command for an AI in Terminal, where the person
  // sees exactly what runs. Only commands from ai-catalog.json can be run this way.
  const wincmd = require('../wincmd.cjs');
  ipcMain.handle('ai:terminal', async (_e, id, action, tools = {}) => {
    if (!MAC && !WIN) return false;
    const platformCmd = wincmd.forPlatform(id === 'gh' ? providers.CAT.github : providers.BY[id]);
    if (!platformCmd || !['install', 'signIn', 'update'].includes(action)) return false;
    const cmd =
      action === 'install'
        ? (platformCmd.install.find((i) => !i.needs || tools[i.needs]) || {}).cmd
        : action === 'update'
          ? (tools.brewInstalled && platformCmd.updateBrew) || platformCmd.update
          : platformCmd.signIn;
    if (!cmd) return false;
    if (WIN) {
      /** @type {string} */ let command;
      /** @type {string[]} */ let args;
      try {
        [command, args] = wincmd.powershellWindow(cmd);
      } catch {
        return false;
      }
      return new Promise((res) => execFile(command, args, { windowsHide: true }, (e) => res(!e)));
    }
    const esc = cmd.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    return new Promise((res) =>
      execFile(
        'osascript',
        [
          '-e',
          'tell application "Terminal" to activate',
          '-e',
          `tell application "Terminal" to do script "${esc}"`,
        ],
        (e) => res(!e),
      ),
    );
  });
  return {
    P: providers,
    AI_FILES,
    HIDDEN,
    HOOKS,
    isHidden,
    viaFake,
    which,
    runQuiet,
    ghToken,
    aiCtx,
    localAI,
  };
};
