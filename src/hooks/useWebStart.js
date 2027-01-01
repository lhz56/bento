// The web version's way in (takeitapart.app/try): finishing a sign-in you came back from and picking up what you were
// doing, or opening what a link names: a project (?repo=owner/name), a daily puzzle (?daily=12), a system design
// (?design=payments), or what a page on takeitapart.app explains: a puzzle (?puzzle=twosum) or a clever idea
// (?idea=bloom).
import { useEffect, useRef, useState } from 'react';
import { needsMac, readmeVisit, used, usedOnce, WEB, showAll } from '../web.js';
import { EXAMPLE_PULL, fragmentRepo, parsePull, parseRepo } from '../atlas/githubLinks.js';
import { changeById, keyOf } from '../atlas/changeChallenges.js';

// (a refresh keeps the page's history: the project it names was already open here, so nobody sent it)
const REFRESHED = WEB && !!history.state?.bento;

export default function useWebStart({
  askLesson,
  openRepo,
  openRepoAt,
  openDaily,
  openDesign,
  openPuzzleId,
  openIdeaId,
  refreshProviders,
}) {
  const ran = useRef(false);
  // the project you were in, at the file you had open
  const reopen = ({ repo, file, part, rev }) =>
    file && openRepoAt ? openRepoAt(repo, file, { part, rev }) : openRepo(repo);
  const [notice, setNotice] = useState(null);
  // A deep link goes straight to its destination. Don't briefly mount Explore and fetch every
  // followed project (and a search) before opening the requested walkthrough or finishing sign-in.
  const [opening, setOpening] = useState(
    () =>
      WEB &&
      (!!fragmentRepo(location.hash) ||
        /[?&](repo|challenge|code|daily|puzzle|design|idea)=/.test(location.search)),
  );
  useEffect(() => {
    if (!WEB || ran.current) return;
    ran.current = true;
    const asked = new URLSearchParams(location.search);
    const fromHash = fragmentRepo(location.hash);
    const shared = fromHash || parseRepo(asked.get('repo') || '');
    // something a link names: it opens there (and the tour stays out of the way: Showcase.firstVisit)
    const openers = {
      daily: openDaily,
      design: openDesign,
      puzzle: openPuzzleId,
      idea: openIdeaId,
    };
    const kind = Object.keys(openers).find((k) => asked.get(k));
    if (kind) {
      const id = asked.get(kind);
      history.replaceState(history.state, '', location.pathname);
      used(`from-${kind}`);
      openers[kind](id);
    }
    const open = async ({ cameBack, finishSignIn }) => {
      // went to sign in and came back without doing it: counted (never who), and you're put back where you were
      const left = cameBack();
      if (left) {
        used('connect-back');
        const then = left.then || {};
        if (then.repo) reopen(then);
        // (a question: the sheet it was on, with it, so it isn't lost)
        else if (then.q) needsMac('lesson', then);
        return;
      }
      const back = await finishSignIn();
      if (!back) {
        if (!shared && !kind && asked.has('challenge')) {
          const item = changeById(asked.get('challenge'));
          history.replaceState(history.state, '', location.pathname);
          if (!item) return setNotice('That challenge isn’t available. Pick one in Explore.');
          usedOnce(asked.get('from') === 'home' ? 'challenge-home' : 'challenge-arrive');
          openRepo(keyOf(item), { challenge: 'start' });
          return;
        }
        if (shared) {
          history.replaceState(history.state, '', location.pathname);
          // Only the public example has a README challenge. A shared file always opens at its line.
          if (!fromHash && shared === EXAMPLE_PULL && asked.get('from') === 'readme') {
            readmeVisit(true);
            if (asked.get('challenge') === '1' && !asked.get('file')) {
              openRepo(shared, { challenge: 'start' });
              return;
            }
          } else if (
            fromHash &&
            asked.get('from') === 'checkout' &&
            parsePull(shared) &&
            !asked.has('file') &&
            openRepoAt
          ) {
            openRepoAt(shared, null, { fromCheckout: true });
            return;
          } else if (fromHash && asked.get('from') === 'github') used('github-extension');
          else if (asked.get('from') !== 'home' && !REFRESHED) used('shared');
          // (a link to a step of its 5-step walk, or to a file at a line: counted once, never which)
          const step = Math.max(0, Math.round(+asked.get('step') || 0));
          const file = asked.get('file') || '';
          const line = Math.max(0, Math.round(+asked.get('line') || 0));
          if (parsePull(shared)) {
            if (!fromHash && file) usedOnce('pull-arrive');
            if (file && file.length <= 2048 && openRepoAt) {
              openRepoAt(shared, file, {
                part: Number(asked.get('part')),
                rev: asked.get('rev'),
                quiz: !fromHash && asked.get('quiz') === '1',
              });
            } else openRepo(shared);
          } else if (step && openRepoAt) {
            usedOnce('arrive-step');
            openRepoAt(shared, null, { step });
          } else if (file && openRepoAt && /^[\w@.\-+/ ]+$/.test(file) && !file.includes('..')) {
            usedOnce('arrive-file');
            openRepoAt(shared, file, line ? { line } : {});
          } else {
            if (asked.get('from') === 'home' && /multiplayerSnake$/i.test(shared)) showAll(shared);
            openRepo(shared);
          }
        }
        return;
      }
      // (counted: connected, or which of a few ways it failed; never who)
      used(back.ok ? 'connected' : `connect-fail-${back.why || 'other'}`);
      if (back.ok) {
        document.body.classList.add('web-ai');
        refreshProviders();
        if (!back.then) setNotice('Connected. Ask anything.');
      } else setNotice(back.error);
      if (back.then?.repo) reopen(back.then);
      else if (back.ok && back.then?.q) askLesson(back.then.q, back.then.o || {});
    };
    import('../web/ai.js').then(open).finally(() => setOpening(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, when the page opens
  }, []);
  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  return { notice, opening };
}
