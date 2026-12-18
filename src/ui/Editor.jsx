// The code editor (CodeMirror): Bento's colours, the lines a lesson points at lit up, errors marked on their line,
// and words you can tap for their meaning. It says how to leave it with a keyboard (Escape, then Tab).
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  EditorState,
  EditorSelection,
  StateField,
  StateEffect,
  Compartment,
  RangeSetBuilder,
} from '@codemirror/state';
import {
  EditorView,
  keymap,
  lineNumbers,
  gutters,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
  Decoration,
  ViewPlugin,
  hoverTooltip,
  WidgetType,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import {
  syntaxHighlighting,
  HighlightStyle,
  indentOnInput,
  bracketMatching,
  syntaxTree,
  indentUnit,
} from '@codemirror/language';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { completeExt, completionKeymap } from './complete.js';
import { python } from '@codemirror/lang-python';
import { html } from '@codemirror/lang-html';
import { javascript } from '@codemirror/lang-javascript';
import { sql, SQLite } from '@codemirror/lang-sql';
import { css } from '@codemirror/lang-css';
import { tags as t } from '@lezer/highlight';
import { haptic } from './touch.js';
import { t as tr } from '../i18n.js';
import { WEB } from '../web.js';

// ---------------------------------------------------------------- theme
const hl = HighlightStyle.define([
  {
    tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.definitionKeyword, t.moduleKeyword],
    color: 'var(--syn-kw)',
  },
  {
    tag: [
      t.function(t.variableName),
      t.function(t.propertyName),
      t.definition(t.function(t.variableName)),
    ],
    color: 'var(--syn-fn)',
  },
  { tag: [t.className, t.typeName, t.definition(t.className)], color: 'var(--syn-type)' },
  { tag: [t.string, t.special(t.string)], color: 'var(--syn-str)' },
  { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--syn-num)' },
  { tag: [t.comment, t.lineComment, t.blockComment], color: 'var(--syn-com)', fontStyle: 'italic' },
  { tag: [t.propertyName], color: 'var(--syn-prop)' },
  { tag: [t.self], color: 'var(--syn-kw)', fontStyle: 'italic' },
  { tag: [t.operator, t.punctuation, t.bracket], color: 'var(--syn-punc)' },
]);
const theme = EditorView.theme({
  '&': {
    height: '100%',
    fontSize: 'var(--code-size)',
    background: 'transparent',
    color: 'var(--ink)',
  },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.75', overflow: 'auto' },
  '.cm-content': { padding: '14px 0 40px', caretColor: 'var(--accent)' },
  '.cm-line': { padding: '0 18px 0 6px' },
  '.cm-gutters': {
    background: 'transparent',
    border: 'none',
    color: 'var(--ink-4)',
    paddingLeft: '6px',
  },
  '.cm-lineNumbers .cm-gutterElement': {
    padding: '0 10px 0 8px',
    minWidth: '30px',
    fontSize: '11.5px',
  },
  '.cm-activeLine': { background: 'var(--active-line)' },
  '.cm-activeLineGutter': { background: 'transparent', color: 'var(--ink-2)' },
  '.cm-cursor': { borderLeft: '2px solid var(--accent)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
    background: 'var(--selection) !important',
  },
  '.cm-matchingBracket': { background: 'var(--butter-soft)', outline: 'none', borderRadius: '3px' },
  '&.cm-focused': { outline: 'none' },
  '.cm-tooltip': { border: 'none', background: 'transparent' },
});

// ---------------------------------------------------------------- marks (highlights / step / error / diff)
const setMarks = /** @type {import('@codemirror/state').StateEffectType<any>} */ (
  StateEffect.define()
);
const marksField = StateField.define({
  create: () => ({
    link: null,
    step: null,
    err: null,
    diff: null,
    note: null,
    hover: null,
    who: null,
  }),
  update(v, tr) {
    for (const e of tr.effects) if (e.is(setMarks)) v = { ...v, ...e.value };
    return v;
  },
});
class ErrWidget extends WidgetType {
  constructor(msg) {
    super();
    this.msg = msg;
  }
  eq(o) {
    return o.msg === this.msg;
  }
  toDOM() {
    const d = document.createElement('div');
    d.className = 'cm-err-msg';
    d.textContent = this.msg;
    return d;
  }
}
const marksDeco = EditorView.decorations.compute([marksField, 'doc'], (state) => {
  const marks = state.field(marksField);
  const doc = state.doc;
  const lineCount = doc.lines;
  const cls = new Map();
  const add = (l, c) => {
    if (l >= 1 && l <= lineCount) cls.set(l, (cls.get(l) || '') + ' ' + c);
  };
  if (marks.diff) marks.diff.forEach((l) => add(l, 'cm-hl-add'));
  (marks.who?.bento || []).forEach(([a, b]) => {
    for (let l = a; l <= b; l++) add(l, 'cm-who-bento' + (l === a ? ' cm-who-first' : ''));
  });
  (marks.who?.you || []).forEach(([a, b]) => {
    for (let l = a; l <= b; l++) add(l, 'cm-who-you' + (l === a ? ' cm-who-first' : ''));
  });
  if (marks.link)
    for (let l = marks.link[0]; l <= marks.link[1]; l++)
      add(
        l,
        'cm-hl-link' +
          (l === marks.link[0] ? ' cm-hl-first' : '') +
          (l === marks.link[1] ? ' cm-hl-last' : ''),
      );
  if (marks.note) for (let l = marks.note[0]; l <= marks.note[1]; l++) add(l, 'cm-hl-note');
  if (marks.step) add(marks.step, 'cm-hl-step');
  if (marks.err?.line) add(marks.err.line, 'cm-hl-err');
  const builder = /** @type {RangeSetBuilder<Decoration>} */ (new RangeSetBuilder());
  [...cls.keys()]
    .sort((a, c) => a - c)
    .forEach((docLine) => {
      const line = doc.line(docLine);
      builder.add(line.from, line.from, Decoration.line({ class: cls.get(docLine).trim() }));
      if (marks.err?.line === docLine && marks.err.msg)
        builder.add(
          line.to,
          line.to,
          Decoration.widget({ widget: new ErrWidget(marks.err.msg), block: true, side: 1 }),
        );
    });
  return builder.finish();
});

// ---------------------------------------------------------------- scrubbable numbers
const numMark = Decoration.mark({ class: 'cm-num' });
const numberPlugin = ViewPlugin.fromClass(
  class {
    constructor(v) {
      this.decorations = this.build(v);
    }
    update(u) {
      if (u.docChanged || u.viewportChanged || syntaxTree(u.startState) !== syntaxTree(u.state))
        this.decorations = this.build(u.view);
    }
    build(view) {
      const builder = /** @type {RangeSetBuilder<Decoration>} */ (new RangeSetBuilder());
      for (const { from, to } of view.visibleRanges)
        syntaxTree(view.state).iterate({
          from,
          to,
          enter: (n) => {
            if (n.name === 'Number') builder.add(n.from, n.to, numMark);
          },
        });
      return builder.finish();
    }
  },
  { decorations: (p) => p.decorations },
);

function scrubHandler(getOnScrub) {
  return EditorView.domEventHandlers({
    mousedown(e, view) {
      if (!e.altKey) return false;
      const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
      if (pos == null) return false;
      let node = syntaxTree(view.state).resolveInner(pos, 1);
      if (node.name !== 'Number') node = syntaxTree(view.state).resolveInner(pos, -1);
      if (node.name !== 'Number') return false;
      e.preventDefault();
      const from = node.from;
      let len = node.to - node.from;
      const text = view.state.sliceDoc(node.from, node.to);
      const v0 = parseFloat(text);
      if (Number.isNaN(v0)) return false;
      const dec = (text.split('.')[1] || '').length;
      const step = dec ? Math.pow(10, -dec) : 1;
      const x0 = e.clientX;
      document.body.classList.add('scrubbing');
      const badge = document.createElement('div');
      badge.className = 'scrub-badge';
      document.body.appendChild(badge);
      const move = (ev) => {
        const px = ev.clientX - x0;
        const mult = ev.shiftKey ? 10 : 1;
        let value = v0 + Math.round(px / (dec ? 3 : 4)) * step * mult;
        if (v0 >= 0 && !dec && value < 0) value = 0;
        const text = dec ? value.toFixed(dec) : String(Math.round(value));
        view.dispatch({
          changes: { from, to: from + len, insert: text },
          userEvent: 'input.scrub',
        });
        len = text.length;
        badge.textContent = `${text}`;
        badge.style.left = `${ev.clientX + 12}px`;
        badge.style.top = `${ev.clientY - 30}px`;
        getOnScrub()?.();
      };
      const up = () => {
        document.body.classList.remove('scrubbing');
        badge.remove();
        removeEventListener('mousemove', move);
        removeEventListener('mouseup', up);
      };
      addEventListener('mousemove', move);
      addEventListener('mouseup', up);
      return true;
    },
  });
}

// ---------------------------------------------------------------- token hover cards
function tokenTooltip(getExplain) {
  return hoverTooltip(
    (view, pos, side) => {
      const node = syntaxTree(view.state).resolveInner(pos, side);
      if (/String|Comment|Number/.test(node.name)) return null;
      const w = view.state.wordAt(pos);
      if (!w) return null;
      const word = view.state.sliceDoc(w.from, w.to);
      if (!/^[A-Za-z_$][\w$]*$/.test(word) || word.length > 40) return null;
      const line = view.state.doc.lineAt(pos);
      const isMember = view.state.sliceDoc(w.from - 1, w.from) === '.';
      return {
        pos: w.from,
        end: w.to,
        above: true,
        create() {
          const dom = document.createElement('div');
          dom.className = 'tok-card';
          const fill = (info) => {
            if (!info) {
              dom.innerHTML = '';
              dom.classList.add('empty');
              return;
            }
            dom.innerHTML = '';
            const head = el('div', 'tok-head');
            head.append(
              el('span', 'tok-word', info.title || word),
              el('span', 'tok-kind', info.t || ''),
            );
            dom.append(head);
            if (info.w) dom.append(el('div', 'tok-what', info.w));
            if (info.p) {
              const p = el('div', 'tok-plain');
              p.append(el('span', 'tok-plain-k', 'here'), el('span', '', info.p));
              dom.append(p);
            }
            if (info.ex) dom.append(el('pre', 'tok-ex', info.ex));
            if (info.line) {
              const j = el('button', 'tok-jump', `Jump to line ${info.line} ↵`);
              j.onclick = () => {
                const l = view.state.doc.line(info.line);
                view.dispatch({ selection: { anchor: l.from }, scrollIntoView: true });
                view.focus();
              };
              dom.append(j);
            }
          };
          const explained = getExplain()?.(word, line.text, {
            isMember,
            lineNo: line.number,
            doc: view.state.doc.toString(),
          });
          if (explained && typeof explained.then === 'function') {
            dom.classList.add('loading');
            dom.append(
              el('div', 'tok-head', ''),
              el('div', 'shimmer', ''),
              el('div', 'shimmer short', ''),
            );
            /** @type {HTMLElement} */ (dom.firstChild).append(
              el('span', 'tok-word', word),
              el('span', 'tok-kind', 'asking…'),
            );
            explained
              .then((info) => {
                dom.classList.remove('loading');
                fill(info);
              })
              .catch(() => fill(null));
          } else fill(explained);
          return { dom };
        },
      };
    },
    { hoverTime: 240 },
  );
}
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// ---------------------------------------------------------------- code you read with a finger (a phone)
// A long line wraps under its own start, a little further in, so wrapped code still reads as code (no sideways scrolling).
const hangIndent = ViewPlugin.fromClass(
  class {
    constructor(v) {
      this.decorations = this.build(v);
    }
    update(u) {
      if (u.docChanged || u.viewportChanged) this.decorations = this.build(u.view);
    }
    build(view) {
      const builder = /** @type {RangeSetBuilder<Decoration>} */ (new RangeSetBuilder());
      for (const { from, to } of view.visibleRanges) {
        for (let pos = from; pos <= to;) {
          const line = view.state.doc.lineAt(pos);
          const indent = /^\s*/.exec(line.text)[0].replace(/\t/g, '    ').length + 2;
          builder.add(
            line.from,
            line.from,
            Decoration.line({
              attributes: {
                style: `padding-left: calc(${indent}ch + 6px); text-indent: -${indent}ch`,
              },
            }),
          );
          pos = line.to + 1;
        }
      }
      return builder.finish();
    }
  },
  { decorations: (p) => p.decorations },
);

// The notes ("base case", "the one rule") sit at the end of their line instead of floating over the code; a tap opens
// what they say right under the line.
const setNoteState = /** @type {import('@codemirror/state').StateEffectType<any>} */ (
  StateEffect.define()
);
const noteField = StateField.define({
  create: () => ({ list: [], open: null, toggle: null }),
  update(v, tr) {
    for (const e of tr.effects) if (e.is(setNoteState)) v = e.value;
    return v;
  },
});
class NoteChip extends WidgetType {
  constructor(n, i, open, toggle) {
    super();
    this.n = n;
    this.i = i;
    this.open = open;
    this.toggle = toggle;
  }
  eq(o) {
    return o.i === this.i && o.open === this.open && o.n.label === this.n.label;
  }
  toDOM() {
    const button = document.createElement('button');
    button.className = `note-chip c${this.i % 4} ${this.open ? 'open' : ''}`;
    button.setAttribute('aria-expanded', String(this.open));
    button.append(
      Object.assign(document.createElement('span'), { className: 'note-dot' }),
      this.n.label,
    );
    button.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.toggle?.(this.i);
    };
    return button;
  }
  ignoreEvent() {
    return true;
  }
}
class NoteText extends WidgetType {
  constructor(n, i) {
    super();
    this.n = n;
    this.i = i;
  }
  eq(o) {
    return o.i === this.i && o.n.text === this.n.text;
  }
  toDOM() {
    const d = document.createElement('div');
    d.className = `note-say c${this.i % 4}`;
    d.textContent = this.n.text;
    return d;
  }
}
const noteDeco = EditorView.decorations.compute([noteField, 'doc'], (state) => {
  const { list, open, toggle } = state.field(noteField);
  const doc = state.doc;
  const out = [];
  list.forEach((item, i) => {
    if (!(item.from >= 1 && item.from <= doc.lines)) return;
    const end = doc.line(item.from).to;
    out.push(
      Decoration.widget({ widget: new NoteChip(item, i, open === i, toggle), side: 1 }).range(end),
    );
    if (open === i && item.text)
      out.push(
        Decoration.widget({ widget: new NoteText(item, i), block: true, side: 2 }).range(end),
      );
  });
  return Decoration.set(out, true);
});
// the word you tapped stays lit while its card is open
const setTapped = /** @type {import('@codemirror/state').StateEffectType<any>} */ (
  StateEffect.define()
);
const tappedField = StateField.define({
  create: () => null,
  update(v, tr) {
    for (const e of tr.effects) if (e.is(setTapped)) v = e.value;
    return tr.docChanged ? null : v;
  },
});
const tappedDeco = EditorView.decorations.compute([tappedField], (state) => {
  const r = state.field(tappedField);
  return r
    ? Decoration.set([Decoration.mark({ class: 'cm-tapped' }).range(r.from, r.to)])
    : Decoration.none;
});
const touchExt = [
  EditorView.lineWrapping,
  hangIndent,
  noteField,
  noteDeco,
  tappedField,
  tappedDeco,
];

const langExt = (lang) =>
  lang === 'python'
    ? python()
    : lang === 'html'
      ? html()
      : lang === 'css'
        ? css()
        : lang === 'sql'
          ? sql({ dialect: SQLite, upperCaseKeywords: true })
          : javascript({ jsx: true, typescript: lang === 'typescript' });

// A finger on the code you're reading: a tap opens the card for that word; a sideways drag on a number changes it, a
// tick at every step, and the code runs again as it goes (Alt-drag does the same with a Mac's mouse).
function fingers(view, cb, setCard) {
  const on = () => cb.current.touch && cb.current.reading;
  let sc = null,
    badge = null,
    lastTick = 0;
  const numAt = (pos) => {
    const tr = syntaxTree(view.state);
    let n = tr.resolveInner(pos, 1);
    if (n.name !== 'Number') n = tr.resolveInner(pos, -1);
    return n.name === 'Number' ? n : null;
  };
  const lit = (r) => view.dispatch({ effects: setTapped.of(r) });
  const start = (e) => {
    sc = null;
    if (!on() || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const pos = view.posAtCoords({ x: touch.clientX, y: touch.clientY });
    const num = pos == null ? null : numAt(pos);
    if (!num) return;
    const text = view.state.sliceDoc(num.from, num.to);
    const v0 = parseFloat(text);
    if (Number.isNaN(v0)) return;
    const dec = (text.split('.')[1] || '').length;
    sc = {
      x0: touch.clientX,
      y0: touch.clientY,
      from: num.from,
      len: num.to - num.from,
      v0,
      dec,
      step: dec ? 10 ** -dec : 1,
      lock: false,
      cur: text,
    };
  };
  const move = (e) => {
    if (!sc) return;
    const touch = e.touches[0];
    const dx = touch.clientX - sc.x0,
      dy = touch.clientY - sc.y0;
    if (!sc.lock) {
      if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) {
        sc = null;
        return;
      }
      if (Math.abs(dx) < 6) return;
      sc.lock = true;
      setCard(null);
      lit({ from: sc.from, to: sc.from + sc.len });
      haptic('light');
      badge = document.createElement('div');
      badge.className = 'scrub-badge touch';
      document.body.appendChild(badge);
    }
    if (e.cancelable) e.preventDefault();
    let val = sc.v0 + Math.round(dx / (sc.dec ? 6 : 9)) * sc.step;
    if (sc.v0 >= 0 && !sc.dec && val < 0) val = 0;
    const text = sc.dec ? val.toFixed(sc.dec) : String(Math.round(val));
    badge.textContent = text;
    badge.style.left = `${touch.clientX}px`;
    badge.style.top = `${touch.clientY - 70}px`;
    if (text === sc.cur) return;
    view.dispatch({
      changes: { from: sc.from, to: sc.from + sc.len, insert: text },
      effects: setTapped.of({ from: sc.from, to: sc.from + text.length }),
      userEvent: 'input.scrub',
    });
    sc.len = text.length;
    sc.cur = text;
    const now = performance.now();
    if (now - lastTick > 28) {
      lastTick = now;
      haptic('select');
    }
    cb.current.onScrub?.();
  };
  const end = () => {
    if (sc?.lock) {
      badge?.remove();
      badge = null;
      setTimeout(() => lit(null), 600);
    }
    sc = null;
  };
  const tap = (e) => {
    if (!on() || e.target.closest?.('.note-chip, .note-say')) return;
    const close = () => {
      setCard(null);
      lit(null);
    };
    const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
    if (pos == null) return close();
    const box = (a, b) => {
      const p = view.coordsAtPos(a),
        q = view.coordsAtPos(b);
      return p && { left: p.left, right: q?.right ?? p.right, top: p.top, bottom: p.bottom };
    };
    const num = numAt(pos);
    if (num) {
      lit({ from: num.from, to: num.to });
      setCard({ id: Math.random(), hint: 'number', at: box(num.from, num.to) });
      return;
    }
    if (/String|Comment/.test(syntaxTree(view.state).resolveInner(pos, 1).name)) return close();
    const w = view.state.wordAt(pos);
    if (!w) return close();
    const word = view.state.sliceDoc(w.from, w.to);
    if (!/^[A-Za-z_$][\w$]*$/.test(word) || word.length > 40) return close();
    const line = view.state.doc.lineAt(pos);
    const at = box(w.from, w.to);
    if (!at) return close();
    lit({ from: w.from, to: w.to });
    const answer = cb.current.explain?.(word, line.text, {
      isMember: view.state.sliceDoc(w.from - 1, w.from) === '.',
      lineNo: line.number,
      doc: view.state.doc.toString(),
    });
    const id = Math.random();
    if (answer && typeof answer.then === 'function') {
      setCard({ id, word, at, loading: true });
      const put = (info) => setCard((c) => (c?.id === id ? { ...c, info, loading: false } : c));
      answer.then(put, () => put(null));
    } else setCard({ id, word, at, info: answer });
  };
  const gone = () => {
    setCard(null);
  };
  const content = view.contentDOM;
  content.addEventListener('click', tap);
  content.addEventListener('touchstart', start, { passive: true });
  content.addEventListener('touchmove', move, { passive: false });
  content.addEventListener('touchend', end);
  content.addEventListener('touchcancel', end);
  view.scrollDOM.addEventListener('scroll', gone, { passive: true });
  return () => {
    badge?.remove();
    content.removeEventListener('click', tap);
    content.removeEventListener('touchstart', start);
    content.removeEventListener('touchmove', move);
    content.removeEventListener('touchend', end);
    content.removeEventListener('touchcancel', end);
    view.scrollDOM.removeEventListener('scroll', gone);
  };
}

// the card for a tapped word: under it (or over it, near the bottom), its little arrow pointing at the word
function TapCard({ card, onClose, onJump }) {
  const ref = useRef(null);
  const [at, setAt] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !card.at) return;
    const w = Math.min(card.hint ? 260 : 330, innerWidth - 24);
    el.style.width = `${w}px`;
    const h = el.offsetHeight;
    const left = Math.min(Math.max(12, card.at.left - 28), innerWidth - w - 12);
    const below = card.at.bottom + 12 + h < innerHeight - 80;
    setAt({
      left,
      width: w,
      top: below ? card.at.bottom + 10 : Math.max(56, card.at.top - 10 - h),
      below,
      arrow: Math.min(Math.max(18, (card.at.left + card.at.right) / 2 - left), w - 18),
    });
  }, [card]);
  useEffect(() => {
    const away = (e) => {
      if (!ref.current?.contains(e.target) && !e.target.closest?.('.cm-content')) onClose();
    };
    document.addEventListener('touchstart', away, true);
    return () => document.removeEventListener('touchstart', away, true);
  }, [onClose]);
  if (!card.loading && !card.hint && !card.info) return null;
  const i = card.info || {};
  return (
    <div
      ref={ref}
      className={`tok-card tap ${at && !at.below ? 'up' : ''}`}
      role="dialog"
      aria-label={card.word || tr('Numbers')}
      style={
        at
          ? { left: at.left, top: at.top, width: at.width, '--arrow': `${at.arrow}px` }
          : { left: 0, top: 0, visibility: 'hidden' }
      }
    >
      {card.hint ? (
        <div className="tok-hint">
          <span aria-hidden="true">↔</span>
          {tr('Drag a number sideways to change it. The code runs again as you go.')}
        </div>
      ) : card.loading ? (
        <>
          <div className="tok-head">
            <span className="tok-word">{card.word}</span>
            <span className="tok-kind">{tr('asking…')}</span>
          </div>
          <div className="shimmer" />
          <div className="shimmer short" />
        </>
      ) : (
        <>
          <div className="tok-head">
            <span className="tok-word">{i.title || card.word}</span>
            <span className="tok-kind">{i.t || ''}</span>
          </div>
          {i.w && <div className="tok-what">{i.w}</div>}
          {i.p && (
            <div className="tok-plain">
              <span className="tok-plain-k">{tr('here')}</span>
              <span>{i.p}</span>
            </div>
          )}
          {i.ex && <pre className="tok-ex">{i.ex}</pre>}
          {i.line && (
            <button className="tok-jump" onClick={() => onJump(i.line)}>
              {tr('Go to line')} {i.line}
            </button>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- showing a few cited lines
// Lines a question cites go to the middle of the code's own scroll area, the whole span when it fits (its first
// line at the top when it doesn't, or the part it names to come first). The first scroll can land on a layout that's still settling (the editor's
// first measure, long lines wrapping, a late font), so for a little while every change in the code's size is
// checked against where those lines really are on screen, and they're brought back only if they're out of sight.
// It lets go as soon as the person scrolls, taps or types, and after a few seconds in any case.
const REVEAL_WATCH_MS = 3000;
const USER_SCROLL = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
function keepInView(view, from, to, focus) {
  const doc = view.state.doc;
  if (from < 1 || from > doc.lines) return () => {};
  const first = doc.line(from),
    last = doc.line(Math.min(Math.max(from, to), doc.lines));
  // (a part of the span to show first when the whole span is taller than the view)
  const part =
    focus && focus[0] >= from && focus[1] >= focus[0] && focus[1] <= last.number
      ? [doc.line(focus[0]), doc.line(focus[1])]
      : null;
  const target = () => {
    const h = view.scrollDOM.clientHeight;
    return part && h > 0 && view.lineBlockAt(last.to).bottom - view.lineBlockAt(first.from).top > h
      ? part
      : [first, last];
  };
  const scroll = () => {
    if (done) return;
    const [a, b] = target();
    // (the head is the first line, so a span taller than the view shows its start)
    const range = EditorSelection.range(b.to, a.from);
    view.dispatch({ effects: EditorView.scrollIntoView(range, { y: 'center' }) });
  };
  let done = false,
    asked = false,
    tries = 0;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  // read where the lines are once CodeMirror has measured, then scroll (it can't be dispatched mid-measure)
  const check = () => {
    if (done || asked) return;
    asked = true;
    view.requestMeasure({
      read: () => {
        asked = false;
        const sc = view.scrollDOM,
          top = sc.getBoundingClientRect().top,
          bottom = top + sc.clientHeight;
        if (done || sc.clientHeight < 1) return true; // (not on screen: nothing to judge)
        const [f, l] = target();
        const a = view.coordsAtPos(f.from, 1),
          b = view.coordsAtPos(l.to, -1);
        if (!a) return false;
        const end = b && b.bottom - a.top <= bottom - top ? b.bottom : a.bottom;
        return a.top >= top - 1 && end <= bottom + 1;
      },
      write: (seen) => {
        if (!seen && tries++ < 8) queueMicrotask(scroll);
      },
    });
  };
  const ro = new ResizeObserver(check);
  const stop = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    ro.disconnect();
    document.fonts?.removeEventListener?.('loadingdone', check);
    view.scrollDOM.removeEventListener('scroll', check);
    for (const e of USER_SCROLL) view.scrollDOM.removeEventListener(e, stop, true);
  };
  ro.observe(view.scrollDOM);
  ro.observe(view.contentDOM);
  document.fonts?.addEventListener?.('loadingdone', check);
  // (a person's scroll starts with a wheel, a touch, a press or a key, which let go first)
  view.scrollDOM.addEventListener('scroll', check, { passive: true });
  for (const e of USER_SCROLL)
    view.scrollDOM.addEventListener(e, stop, { capture: true, passive: true });
  timer = setTimeout(stop, REVEAL_WATCH_MS);
  scroll();
  return stop;
}

// ---------------------------------------------------------------- component
const NONE = [];
/**
 * @typedef {{ from: number, to?: number, label: string, text?: string }} Note
 * @typedef {{
 *   value: string, lang: string, readOnly?: boolean, marks?: any, lens?: 'code' | 'english' | 'both' | 'twin',
 *   english?: string[], notes?: Note[], hoverLine?: number | null, label?: string,
 *   touch?: boolean, reading?: boolean, complete?: boolean, openNoteAt?: { from: number } | null,
 *   onChange?: (value: string, byScrub?: boolean) => void, onRun?: () => void, onStep?: () => void, onScrub?: () => void,
 *   onLineHover?: (line: number | null) => void, onNoteHover?: (range: [number, number] | null) => void,
 *   onEnglishHover?: (line: number | null) => void, onEnglishClick?: (line: number) => void,
 *   onView?: (view: EditorView | null) => void,
 *   explain?: (word: string, lineText: string, at: { isMember: boolean, lineNo: number, doc: string }) => any,
 * }} EditorProps
 * @typedef {{ view: () => EditorView | null, scrollToLine: (line: number) => void, focus: () => void,
 *   revealLines: (from: number, to?: number, focus?: number[]) => () => void, setCursorLine: (line: number) => void }} EditorHandle
 */
/** @type {import('react').ForwardRefExoticComponent<EditorProps & import('react').RefAttributes<EditorHandle>>} */
const Editor = forwardRef(function Editor(/** @type {EditorProps} */ props, ref) {
  // touch: a finger (wrapped lines, notes at line ends, tap a word for its card, drag a number to change it).
  // reading: nothing to type into, so a tap never brings up the keyboard (the phone's Edit button turns it off)
  const {
    value,
    lang,
    readOnly,
    marks,
    lens = 'code',
    english,
    notes = NONE,
    hoverLine,
    onEnglishHover,
    touch = false,
    reading = false,
    complete = true,
  } = props;
  const host = useRef(null),
    wrap = useRef(null);
  const view = useRef(null);
  const cb = useRef(props);
  cb.current = props;
  const langC = useRef(new Compartment()),
    roC = useRef(new Compartment()),
    touchC = useRef(new Compartment()),
    editC = useRef(new Compartment()),
    compC = useRef(new Compartment());
  const [geo, setGeo] = useState({ tops: [], lh: 22, off: 0 });
  const [openNote, setOpenNote] = useState(null);
  const [card, setCard] = useState(null); // the card for a tapped word: { word, at: DOMRect-ish, info, loading }
  const revealing = useRef(/** @type {(() => void) | null} */ (null));

  useImperativeHandle(ref, () => ({
    view: () => view.current,
    scrollToLine(n) {
      const v = view.current;
      if (!v || n < 1 || n > v.state.doc.lines) return;
      const l = v.state.doc.line(n);
      v.dispatch({ effects: EditorView.scrollIntoView(l.from, { y: 'center' }) });
    },
    // (returns a stop, for when what asked for the lines no longer wants them)
    revealLines(from, to = from, focus) {
      const v = view.current;
      if (!v) return () => {};
      revealing.current?.();
      const stop = keepInView(v, from, to, focus);
      revealing.current = stop;
      return stop;
    },
    focus() {
      view.current?.focus();
    },
    setCursorLine(n) {
      const v = view.current;
      if (!v) return;
      const l = v.state.doc.line(Math.min(Math.max(1, n), v.state.doc.lines));
      v.dispatch({ selection: { anchor: l.to }, scrollIntoView: true });
      v.focus();
    },
  }));

  useEffect(() => {
    const measureSoon = () => requestAnimationFrame(measure);
    const editor = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value || '',
        extensions: [
          lineNumbers(),
          WEB ? [EditorView.lineWrapping, gutters({ fixed: false })] : [],
          highlightActiveLine(),
          highlightActiveLineGutter(),
          drawSelection(),
          history(),
          indentOnInput(),
          bracketMatching(),
          closeBrackets(),
          indentUnit.of(lang === 'python' ? '    ' : '  '),
          EditorState.tabSize.of(4),
          syntaxHighlighting(hl),
          theme,
          marksField,
          marksDeco,
          numberPlugin,
          EditorView.contentAttributes.of({
            // (code that can only be read still takes the focus, so its scrolling area can be reached by keyboard)
            ...(readOnly ? { tabindex: '0' } : {}),
            'aria-label':
              props.label ||
              (readOnly
                ? `${lang} code (read only)`
                : `${lang} code editor. Press Escape, then Tab, to leave it.`),
          }),
          scrubHandler(() => cb.current.onScrub),
          touchC.current.of(touch ? touchExt : tokenTooltip(() => cb.current.explain)),
          editC.current.of(EditorView.editable.of(!reading)),
          langC.current.of(langExt(lang)),
          compC.current.of(completeExt(lang, complete && !readOnly)),
          roC.current.of(EditorState.readOnly.of(!!readOnly)),
          keymap.of([
            {
              key: 'Mod-Enter',
              run: () => {
                cb.current.onRun?.();
                return true;
              },
            },
            {
              key: 'Shift-Mod-Enter',
              run: () => {
                cb.current.onStep?.();
                return true;
              },
            },
            ...completionKeymap,
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...historyKeymap,
            indentWithTab,
          ]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !update.transactions.some((tr) => tr.annotation?.(extAnno)))
              cb.current.onChange?.(
                update.state.doc.toString(),
                update.transactions.some((tr) => tr.isUserEvent('input.scrub')),
              );
            if (update.docChanged || update.geometryChanged || update.viewportChanged)
              measureSoon();
          }),
        ],
      }),
    });
    view.current = editor;
    editor.scrollDOM.addEventListener('scroll', measureSoon, { passive: true });
    const onMove = (e) => {
      const p = editor.posAtCoords({ x: e.clientX, y: e.clientY });
      cb.current.onLineHover?.(p == null ? null : editor.state.doc.lineAt(p).number);
    };
    const onLeave = () => cb.current.onLineHover?.(null);
    editor.contentDOM.addEventListener('mousemove', onMove);
    editor.contentDOM.addEventListener('mouseleave', onLeave);
    const ro = new ResizeObserver(measureSoon);
    ro.observe(host.current);
    measureSoon();
    const offTouch = fingers(editor, cb, setCard);
    // (whoever waits to show lines in it hears when it's there and when it's gone: it can load late)
    cb.current.onView?.(editor);
    return () => {
      cb.current.onView?.(null);
      revealing.current?.();
      offTouch();
      ro.disconnect();
      editor.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the editor is made once; later changes reach it through refs and reconfigure
  }, []);

  function measure() {
    const editor = view.current;
    if (!editor || !wrap.current) return;
    const off = editor.documentTop - wrap.current.getBoundingClientRect().top;
    const tops = [];
    const doc = editor.state.doc;
    for (let i = 1; i <= doc.lines; i++) tops.push(editor.lineBlockAt(doc.line(i).from).top);
    setGeo({ tops, lh: editor.defaultLineHeight, off });
  }

  // external value changes (lesson switch, try-chips, steps)
  useEffect(() => {
    const editor = view.current;
    if (!editor) return;
    const cur = editor.state.doc.toString();
    if (value != null && value !== cur)
      editor.dispatch({
        changes: { from: 0, to: cur.length, insert: value },
        annotations: extAnno.of(true),
      });
  }, [value]);
  useEffect(() => {
    view.current?.dispatch({ effects: langC.current.reconfigure(langExt(lang)) });
  }, [lang]);
  useEffect(() => {
    view.current?.dispatch({
      effects: compC.current.reconfigure(completeExt(lang, complete && !readOnly)),
    });
  }, [lang, complete, readOnly]);
  useEffect(() => {
    view.current?.dispatch({
      effects: roC.current.reconfigure(EditorState.readOnly.of(!!readOnly)),
    });
  }, [readOnly]);
  useEffect(() => {
    view.current?.dispatch({ effects: setMarks.of(marks || {}) });
  }, [marks]);
  useEffect(() => {
    view.current?.dispatch({
      effects: touchC.current.reconfigure(
        touch ? touchExt : tokenTooltip(() => cb.current.explain),
      ),
    });
  }, [touch]);
  useEffect(() => {
    const editor = view.current;
    if (!editor) return;
    editor.dispatch({ effects: editC.current.reconfigure(EditorView.editable.of(!reading)) });
    if (reading) {
      setCard(null);
      editor.contentDOM.blur();
    } else if (touch) {
      setCard(null);
      editor.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change between reading and editing moves the focus
  }, [reading]);
  // (a finger's notes live inside the code: open one, and its lines light up the way a hover does on a Mac)
  useEffect(() => {
    if (!touch) return;
    const toggle = (i) => setOpenNote((o) => (o === i ? null : i));
    view.current?.dispatch({
      effects: setNoteState.of({ list: lens === 'english' ? [] : notes, open: openNote, toggle }),
    });
  }, [touch, notes, openNote, lens]);
  useEffect(() => {
    if (!touch) return;
    const n = openNote != null ? notes[openNote] : null;
    cb.current.onNoteHover?.(n ? [n.from, n.to || n.from] : null);
  }, [touch, openNote, notes]);
  useEffect(() => {
    setOpenNote(null);
    setCard(null);
  }, [notes]);
  // a note your agent just pinned opens by itself (after the reset above, which runs first)
  useEffect(() => {
    const f = props.openNoteAt;
    if (!f) return;
    const i = notes.findIndex((n) => n.from === f.from);
    if (i >= 0) setOpenNote(i);
  }, [props.openNoteAt, notes]);
  useLayoutEffect(() => {
    requestAnimationFrame(measure);
  }, [lens]);

  const lineY = (i) => geo.off + (geo.tops[i - 1] ?? (i - 1) * geo.lh);
  const showEnglish = lens === 'both';

  return (
    <div
      className={`ed-wrap lens-${lens} ${touch ? 'touch' : ''} ${reading ? 'reading' : ''}`}
      ref={wrap}
    >
      <div className="ed-code" ref={host} />
      {card && (
        <TapCard
          card={card}
          onClose={() => {
            setCard(null);
            view.current?.dispatch({ effects: setTapped.of(null) });
          }}
          onJump={(line) => {
            const editor = view.current;
            if (!editor) return;
            setCard(null);
            editor.dispatch({
              effects: [
                setTapped.of(null),
                EditorView.scrollIntoView(editor.state.doc.line(line).from, { y: 'center' }),
              ],
              selection: { anchor: editor.state.doc.line(line).from },
            });
          }}
        />
      )}
      {!touch && lens !== 'english' && notes.length > 0 && (
        <div className="ed-notes" style={{ right: showEnglish ? 'calc(42% + 10px)' : 10 }}>
          {notes.map((note, i) => (
            <div
              key={i}
              className={`note-pin ${openNote === i ? 'open' : ''} c${i % 4}`}
              style={{ top: lineY(note.from) + 2 }}
              onMouseEnter={() => {
                setOpenNote(i);
                cb.current.onNoteHover?.([note.from, note.to || note.from]);
              }}
              onMouseLeave={() => {
                setOpenNote(null);
                cb.current.onNoteHover?.(null);
              }}
              // (a finger has no hover: a tap opens it)
              onClick={() => {
                setOpenNote(i);
                cb.current.onNoteHover?.([note.from, note.to || note.from]);
              }}
            >
              <span className="note-dot" />
              <span className="note-label">{note.label}</span>
              {openNote === i && <div className="note-text">{note.text}</div>}
            </div>
          ))}
        </div>
      )}
      {showEnglish && (
        <div className="ed-english">
          {(english || []).map((words, i) => (
            <div
              key={i}
              className={`en-line ${words === null ? 'pending' : ''} ${hoverLine === i + 1 ? 'hot' : ''} ${marks?.step === i + 1 ? 'step' : ''} ${marks?.link && i + 1 >= marks.link[0] && i + 1 <= marks.link[1] ? 'linked' : ''}`}
              style={{ top: lineY(i + 1), height: geo.lh }}
              onMouseEnter={() => onEnglishHover?.(i + 1)}
              onMouseLeave={() => onEnglishHover?.(null)}
              onClick={() => cb.current.onEnglishClick?.(i + 1)}
            >
              {words === null ? <span className="en-shimmer" /> : words}
            </div>
          ))}
        </div>
      )}
    </div>
  );
});
import { Annotation } from '@codemirror/state';
const extAnno = Annotation.define();
export default Editor;
