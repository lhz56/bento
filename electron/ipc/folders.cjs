'use strict';
// Local folders
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const fsp = require('node:fs').promises;
const atlas = require('../atlas.cjs');
const { app, ipcMain, dialog } = require('electron');
const { reviewPoints } = require('../review-point.cjs');
const { projectRootOk } = require('../roots.cjs');

/** @param {Record<string, any>} ctx what main.cjs shares with this module (see "const ctx" there) */
module.exports = function registerFolders(ctx) {
  const { optStr, refuse, str, work } = ctx;
  const { SKIP_DIRS: SKIP, CODE_EXT } = atlas;
  const roots = new Set();
  // A review is independent of Atlas caches, the working project, and AI. History
  // gets a session handle only. None of these operations is on the paired-device bridge.
  const reviews = new Map();
  const points = reviewPoints(app.getPath('userData'));
  function grantReview(real) {
    for (const [id, folder] of reviews)
      if (folder === real) return { id, name: path.basename(real) };
    const id = randomUUID();
    reviews.set(id, real);
    return { id, name: path.basename(real) };
  }
  // Main process only. The agent proposes a location, the learner grants
  // access in a native sheet. No filesystem lookup until they accept.
  async function agentReview(folder, scope) {
    const target =
      scope === 'last_commit'
        ? 'the last commit'
        : scope === 'edits'
          ? 'current edits'
          : 'current edits, or the last commit if there are none';
    const { response } = await dialog.showMessageBox(ctx.win, {
      type: 'question',
      buttons: ['Open review', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
      message: 'Open a local review in Bento?',
      detail: `Your coding agent wants to show you ${target} in this folder.\n\n${folder}\n\nBento reads the project on this device. Only a confirmation goes back to the agent.`,
    });
    if (response !== 0) return null;
    const real = await fsp.realpath(folder);
    // macOS gives /tmp and /var a /private prefix. Otherwise require the
    // approved location itself, never a symlink to some other project.
    const approved =
      process.platform === 'darwin' && /^\/(?:tmp|var)\//.test(folder)
        ? '/private' + folder
        : folder;
    if (
      path.relative(approved, real) !== '' ||
      !projectRootOk(real) ||
      !(await fsp.stat(real)).isDirectory()
    )
      throw new Error('Choose the project folder itself in Bento.');
    return grantReview(real);
  }
  ipcMain.handle('folder:pick-changes', async (_e, root) => {
    if (root == null) {
      const choice = await dialog.showOpenDialog(ctx.win, {
        title: 'Explain my changes',
        buttonLabel: 'Read changes',
        properties: ['openDirectory'],
      });
      if (choice.canceled || !choice.filePaths[0]) return null;
      root = choice.filePaths[0];
    } else if (!roots.has(str(root, 4096))) {
      return refuse();
    }
    const real = await fsp.realpath(root).catch(() => null);
    if (!real || !projectRootOk(real))
      throw new Error('Choose a project folder that Bento can read.');
    return grantReview(real);
  });
  async function readReview(id, kind, option = undefined) {
    const root = reviews.get(str(id, 64));
    if (!root || (await fsp.realpath(root).catch(() => null)) !== root)
      throw new Error('This folder is no longer available. Choose it again.');
    const git = await ctx.which('git');
    if (!git || !path.isAbsolute(git)) throw new Error(require('../local-git.cjs').NO_GIT);
    if (kind === 'localChanges') {
      const data = await work(kind, [root, git, { saved: await points.read(root) }]);
      return points.offer(root, data);
    }
    if (kind === 'reviewLinks' && option.scope === 'since')
      option = { ...option, track: { saved: await points.read(root) } };
    return work(kind, [root, git, option]);
  }
  ipcMain.handle('folder:changes', (_e, id) => readReview(id, 'localChanges'));
  ipcMain.handle('folder:review-point', async (_e, id, token, action) => {
    const root = reviews.get(str(id, 64));
    if (!root || !['save', 'forget'].includes(action)) return refuse();
    try {
      return await points.change(root, str(token, 64), action);
    } catch {
      throw new Error('Bento couldn’t update this review point. Refresh and try again.');
    }
  });
  // A local project can label its Changes button before the reader asks for
  // a comparison. No Git access, folder grant or fingerprint crosses this call.
  ipcMain.handle('folder:reviewed-at', async (_e, root) => {
    if (!roots.has(str(root, 4096))) return refuse();
    const real = await fsp.realpath(root).catch(() => null);
    if (!real || !projectRootOk(real)) return null;
    return (await points.read(real))?.at || null;
  });
  ipcMain.handle('folder:point-count', () => points.count());
  ipcMain.handle('folder:forget-points', async () => {
    const { response } = await dialog.showMessageBox(ctx.win, {
      type: 'question',
      message: 'Forget all review points on this device?',
      detail:
        'This removes saved times and fingerprints. Your projects, notes and lessons stay as they are.',
      buttons: ['Forget all points', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    });
    if (response !== 0) return false;
    await points.clear();
    return true;
  });
  ipcMain.handle('folder:last-commit', (_e, id, head) => {
    if (head !== undefined && !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(str(head, 64)))
      return refuse();
    return readReview(id, 'lastCommit', head);
  });
  ipcMain.handle('folder:review-links', (_e, id, scope, stamp) => {
    if (
      !['last', 'all', 'staged', 'unstaged', 'since'].includes(scope) ||
      !/^[a-f0-9]{64}$/.test(str(stamp, 64))
    )
      return refuse();
    return readReview(id, 'reviewLinks', { scope, stamp });
  });
  ipcMain.handle('folder:open', async () => {
    const choice = await dialog.showOpenDialog(ctx.win, { properties: ['openDirectory'] });
    if (choice.canceled || !choice.filePaths[0]) return null;
    const root = choice.filePaths[0];
    roots.add(root);
    return {
      kind: 'local',
      root,
      name: path.basename(root),
      files: await work('codeFiles', [root]),
    };
  });
  // Something dragged onto the window: a folder becomes a project, a code file becomes a lesson. The path comes from the
  // dropped file itself (preload.cjs asks Electron for it), so the page can't name a file you didn't drop.
  ipcMain.handle('drop:open', async (_e, filePath) => {
    filePath = str(filePath, 4096);
    const st = path.isAbsolute(filePath) ? await fsp.stat(filePath).catch(() => null) : null;
    if (!st) throw new Error('Couldn’t read that.');
    if (st.isDirectory()) {
      if (!projectRootOk(filePath, undefined, ctx.REPOS))
        throw new Error(
          'Bento opens project folders, not your whole disk, home folder or system folders.',
        );
      roots.add(filePath);
      return { kind: 'local', root: filePath, name: path.basename(filePath) };
    }
    if (/\.bento$/i.test(filePath)) {
      if (st.size > 2_000_000) throw new Error('That lesson file is too big.');
      let j;
      try {
        j = JSON.parse(await fsp.readFile(filePath, 'utf8'));
      } catch {
        throw new Error('That .bento file is damaged.');
      }
      if (j?.bento !== 1 || !j.lesson?.title) throw new Error('That isn’t a Bento lesson.');
      return { kind: 'lesson', lesson: j.lesson };
    }
    if (st.size > 200_000) throw new Error('That file is too big to explain in one go.');
    if (!CODE_EXT.test(filePath))
      throw new Error('Drop a code file (like .py or .js) or a project folder.');
    return {
      kind: 'file',
      name: path.basename(filePath),
      text: await fsp.readFile(filePath, 'utf8'),
    };
  });
  const insideOf = (root, f) => {
    const r = path.relative(root, f);
    return !!r && !r.startsWith('..') && !path.isAbsolute(r);
  };
  ipcMain.handle('folder:read', async (_e, root, rel) => {
    root = str(root, 4096);
    rel = optStr(rel, 4096);
    if (!roots.has(root))
      throw new Error('That folder isn’t open in Bento any more. Open it again.');
    const abs = path.resolve(root, rel);
    // inside the opened folder only: "../bento-secrets" must not pass just because it starts with the same letters
    if (!insideOf(root, abs)) refuse();
    // ...for real: a link inside a downloaded project ("notes -> ~/.ssh") must not lead out of it
    const [real, realRoot] = await Promise.all([fsp.realpath(abs), fsp.realpath(root)]).catch(
      () => [null, null],
    );
    if (!real) throw new Error('That file isn’t there any more.');
    if (!insideOf(realRoot, real)) refuse();
    const st = await fsp.stat(real);
    if (!st.isFile()) refuse();
    if (st.size > 3_000_000) return '// (file too large to show)';
    return fsp.readFile(real, 'utf8').catch((e) => {
      throw new Error(
        e.code === 'EACCES' || e.code === 'EPERM'
          ? 'Bento isn’t allowed to read that file.'
          : 'Couldn’t read that file.',
      );
    });
  });
  return {
    agentReview,
    SKIP,
    CODE_EXT,
    roots,
  };
};
