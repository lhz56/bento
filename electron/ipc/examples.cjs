'use strict';
// Shareable examples from a private review. The page sends only an example
// id. The file is built here from fixed content (review-examples.cjs), so no
// path, code, answer or name from the review can end up in it. Nothing is
// copied, uploaded or sent: the person chooses where to save the file.
const path = require('node:path');
const fsp = require('node:fs').promises;
const { app, dialog, ipcMain, shell } = require('electron');
const examples = require('../review-examples.cjs');

/** @param {Record<string, any>} ctx what main.cjs shares with this module (see "const ctx" there) */
module.exports = function registerExamples(ctx) {
  const { refuse, str } = ctx;
  const which = (id) => {
    const key = str(id, 40);
    return examples.IDS.includes(key) ? key : refuse();
  };
  let saved = '';
  // The preview is the same file, served on its own origin with no bridge.
  ipcMain.handle('example:preview', (_e, id) => {
    const key = which(id);
    const play = 'example-' + key;
    ctx.PLAY.set(play, examples.exampleHtml(key));
    return { title: examples.titleOf(key), play };
  });
  ipcMain.handle('example:save', async (_e, id) => {
    const key = which(id);
    const choice = await dialog.showSaveDialog(ctx.win, {
      title: 'Save the example',
      buttonLabel: 'Save',
      defaultPath: path.join(app.getPath('downloads'), examples.fileName(key)),
      filters: [{ name: 'Web page', extensions: ['html'] }],
      properties: ['createDirectory', 'showOverwriteConfirmation'],
    });
    if (choice.canceled || !choice.filePath) return null;
    await fsp.writeFile(choice.filePath, examples.exampleHtml(key)).catch(ctx.saveError);
    saved = choice.filePath;
    return { name: path.basename(choice.filePath) };
  });
  ipcMain.handle('example:show', () => {
    if (saved) shell.showItemInFolder(saved);
    return !!saved;
  });
  return {};
};
