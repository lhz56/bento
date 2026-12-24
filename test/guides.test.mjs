// The reading guides (src/atlas/guides.js): each is whole, says something on every card, and never says it twice.
// (whether each file and line is still in its project is checked online: mcp/check-guides.mjs)
import assert from 'node:assert/strict';
import { GUIDES, guideOf, lineAt } from '../src/atlas/guides.js';
import { STEP_ICONS } from '../src/atlas/stepIcons.js';
import { untitled } from '../src/atlas/untitled.js';

const words = (s) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '');
for (const [full, g] of Object.entries(GUIDES)) {
  const n = g.steps.length;
  assert.ok(n >= 3 && n <= 5, `${full}: ${n} steps`);
  assert.equal(g.cards.length, n, `${full}: a line for each step`);
  // (its first sentence is the page's headline, the rest goes under it)
  assert.match(g.simple, /^.{10,90}?[.] .+/, `${full}: a headline and something under it`);
  const icons = g.icons.split(' ');
  assert.equal(icons.length, n, `${full}: a drawing for each step`);
  assert.equal(new Set(icons).size, n, `${full}: the same drawing twice`);
  for (const icon of icons) assert.ok(STEP_ICONS[icon], `${full}: no drawing “${icon}”`);
  g.steps.forEach(([name, , , plain, real], i) => {
    const card = g.cards[i];
    assert.ok(card.length <= 62, `${full}: “${card}” is long for a card (${card.length})`);
    assert.ok(!words(card).startsWith(words(name)), `${full}: “${card}” repeats its title`);
    const said = untitled(plain, name);
    assert.ok(!words(said).startsWith(`${words(name)} `), `${full}: “${said}” repeats “${name}”`);
    assert.ok(real.length > 20);
  });
  const [ask, choices, right, why, about] = g.quiz;
  assert.ok(ask.endsWith('?') && why && choices[right] && g.steps[about - 1], `${full}: question`);
}
assert.equal(guideOf('React/React'), GUIDES['facebook/react'], 'a project that moved');
assert.equal(guideOf('me/tiny'), null);
assert.equal(lineAt('a\n  b()\nb()', '^b()'), 3);
assert.equal(untitled('The engine. It works.', 'The engine'), 'It works.');
assert.equal(
  untitled('The desk. requests.get(1) comes here.', 'The desk'),
  'requests.get(1) comes here.',
);
assert.equal(untitled('The engines hum.', 'The engine'), 'The engines hum.');
console.log(`✓ ${Object.keys(GUIDES).length} reading guides, whole and said once`);
