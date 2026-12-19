// The second pass lives only in the open review. Never save a patch, the
// request or the draft in a snapshot. A changed line can move on the next read.
import { comparePrompt, expectedRule, resultLabel } from './reviewPrompt.js';
import { credential, exposes } from './reviewPrivacy.js';

export const needsCheck = (item) => item.state !== 'match' || item.fact === 'condition';

export function snapshotOf(result, revision) {
  return {
    ...revision,
    partial: result.partial,
    items: result.items.map((item) => ({
      label: resultLabel(item),
      watch: item.watch,
      pending: item.pending,
    })),
  };
}

export function reviewAgain(index, text, revision, before) {
  const sameBase =
    before &&
    before.scope === revision.scope &&
    before.head === revision.head &&
    before.branch === revision.branch;
  const result = comparePrompt(index, text, sameBase ? before.items : []);
  const extra = result.unasked ? result.unasked.edits.length + result.unasked.more : 0;
  const remaining = result.items.filter(needsCheck).length + extra;
  const changes = result.items.map((item, i) => {
    const old = sameBase && before.items[i]?.label;
    return old && old !== resultLabel(item) ? old : '';
  });
  const n = changes.filter(Boolean).length;
  let summary = '';
  if (before) {
    if (!sameBase) summary = 'The comparison changed. Showing a fresh review.';
    else if (revision.stamp && before.stamp === revision.stamp && result.partial === before.partial)
      summary = 'No changes in the edits Bento could read.';
    else if (!n) summary = 'The edits changed. The review labels stayed the same.';
    else summary = n + (n === 1 ? ' result changed.' : ' results changed.');
  }
  return { ...result, scope: revision.scope, remaining, summary, changes };
}

const advice = {
  conflict: 'Check the exact cutoff and whether the boundary itself should count.',
  disagree:
    'A test may disagree with the code. Run the case first. Check the intended behavior and keep the test coverage intact.',
  missing:
    'I found no clear match in these edits. Check for existing behavior before adding anything.',
  tests: 'Only a test matched. Check the implementation too.',
  related: 'I found a related edit. Verify the behavior, including any edge cases.',
  check: 'Verify this directly. The edits alone were inconclusive.',
  match: 'The condition matches. Check what happens when it passes.',
};

function guidance(item) {
  const rule = expectedRule(item.request);
  let message = advice[item.state];
  if (item.fact === 'nonzero')
    message =
      'The branch at the cutoff returns a nonzero value. Check the final shipping fee on both sides of the cutoff.';
  if (item.checkImport)
    message =
      (item.state === 'conflict' ? message + ' ' : '') +
      'Check which file the test imports. Run the case against the edited function before changing the expected result.';
  else if ((item.watch?.length || item.pending) && item.state !== 'disagree')
    message += ' Recheck the earlier test case and keep its coverage intact.';
  if (!rule?.op || !Number.isSafeInteger(rule.n - 1) || !Number.isSafeInteger(rule.n + 1))
    return message;
  const prefix = /\$\s*\d/.test(item.request) ? '$' : '';
  const [a, b, c] = [rule.n - 1, rule.n, rule.n + 1].map((v) => prefix + v);
  return message + ' Try ' + a + ', ' + b + ' and ' + c + '.';
}

// Deliberately more conservative than the on-screen review. Check the whole
// input before splitting it (passwords and values can be on different lines).
// Edit and copy are separate user actions. Never read the system clipboard.
export function privateDraft(text, steps) {
  if (
    credential(text) ||
    /(?:^|[\W_])(?:PIN|auth|passcode|keychain)(?:$|[\W_])|:\/\/|[\w.+-]@[\w.-]+\.\w+|(?:^|[\s"'(=])(?:\/|~\/|[a-z]:\\)|[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/i.test(
      text,
    )
  )
    return true;
  // guardChange gives each file the same set of private values. exposes
  // also checks for key-like strings even if there's no file.
  return exposes(text, steps[0]?.file);
}

// Only the user's own wording, fixed instructions and numbers derived from
// the request. No generated summaries, paths, labels or code from a diff.
export function fixDraft(result, text, steps) {
  if (privateDraft(text, steps)) return '';
  const requests = result.items
    .filter(needsCheck)
    .map((item, i) => i + 1 + '. ' + item.request + '\n' + guidance(item));
  // (how many, never where or what: the draft carries no paths or code from the diff)
  const n = result.unasked ? result.unasked.edits.length + result.unasked.more : 0;
  if (n)
    requests.push(
      requests.length +
        1 +
        '. ' +
        (n === 1
          ? 'There is 1 edit I didn’t ask for.\nTell me why it was needed, or undo it.'
          : 'There are ' +
            n +
            ' edits I didn’t ask for.\nFor each one, tell me why it was needed, or undo it.'),
    );
  if (!requests.length) return '';
  const target =
    result.scope === 'last'
      ? 'the latest commit'
      : result.scope === 'staged'
        ? 'my staged changes'
        : result.scope === 'since'
          ? 'the saved files and recent commits'
          : result.scope === 'unstaged'
            ? 'my unstaged changes'
            : 'my current edits';
  return [
    'Check ' + target + ' against the requests below. Fix only confirmed gaps.',
    ...requests,
    n
      ? 'Run the relevant checks. Tell me what changed and what you could not verify.'
      : 'Keep unrelated edits intact. Run the relevant checks. Tell me what changed and what you could not verify.',
  ].join('\n\n');
}
