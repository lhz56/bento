// How one step of a test's story reads in plain words: on its tile, in the
// question that names the story and in the steps to try by hand. Each word
// comes from the step's own line. A click is only a click: leaving a field,
// pointing at a button or ticking a box each keep their own words.

// Modifier symbols as on a Mac keyboard, words for the rest.
const KEY_NAMES = {
  Meta: '⌘',
  Control: '⌃',
  Shift: '⇧',
  Alt: '⌥',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  ' ': 'Space',
};
export const keyLabel = (key) =>
  key
    .split(/\+(?=.)/)
    .map((k) => KEY_NAMES[k] || (k.length === 1 ? k.toUpperCase() : k))
    .join('');
const keys = (frame) => keyLabel(frame.key) + (frame.alt ? ` or ${keyLabel(frame.alt)}` : '');

const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const NOUNS = {
  textbox: 'box',
  searchbox: 'search box',
  combobox: 'list',
  menuitem: 'menu item',
  listitem: 'item',
  radio: 'option',
  spinbutton: 'number box',
};

// An element as the test names it. A role and name, a label or a placeholder
// read as words. A CSS selector or a variable stays code.
export function targetName(t, max = 32) {
  if (!t?.label) return { text: 'the field', code: false };
  if (t.how === 'getByRole') {
    const noun = NOUNS[t.role] || t.role;
    return { text: t.text ? `the “${clip(t.text, max)}” ${noun}` : `the ${noun}`, code: false };
  }
  if (t.how === 'getByLabel' || t.how === 'getByPlaceholder')
    return { text: `the “${clip(t.text, max)}” field`, code: false };
  if (t.how === 'getByText' || t.how === 'getByTitle' || t.how === 'getByAltText')
    return { text: `“${clip(t.text, max)}”`, code: false };
  return { text: clip(t.label, max), code: true };
}
const named = (frame, max) => (frame.self ? 'the field' : targetName(frame.target, max).text);

// The moment a story turns on, for its title: “after Escape”.
export function whenOf(frame) {
  if (!frame) return 'after these steps';
  const t = named(frame, 28);
  if (frame.kind === 'key') return `after ${keyLabel(frame.key)}`;
  if (frame.kind === 'nav')
    return {
      reload: 'after a reload',
      goBack: 'after going back',
      goForward: 'after going forward',
      goto: 'after opening another page',
    }[frame.verb];
  if (frame.kind === 'fill' || frame.kind === 'write')
    return frame.target?.label ? `when you type in ${t}` : 'when you type in another field';
  const self = frame.self;
  return (
    {
      click: self ? 'after a click in the field' : `after a click on ${t}`,
      dblclick: self ? 'after a double-click in the field' : `after a double-click on ${t}`,
      tap: self ? 'after a tap on the field' : `after a tap on ${t}`,
      hover: `when you point at ${t}`,
      check: `after you tick ${t}`,
      uncheck: `after you untick ${t}`,
      focus: self
        ? `when the field gets focus${frame.back ? ' again' : ''}`
        : `when you move to ${t}`,
      blur: self ? 'when you leave the field' : `when you leave ${t}`,
    }[frame.verb] || 'after these steps'
  );
}

// A quoted value that ends a sentence keeps its own full stop: “Done.” not “Done.”.
export const sentence = (s) => s.replace(/([.!?…])”\.$/, '$1”');
// One step to try by hand, as a sentence. The field is named on the first.
export function sentenceOf(frame) {
  return sentence(stepSentence(frame) || '');
}
function stepSentence(frame) {
  const t = named(frame, 40);
  const value = frame.value != null ? `“${frame.value}”` : '';
  switch (frame.kind) {
    case 'fill':
      return frame.role === 'start'
        ? `Type ${value} in ${targetName(frame.target, 40).text}.`
        : `Type ${value} in ${t}.`;
    case 'seen':
      return `Start with ${value} in ${targetName(frame.target, 40).text}.`;
    case 'key':
      return `Press ${keys(frame)}.`;
    case 'nav':
      return {
        reload: 'Reload the page.',
        goBack: 'Go back to the previous page.',
        goForward: 'Go forward again.',
        goto: `Open ${frame.url}.`,
      }[frame.verb];
    case 'write':
      if (frame.verb === 'clear') return `Clear ${t}.`;
      if (frame.verb === 'selectOption')
        return value ? `Choose ${value} in ${t}.` : `Choose an option in ${t}.`;
      if (frame.verb === 'setInputFiles') return `Attach a file to ${t}.`;
      return value ? `Type ${value} in ${t}.` : `Type in ${t}.`;
    case 'click':
      return (
        {
          click: frame.self ? 'Click in the field.' : `Click ${t}.`,
          dblclick: `Double-click ${t}.`,
          tap: `Tap ${t}.`,
          hover: `Point at ${t} without clicking.`,
          check: `Tick ${t}.`,
          uncheck: `Untick ${t}.`,
          focus: frame.self
            ? `Put the cursor ${frame.back ? 'back ' : ''}in the field.`
            : `Move to ${t}.`,
          blur: frame.self ? 'Leave the field: click outside it.' : `Leave ${t}.`,
        }[frame.verb] || `Click ${t}.`
      );
    case 'see':
      return {
        focused: frame.self
          ? `The cursor is ${frame.back ? 'back ' : ''}in the field.`
          : `The cursor is in ${t}.`,
        visible: `${capital(t)} shows.`,
        hidden: `${capital(t)} goes away.`,
        present: `Wait for ${t}.`,
      }[frame.what];
    case 'check':
      return `Check that the field still shows ${value}.`;
    default:
      return '';
  }
}
const capital = (s) => (s.startsWith('the ') ? 'T' + s.slice(1) : s);

const VERBS = {
  click: 'Click',
  dblclick: 'Double-click',
  tap: 'Tap',
  check: 'Tick',
  uncheck: 'Untick',
  hover: 'Point at',
  focus: 'Go to',
  blur: 'Leave',
};
const WRITES = { clear: 'Clear', selectOption: 'Choose', setInputFiles: 'Attach to' };
// Each kind of step has its own mark: leaving a field isn't a click.
const GLYPHS = {
  click: '↖',
  dblclick: '↖↖',
  tap: '◉',
  hover: '◌',
  check: '☑',
  uncheck: '☐',
  focus: '⇤',
  blur: '⇥',
};

// A tile on the storyboard: a glyph, a short title, a value and the element.
// valueCode and whereCode say which of them is code, such as a CSS selector.
export function tileOf(frame) {
  const field = targetName(frame.target);
  const other = frame.self ? { text: '', code: false } : field;
  const via = frame.via ? `${frame.via}()` : '';
  const tile = (props) => ({
    quoted: false,
    valueCode: false,
    where: '',
    whereCode: false,
    via,
    ...props,
  });
  switch (frame.kind) {
    case 'fill':
      return tile({
        kind: 'type',
        title: 'Type',
        value: clip(frame.value, 40),
        quoted: true,
        where: frame.role === 'start' ? field.text : other.text,
        whereCode: frame.role === 'start' ? field.code : other.code,
      });
    case 'seen':
      return tile({
        kind: 'type',
        title: 'Shows',
        value: clip(frame.value, 40),
        quoted: true,
        where: field.text,
        whereCode: field.code,
      });
    case 'key':
      return tile({
        kind: 'key',
        title: 'Press',
        glyph: keyLabel(frame.key),
        value: keys(frame),
        where: frame.target ? other.text : '',
        whereCode: other.code,
      });
    case 'click':
      return tile({
        kind: 'click',
        glyph: GLYPHS[frame.verb] || '↖',
        title:
          frame.verb === 'focus' && frame.self
            ? frame.back
              ? 'Back to'
              : 'Go to'
            : VERBS[frame.verb] || 'Click',
        value: frame.self ? 'the field' : other.text,
        valueCode: other.code,
      });
    case 'write':
      return frame.value != null
        ? tile({
            kind: 'type',
            title: WRITES[frame.verb] || 'Type',
            value: clip(frame.value, 40),
            quoted: true,
            where: other.text,
            whereCode: other.code,
          })
        : tile({
            kind: 'type',
            title: WRITES[frame.verb] || 'Type in',
            value: frame.self ? 'the field' : other.text,
            valueCode: other.code,
          });
    case 'nav':
      return tile({
        kind: 'nav',
        title: { reload: 'Reload', goBack: 'Go back', goForward: 'Go forward', goto: 'Open' }[
          frame.verb
        ],
        value: frame.verb === 'goto' ? clip(frame.url, 40) : 'the page',
        valueCode: frame.verb === 'goto',
      });
    case 'see':
      return tile({
        kind: 'see',
        title: { focused: 'Cursor in', visible: 'Shows', hidden: 'Hides', present: 'Waits for' }[
          frame.what
        ],
        value: frame.self ? 'the field' : other.text,
        valueCode: other.code,
      });
    case 'check':
      return tile({
        kind: 'check',
        title: 'Check',
        value: clip(frame.value, 40),
        quoted: true,
        where: field.text,
        whereCode: field.code,
        hidden: true,
      });
    default:
      return null;
  }
}
