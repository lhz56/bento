// Whether a project opens as its ELI5 story (the default) or as the page with everything, and the story itself.
import { useEffect, useMemo, useState } from 'react';
import { storyOf } from '../../../atlas/eli5.js';
import { load, save } from '../../../store.js';
import { used, wantsAll, WEB } from '../../../web.js';
import { optionalPart } from '../../../web/fresh.js';

// a button worth following: one that does something, in its own words (never “Hide” or “Next”)
const worth = (x) =>
  /^\p{Lu}/u.test(x) &&
  x.length <= 20 &&
  !/debug|test|dev/i.test(x) &&
  !/^(hide|show|toggle|back|next|prev|more|less|reset|undo|redo|cancel|expand|collapse|copy|read|learn|view|click)\b/i.test(
    x,
  );
const KEY = 'bento.eli5';
// (the Mac app keeps its page until it's released with this)
const wanted = () => load(KEY, WEB);

/**
 * @param {{ atlas: any, facts: any, guide: any[] | null, five: any[], readFile?: (p: string) => Promise<string>,
 *   direct: boolean }} from direct: opened at a file, at a step or with a question: that's what's shown
 */
export function useEli5({ atlas, facts, guide, five, readFile, direct }) {
  const full = atlas.src?.full || atlas.meta?.full || null;
  const [want, setWant] = useState(
    // (the walkthrough points at things on the page with everything)
    () => wanted() && !direct && !document.body.classList.contains('showing') && !wantsAll(full),
  );
  const [button, setButton] = useState(/** @type {string | null} */ (null));
  const story = useMemo(
    () => (facts ? storyOf({ full, facts, guide, five, button }) : null),
    [full, facts, guide, five, button],
  );
  // an app Bento works out by itself starts at a button that's really on its screen
  const ask = want && !!story?.guess && !!readFile && !!atlas.src?.root && facts?.kind !== 'lib';
  useEffect(() => {
    if (!ask) return undefined;
    let live = true;
    const look = async () => {
      const part = await optionalPart(() => import('../../../atlas/whereToChange.js'));
      const found = (await part?.changeSuggestions({ facts, readFile })) || [];
      if (live) setButton(found.find(worth) || null);
    };
    look().catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- readFile is new each render but reads the same project
  }, [ask, facts]);
  return {
    want,
    on: want && !!story,
    story,
    set: (on) => {
      used(on ? 'eli5-on' : 'eli5-off');
      save(KEY, on);
      setWant(on);
    },
  };
}
