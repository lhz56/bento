// Where each stop of a walkthrough (src/atlas/toys.js) is in its project's real code, for "What programmers call it":
// the file and the lines, at one commit, so what's shown can't move or change. Bento reads them from GitHub when asked.
//   node scripts/build-toy-code.mjs     writes src/atlas/toyCode.js (needs the gh command, signed in)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GUIDES } from '../src/atlas/guides.js';
import { TOYS } from '../src/atlas/toys.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// how many lines to show, and where the work is done when it's further down than the step's first line
const LINES = 7;
/** @type {Record<string, ([find: string, lines?: number] | null)[]>} */
const SHOW = {
  'worldveil/dejavu': [
    null,
    ['local_max = maximum_filter(', 1],
    ['for i in range(len(peaks)):', 15],
    null,
  ],
  'Project-OSRM/osrm-backend': [
    ['auto results = rtree.Nearest(', 2],
    ['if (thru_weight < around_weight)', 5],
    ['if (reverseHeapNode)', 10],
    ['if (data.shortcut)', 8],
  ],
  'ageitgey/face_recognition': [
    ['if model == "cnn":', 4],
    ['return [pose_predictor(face_image', 1],
    ['raw_landmarks = _raw_face_landmarks(', 2],
    ['return list(face_distance(', 1],
  ],
  'wolfgarbe/SymSpell': [null, null, null, ['// order by distance ascending', 3]],
  'nayuki/QR-Code-generator': [
    ['# Concatenate all segments', 6],
    ['for i in range(numblocks):', 7],
    ['for dy in range(-4, 5):', 6],
    ['for x in range(size):', 6],
  ],
  'benfred/implicit': [
    ['Cui = check_csr(user_items)', 3],
    ['solver(', 14],
    ['batch_distances = ', 1],
    ['batch_distances[i, filter', 1],
  ],
  'google/zopfli': [
    ['UpdateHashValue(h', 8],
    ['if (currentlength > bestlength)', 11],
    ['ZOPFLI_APPEND_DATA(length', 3],
    ['for (i = 0;  i < n; i++) {', 7],
  ],
  'rtklibexplorer/RTKLIB': [
    ['/* satellite position and clock at transmission time', 3],
    ['if (sys==SYS_GPS||sys==SYS_QZS) { /* L1 */', 4],
    ['/* Saastamoinen model */', 5],
    ['/* least square estimation */', 8],
  ],
  'official-stockfish/Stockfish': [
    null,
    ['value = -search<PV>(', 1],
    null,
    ['if (value < beta)', 15],
  ],
  'apache/spamassassin': [
    ['push(@tokens_body', 1],
    ['my $tokens = $self->tokenize(', 7],
    ['$prob = ($s * $nn)', 1],
    ['foreach my $prob (@$sortedref) {', 3],
  ],
  'CompVis/stable-diffusion': [null, ['img = torch.randn(', 1], null, ['def decode(', 4]],
};
/** @type {Record<string, any>} */
const all = {};
for (const { full } of TOYS) {
  const sha = execFileSync('gh', ['api', `repos/${full}/commits/HEAD`, '--jq', '.sha'], {
    encoding: 'utf8',
  }).trim();
  const files = new Map();
  const steps = [];
  for (const [name, p, find] of GUIDES[full].steps) {
    if (!files.has(p)) {
      const res = await fetch(`https://raw.githubusercontent.com/${full}/${sha}/${p}`);
      if (!res.ok) throw new Error(`${full}: no ${p} (${res.status})`);
      files.set(p, (await res.text()).split(/\r?\n/));
    }
    const lines = files.get(p);
    const [there, n = LINES] = SHOW[full]?.[steps.length] || [find];
    const first = lines.findIndex((x) => x.includes(find));
    // (from the step's own line on; a line just above it when that's where its sentence begins)
    const at = lines.findIndex((x, i) => i >= first - 14 && x.includes(there));
    if (first < 0 || at < 0)
      throw new Error(`${full} “${name}”: “${find}” or “${there}” isn’t in ${p}`);
    steps.push([p, at + 1, Math.min(at + n, lines.length)]);
    if (process.argv.includes('--show'))
      console.log(`\n== ${full} ${p}:${at + 1}\n${lines.slice(at, at + n).join('\n')}`);
  }
  all[full] = { sha, steps };
}
const body = Object.entries(all)
  .map(
    ([full, { sha, steps }]) =>
      `  '${full}': {\n    sha: '${sha}',\n    steps: [\n${steps.map(([p, a, b]) => `      ['${p}', ${a}, ${b}],`).join('\n')}\n    ],\n  },`,
  )
  .join('\n');
fs.writeFileSync(
  path.join(root, 'src/atlas/toyCode.js'),
  `// Made by scripts/build-toy-code.mjs: where each stop of a walkthrough is in its project's code, at one commit.\n/** @type {Record<string, { sha: string, steps: [path: string, from: number, to: number][] }>} */\nexport const TOY_CODE = {\n${body}\n};\n`,
);
console.log(`✓ ${Object.keys(all).length} walkthroughs, each stop found in its code`);
