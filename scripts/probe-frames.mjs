// EXPERIMENT ONLY (never merged): how many frames a second does Bento's test window get on this machine, by the way
// the window is put on (or kept off) the screen?
import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const exe = createRequire(import.meta.url)('electron');
const ARMS = {
  hidden: {},
  'BENTO_SHOW=1': { env: { BENTO_SHOW: '1' } },
  'shown, far off-screen': { show: true },
  'shown, on the screen': { show: true, at: [0, 0] },
};
for (const round of [1, 2])
  for (const [name, arm] of Object.entries(ARMS)) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bento-probe-'));
    fs.writeFileSync(path.join(dir, 'bento-store.json'), JSON.stringify({ 'bento.settings': { onboarded: true } }));
    const env = { ...process.env, BENTO_HIDDEN: '1', BENTO_USERDATA: dir, BENTO_NO_GH: '1', BENTO_PRETEND_MISSING: 'claude,codex,antigravity,gemini,copilot,gh', ...arm.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const app = await electron.launch({ executablePath: exe, args: ['.'], env, timeout: 90000 });
    const p = await app.firstWindow();
    await p.waitForSelector('.side', { timeout: 60000 });
    if (arm.show)
      await app.evaluate(({ BrowserWindow }, at) => {
        const w = BrowserWindow.getAllWindows()[0];
        if (at) w.setPosition(...at);
        w.showInactive();
      }, arm.at);
    await p.waitForTimeout(1500);
    const r = await p.evaluate(
      () =>
        new Promise((done) => {
          let n = 0;
          const t0 = performance.now();
          const f = () => { n++; requestAnimationFrame(f); };
          requestAnimationFrame(f);
          setTimeout(() => done({ fps: +(n / ((performance.now() - t0) / 1000)).toFixed(1), visible: document.visibilityState, focus: document.hasFocus(), size: `${innerWidth}x${innerHeight}` }), 5000);
        }),
    );
    const t0 = Date.now();
    for (let i = 0; i < 5; i++) {
      await p.click('.side nav button:has-text("Explore")');
      await p.click('.side nav button:has-text("Learn")');
    }
    console.log(`PROBE ${process.platform} round ${round} | ${name} | ${r.fps} fps | ${Math.round((Date.now() - t0) / 10)} ms a click | ${r.visible} focus=${r.focus} ${r.size}`);
    await app.close();
  }
