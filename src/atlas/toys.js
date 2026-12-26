// Things people use every week and have no idea about, each with its real code behind it, the best first. They're told
// without reading the project first, so there's nothing to wait for: on the website's first screens (ui/FirstPlay.jsx,
// site/toy.js), and as three to open on Explore (ui/Toys.jsx).
import { storyOf } from './eli5.js';

/**
 * @typedef {{ from?: string, id: string, full: string, name: string, tab: string, ask: string, icon: string, head: string, more: string,
 * }} Toy
 *   name: what to call it in a sentence; tab: what it is to you; ask: the question, in a few words; icon: its drawing
 *   (stepIcons.js); head and more: the question in full, and a line under it; id: its name in a link (/try/?play=song);
 *   from: the day it's first shown (a new one each day)
 */
/** @type {Toy[]} */
export const TOYS = [
  {
    id: 'song',
    full: 'worldveil/dejavu',
    name: 'a song finder',
    tab: 'Name that song',
    ask: 'in a noisy café?',
    icon: 'note',
    head: 'How can a phone name a song in a noisy café?',
    more: 'It doesn’t listen to the whole song. It remembers a few loud notes, and how far apart they are.',
  },
  {
    id: 'map',
    full: 'Project-OSRM/osrm-backend',
    name: 'a map',
    tab: 'The fastest way',
    ask: 'out of every road?',
    icon: 'route',
    head: 'How does a map find the fastest way so fast?',
    more: 'There are millions of roads. It cheats: it worked out the shortcuts before you asked.',
  },
  {
    id: 'face',
    full: 'ageitgey/face_recognition',
    name: 'a face finder',
    tab: 'Your face',
    ask: 'how does it know you?',
    icon: 'person',
    head: 'How does a computer know it’s you?',
    more: 'To a computer you’re 128 numbers. Two photos of you give almost the same ones.',
  },
  {
    id: 'autocorrect',
    full: 'wolfgarbe/SymSpell',
    name: 'autocorrect',
    tab: 'Autocorrect',
    ask: 'how does it guess?',
    icon: 'pencil',
    head: 'How does autocorrect know what you meant?',
    more: 'It makes the typos before you do.',
  },
  {
    id: 'qr',
    full: 'nayuki/QR-Code-generator',
    name: 'a QR code',
    tab: 'QR codes',
    ask: 'even when torn?',
    icon: 'box',
    head: 'How does a QR code work with a piece missing?',
    more: 'It carries spares. Lose some squares, and the rest can work them out.',
  },
  {
    id: 'next',
    from: '2026-12-26',
    full: 'benfred/implicit',
    name: 'a show picker',
    tab: 'Your next show',
    ask: 'how does it guess?',
    icon: 'play',
    head: 'How does an app like Netflix know what you’ll like?',
    more: 'It never asks. It finds people who watch like you, and looks at what else they watched.',
  },
  {
    id: 'squeeze',
    from: '2026-12-27',
    full: 'google/zopfli',
    name: 'a file squeezer',
    tab: 'Tiny files',
    ask: 'with nothing lost?',
    icon: 'box',
    head: 'How does a big file get small with nothing lost?',
    more: 'It says everything once. After that, it just points back.',
  },
  {
    id: 'gps',
    from: '2026-12-28',
    full: 'rtklibexplorer/RTKLIB',
    name: 'a location finder',
    tab: 'Where you are',
    ask: 'from space?',
    icon: 'tap',
    head: 'How does your phone know where you are?',
    more: 'It listens to clocks in space. They have no idea you’re there.',
  },
  {
    id: 'chess',
    from: '2026-12-29',
    full: 'official-stockfish/Stockfish',
    name: 'a chess player',
    tab: 'Chess',
    ask: 'how far does it look?',
    icon: 'board',
    head: 'How does a chess computer pick its move?',
    more: 'It looks at millions of boards in its head, and gives up on the bad ones early.',
  },
  {
    id: 'spam',
    from: '2026-12-30',
    full: 'apache/spamassassin',
    name: 'a spam catcher',
    tab: 'Spotting spam',
    ask: 'before you see it?',
    icon: 'mail',
    head: 'How does your inbox know what’s spam?',
    more: 'Nobody has to give it a list of bad words. It learns them from old spam.',
  },
  {
    id: 'feed',
    full: 'xai-org/x-algorithm',
    name: 'the X feed',
    tab: 'Your X feed',
    ask: 'who picks the posts?',
    icon: 'chat',
    head: 'Why is that post in your feed?',
    more: 'X published the code that decides. Open your feed and follow it down.',
  },
  {
    id: 'drawing',
    full: 'CompVis/stable-diffusion',
    name: 'an AI artist',
    tab: 'AI that draws',
    ask: 'how, exactly?',
    icon: 'brush',
    head: 'How does AI draw a picture?',
    more: 'Backwards. It starts with TV static and cleans it up until it looks like your words.',
  },
  {
    id: 'messages',
    full: 'signalapp/libsignal',
    name: 'Signal',
    tab: 'Private messages',
    ask: 'who can read them?',
    icon: 'lock',
    head: 'Can anyone else read your messages?',
    more: 'Not on Signal. This is the lock it uses, and WhatsApp uses the same kind.',
  },
];

/** @param {Date} [now] the day where you are, as 2026-12-31 */
const dayOf = (now = new Date()) =>
  [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((x) => String(x).padStart(2, '0'))
    .join('-');
/** The ones that are out. @param {Date} [now] */
export const out = (now) => TOYS.filter((x) => !x.from || x.from <= dayOf(now));
/** Whether it came out in the last three days. @param {Toy} toy @param {Date} [now] */
export const isNew = ({ from }, now = new Date()) => {
  const since = new Date(now);
  since.setDate(since.getDate() - 2);
  return !!from && from <= dayOf(now) && from >= dayOf(since);
};

/** `n` of them: ones you haven't opened first, and the newest of those before the rest.
 * @param {string[]} opened @param {number} n @param {Date} [now] */
export const fresh = (opened, n, now) => {
  const was = new Set(opened.map((x) => x.toLowerCase()));
  const rank = (x) => (was.has(x.full.toLowerCase()) ? 2 : x.from ? 0 : 1);
  return out(now)
    .map((x, i) => ({ x, i }))
    .sort(
      (a, b) =>
        rank(a.x) - rank(b.x) || (b.x.from || '').localeCompare(a.x.from || '') || a.i - b.i,
    )
    .slice(0, n)
    .map(({ x }) => x);
};

// how people ask about one (never a wish to build one: that's a lesson)
/** @type {[string, RegExp][]} */
const ASKED = [
  [
    'next',
    /\b(netflix|youtube|spotify|tiktok|hulu|disney)\b.{0,30}\b(know|pick|picks|choose|chooses|recommend\w*|suggest\w*)\b|\brecommend(ation|er) (system|algorithm|engine)/,
  ],
  [
    'squeeze',
    /\b(file )?compression\b|\bzip (file|work)|\bzipp?(ed|ing)\b|\bcompress\w* (a )?files?\b/,
  ],
  ['chess', /\bchess (computer|engine|bot|ai)\b|\bstockfish\b|\bcomputers? .{0,10}\bchess\b/],
  ['spam', /\bspam\b/],
  [
    'song',
    /\bshazam|\b(name|names|know|knows|recogni[sz]e\w*|identif\w+)\b.{0,16}\b(song|songs|music)\b/,
  ],
  [
    'map',
    /\b(google|apple) maps\b|\bwaze\b|\bfastest (way|route)\b|\b(maps?|gps|sat ?nav)\b.{0,24}\b(routes?|directions|way home)\b/,
  ],
  ['gps', /\bgps\b|\bknows? where (i am|you are|i’m|i'm|you’re|you're)\b|\blocation services\b/],
  ['face', /\bfac(e|ial) recogni|\brecogni[sz]e\w* .{0,8}\bfaces?\b/],
  ['autocorrect', /\bauto ?-?correct|\bspell ?-?check|\bfix(es)? (my |your )?typos?\b/],
  ['qr', /\bqr\b/],
  ['feed', /\b(x|twitter)('s|’s)? .{0,10}\b(feed|algorithm|timeline)\b/],
  [
    'drawing',
    /\bstable diffusion\b|\bmidjourney\b|\bai\b.{0,14}\b(draws?|paints?|images?|pictures?|art)\b/,
  ],
  [
    'messages',
    /\bend.to.end\b|\bsignal (app|work|encrypt)|\bwhatsapp\b.{0,20}\b(encrypt|private|secure)/,
  ],
];
/** The walkthrough a question is asking for, if there is one. @param {string} question */
export const toyAsked = (question) => {
  const q = String(question || '')
    .toLowerCase()
    .trim();
  if (q.length > 90 || /\b(my|our) (app|code|project|repo|site)\b/.test(q)) return null;
  if (
    /^(build|make|create|write|implement|design|add|help)\b|\bhow (to|do i|can i|would i)\b/.test(q)
  )
    return null;
  const id = ASKED.find(([, words]) => words.test(q))?.[0];
  return out().find((x) => x.id === id) || null;
};

/** The one a link asks for: /try/?play=song @param {string | null} id */
export const toyNamed = (id) => out().find((x) => x.id === id)?.full || null;

/** The question it answers, for a project that's one of these. @param {string | null | undefined} full */
export const toyOf = (full) => TOYS.find((x) => x.full === full) || null;

/** The `n` that come after this project, or the first ones. @param {string | null | undefined} full @param {number} n */
export const after = (full, n) => {
  const all = out();
  const at = all.findIndex((x) => x.full === full) + 1;
  return [...all.slice(at), ...all.slice(0, at)].filter((x) => x.full !== full).slice(0, n);
};

/** Its story, from its reading guide. @param {Toy} toy @param {Record<string, any>} guides @param {Record<string, string>} icons */
export function toyStory({ full }, guides, icons) {
  const g = guides[full];
  const names = g.icons.split(' ');
  return storyOf({
    full,
    facts: { files: [] },
    guide: g.steps.map(([name, , , , real], at) => ({
      name,
      real,
      card: g.cards[at],
      icon: icons[names[at]],
      at,
    })),
  });
}
