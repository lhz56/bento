// Run in the offline hidden app with a disposable repo and a stubbed picker.
// Never touch an AI, the clipboard or an actual project.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

async function checkFixDraft({ p, press, wait, track, inspect }) {
  // Never read or write the machine's clipboard, even for the denial path.
  await p.evaluate(() => {
    window.draftTest = { copies: [], reads: 0, deny: false };
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (s) => {
          if (window.draftTest.deny) throw Error('Unavailable');
          window.draftTest.copies.push(s);
          await new Promise((resolve) => {
            window.finishDraftCopy = resolve;
          });
        },
        readText: async () => {
          window.draftTest.reads++;
          throw Error('Unexpected read');
        },
      },
    });
  });
  try {
    const field = p.locator('.fix-sheet textarea');
    const copy = p.getByRole('button', { name: 'Copy prompt', exact: true });
    await press('Draft fix prompt');
    await wait('.fix-sheet textarea:focus');
    const original = await field.inputValue();
    assert.match(original, /\$79, \$80 and \$81/);
    assert.match(original, /Send an email receipt/);
    assert.doesNotMatch(original, /\.js|assert\.equal|shipping\(/);
    await inspect('fix-draft');
    await field.fill('API_KEY=pretend');
    assert.equal(await copy.isDisabled(), true);
    await field.fill(' ');
    assert.equal(await copy.isDisabled(), true);
    await p.keyboard.press('Escape');
    await wait('.check-next button:focus');
    await press('Draft fix prompt');
    assert.equal(await field.inputValue(), original);
    await field.fill(original + '\n' + track);
    await p.evaluate(() => (window.draftTest.deny = true));
    await copy.click();
    await wait('#fix-status:has-text("selected text")');
    assert.ok(
      await field.evaluate(
        (el) =>
          el === document.activeElement &&
          el.selectionStart === 0 &&
          el.selectionEnd === el.value.length,
      ),
    );
    await p.evaluate(() => (window.draftTest.deny = false));
    // Native clipboard permission can take time. Keep keyboard focus inside
    // the dialog and ignore repeat activation while waiting for the write.
    await copy.press('Enter');
    await wait('.fix-sheet button[aria-busy="true"]:focus');
    await p.keyboard.press('Enter');
    await p.evaluate(() => window.finishDraftCopy());
    await wait('#fix-status:has-text("Copied")');
    await p.keyboard.press('Tab');
    await wait('.fix-sheet .ib:focus');
    assert.deepEqual(await p.evaluate(() => window.draftTest), {
      copies: [original + '\n' + track],
      deny: false,
      reads: 0,
    });
    await press('Done');
    await wait('.check-next button:focus');
  } finally {
    await p.evaluate(() => {
      delete navigator.clipboard;
      delete window.draftTest;
      delete window.finishDraftCopy;
    });
  }
}

export async function checkReviewTools({ p, repo, write, git, picker, inspect }) {
  const press = async (name) =>
    p.getByRole('button', { name, exact: true }).click({ timeout: 6000 });
  // A recheck keeps the last result in place, inert, until the new read lands.
  const wait = async (selector) => {
    await p.locator('.review-body[aria-busy]').waitFor({ state: 'detached', timeout: 6500 });
    await p.locator(selector).first().waitFor({ timeout: 6500 });
  };
  const fee = (n) =>
    `export function shipping(total) {\n  if (total >= ${n}) return 0;\n  return 5;\n}\n`;
  const track = 'review-session-private-924';
  const leaks = [];
  const checkRequest = (r) => {
    if (r.url().includes(track) || r.postData()?.includes(track)) leaks.push(r.resourceType());
  };
  p.on('request', checkRequest);
  write('src/shipping.js', fee(70));
  write('src/legacy-shipping.js', fee(70));
  write(
    'src/checkout.js',
    "import { shipping } from './shipping.js';\nexport const order = total => total + shipping(total);\n",
  );
  write(
    'test/checkout.test.js',
    "import { order } from '../src/checkout.js';\nassert.equal(order(85), 85);\n",
  );
  write(
    'test/shipping.test.js',
    "import { shipping } from '../src/shipping.js';\nassert.equal(shipping(60), 5);\n",
  );
  git('add', 'src', 'test');
  git('commit', '-qm', 'Charge for orders below 70');
  write('src/shipping.js', fee(80));
  const shippingCase = (expected, name = 'shipping') =>
    write(
      'test/shipping.test.js',
      "import { shipping } from '../src/" +
        name +
        ".js';\nassert.equal(shipping(60), 5);\n" +
        (expected == null ? '' : 'assert.equal(shipping(75), ' + expected + ');\n'),
    );
  shippingCase(0);
  write(
    'src/labels.js',
    "export const checkoutTitle = 'Buy now';\nexport const receiptTitle = 'Order confirmation';\n",
  );
  git('add', 'src/shipping.js');
  const index = fs.readFileSync(path.join(repo, '.git', 'index'));
  await picker(repo);
  await p.click('.changes-shortcut');
  await wait('.quick-review .pull-quiz');
  await assert.rejects(
    p.evaluate(() => window.bento.reviewLinks('bad', '../', 'xx')),
    /didn’t look right/,
  );
  await assert.rejects(
    p.evaluate(() => window.bento.reviewLinks('bad', 'last', 'a'.repeat(64))),
    /no longer available/,
  );
  await press('Check my prompt');
  const field = p.locator('#review-request');
  await wait('#review-request:focus');
  await inspect('prompt');
  const prompt = `Make shipping free on orders of $80 or more.
Show “Order confirmation”.
Send an email receipt.`;
  await field.fill(prompt);
  await field.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter');
  await wait('.review-need.is-disagree');
  assert.deepEqual(await p.locator('.need-state').allInnerTexts(), [
    'Test may disagree',
    'Related edit',
    'No match',
  ]);
  await inspect('compared');
  const comparison = async () =>
    (await p.locator('.request-case').innerText()).replace(/\s+/g, ' ');
  assert.match(await comparison(), /shipping\(75\).*Test expects 0.*≠.*Code suggests 5/);
  await p.locator('.request-case button').press('Enter');
  await wait('.pull-row.is-line:focus');
  assert.match(await p.locator('.pull-row.is-line').innerText(), /return 5/);
  await press('Back to prompt');
  await wait('.request-case button:focus');
  await checkFixDraft({ p, press, wait, track, inspect });
  await press('Recheck edits');
  await wait('.check-summary:focus:has-text("No changes")');
  // The stale implementation still returns zero. Changing the expected value
  // to five while pointing at it would make this real-world test fail.
  shippingCase(5, 'legacy-shipping');
  await press('Recheck edits');
  await wait('.is-check:has-text("another file")');
  assert.equal(await p.locator('.request-case').count(), 0);
  assert.match(await p.locator('.check-summary').innerText(), /3 to check/);
  await inspect('import-check');
  await p.locator('.is-check .review-cite:has-text("Import")').press('Enter');
  await wait('.pull-row.is-line:focus');
  assert.match(await p.locator('.pull-row.is-line').innerText(), /legacy-shipping/);
  await press('Back to prompt');
  await wait('.is-check .review-cite:focus');
  await press('Draft fix prompt');
  const uncertain = await p.locator('.fix-sheet textarea').inputValue();
  assert.match(uncertain, /Make shipping free/);
  assert.match(uncertain, /which file the test imports/);
  assert.doesNotMatch(uncertain, /legacy|\.js|assert\.equal/);
  await press('Cancel');
  await press('Try the boundary');
  await wait('.risk-unverified');
  await wait('.risk-disclaimer');
  assert.equal(await p.locator('.risk-mismatch').count(), 0);
  await inspect('import-impact');
  await press('Check my prompt');
  shippingCase(0);
  await press('Recheck edits');
  await wait('.review-need.is-disagree');
  shippingCase(5);
  await press('Recheck edits');
  await wait('.need-state:has-text("Test now agrees")');
  await wait('.need-before:has-text("Test may disagree")');
  assert.match(await comparison(), /shipping\(75\).*Test expects 5.*=.*Code suggests 5/);
  assert.match(
    await p.locator('.check-summary').innerText(),
    /1 result changed.*2 to check.*Bento didn’t run tests/,
  );
  await inspect('rechecked');
  await p.locator('.is-match .review-cite:has-text("shipping.test.js")').click();
  await wait('.pull-row.is-line:focus');
  assert.match(await p.locator('.pull-row.is-line').innerText(), /shipping\(75\), 5/);
  await press('Back to prompt');
  await wait('.is-match .review-cite:focus');
  await press('Draft fix prompt');
  const nextDraft = await p.locator('.fix-sheet textarea').inputValue();
  assert.doesNotMatch(nextDraft, /shipping|review-session/);
  assert.match(nextDraft, /Send an email receipt/);
  await press('Cancel');
  shippingCase(null);
  await press('Recheck edits');
  await wait('.is-check:has-text("earlier test case")');
  shippingCase(0);
  await press('Recheck edits');
  await wait('.review-need.is-disagree');
  await press('Try the boundary');
  await wait('.risk-mismatch');
  await wait('.risk-disclaimer');
  await press('Check my prompt');
  await p.locator('.review-need.is-related .review-cite').first().click();
  await wait('.pull-row.is-line:focus');
  assert.match(await p.locator('.pull-row.is-line').innerText(), /receiptTitle/);
  assert.equal(await p.locator('.pull-quiz').count(), 0);
  await inspect('cited');
  await press('Back to prompt');
  await wait('.review-need.is-related .review-cite:focus');
  await press('Edit prompt');
  assert.equal(await field.inputValue(), prompt);
  await field.fill('Make shipping free above $80.\nNever send ' + track + '.');
  await press('Compare');
  await wait('.review-need.is-conflict');
  await p.locator('.local-tabs button[aria-label^="Staged,"]').click();
  await wait('.review-need.is-conflict');
  assert.equal(await p.locator('.review-cite:has-text("shipping.test")').count(), 0);
  await press('Draft fix prompt');
  assert.match(await p.locator('.fix-sheet textarea').inputValue(), /^Check my staged changes/);
  await press('Cancel');
  await p.locator('.local-tabs button:has-text("Unstaged")').click();
  await wait('.review-need.is-tests');
  await press('Draft fix prompt');
  assert.match(await p.locator('.fix-sheet textarea').inputValue(), /^Check my unstaged changes/);
  await press('Cancel');
  await p.locator('.local-tabs button:has-text("All edits")').click();
  await wait('.review-need.is-conflict');
  await press('What could break?');
  await wait('.risk-disclaimer');
  await wait('.risk-mismatch');
  assert.match(await p.locator('.impact-flow').innerText(), /src\/checkout\.js/);
  assert.match(await p.locator('.impact-flow').innerText(), /test\/checkout\.test\.js/);
  await inspect('impact');
  await p.locator('.quick-trial input').press('End');
  assert.match(
    await p.locator('.quick-trial output').innerText(),
    /Returns 0\s*Current edits\s*Returns 0/,
  );
  await p.locator('.risk-mismatch .review-cite').click();
  await wait('.pull-row.is-line:focus');
  assert.match(await p.locator('.pull-row.is-line').innerText(), /shipping\(75\)/);
  await press('Back to impact');
  await wait('.risk-mismatch .review-cite:focus');
  await press('Next file');
  await press('Previous file');
  await wait('.risk-mismatch');
  await press('Check my prompt');
  assert.match(await p.locator('.review-results').innerText(), new RegExp(track));
  const stored = await p.evaluate(() =>
    JSON.stringify([localStorage, sessionStorage, history.state, location.href]),
  );
  assert.ok(!stored.includes(track));
  await press('Clear');
  await wait('#review-request:focus');
  assert.equal(await field.inputValue(), '');
  assert.deepEqual(fs.readFileSync(path.join(repo, '.git', 'index')), index);
  await field.fill(track);
  await p.click('.side nav button:has-text("Learn")');
  await p.click('.changes-shortcut');
  await wait('.quick-review');
  await press('Check my prompt');
  assert.equal(await field.inputValue(), '');
  await field.fill('Make shipping free at $80 or more.');
  await press('Compare');
  await wait('.review-need.is-disagree');
  write('src/shipping.js', fee(80).replace(') return 0;', ') {\n    return 5;\n  }'));
  await press('Recheck edits');
  await wait('.review-need.is-check:has-text("returns 5")');
  await p.locator('.review-need.is-check .review-cite').nth(1).click();
  await wait('.pull-row.is-line:focus');
  assert.match(await p.locator('.pull-row.is-line').innerText(), /return 5/);
  await press('Back to prompt');
  await wait('.review-need.is-check .review-cite:focus');
  write('src/shipping.js', fee(90));
  await press('What could break?');
  await wait('.risk-links [role=alert]:has-text("project changed")');
  await press('Refresh changes');
  await wait('.risk-disclaimer');
  await press('Check my prompt');
  await wait('.review-need.is-conflict');
  assert.match(await p.locator('.review-need.is-conflict').innerText(), /90/);
  await press('Last commit');
  await wait('.local-commit');
  await press('Draft fix prompt');
  assert.match(await p.locator('.fix-sheet textarea').inputValue(), /^Check the latest commit/);
  await press('Cancel');
  await press('Clear');
  await press('Use commit title');
  assert.equal(await field.inputValue(), 'Charge for orders below 70');
  await p.click('.side nav button:has-text("Learn")');
  git('add', 'src', 'test');
  git('commit', '-qm', 'Review the next edit separately');
  write(
    'src/greeting.js',
    "export function greeting(id) {\n  return id === 0 ? 'Hello' : 'Hi';\n}\n",
  );
  write(
    'test/greeting.test.js',
    [
      "import { greeting } from '../src/greeting.js';",
      "assert.equal(greeting(0), 'Hello');",
      "assert.equal(greeting(1), 'Hi');",
    ].join('\n'),
  );
  await p.click('.changes-shortcut');
  await wait('.quick-review .pull-quiz');
  await p
    .locator('.quick-review .pull-quiz button')
    .filter({ hasText: 'Hello' })
    .first()
    .press('Enter');
  await wait('.quick-review .review-cite');
  await inspect('related');
  await p.locator('.quick-review .review-cite').press('Enter');
  await wait('.pull-row.is-line:focus');
  assert.match(await p.locator('.pull-row.is-line').innerText(), /function greeting/);
  await press('Back to review');
  await wait('.quick-review .review-cite:focus');
  await wait('.quick-review .is-correct');
  await press('Check my prompt');
  await field.fill('Change the PIN to 2947.');
  await press('Compare');
  await press('Draft fix prompt');
  await wait('#fix-status:has-text("left out")');
  const redacted = p.locator('.fix-sheet textarea');
  assert.equal(await redacted.inputValue(), '');
  assert.ok(!/2947/.test(await p.locator('.fix-sheet').innerText()));
  await redacted.fill('Check the greeting.');
  assert.ok(await p.getByRole('button', { name: 'Copy prompt', exact: true }).isEnabled());
  await press('Cancel');
  // Saving the whole change as a commit leaves no edits. A recheck must
  // stay on the selected view and never call the empty result a success.
  git('add', 'src', 'test');
  git('commit', '-qm', 'Save greeting');
  await press('Recheck edits');
  await wait('.local-empty:has-text("can’t confirm a fix")');
  assert.equal(await p.locator('.review-need').count(), 0);
  await press('Review last commit');
  await wait('.local-commit:has-text("Save greeting")');
  await press('Recheck commit');
  await wait('.check-summary:has-text("No changes")');
  p.off('request', checkRequest);
  assert.deepEqual(leaks, []);
  await p.click('.side nav button:has-text("Learn")');
}
