// Checks every reading guide (guides.js) against the projects as they are now: each step's file is there and its line
// is found, and each question has one right answer. Run it now and then: projects move their files.
//   node check-guides.mjs [--show]
import { GUIDES, lineAt } from './guides.js';

const show = process.argv.includes('--show');
let bad = 0;
const miss = (m) => (bad++, console.log(`✗ ${m}`));
for (const [full, g] of Object.entries(GUIDES)) {
  const texts = new Map();
  for (const [, p, at] of g.steps) {
    if (!texts.has(p)) {
      const res = await fetch(`https://raw.githubusercontent.com/${full}/HEAD/${p}`);
      texts.set(p, res.ok ? await res.text() : null);
    }
    const lines = texts.get(p)?.split('\n');
    if (!lines) miss(`${full}: no ${p}`);
    else {
      const i = lineAt(texts.get(p), at) - 1;
      if (i < 0) miss(`${full}: ${p} has no “${at}”`);
      else if (show)
        console.log(
          `${full} ${p}:${i + 1}\n${lines
            .slice(i, i + 6)
            .map((l) => `    ${l.slice(0, 130)}`)
            .join('\n')}`,
        );
    }
  }
  const [ask, choices, right, why, step] = g.quiz;
  if (!ask || !why || !choices[right] || !g.steps[step - 1])
    miss(`${full}: its question is broken`);
  if (g.steps.length < 3) miss(`${full}: fewer than three steps`);
}
console.log(
  bad ? `\n${bad} to fix` : `✓ ${Object.keys(GUIDES).length} guides, every file and line found`,
);
process.exit(bad ? 1 : 0);
