// Things people use every week and have no idea about, each with its real code behind it, the best first. They're told
// without reading the project first, so there's nothing to wait for: on the website's first screens (ui/FirstPlay.jsx,
// site/toy.js), and as three to open on Explore (ui/Toys.jsx).
import { storyOf } from './eli5.js';

/**
 * @typedef {{ id: string, full: string, name: string, tab: string, ask: string, icon: string, head: string, more: string,
 * }} Toy
 *   name: what to call it in a sentence; tab: what it is to you; ask: the question, in a few words; icon: its drawing
 *   (stepIcons.js); head and more: the question in full, and a line under it; id: its name in a link (/try/?play=song)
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

/** `n` of them, starting with ones you haven't opened. @param {string[]} opened @param {number} n */
export const fresh = (opened, n) => {
  const was = new Set(opened.map((x) => x.toLowerCase()));
  const isNew = (x) => !was.has(x.full.toLowerCase());
  return [...TOYS.filter(isNew), ...TOYS.filter((x) => !isNew(x))].slice(0, n);
};

// how people ask about one (never a wish to build one: that's a lesson)
/** @type {[string, RegExp][]} */
const ASKED = [
  [
    'song',
    /\bshazam|\b(name|names|know|knows|recogni[sz]e\w*|identif\w+)\b.{0,16}\b(song|songs|music)\b/,
  ],
  [
    'map',
    /\b(google|apple) maps\b|\bwaze\b|\bfastest (way|route)\b|\b(maps?|gps|sat ?nav)\b.{0,24}\b(routes?|directions|way home)\b/,
  ],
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
  return TOYS.find((x) => x.id === id) || null;
};

/** The one a link asks for: /try/?play=song @param {string | null} id */
export const toyNamed = (id) => TOYS.find((x) => x.id === id)?.full || null;

/** The question it answers, for a project that's one of these. @param {string | null | undefined} full */
export const toyOf = (full) => TOYS.find((x) => x.full === full) || null;

/** The `n` that come after this project, or the first ones. @param {string | null | undefined} full @param {number} n */
export const after = (full, n) => {
  const at = TOYS.findIndex((x) => x.full === full) + 1;
  return [...TOYS.slice(at), ...TOYS.slice(0, at)].filter((x) => x.full !== full).slice(0, n);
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
