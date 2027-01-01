// Builds the plugin: dist/bento.mjs (everything it runs, one file, nothing to install) and dist/ui (its page).
//   node plugin/build.mjs
// The Bento app is built with the same two, beside its own page (vite.config.js).
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const at = (...p) => path.join(here, ...p);
const { version } = JSON.parse(fs.readFileSync(at('.claude-plugin/plugin.json'), 'utf8'));
export async function buildTo(to) {
  fs.rmSync(to, { recursive: true, force: true });
  await build({
    entryPoints: [at('src/main.mjs')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node18',
    outfile: path.join(to, 'bento.mjs'),
    minifySyntax: true,
    legalComments: 'none',
    define: { 'process.env.BENTO_V': JSON.stringify(version) },
    banner: {
      js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
    },
    logLevel: 'warning',
  });
  if (fs.existsSync(at('ui/main.js'))) {
    await build({
      entryPoints: [at('ui/main.js')],
      bundle: true,
      minify: true,
      format: 'esm',
      target: 'es2022',
      outdir: path.join(to, 'ui'),
      // (the full city is heavy, so it's a file of its own, fetched when it's picked)
      splitting: true,
      chunkNames: 'part-[hash]',
      loader: { '.css': 'css', '.svg': 'text' },
      legalComments: 'none',
      logLevel: 'warning',
    });
    for (const f of ['index.html']) fs.copyFileSync(at('ui', f), path.join(to, 'ui', f));
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildTo(at('dist'));
  for (const f of fs.readdirSync(at('dist'), { recursive: true })) {
    const s = fs.statSync(at('dist', String(f)));
    if (s.isFile()) console.log(String(f).padEnd(20), `${(s.size / 1024).toFixed(0)} KB`);
  }
}
