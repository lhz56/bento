// Packs of the projects people try first (the ones with a reading guide), saved with the site at /try/packs/ by
// pages.yml. The MCP server answers from them (engine.js packOf), so the biggest projects, asked for the most, cost it
// no reading at all. A project that can't be read now is only missing: the server reads it itself.
//   node mcp/packs.mjs <out dir>       (GITHUB_TOKEN, if set, is used for GitHub's API)
import fs from 'node:fs';
import path from 'node:path';
import { makePack, packName } from './engine.js';
import { GUIDES } from './guides.js';

const out = process.argv[2];
if (!out) throw new Error('usage: node mcp/packs.mjs <out dir>');
fs.mkdirSync(out, { recursive: true });
let saved = 0;
let bytes = 0;
for (const full of Object.keys(GUIDES)) {
  try {
    const pack = await makePack(full);
    if (pack.thin) throw new Error('no stars or words from GitHub');
    if (!pack.apart.guided)
      console.warn(`${full}: its guide no longer fits (node mcp/check-guides.mjs)`);
    const text = JSON.stringify(pack);
    bytes += text.length;
    fs.writeFileSync(path.join(out, packName(full)), text);
    saved++;
  } catch (e) {
    console.warn(`${full}: ${e.message}`);
  }
}
console.log(
  `${saved} of ${Object.keys(GUIDES).length} packs saved in ${out} (${Math.round(bytes / 1024)} KB)`,
);
