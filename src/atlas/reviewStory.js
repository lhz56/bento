// The opening card of a local review as data: what kind of evidence it is,
// a short title, the steps or the before and after it rests on, and the
// effect in plain words once the reader has made a prediction. Every line it
// shows comes from the reviewed patch, with its own side and number. Steps a
// person takes are tiles. Lines Bento can't put into words are listed as
// written beside them, each with its own line.
import { tileOf } from './storySteps.js';
import { point } from './reviewEvidence.js';

export const KINDS = {
  expectation: 'Test expectation · Not run',
  code: 'Changed code',
  text: 'Visible text',
  edit: 'Changed line',
};
// Shown as written, less a leading await and the closing semicolon.
export const asWritten = (code) =>
  code
    .replace(/^await\s+/, '')
    .replace(/;$/, '')
    .replace(/\s*\n\s*/g, ' ');

export function storyOf(steps, focus) {
  if (!focus) return null;
  const step = steps[focus.at];
  const { note, hunk } = step;
  // A helper defined in another part of the same file cites that part.
  const cite = (row) => {
    if (step.hunk.rows.includes(row)) return point(step, focus.at, row);
    const at = steps.findIndex((s) => s.file === step.file && s.hunk?.rows.includes(row));
    return at < 0 ? null : point(steps[at], at, row);
  };
  const find = (side, line) => hunk.rows.find((r) => r[side] === line);
  const kind = note.behavior
    ? 'expectation'
    : note.unchanged || note.kind === 'quiet'
      ? 'edit'
      : note.concept === 'Page structure' || note.copy || note.kind === 'screen'
        ? 'text'
        : 'code';
  const story = {
    kind,
    status: KINDS[kind],
    title: note.what,
    effect: note.effect || null,
    quote: note.claim?.message || null,
    rule: note.claim ? `${note.claim.subject} ${note.claim.op} ${note.claim.expected}` : null,
    frames: null,
    asides: [],
    screen: null,
    compare: null,
    added: false,
  };
  if (note.story) {
    const all = note.story.frames;
    // Every step keeps a line to open. One that can't be cited isn't shown.
    story.frames = all
      .filter((f) => f.role !== 'aside')
      .map((f) => ({ ...tileOf(f), ref: cite(f.row), def: f.def ? cite(f.def) : null }))
      .filter((t) => t.ref);
    story.asides = all
      .filter((f) => f.role === 'aside')
      .map((f) => ({ code: asWritten(f.code), ref: cite(f.row) }))
      .filter((a) => a.ref);
  }
  if (note.screen)
    story.screen = {
      items: note.screen.items.map((i) => ({
        role: i.role,
        value: i.value,
        name: i.name,
        ref: cite(i.row),
      })),
      more: note.screen.more,
    };
  const pair = note.pair || note.copy;
  if (pair) {
    const before = find('old', pair.before.line);
    const after = find('now', pair.after.line);
    if (before && after)
      story.compare = {
        subject: note.pair ? note.pair.actual : `Words on the ${note.copy.label}`,
        code: !!note.pair,
        before: { label: 'Before', value: pair.before.value, ref: cite(before) },
        after: { label: 'Now', value: pair.after.value, ref: cite(after), hidden: true },
      };
  }
  // A plus-only opening has no earlier version in this patch. Say only that.
  // A line shown without its text still counts where it is.
  const covered = (focus.withheld || []).map((ref) =>
    hunk.rows.find((r) => (ref.old ? r.sign === '-' && r.old === ref.line : r.now === ref.line)),
  );
  const shown = [...focus.proof, ...covered].filter(Boolean);
  const lines = shown.length
    ? shown
    : [find(note.side === 'before' ? 'old' : 'now', note.line)].filter(Boolean);
  story.added = !story.compare && lines.length > 0 && lines.every((r) => r.sign === '+');
  return story;
}
