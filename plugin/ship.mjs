// Puts together what people install, and nothing else: node plugin/ship.mjs <folder>
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const to = path.resolve(process.argv[2] || path.join(here, 'out'));
execFileSync(process.execPath, [path.join(here, 'build.mjs')], { stdio: 'inherit' });
fs.mkdirSync(to, { recursive: true });
for (const f of fs.readdirSync(to))
  if (f !== '.git') fs.rmSync(path.join(to, f), { recursive: true });
for (const f of ['.claude-plugin', '.mcp.json', 'hooks', 'skills', 'dist', 'README.md', 'media'])
  fs.cpSync(path.join(here, f), path.join(to, f), { recursive: true });
// (what's checked on every system before anyone gets it: the same tests, on the very files people install)
fs.mkdirSync(path.join(to, 'test'), { recursive: true });
fs.copyFileSync(path.join(here, 'test/flow.test.mjs'), path.join(to, 'test/flow.test.mjs'));
fs.mkdirSync(path.join(to, '.github/workflows'), { recursive: true });
fs.copyFileSync(path.join(here, 'check.yml'), path.join(to, '.github/workflows/check.yml'));
fs.copyFileSync(path.join(here, '../LICENSE'), path.join(to, 'LICENSE'));
const { version, description } = JSON.parse(
  fs.readFileSync(path.join(here, '.claude-plugin/plugin.json'), 'utf8'),
);
fs.writeFileSync(
  path.join(to, '.claude-plugin/marketplace.json'),
  `${JSON.stringify({ name: 'bento', owner: { name: 'Lin Zaw' }, description: 'See what your agent really changed.', plugins: [{ name: 'bento', source: './', description, version }] }, null, 2)}\n`,
);
const three = fs.readFileSync(path.join(here, 'node_modules/three/LICENSE'), 'utf8');
fs.writeFileSync(
  path.join(to, 'THIRD-PARTY-LICENSES.md'),
  `# Used in the page\n\nthree.js\n\n\`\`\`\n${three.trim()}\n\`\`\`\n`,
);
console.log('Ready in', to);
