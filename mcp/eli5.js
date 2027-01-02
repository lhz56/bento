// "Explain it like I'm 5": every answer from the Bento MCP server comes in two voices, real terms and plain pictures.
// Nothing here is made up about the project: each picture is chosen from what the code shows (its kind, its layers,
// what a step is on the walk, what a line makes), so the simple version says the same thing as the real one.

/** a project, as a picture, by what it is */
export function projectPicture(kind, name) {
  const who = name || 'This project';
  switch (kind) {
    case 'lib':
      return `${who} is a toolbox. Other programs borrow its tools instead of building them again.`;
    case 'cli':
      return `${who} is a helper you talk to by typing. You give it a job, it does it and tells you how it went.`;
    case 'server':
      return `${who} is a waiter who never goes home. It keeps running, listens for requests from other programs and brings each one its answer.`;
    case 'monorepo':
      return `${who} is a house with several flats: a few projects that live together and share things.`;
    case 'app':
      return `${who} is an app, built like a shop: a window you look through, a desk that takes orders, a kitchen that does the work and a storeroom that remembers.`;
    default:
      return `${who} is a machine made of parts. Each part has one job, and they pass work to each other.`;
  }
}

// each layer of a project, in real terms and as a part of the shop
export const LAYERS = {
  ui: {
    real: 'Front end',
    bento: 'What you see',
    eli5: 'The shop window',
    does: 'what you see and tap',
  },
  server: {
    real: 'Server and routes',
    bento: 'The front door',
    eli5: 'The front desk',
    does: 'where requests come in',
  },
  logic: {
    real: 'Core logic',
    bento: 'The brains',
    eli5: 'The kitchen',
    does: 'where the real work is done',
  },
  data: {
    real: 'Data and storage',
    bento: 'Memory',
    eli5: 'The storeroom',
    does: 'where things are kept',
  },
};

// a step of the walk, by what it is on the walk
export function stepPicture(step, extra = {}) {
  switch (step.kind) {
    case 'door':
      return extra.from
        ? `The front door is ${extra.from}, but it only points the way: this file is where you really walk in.`
        : 'The front door. Everything comes in here first.';
    case 'work':
      return 'The hallway: the front door sends you straight here, where the real work starts.';
    case 'hub':
      return `The meeting point: ${extra.used || 'several'} other files come here for help, so knowing it helps you read them.`;
    case 'core':
      return `The engine room: the biggest piece of the work, ${extra.lines ? `${extra.lines.toLocaleString('en-US')} lines` : 'all in one file'}.`;
    case 'end':
      return 'The storeroom: where it keeps its things and fetches them back.';
    case 'caller':
      return 'A real customer: someone’s code using it, so you can see what it’s for.';
    default:
      return step.why;
  }
}

// what each kind of step is called, in the few words that fit on a path
export const STEP_NAMES = {
  door: 'Where it starts',
  work: 'Where the work begins',
  hub: 'What the others lean on',
  core: 'Where most of the work is',
  end: 'Where things are kept',
  caller: 'Someone using it',
};

// what common names in code usually hold, so "takes req, res and next" can be said simply
const NAMES = {
  req: 'the request (what came in)',
  request: 'the request (what came in)',
  res: 'the response (what goes back)',
  response: 'the response (what goes back)',
  next: 'a “pass it on” button',
  err: 'an error, if something went wrong',
  error: 'an error, if something went wrong',
  ctx: 'the situation it’s in',
  context: 'the situation it’s in',
  props: 'its settings from outside',
  children: 'what’s put inside it',
  options: 'some settings',
  opts: 'some settings',
  callback: 'what to do when it’s finished',
  cb: 'what to do when it’s finished',
  fn: 'a job to run',
  self: 'itself',
  cls: 'its own kind',
  event: 'what just happened',
  e: 'what just happened',
  id: 'a name tag',
  user: 'the person',
  data: 'some information',
  path: 'where a file lives',
  name: 'a name',
  value: 'a value',
  key: 'a label',
  args: 'whatever it’s given',
};
// "createApplication" → "create application"; "get_doc_from_params" → "get doc from params"
export const words = (name) =>
  String(name || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
const list = (xs) =>
  xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`;

/** a line's note (walk.js walkFile), said simply */
export function notePicture(note) {
  if (!note) return null;
  const text = String(note.text || note);
  // "Makes X, a function that takes a, b and c." (and maybe "Its author says: …")
  const made =
    /^Makes ([\w$.]+), a function(?: that takes (.+?))?\.(?:\s+Its author says: “(.+)”)?$/s.exec(
      text,
    );
  if (made) {
    const [, name, takes, said] = made;
    const ins = !takes
      ? ''
      : takes === 'nothing'
        ? ' It needs nothing to start.'
        : ` You give it ${list(takes.split(/, | and /).map((x) => NAMES[x.trim()] || `“${words(x)}”`))}.`;
    // (its writer's own words say the most, so they come first)
    return said
      ? `“${said.replace(/[.\s]+$/, '')}”, says its writer. It’s a recipe called “${words(name)}”.${ins}`
      : `A recipe called “${words(name)}”: steps the computer follows when asked.${ins}`;
  }
  const shape = /^Describes the shape of ([\w$.]+)/.exec(text);
  if (shape)
    return `A label on a box: it says what goes inside “${words(shape[1])}”. It doesn’t do anything by itself.`;
  if (/^From this project|^From outside/.test(text))
    return `Borrows tools before it starts. ${text}`;
  // a construct's note already carries its picture: "… Like a fork in the road with a signpost."
  const like = /(Like [^.]+\.)\s*$/.exec(text);
  if (like) return `${like[1]} ${text.replace(like[1], '').trim()}`;
  return text;
}

/** the request a "where would I change" walk follows, as a picture */
export const wherePicture = (subject) =>
  `Like following a wire from the light switch to the bulb: from “${subject}” on screen to the code that makes it happen.`;

// a puzzle's station picture, from the puzzles' own stations (src/puzzles.js STATIONS)
export const puzzlePicture = (station) => (station?.like ? station.like : null);
