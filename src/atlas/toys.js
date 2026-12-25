// Three things people have wondered about, each with its real code behind it. They're told without reading the project
// first, so there's nothing to wait for: on the website's first screens (ui/FirstPlay.jsx, site/toy.js), and as three
// to open on Explore (ui/Toys.jsx).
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
    ask: 'how does it know?',
    icon: 'bell',
    tryOnly: true,
    head: 'How can a phone name a song in a noisy café?',
    more: 'It doesn’t listen to the whole song. It remembers a few loud notes, and how far apart they are.',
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
