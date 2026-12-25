// A famous project's reading guide (atlas/guides.js): what it is in plain words, the files to read in order and one
// question about how it works. Each place it points at is looked up in the project's code as it is now; when fewer
// than three are still there, Bento's own walk is used instead.
import { useEffect, useMemo, useState } from 'react';
import { untitled } from '../../atlas/untitled.js';
import { optionalPart } from '../../web/fresh.js';

// a guide's steps, each in its own color: on its map, along the walk and at its question
export const STEP_COLOR = ['var(--accent-big)', 'var(--violet)', 'var(--sky)', 'var(--mint)'];

// how long a project waits for its guide's files before it opens with Bento's own walk
const WAIT = 2500;

/**
 * @param {any} given the project @param {(p: string) => Promise<string>} [readFile]
 * @returns {{ atlas: any, simple: string | null, steps: any[] | null, question: any, pending: boolean }}
 *   atlas: the project, with the guide's word for what kind of thing it is
 */
export function useGuide(given, readFile) {
  const { facts, src, meta, featured } = given;
  const full = src?.kind === 'github' && !featured ? meta?.full || src.full || null : null;
  // (the guides load on their own, so what the project is can be said while its code is still on the way)
  const [book, setBook] = useState(/** @type {any} */ (null));
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!full || book) return undefined;
    let live = true;
    optionalPart(() =>
      Promise.all([import('../../atlas/guides.js'), import('../../atlas/stepIcons.js')]),
    )
      .then((m) => live && setBook(m ? { ...m[0], ...m[1] } : { none: true }))
      .catch(() => live && setBook({ none: true }));
    return () => {
      live = false;
    };
  }, [full, book]);
  const guide = (full && book?.guideOf?.(full)) || null;
  const [read, setRead] = useState(/** @type {any} */ (null));
  useEffect(() => {
    if (!guide || !facts || !readFile) return undefined;
    let live = true;
    const texts = new Map();
    const textOf = (p) => {
      if (!texts.has(p))
        texts.set(
          p,
          Promise.resolve(readFile(p)).catch(() => null),
        );
      return texts.get(p);
    };
    Promise.all(
      guide.steps.map(async ([name, p, at, plain, real], i) => {
        const text = await textOf(p);
        const line = text ? book.lineAt(text, at) : 0;
        if (!line) return null;
        const code = text.split('\n')[line - 1].replace(/\r$/, '');
        const why = untitled(plain, name);
        const icon = book.STEP_ICONS[guide.icons.split(' ')[i]];
        return { name, p, line, kind: 'guide', why, real, icon, card: guide.cards[i], code, at: i };
      }),
    ).then((found) => live && setRead({ facts, guide, found }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- readFile is new each render but reads the same project
  }, [guide, facts]);
  const waiting = !!full && !!facts && !!readFile && (!book || (!!guide && read?.facts !== facts));
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setTimeout(() => setLate(true), WAIT);
    return () => clearTimeout(timer);
  }, [waiting]);
  // (too late is too late: the walk never changes under someone who has started it)
  const found = !late && read?.facts === facts && read?.guide === guide ? read?.found : null;
  const fits = found?.filter(Boolean).length >= 3;
  const { steps, question } = useMemo(() => {
    if (!fits) return { steps: null, question: null };
    const [ask, choices, correct, why, about] = guide.quiz;
    const at = found[about - 1];
    return {
      steps: found.filter(Boolean),
      question: at
        ? {
            ask,
            choices,
            correct,
            why,
            p: at.p,
            line: at.line,
            code: at.code,
            icon: at.icon,
            tone: STEP_COLOR[(about - 1) % 4],
          }
        : null,
    };
  }, [fits, found, guide]);
  const atlas = useMemo(
    () => (guide && facts ? { ...given, facts: { ...facts, kind: guide.is } } : given),
    [given, facts, guide],
  );
  return { atlas, simple: guide?.simple || null, steps, question, pending: waiting && !late };
}
