// Which illustrative example fits the opening of a private review. Only the
// kind of change decides. The example's content is fixed and bundled with
// the app (electron/review-examples.cjs); nothing from the review goes in.
export const EXAMPLE_IDS = [
  'draft',
  'limit',
  'expectation',
  'once',
  'guard',
  'fallback',
  'keys',
  'text',
  'missing',
  'shown',
];

export function exampleFor(note) {
  if (!note) return null;
  if (note.kind === 'storyboard' || note.inputText) return 'draft';
  if (note.kind === 'paired') return 'expectation';
  if (note.kind === 'message') {
    const { op, expected } = note.claim;
    if ((op === '===' || op === '==') && expected === '1') return 'once';
    return /[<>]/.test(op) ? 'limit' : 'expectation';
  }
  if (note.behavior) return 'expectation';
  if (note.copy) return 'text';
  const byConcept = {
    'Boundary conditions': 'limit',
    'Early returns': 'guard',
    'Fallback values': 'fallback',
    'Storage keys': 'keys',
    'Page structure': 'text',
    'Optional chaining': 'missing',
    'Conditional rendering': 'shown',
  };
  // No example is better than one about a different kind of change.
  return byConcept[note.concept] || (note.trial ? 'limit' : null);
}
