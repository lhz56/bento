// Things people use every week and have no idea about, each with its real code behind it, the best first. They're told
// without reading the project first, so there's nothing to wait for: on the website's first screens (ui/FirstPlay.jsx,
// site/toy.js), and as three to open on Explore (ui/Toys.jsx).
import { storyOf } from './eli5.js';

/**
 * @typedef {{ full: string, name: string, tab: string, ask: string, icon: string, head: string, more: string,
 *   tryOnly?: boolean }} Toy
 *   name: what to call it in a sentence; tab: what it is to you; ask: the question, in a few words; icon: its drawing
 *   (stepIcons.js); head and more: the question in full, and a line under it;
 *   tryOnly: not on the website's homepage
 */
/** @type {Toy[]} */
export const TOYS = [
  {
    full: 'worldveil/dejavu',
    name: 'a song finder',
    tab: 'Name that song',
    ask: 'in a noisy café?',
    icon: 'note',
    tryOnly: true,
    head: 'How can a phone name a song in a noisy café?',
    more: 'It doesn’t listen to the whole song. It remembers a few loud notes, and how far apart they are.',
  },
  {
    full: 'Project-OSRM/osrm-backend',
    name: 'a map',
    tab: 'The fastest way',
    ask: 'out of every road?',
    icon: 'route',
    tryOnly: true,
    head: 'How does a map find the fastest way so fast?',
    more: 'There are millions of roads. It cheats: it worked out the shortcuts before you asked.',
  },
  {
    full: 'ageitgey/face_recognition',
    name: 'a face finder',
    tab: 'Your face',
    ask: 'how does it know you?',
    icon: 'person',
    tryOnly: true,
    head: 'How does a computer know it’s you?',
    more: 'To a computer you’re 128 numbers. Two photos of you give almost the same ones.',
  },
  {
    full: 'wolfgarbe/SymSpell',
    name: 'autocorrect',
    tab: 'Autocorrect',
    ask: 'how does it guess?',
    icon: 'pencil',
    tryOnly: true,
    head: 'How does autocorrect know what you meant?',
    more: 'It makes the typos before you do.',
  },
  {
    full: 'nayuki/QR-Code-generator',
    name: 'a QR code',
    tab: 'QR codes',
    ask: 'even when torn?',
    icon: 'box',
    tryOnly: true,
    head: 'How does a QR code work with a piece missing?',
    more: 'It carries spares. Lose some squares, and the rest can work them out.',
  },
  {
    full: 'xai-org/x-algorithm',
    name: 'the X feed',
    tab: 'Your X feed',
    ask: 'who picks the posts?',
    icon: 'chat',
    head: 'Why is that post in your feed?',
    more: 'X published the code that decides. Open your feed and follow it down.',
  },
  {
    full: 'CompVis/stable-diffusion',
    name: 'an AI artist',
    tab: 'AI that draws',
    ask: 'how, exactly?',
    icon: 'brush',
    head: 'How does AI draw a picture?',
    more: 'Backwards. It starts with TV static and cleans it up until it looks like your words.',
  },
  {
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
