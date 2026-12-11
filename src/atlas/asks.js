// The questions every project page suggests before (or without) an AI's own: each with the intent it asks, so the
// answer with no AI comes from the project's structure (atlas/structure.js), never from searching these words. The
// first one is asked the way that kind of project is used: a library is started using, a command-line tool is typed,
// an app starts.
const START = {
  lib: 'Where do you start using it?',
  cli: 'What runs when you type it?',
  app: 'Where does this app start?',
  monorepo: 'Where does it start?',
};
/** @param {string} [kind] what kind of project it is (facts.kind) @returns {{ intent: string, q: string }[]} */
export const asksFor = (kind) => [
  { intent: 'start', q: START[kind || ''] || START.app },
  { intent: 'flow', q: 'How does data flow through it?' },
  { intent: 'first', q: 'Which file should I read first?' },
];
