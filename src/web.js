// Bento on the web (takeitapart.app/try): the same app, in any browser, on a phone or a computer, with no server behind
// it. Everything already written works with nothing set up, lesson code runs right in the page, and any public GitHub
// repo is taken apart here too (web/repo.js). Questions need an AI: you sign in to one with free models (web/ai.js)
// and your browser talks to it directly. Opening a folder and taking a website apart are the Mac app's. Anything that
// needs an AI or the Mac opens one sheet (ui/WebBar.jsx). Built by `npm run build:web`.
import FEATURED from './atlas-featured.json';
import * as ai from './web/ai.js';
import * as keep from './web/keep.js';
import { setVoice } from './web/language.js';
import { PLAY_SHIM } from './runtime/playShim.js';

export const WEB = import.meta.env.VITE_BENTO_WEB === '1';

const NEEDS_AI = 'Connect an AI to ask. It takes a minute, and there’s a free one.';
const MAC_ONLY = 'That needs the free Mac app.';
export const DOWNLOAD = 'https://takeitapart.app/';

// anonymous counts for Lin's dashboard, the same counter as the website's (site/main.js): one row per event, no cookies,
// no IP, no ID. Only the web version counts; the Mac app never does.
const COUNT = 'https://qpuocdtzpmfomyjhvksl.supabase.co/rest/v1/rpc/bento_hit';
const KEY = 'sb_publishable_BENPY0bPbL1wH-8qhGyGQA_36owUQGg';
const from = (() => {
  try {
    const h = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : '';
    return h && h !== location.hostname ? h : h ? 'site' : null;
  } catch {
    return null;
  }
})();
export const count = (ev, detail) => {
  if (!WEB) return;
  try {
    fetch(COUNT, {
      method: 'POST',
      keepalive: true,
      headers: { apikey: KEY, 'content-type': 'application/json' },
      body: JSON.stringify({
        ev,
        detail: detail || null,
        ref: from,
        dev: matchMedia('(max-width: 700px)').matches ? 'phone' : 'computer',
      }),
    }).catch(() => {});
  } catch {}
};
// Do people come back, and do they keep going? This browser keeps its own tally (never sent: only what it adds up to
// goes with a count). A visit is 'new' (first time here), 'back' (here before, over six hours ago) or 'again' (a
// reload, or another tab, the same sitting).
const LAST = 'bento.web.last';
const FIRST = 'bento.web.first';
const DAY = 'bento.web.day';
const LESSONS = 'bento.web.lessons';
export const visit = () => {
  try {
    const last = +localStorage.getItem(LAST) || 0;
    localStorage.setItem(LAST, String(Date.now()));
    return !last ? 'new' : Date.now() - last > 6 * 3600_000 ? 'back' : 'again';
  } catch {
    return null;
  }
};
// And on which day do they come back? Counted from the day this browser first came: '0' that day, '1' the next …
// '30+'. Said once a day, so "of the people who came, how many were here a day later, a week later" can be added up
// with no ID. (A browser from before this was counted starts at 0 today.)
export const dayOf = () => {
  try {
    const midnight = (ms) => new Date(ms).setHours(0, 0, 0, 0);
    const today = midnight(Date.now());
    if (+localStorage.getItem(DAY) === today) return null;
    localStorage.setItem(DAY, String(today));
    let first = +localStorage.getItem(FIRST);
    if (!first) localStorage.setItem(FIRST, String((first = Date.now())));
    const n = Math.max(0, Math.round((today - midnight(first)) / 86400_000));
    return n > 30 ? '30+' : String(n);
  } catch {
    return null;
  }
};
// which lesson this is for this browser: its 1st, 2nd … 5th, then 5+ (the tour's own lesson isn't one)
export const nthLesson = (id) => {
  try {
    const seen = JSON.parse(localStorage.getItem(LESSONS) || '{}');
    if (!seen[id] && Object.keys(seen).length < 200) {
      seen[id] = Object.keys(seen).length + 1;
      localStorage.setItem(LESSONS, JSON.stringify(seen));
    }
    const n = seen[id] || 6;
    return n > 5 ? '5+' : String(n);
  } catch {
    return null;
  }
};
const seen = new Set();
export const countOnce = (ev, key, detail) => {
  if (seen.has(ev + key)) return;
  seen.add(ev + key);
  count(ev, detail);
};

// ask the page to show the "connect an AI" or "get the Mac app" sheet (ui/WebBar.jsx listens). then: what to pick up
// again once an AI is connected: { repo, file? } or { q, o }
/** @param {string} [what] @param {{ repo?: string, file?: string, part?: number, rev?: string, q?: string, o?: any, open?: boolean } | null} [then] */
export const needsMac = (what, then = null) => {
  count('needs_mac', what);
  try {
    window.dispatchEvent(new CustomEvent('bento:needs-mac', { detail: { what, then } }));
  } catch {}
};
// Ready-made lessons near a question, for when no AI is connected (findProject.js nearestBuiltins). The app hands in
// how to find them once it knows its lessons (App.jsx); until then there are none to offer.
/** @type {(q: string) => Array<{ label: string, hint?: string, exact?: boolean, away?: boolean, play?: boolean, loose?: boolean, run: () => void }>} */
let finder = () => [];
/** @type {() => Array<{ label: string, hint?: string, run: () => void }>} */
let picks = () => [];
export const setLessonFinder = (fn, some = picks) => {
  finder = fn;
  picks = some;
};
// a few lessons worth opening whatever was asked, for a question nothing here is about: the sheet that says
// "bring an AI" always has something to open as well
export const lessonsToTry = () => {
  try {
    return picks();
  } catch {
    return [];
  }
};
export const lessonsNear = (q) => {
  try {
    return q && String(q).trim().length > 3 ? finder(String(q)) : [];
  } catch {
    return [];
  }
};
// only the Mac app can do this
const refuse = (what) => {
  needsMac(what);
  return Promise.reject(new Error(MAC_ONLY));
};
// what people use here, as a kind of click (the counter's list of events is short): try:open, try:share…
export const used = (what) => count('click', `try:${what}`);
// the same, at most once per tab for each key (the key stays in this tab: only `what` is sent)
export const usedOnce = (what, key = '') => countOnce('click', `${what}\n${key}`, `try:${what}`);

// A link that promises something on the page with everything (the homepage's Snake question) opens that page, once,
// instead of the project's ELI5 story (ui/atlas/eli5/useEli5.js).
let promised = '';
export const showAll = (full) => (promised = String(full).toLowerCase());
export const wantsAll = (full) => !!full && promised === String(full).toLowerCase();

// Only attribute actions in the page opened by one of Bento's README links. Later visits
// can count as returns, but their actions don't become part of the original session.
let fromReadme = false;
export const usedFromReadme = (action) => {
  if (fromReadme) usedOnce(`readme-${action}`);
};

// One local calendar day and a returned flag for a week. No identifier, project or date is sent.
// A second tab, a reload today or a repeat visit to the challenge cannot restart the clock.
export function readmeVisit(start = false) {
  if (!WEB) return;
  if (start) {
    fromReadme = true;
    usedOnce('from-readme');
  }
  try {
    const key = 'bento.web.readme';
    const now = new Date();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400_000;
    const mark = JSON.parse(localStorage.getItem(key) || 'null');
    const age = Number.isInteger(mark?.day) ? today - mark.day : Infinity;
    if (age < 0 || age > 7) {
      if (start) {
        localStorage.setItem(key, JSON.stringify({ day: today }));
        usedOnce('readme-first');
      } else if (mark) localStorage.removeItem(key);
    } else if (age > 0 && !mark.returned) {
      localStorage.setItem(key, JSON.stringify({ day: mark.day, returned: true }));
      usedOnce('readme-return');
      if (age === 1) usedOnce('readme-day1');
    }
  } catch {
    // The challenge still works in a browser that blocks storage.
  }
}

// Why a repo of yours couldn't be taken apart, as one word from a short list (never its name or the message)
/** @param {any} err @returns {'rate' | '404' | 'private' | 'empty' | 'big' | 'net' | 'other'} */
export const failKind = (err) => {
  const why = err?.why;
  if (['rate', '404', 'private', 'empty', 'big', 'net'].includes(why)) return why;
  const m = String(err?.message || err || '');
  if (/hourly limit|about 30 projects an hour|GitHub is busy/i.test(m)) return 'rate';
  if (/Couldn’t find .* on GitHub/.test(m)) return '404';
  if (/is empty|no code in .* that Bento can read/i.test(m)) return 'empty';
  if (/Couldn’t reach GitHub|Failed to fetch|NetworkError|Load failed/i.test(m)) return 'net';
  return 'other';
};

// How far into a project people read: the 1st and the 3rd different file opened in it, once per tab
const opened = new Map();
/** @param {string} key the project (stays in this tab) @param {string} filePath */
export const fileOpened = (key, filePath) => {
  if (!WEB || !key || !filePath) return;
  if (!opened.has(key)) opened.set(key, new Set());
  const files = opened.get(key);
  if (files.has(filePath)) return;
  files.add(filePath);
  if (files.size === 1) usedOnce('file-1st', key);
  if (files.size === 3) usedOnce('file-3rd', key);
};

// A project opened again on a later calendar day than the last time (bento.projects keeps when: `at`)
/** @param {string} key @param {number | undefined} lastAt */
export const reopened = (key, lastAt) => {
  if (!lastAt) return;
  if (new Date(lastAt).setHours(0, 0, 0, 0) < new Date().setHours(0, 0, 0, 0))
    usedOnce('reopen-day', key);
};
export const aiReady = () => WEB && ai.ready();

// a page that can be sent to someone: opening it takes that project apart
export const shareLink = (full) => `${DOWNLOAD}try/?repo=${full}`;

// Did someone just press something that asks for an answer? Bento also asks by itself (plain words for a line you
// edited, checking a lesson), and that must never put a sheet over what you're doing: not while typing code, running
// it, switching how it's read, or watching the showcase.
let pressed = 0;
if (WEB && typeof addEventListener === 'function') {
  const note = (e) => {
    if (e.type === 'keydown' && e.key !== 'Enter') return;
    // (an interview round's buttons never ask the AI; Bento writing a method there mustn't count as you asking)
    const quiet = e.target?.closest?.(
      '.cm-editor, .act.run, .lenses, .live, .ptabs, .side, .wst, .rd2',
    );
    pressed = quiet ? 0 : Date.now();
  };
  addEventListener('click', note, true);
  addEventListener('keydown', note, true);
}
const asked = () => Date.now() - pressed < 800 && !document.body.classList.contains('showing');

// the small app the demo opens (web/demoApp.js)
export const DEMO_ROOT = 'demo:noodle-run';
export const DEMO_NAME = 'Noodle Run';
const DEMO_KEY = `local:${DEMO_ROOT}`;
const demo = () => import('./web/demoApp.js');

// reading a project is loaded the first time you open one
const repo = () => import('./web/repo.js');
const prompts = () => import('../electron/prompts.cjs');
const progress = new Set();

// a lesson's web page (runtime/runner.js runWeb): the Mac app serves it on its own origin; here it goes into a
// sandboxed frame (public/web-play.html, ui/Viz.jsx) with no access to this page. Same little script as the app's (electron/play-shim.cjs:
// PLAY_SHIM) reporting console output and hovered lines, plus a stand-in localStorage (a sandboxed frame has none).
const PLAY = new Map();
export function playPut(html, key) {
  const id = /^[a-z0-9-]{3,40}$/i.test(key || '')
    ? `l-${key.toLowerCase()}`
    : `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const doc = String(html || '').slice(0, 400000);
  PLAY.set(
    id,
    /<head[^>]*>/i.test(doc) ? doc.replace(/<head[^>]*>/i, (m) => m + PLAY_SHIM) : PLAY_SHIM + doc,
  );
  while (PLAY.size > 20) PLAY.delete(PLAY.keys().next().value);
  return Promise.resolve(id);
}
export const playDoc = (id) => PLAY.get(id) || '';

export const webBridge = {
  web: true,
  playPut,
  providers: async () => ({ openrouter: ai.ready(), gh: false }),
  setPrefs: ({ voice }) => setVoice(voice),
  aiReady: () => ai.ready(),
  ask(model, prompt, { chunk, think, done, error }, kind) {
    if (!ai.ready()) {
      needsMac(kind || 'lesson');
      setTimeout(() => error?.(NEEDS_AI), 0);
      return () => {};
    }
    const stop = new AbortController();
    let n = 0;
    prompts()
      .then(({ SYSTEM, ATLAS_SYSTEM, SITE_SYSTEM }) =>
        ai.run({
          model,
          system: kind === 'atlas' ? ATLAS_SYSTEM : kind === 'site' ? SITE_SYSTEM : SYSTEM,
          prompt,
          signal: stop.signal,
          onText: (t) => !stop.signal.aborted && chunk?.(t),
          onThink: (t) => !stop.signal.aborted && think?.({ text: t, n: ++n }),
        }),
      )
      .then(() => {
        if (stop.signal.aborted) return;
        countOnce('click', 'ai-ok', 'try:ai-ok');
        done?.();
      })
      .catch((err) => {
        if (stop.signal.aborted) return;
        // (whether the free AI holds up: which kind of failure, never what was asked)
        countOnce('click', `ai-fail-${err.status || 'x'}`, `try:ai-fail-${err.status || 'other'}`);
        error?.(err.message);
      });
    return () => stop.abort();
  },
  async quick(model, prompt) {
    if (!ai.ready()) {
      if (asked()) needsMac('quick');
      throw new Error(NEEDS_AI);
    }
    const { QUICK_SYSTEM } = await prompts();
    return ai.run({ model, system: QUICK_SYSTEM, prompt });
  },
  cacheGet: async (key) => (key === DEMO_KEY ? (await demo()).demoProject() : keep.get(key)),
  cachePut: (key, value) => keep.put(key, value),
  atlasReopen: async (root) => root === DEMO_ROOT || String(root || '').startsWith('gh:'),
  atlasList: async () =>
    (await keep.all())
      .filter((x) => x.src?.full)
      .map((x) => ({
        key: x.src.full,
        name: x.name,
        kind: 'github',
        full: x.src.full,
        root: x.src.root,
        at: x.at,
      })),
  onAtlasProgress(cb) {
    progress.add(cb);
    return () => progress.delete(cb);
  },
  async atlasFetch(full) {
    countOnce('repo', full, FEATURED[full] ? full : 'own'); // which of the ready ones; never the name of yours
    // a featured project is already taken apart: its files are fetched one by one, when you open them
    if (FEATURED[full]) return { kind: 'github', name: full, full, root: `gh:${full}` };
    const src = await (await repo()).fetchRepo(full, (p) => progress.forEach((cb) => cb(full, p)));
    if (src.fromList) used('repo-from-list');
    return src;
  },
  readFile: async (root, filePath) =>
    root === DEMO_ROOT
      ? ((await demo()).DEMO_FILES[filePath] ?? '')
      : (await repo()).readFile(root, filePath),
  async ghPull(full, number, signal) {
    const { pull, example } = await import('./web/pull.js');
    try {
      return await pull(full, number, signal);
    } catch (err) {
      // A whole classroom can share one anonymous GitHub allowance. Only the public
      // walkthrough has a saved copy. A sign-in error or a missing PR must still surface.
      if (
        signal.aborted ||
        full !== example.full ||
        number !== example.number ||
        !['rate', 'net'].includes(failKind(err))
      )
        throw err;
      usedOnce('pull-saved');
      return example;
    }
  },
  ghMerged: async (full, signal) => (await import('./web/pull.js')).merged(full, signal),
  ghPullImpact: async (full, head, paths, publicHead, signal) =>
    (await import('./web/pull.js')).impact(full, head, paths, publicHead, signal),
  atlasMeta: async (full) => (await repo()).meta(full),
  atlasAnalyze: async (root, name) => (await repo()).analyze(root, name),
  async atlasRefresh(full) {
    (await repo()).forget(full);
    await keep.put(full, null);
  },
  atlasSearch: async (root, words) => (await repo()).search(root, words),
  // browsing GitHub, straight from the visitor's browser
  /**
   * @param {string} query
   * @param {{ limit?: number, language?: string, stars?: string, size?: string }} [opts]
   */
  async ghSearch(query, { limit = 18, language, stars, size } = {}) {
    const words = [
      String(query || '').slice(0, 200),
      language && `language:${language}`,
      stars && `stars:${stars}`,
      size && `size:${size}`,
    ]
      .filter(Boolean)
      .join(' ');
    const res = await fetch(
      `https://api.github.com/search/repositories?q=${encodeURIComponent(words)}&sort=stars&per_page=${Math.min(+limit || 18, 30)}`,
    );
    if (!res.ok)
      throw new Error(
        res.status === 403 || res.status === 429
          ? 'GitHub’s search limit for this browser was reached. Try again in a minute.'
          : `GitHub search failed (${res.status}).`,
      );
    const j = await res.json();
    return (j.items || []).map((x) => ({
      full: x.full_name,
      description: x.description,
      stars: x.stargazers_count,
      language: x.language,
      size: x.size,
      owner: x.owner?.login,
      updated: x.updated_at,
    }));
  },
  findProject: () => Promise.reject(new Error(MAC_ONLY)),
  ghCode: () => refuse('github'),
  ghFork: () => refuse('github'),
  siteInspect: () => refuse('site'),
  openFolder: async () => {
    needsMac('folder');
    return null;
  },
  openExternal: async (u) => {
    try {
      window.open(u, '_blank', 'noopener');
    } catch {}
  },
};
