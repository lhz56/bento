// Reading guides for the projects people try first. Bento's own reading (engine.js) works on any repo, but the
// biggest ones hide where they start: curl's src/ has several main()s, a framework's front door is a list of
// exports. For these, the order to read in is written down: what it is in plain words, three or four files, and one
// question about how it works. Only the pointing is saved. The files, the lines and the code on the card are read
// from the project as it is now: `at` is text to find in the file (^ for the start of a line), and a step whose file or line has moved is left
// out (and with fewer than three left, Bento's own reading is used). check-guides.mjs checks every one of them.
//
// A step: [its name, file, text on the line to open at, in plain words, in real terms]
// cards: one line for each step, for the picture of them all (the website and the app)
// icons: a drawn picture for each step, in order (stepIcons.js)
// The question: [ask, choices, the right one's index, why, which step it's about]

/** @typedef {[string, string, string, string, string]} Step */
/** @typedef {{ is: 'app' | 'cli' | 'lib' | 'os', simple: string, icons: string, cards: string[], steps: Step[], quiz: [string, string[], number, string, number] }} Guide */

/** @type {Record<string, Guide>} */
export const GUIDES = {
  'gabrielecirulli/2048': {
    is: 'app',
    simple:
      '2048 is a sliding number puzzle. You push all the tiles one way, two of the same number join into one, and you keep going until you reach 2048.',
    icons: 'tap scale book brush',
    cards: [
      'It turns an arrow key or a swipe into “left”.',
      'It slides every tile, joins the pairs and drops in a new one.',
      'It writes down your best score and where you got to.',
      'It takes the new board and draws it on your screen.',
    ],
    steps: [
      [
        'The ears',
        'js/keyboard_input_manager.js',
        'KeyboardInputManager.prototype.listen = function',
        'It listens for arrow keys and swipes, and turns each one into “up”, “right”, “down” or “left”.',
        'KeyboardInputManager.listen() maps keydown and touch events to a direction and emits a "move" event.',
      ],
      [
        'The rules',
        'js/game_manager.js',
        'GameManager.prototype.move = function',
        'One push. Every tile slides as far as it can, and two that match become one.',
        'GameManager.move() walks the grid in the order the push needs, merging equal neighbours and adding their value to the score.',
      ],
      [
        'The notebook',
        'js/local_storage_manager.js',
        'LocalStorageManager.prototype.setBestScore = function',
        'It writes your best score inside your browser, so it’s there when you come back.',
        'LocalStorageManager keeps the best score and the current grid in window.localStorage.',
      ],
      [
        'The painter',
        'js/html_actuator.js',
        'HTMLActuator.prototype.actuate = function',
        'It’s handed the new board and draws it. It never decides anything about the game.',
        'HTMLActuator.actuate() clears the tile container and adds one element per tile; CSS classes do the sliding.',
      ],
    ],
    quiz: [
      'The painter’s file is thrown away. What happens when you press an arrow key?',
      [
        'Nothing at all: the game stops',
        'The tiles move in the computer’s memory, and you see nothing',
        'Your best score is lost',
      ],
      1,
      'The rules and the drawing are separate files. The rules still slide the tiles; nobody draws them.',
      4,
    ],
  },
  'expressjs/express': {
    is: 'lib',
    simple:
      'Express is the receptionist for a website. Someone asks for a page, and Express walks the request past each helper until one of them answers.',
    icons: 'box people in out',
    cards: [
      'What runs when you write express().',
      'Every app.use(…) joins a line each request walks past.',
      'Easy ways to ask what the visitor sent.',
      'Hand it text, data or a file and it posts it back.',
    ],
    steps: [
      [
        'Makes your app',
        'lib/express.js',
        'function createApplication()',
        'When you write express(), this is what runs. What it hands back is just a function waiting for requests.',
        'createApplication() is what express() calls: it returns a function (req, res, next) with the app’s methods mixed in.',
      ],
      [
        'Adds a helper to the line',
        'lib/application.js',
        'app.use = function use',
        'Every app.use(...) puts one more person in the queue that each request walks past.',
        'app.use() mounts middleware: it flattens its arguments and hands each function to the router, wrapping any sub-app.',
      ],
      [
        'What came in',
        'lib/request.js',
        'req.get =',
        'What came in. It adds easy ways to ask about the visitor’s request, such as reading one of its headers.',
        'The request prototype: it extends Node’s http.IncomingMessage with helpers such as req.get() for headers.',
      ],
      [
        'What goes back out',
        'lib/response.js',
        'res.send = function send',
        'What goes back out. You give it text, data or a file and it works out how to post it back to the browser.',
        'res.send() sets the content type, length and ETag from the body it’s given, then ends the response.',
      ],
    ],
    quiz: [
      'A helper added with app.use() finishes without answering and without calling next(). What happens to the visitor?',
      ['Express answers for it', 'The next helper runs anyway', 'They keep waiting'],
      2,
      'Express only moves on when next() is called. No answer and no next() leaves the request hanging.',
      2,
    ],
  },
  'pallets/flask': {
    is: 'lib',
    simple:
      'Flask turns Python functions into web pages. You say “this function answers this address”, and it does the rest.',
    icons: 'box tag route mail',
    cards: [
      'Holds every page you add.',
      '@app.route writes down which function answers where.',
      'Find the right function, run it, wrap the answer.',
      'Which address was asked for, and what came with it.',
    ],
    steps: [
      [
        'The app itself',
        'src/flask/app.py',
        'class Flask(',
        'Flask(__name__) in your code makes one of these, and it holds every page you add.',
        'The Flask class: the WSGI application object that holds the URL map, view functions, config and Jinja environment.',
      ],
      [
        'Gives a function an address',
        'src/flask/sansio/scaffold.py',
        'def route(',
        'This is the @app.route label you stick on a function. It writes down “this address goes to this function”.',
        'route() is the decorator behind @app.route: it registers the view with add_url_rule() and returns it unchanged.',
      ],
      [
        'One visit, start to finish',
        'src/flask/app.py',
        'def full_dispatch_request(',
        'One visit, start to finish: check who’s asking, find the right function, run it, and wrap what it gives back.',
        'full_dispatch_request() runs before_request hooks, dispatches to the view, handles exceptions and finalizes the response.',
      ],
      [
        'The envelope a visit arrives in',
        'src/flask/wrappers.py',
        'class Request(',
        'The envelope a visit arrives in: which address was asked for, and what came with it.',
        'Request extends Werkzeug’s request with the matched url_rule, view_args and blueprint names.',
      ],
    ],
    quiz: [
      'What does @app.route("/hi") do to the function under it?',
      ['Runs it straight away', 'Writes it down for later', 'Replaces it with a page'],
      1,
      'The decorator only registers the function for that address. It runs when somebody visits.',
      2,
    ],
  },
  'fastapi/fastapi': {
    is: 'lib',
    simple:
      'FastAPI is a careful waiter for programs. It checks every order is filled in properly before the kitchen sees it, and it writes the menu by itself.',
    icons: 'box in check list',
    cards: [
      'Every address you add hangs off this one thing.',
      'Read it, check it, run your function, tidy the answer.',
      'Catches anything missing or wrong before your function runs.',
      'Describes everything your app can do, by itself.',
    ],
    steps: [
      [
        'Your app',
        'fastapi/applications.py',
        'class FastAPI(',
        'FastAPI() makes one of these, and every address you add hangs off it.',
        'The FastAPI class extends Starlette with a router, OpenAPI generation and the docs pages.',
      ],
      [
        'Handles one order',
        'fastapi/routing.py',
        'def get_request_handler(',
        'Read it, check it, run your function, then tidy up the answer.',
        'get_request_handler() builds the ASGI handler for a route: parse the body, solve dependencies, call the endpoint, serialize the response.',
      ],
      [
        'Checks the order is right',
        'fastapi/dependencies/utils.py',
        'async def solve_dependencies(',
        'Before your function runs, this collects everything it asked for, and notes down anything missing or wrong.',
        'solve_dependencies() resolves sub-dependencies recursively and validates path, query, header, cookie and body values, collecting errors.',
      ],
      [
        'Writes the menu',
        'fastapi/openapi/utils.py',
        'def get_openapi(',
        'A full description of what your app can do, made from your own functions.',
        'get_openapi() walks the routes and builds the OpenAPI schema that the /docs page draws.',
      ],
    ],
    quiz: [
      'Someone sends the word “cat” where your function wants a whole number. What happens?',
      ['Your function gets “cat”', 'Your function never runs', 'It becomes 0'],
      1,
      'The values are checked first. A bad one sends back a 422 error, and your function isn’t called.',
      3,
    ],
  },
  'django/django': {
    is: 'lib',
    simple:
      'Django is a full kit for building websites with Python. The pages, the forms, the logins and the filing cabinet for your data all come in the box.',
    icons: 'route book data page',
    cards: [
      'Find who answers this address, ask them, send it back.',
      'Turns a web address into one of your functions.',
      'It waits to ask until you really need the answer.',
      'Fills the blanks with your data.',
    ],
    steps: [
      [
        'One visit, start to finish',
        'django/core/handlers/base.py',
        'def _get_response(',
        'One visit, start to finish: find who should answer this address, ask them, and send back what they say.',
        'BaseHandler._get_response() resolves the URL, applies view middleware, calls the view and renders template responses.',
      ],
      [
        'The address book',
        'django/urls/resolvers.py',
        'class URLResolver',
        'The address book. It looks at the web address and finds which of your functions answers it.',
        'URLResolver matches a path against urlpatterns, nested includes too, and returns the view with its arguments.',
      ],
      [
        'A question for the database',
        'django/db/models/query.py',
        'class QuerySet(',
        'It hasn’t been asked yet. You can keep adding to it, and it only goes and looks when you need the answer.',
        'QuerySet is a lazy, chainable database query: it runs SQL only when it’s iterated, sliced or counted.',
      ],
      [
        'The page with blanks in it',
        'django/template/base.py',
        'class Template:',
        'The page with blanks in it. It fills the blanks with your data to make the page a visitor sees.',
        'Template compiles template source into a node list, then renders it against a context.',
      ],
    ],
    quiz: [
      'You write Book.objects.filter(year=2020) and don’t use the result. How many times is the database asked?',
      ['None', 'Once', 'Once for each book'],
      0,
      'A QuerySet is lazy. It only asks the database when something needs the rows.',
      3,
    ],
  },
  'facebook/react': {
    is: 'lib',
    simple:
      'React keeps the screen matching your data. You describe how things should look, and when something changes it repaints only the bits that are different.',
    icons: 'hook page play gear',
    cards: [
      'Surprise: it does almost nothing itself.',
      'Give it one empty box and it looks after the rest.',
      'Runs your function and keeps its state in order.',
      'Works in small pieces, so your typing never waits.',
    ],
    steps: [
      [
        'The useState you type',
        'packages/react/src/ReactHooks.js',
        'export function useState',
        'Surprise: it does almost nothing here. It passes your request to the part that’s drawing the screen.',
        'useState() only forwards to the current dispatcher, which the renderer sets while a component renders.',
      ],
      [
        'Where React meets the page',
        'packages/react-dom/src/client/ReactDOMRoot.js',
        'export function createRoot(',
        'Where React meets the page. You point at one empty box on the page, and React looks after everything inside it.',
        'createRoot() makes a fiber root for a DOM container and returns the object with render() and unmount().',
      ],
      [
        'Calls your component',
        'packages/react-reconciler/src/ReactFiberHooks.js',
        'export function renderWithHooks',
        'It’s also where useState really lives: each piece of state is kept in order, like numbered coat hooks.',
        'renderWithHooks() sets the dispatcher (mount or update), calls the component and keeps its hooks as a linked list on the fiber.',
      ],
      [
        'The engine',
        'packages/react-reconciler/src/ReactFiberWorkLoop.js',
        'function performUnitOfWork',
        'The engine. It works through your screen one small piece at a time, so it can stop for something urgent, like your typing.',
        'performUnitOfWork() begins work on one fiber, then moves to its child or completes it. Small units let concurrent rendering yield.',
      ],
    ],
    quiz: [
      'Why must you never put useState inside an if?',
      ['It’s slower there', 'React tells hooks apart by their order', 'The if would run twice'],
      1,
      'Hooks are kept in a list in the order they’re called. Skip one and every hook after it gets the wrong value.',
      3,
    ],
  },
  'vercel/next.js': {
    is: 'lib',
    simple:
      'Next.js builds whole websites out of React pieces. It can cook a page on the server before you arrive, so it shows up ready to read.',
    icons: 'type door list pot',
    cards: [
      'Hears dev, build or start and sends the job on.',
      'Gets the real server ready, then passes visits to it.',
      'Which page is this, and is there a saved copy?',
      'Runs your React on the server and sends the page.',
    ],
    steps: [
      [
        'The command you type',
        'packages/next/src/bin/next.ts',
        ".command('dev'",
        'It hears “dev”, “build” or “start” and sends the job to the right place.',
        'The CLI: it declares the dev, build and start commands and loads each one’s code only when it’s asked for.',
      ],
      [
        'The front door',
        'packages/next/src/server/next.ts',
        'export class NextServer',
        'It gets the real server ready, then passes every visit to it.',
        'NextServer wraps the real server: it loads the config lazily and hands requests to the server’s own handler.',
      ],
      [
        'The rules every visit follows',
        'packages/next/src/server/base-server.ts',
        'export default abstract class Server',
        'Which page is this visit for, and is there a saved copy already?',
        'The abstract Server: routing, caching and rendering logic shared by the Node.js and edge servers.',
      ],
      [
        'Cooks the page',
        'packages/next/src/server/app-render/app-render.tsx',
        'async function renderToHTMLOrFlightImpl',
        'The kitchen. It runs your React pieces on the server and turns them into the page you receive.',
        'Renders the App Router: it produces the React Server Components payload and streams HTML from it.',
      ],
    ],
    quiz: [
      'You run next build. Is the code for next dev loaded too?',
      ['Yes, always', 'No, only what’s asked for'],
      1,
      'Each command loads its own code when it’s used, which keeps the command quick to start.',
      1,
    ],
  },
  'vuejs/core': {
    is: 'lib',
    simple:
      'Vue is a screen that watches your data. Change a number, and every place that shows it updates by itself.',
    icons: 'page bell people brush',
    cards: [
      'createApp takes over one box on the page.',
      'Change what’s inside and it rings everyone who looked.',
      'Runs a job, then runs it again when a bell rings.',
      'Touches up only what’s different on the page.',
    ],
    steps: [
      [
        'Where an app begins',
        'packages/runtime-dom/src/index.ts',
        'export const createApp',
        'createApp(...).mount("#app") starts here and takes over one box on the page.',
        'createApp() makes an app from the DOM renderer and wraps mount() so it accepts a selector and clears the container.',
      ],
      [
        'A box with a bell on it',
        'packages/reactivity/src/ref.ts',
        'class RefImpl',
        'A box with a bell on it. Look inside and it remembers you looked. Change what’s inside and it rings everyone who did.',
        'RefImpl holds the value behind ref(): its getter tracks the reader, its setter triggers dependents.',
      ],
      [
        'Who listens for the bell',
        'packages/reactivity/src/effect.ts',
        'export class ReactiveEffect',
        'It runs a job, notes every box the job looked in, and runs again when one rings.',
        'ReactiveEffect runs a function, collects its dependencies as it goes, and is scheduled again when they change.',
      ],
      [
        'The painter',
        'packages/runtime-core/src/renderer.ts',
        'const patch: PatchFn = (',
        'The painter. It compares the old picture with the new one and touches up only what’s different.',
        'patch() takes the old and new virtual nodes and passes each to its handler: text, element, component and so on.',
      ],
    ],
    quiz: [
      'A ref’s value changes, but nothing ever read it. What gets redrawn?',
      ['The whole page', 'Nothing', 'The component that made it'],
      1,
      'Only readers are remembered. With nobody listening, there’s nobody to tell.',
      2,
    ],
  },
  'vitejs/vite': {
    is: 'cli',
    simple:
      'Vite is a very quick workshop for building websites. While you work it prepares only the file you’re looking at, so changes show up at once.',
    icons: 'type gear doc swap',
    cards: [
      'Reads your options and starts the server.',
      'A server, a watcher and a line to your browser.',
      'Only when the browser asks for it.',
      'Updates the open page without reloading it.',
    ],
    steps: [
      [
        'The command you type',
        'packages/vite/src/node/cli.ts',
        ".command('[root]'",
        'The vite command. Type it and this opens the workshop: it reads your options and starts the server.',
        'The CLI: the default command creates and starts the dev server, with build, optimize and preview beside it.',
      ],
      [
        'Sets the workshop up',
        'packages/vite/src/node/server/index.ts',
        'export async function _createServer(',
        'A server for your files, a watcher for your edits and a line to your browser.',
        '_createServer() resolves the config and wires the HTTP server, file watcher, WebSocket, environments and middleware.',
      ],
      [
        'Gets one file ready',
        'packages/vite/src/node/server/transformRequest.ts',
        'export function transformRequest(',
        'Your browser asks for one file. This gets that one ready and remembers it for next time.',
        'transformRequest() resolves, loads and transforms one module on demand, sharing pending and cached results.',
      ],
      [
        'Swaps in what you changed',
        'packages/vite/src/node/server/hmr.ts',
        'export async function handleHMRUpdate(',
        'You saved a file. This works out what it touches and swaps only that, without reloading the page.',
        'handleHMRUpdate() maps a changed file to its modules and sends the browser a hot update or a full reload.',
      ],
    ],
    quiz: [
      'Your project has 1,000 files and the open page uses 20. How many does the dev server prepare to show it?',
      ['All 1,000', 'About 20', 'None'],
      1,
      'Files are prepared when the browser asks for them, not all up front.',
      3,
    ],
  },
  'sveltejs/svelte': {
    is: 'lib',
    simple:
      'Svelte does its homework before the page opens. It turns your component into small, direct instructions, so the browser has less to work out.',
    icons: 'door book search bell',
    cards: [
      'A .svelte file goes in, plain JavaScript comes out.',
      'Which bits are tags, which are text, which are code?',
      'Which values change, and who uses them?',
      'Only the bits that use the value hear about it.',
    ],
    steps: [
      [
        'The factory door',
        'packages/svelte/src/compiler/index.js',
        'export function compile(',
        'The factory door. A .svelte file goes in here, and ordinary JavaScript comes out.',
        'compile() runs the three phases on a component’s source: parse, analyze, transform.',
      ],
      [
        'Reads your component',
        'packages/svelte/src/compiler/phases/1-parse/index.js',
        'export class Parser',
        'First it reads your file letter by letter and works out what’s a tag, what’s text and what’s code.',
        'Parser walks the template source and builds the syntax tree the later phases use.',
      ],
      [
        'Studies it',
        'packages/svelte/src/compiler/phases/2-analyze/index.js',
        'export function analyze_component(',
        'Which values change, and who uses them? Knowing that now saves the browser from asking later.',
        'analyze_component() resolves scopes, runes and bindings and reports invalid code.',
      ],
      [
        'Tells the page what changed',
        'packages/svelte/src/internal/client/reactivity/sources.js',
        'export function set(',
        'Later, in the browser: a value changes, and this tells only the bits of the page that use it.',
        'set() updates a source signal and marks its reactions dirty so they’re scheduled again.',
      ],
    ],
    quiz: [
      'When does Svelte work out which parts of the page use a value?',
      ['Mostly before the page opens', 'By comparing two whole pages each time'],
      0,
      'The compiler studies your component ahead of time and writes direct updates, with no page-wide comparison.',
      3,
    ],
  },
  'preactjs/preact': {
    is: 'lib',
    simple:
      'Preact is React’s little sibling. It does the same job, keeping the screen matching your data, in a much smaller suitcase.',
    icons: 'page tag eye clock',
    cards: [
      'What to draw, and which box to draw it in.',
      'A small note of what it is and what’s inside.',
      'Holds old next to new and changes only the difference.',
      'Pieces that need redrawing are done in one go.',
    ],
    steps: [
      [
        'Where it begins',
        'src/render.js',
        'export function render(',
        'Where it begins: you hand it what to draw and which box on the page to draw it in.',
        'render() wraps the vnode in a Fragment, diffs it against the container’s last tree and commits.',
      ],
      [
        'A tag becomes a note',
        'src/create-element.js',
        'export function createElement(',
        'One small note for each: what kind of thing it is and what’s inside.',
        'createElement() normalises props, key and ref and returns a plain virtual node.',
      ],
      [
        'Spots the difference',
        'src/diff/index.js',
        'export function diff(',
        'It holds the old notes next to the new ones and changes only what’s changed.',
        'diff() compares two vnodes, runs component lifecycles and hooks, and updates the DOM.',
      ],
      [
        'The waiting list',
        'src/component.js',
        'export function enqueueRender(',
        'The waiting list. Pieces that need redrawing queue here and are done together in one go.',
        'enqueueRender() marks a component dirty and schedules one flush of the render queue.',
      ],
    ],
    quiz: [
      'You change a component’s state three times in a row. How often is it redrawn?',
      ['Three times', 'Once', 'Never'],
      1,
      'It joins the queue once. When the queue is worked through, all three changes are already in.',
      4,
    ],
  },
  'reduxjs/redux': {
    is: 'lib',
    simple:
      'Redux is one notebook for a whole app. Nobody scribbles in it: you hand in a note saying what happened, and one rule decides the next page.',
    icons: 'mail merge people link',
    cards: [
      'Say what happened, and the next page gets written.',
      'Each rule looks after its own part of the notebook.',
      'They can log it, delay it or change it.',
      'Each one feeds the next.',
    ],
    steps: [
      [
        'Hands in a note',
        'src/createStore.ts',
        'function dispatch(action: A)',
        'The rule reads it, the next page of the notebook is written, and everyone watching is told.',
        'dispatch() checks the action, runs the reducer to get the next state, then calls every listener.',
      ],
      [
        'Many rules act as one',
        'src/combineReducers.ts',
        'return function combination(',
        'Each one looks after its own part of the notebook.',
        'combineReducers() returns one reducer that gives each slice to its own reducer and keeps the old object if nothing changed.',
      ],
      [
        'Helpers see it first',
        'src/applyMiddleware.ts',
        'return createStore => (reducer',
        'Before a note is filed, they can log it, delay it or change it.',
        'applyMiddleware() wraps dispatch in a chain of middleware, composed right to left.',
      ],
      [
        'Lines functions up',
        'src/compose.ts',
        'return funcs.reduce(',
        'A tiny trick used by the last one: line several functions up so each feeds the next.',
        'compose() folds functions into one, right to left: compose(f, g)(x) is f(g(x)).',
      ],
    ],
    quiz: [
      'How does the state in a Redux store change?',
      ['You edit it directly', 'You dispatch an action', 'It checks for changes itself'],
      1,
      'dispatch() is the only way in: the reducer gets the action and returns the next state.',
      1,
    ],
  },
  'pmndrs/zustand': {
    is: 'lib',
    simple:
      'Zustand is a shared whiteboard for a React app. Any part of the screen can read it, and only the parts watching a line redraw when that line changes.',
    icons: 'board link camera',
    cards: [
      'Read it, change it, tell whoever is watching.',
      'A component wakes only when its line changes.',
      'A photo of the board that outlives the tab.',
    ],
    steps: [
      [
        'The whiteboard',
        'src/vanilla.ts',
        'const createStoreImpl',
        'All of it, in about forty lines: read it, change it, and tell whoever is watching.',
        'createStoreImpl holds the state in a closure with setState, getState and subscribe, and a Set of listeners.',
      ],
      [
        'The link to React',
        'src/react.ts',
        'export function useStore<TState, StateSlice>',
        'The link to React: a component says which line it cares about, and wakes up only when that line changes.',
        'useStore() subscribes a component to a selected slice with React’s useSyncExternalStore.',
      ],
      [
        'Remembers it for later',
        'src/middleware/persist.ts',
        'const persistImpl',
        'An optional extra: it takes a photo of the whiteboard, so it’s still there after you close the tab.',
        'The persist middleware wraps setState to write to storage, and rehydrates the state on load.',
      ],
    ],
    quiz: [
      'You set the state to exactly the same value it already has. Who gets told?',
      ['Every watcher', 'Nobody'],
      1,
      'setState compares with Object.is first, and stays quiet when nothing changed.',
      1,
    ],
  },
  'axios/axios': {
    is: 'lib',
    simple:
      'Axios is a messenger. Your app asks it to fetch or send something over the internet, and it comes back with the answer or tells you what went wrong.',
    icons: 'box door mail truck',
    cards: [
      'The axios you import, ready to go when you call it.',
      'Your instructions, plus the usual ones and any checks.',
      'Wraps what you send and opens the reply.',
      'The real sending, when you’re in a browser.',
    ],
    steps: [
      [
        'Makes the messenger',
        'lib/axios.js',
        'function createInstance(',
        'This makes the axios you import: a messenger that’s ready to go the moment you call it.',
        'createInstance() binds Axios.prototype.request, so the instance is callable and has get, post and the rest.',
      ],
      [
        'Every message starts here',
        'lib/core/Axios.js',
        'async request(',
        'It joins your instructions with the usual ones, then sends the message past any checkpoints you added.',
        'request() merges the config and runs the request and response interceptors around the dispatch.',
      ],
      [
        'Packs and unpacks',
        'lib/core/dispatchRequest.js',
        'export default function dispatchRequest(',
        'It wraps the message before it goes and opens the reply when it’s back.',
        'dispatchRequest() transforms the data and headers, picks an adapter, then transforms the response.',
      ],
      [
        'Makes the delivery',
        'lib/adapters/xhr.js',
        'new XMLHttpRequest()',
        'The actual delivery, when you’re in a browser. Another file here does the same job for Node.js.',
        'The XHR adapter: it opens the request, sets headers and timeouts and settles the promise. http.js is Node’s.',
      ],
    ],
    quiz: [
      'The same axios code runs in a browser and in Node.js. What changes?',
      ['Nothing at all', 'Which adapter does the delivery', 'You write it twice'],
      1,
      'An adapter is picked to suit where it’s running. The code above it stays the same.',
      3,
    ],
  },
  'psf/requests': {
    is: 'lib',
    simple:
      'Requests lets a Python program visit a web address in one line. It’s like a browser without the window.',
    icons: 'door person mail truck',
    cards: [
      'requests.get(…) lands here: visit, call, close.',
      'Keeps cookies and settings between calls.',
      'Address checked, headers written, ready to post.',
      'Sends it over the internet and brings the reply.',
    ],
    steps: [
      [
        'The front desk',
        'src/requests/api.py',
        'def request(',
        'The front desk. requests.get(...) comes here, and it opens a visit, makes the call and closes up after.',
        'request() opens a Session in a with block and passes everything on; get() and post() are thin wrappers.',
      ],
      [
        'A visitor with a memory',
        'src/requests/sessions.py',
        'class Session(',
        'A visitor with a memory. It keeps cookies and settings between calls, as your browser does.',
        'Session keeps cookies, headers, auth and pooled connections across requests.',
      ],
      [
        'The finished letter',
        'src/requests/models.py',
        'class PreparedRequest(',
        'The finished letter: address checked, headers written, contents packed and ready to post.',
        'PreparedRequest holds the exact bytes to send, built step by step by its prepare_ methods.',
      ],
      [
        'The postie',
        'src/requests/adapters.py',
        'class HTTPAdapter(',
        'The postie. It hands the letter to the internet and brings back the reply.',
        'HTTPAdapter sends the prepared request through urllib3’s connection pools and builds the Response.',
      ],
    ],
    quiz: [
      'You call requests.get() twice on a site that sets a login cookie. Does the second call have it?',
      ['Yes', 'No, unless you use a Session'],
      1,
      'Each plain call opens a new Session and closes it, cookies and all. Your own Session remembers.',
      1,
    ],
  },
  'webpack/webpack': {
    is: 'cli',
    simple:
      'Webpack packs a website for a trip. It starts from one file, finds everything that file needs, and folds it all into a few neat suitcases.',
    icons: 'list gear box',
    cards: [
      'Reads your options and sets up the packer.',
      'Start to finish, and again when a file changes.',
      'Follows every import, then decides what goes where.',
    ],
    steps: [
      [
        'Gets ready',
        'lib/webpack.js',
        'const createCompiler',
        'It reads your packing list and hires a packer.',
        'createCompiler() applies defaults and plugins to your options and returns a Compiler.',
      ],
      [
        'Runs the job',
        'lib/Compiler.js',
        'class Compiler {',
        'The boss of the job. It runs the whole pack from start to finish, and again when a file changes.',
        'Compiler owns the hooks and the run and watch lifecycle, and makes one Compilation for each build.',
      ],
      [
        'Packs the suitcases',
        'lib/Compilation.js',
        'class Compilation {',
        'One pack. It follows every import to find what’s needed, then decides which suitcase each thing goes in.',
        'Compilation builds the module graph, then seals it into chunks and creates the assets.',
      ],
    ],
    quiz: [
      'Nothing in your project imports old.js. Does it end up in the bundle?',
      ['Yes, every file does', 'No'],
      1,
      'Webpack only follows imports from the entry file. What nothing asks for is never packed.',
      3,
    ],
  },
  'babel/babel': {
    is: 'lib',
    simple:
      'Babel is a translator for JavaScript. You write it the newest way, and Babel rewrites it so older browsers understand.',
    icons: 'loop book wand pencil',
    cards: [
      'Read the code, change it, write it out again.',
      'Turns it into a tree a program can walk around.',
      'Visits each branch and lets plugins change it.',
      'The changed tree becomes ordinary code.',
    ],
    steps: [
      [
        'The whole job',
        'packages/babel-core/src/transformation/index.ts',
        'export function* run(',
        'All on one page: read the code, change it, write it out again.',
        'run() normalises the file, applies the plugin passes to its tree and generates the output code.',
      ],
      [
        'Reads your code',
        'packages/babel-parser/src/index.ts',
        'export function parse(',
        'Reading: it turns your code into a family tree, so a program can walk around it.',
        'parse() picks a parser for the plugins you enabled and returns the syntax tree (AST).',
      ],
      [
        'Changes it',
        'packages/babel-traverse/src/index.ts',
        'function traverse',
        'Walking the tree: it visits each branch and lets each plugin change the ones it knows.',
        'traverse() visits each AST node and calls the matching visitor functions.',
      ],
      [
        'Writes it out again',
        'packages/babel-generator/src/index.ts',
        'export function generate(',
        'Writing: the changed tree becomes ordinary code again.',
        'generate() prints an AST as source code, with a source map when asked.',
      ],
    ],
    quiz: [
      'With no plugins turned on, what does Babel do to your code?',
      ['Makes it work in old browsers', 'Keeps its meaning the same', 'Refuses to run'],
      1,
      'All the translating is done by plugins. Without them it reads the code and writes the same thing back.',
      1,
    ],
  },
  'evanw/esbuild': {
    is: 'cli',
    simple:
      'esbuild packs a website’s code into small parcels, very fast. It does lots of files at the same time instead of one after another.',
    icons: 'type search book link',
    cards: [
      'Reads what you asked for and gets going.',
      'Follows every import, many files at once.',
      'Works out what each piece of the code means.',
      'Leaves out what nobody uses and writes the result.',
    ],
    steps: [
      [
        'The command you type',
        'cmd/esbuild/main.go',
        'func main() {',
        'You type esbuild and it starts here, reading what you asked for.',
        'main() parses the flags, handles service mode, and passes normal builds to the CLI package.',
      ],
      [
        'Finds everything',
        'internal/bundler/bundler.go',
        'func ScanBundle(',
        'Start from your file and follow each import, reading many files at once.',
        'ScanBundle() walks the import graph from the entry points, parsing files in parallel goroutines.',
      ],
      [
        'Understands one file',
        'internal/js_parser/js_parser.go',
        'func Parse(',
        'It reads the code and works out what each piece means.',
        'Parse() builds the syntax tree, then binds symbols and lowers syntax in a second pass.',
      ],
      [
        'Joins it all up',
        'internal/linker/linker.go',
        'func Link(',
        'Join it up. Leave out what nobody uses, and write the finished parcels.',
        'Link() does tree shaking and code splitting, renames symbols and prints the output chunks.',
      ],
    ],
    quiz: [
      'What’s a big reason esbuild is fast?',
      ['It skips checking files', 'It reads many files at once', 'It runs in the cloud'],
      1,
      'Files are parsed in parallel, so a computer with several cores keeps them all busy.',
      2,
    ],
  },
  'prettier/prettier': {
    is: 'cli',
    simple:
      'Prettier tidies up code. It doesn’t care how messy you typed it: it reads what the code means and lays it out neatly from scratch.',
    icons: 'door list pencil ruler',
    cards: [
      'Messy code goes in, tidy code comes out.',
      'Read the code, decide the layout, write it out.',
      'Keep these together. Break here if it’s too long.',
      'Does this fit on one line? If not, break it.',
    ],
    steps: [
      [
        'The front door',
        'src/index.js',
        'async function format(',
        'The front door: messy code goes in, tidy code comes out.',
        'format() is the public API: it formats with the cursor version and returns only the text.',
      ],
      [
        'The plan',
        'src/main/core.js',
        'async function coreFormat(',
        'The plan: read the code, decide the layout, write it out.',
        'coreFormat() parses the text to an AST, turns it into a Doc, then prints the Doc.',
      ],
      [
        'Notes on the layout',
        'src/main/ast-to-doc.js',
        'async function printAstToDoc(',
        'It doesn’t write text yet. It makes notes like “keep these together” and “break here if it’s too long”.',
        'printAstToDoc() asks the language’s printer for each node, building a Doc of groups, lines and indents.',
      ],
      [
        'The ruler',
        'src/document/printer/printer.js',
        'function fits(',
        'The ruler. It measures: does this fit on one line? If not, it breaks where the notes allow.',
        'fits() checks whether a group fits in the remaining width; the printer breaks the group when it doesn’t.',
      ],
    ],
    quiz: [
      'You and a friend space the same code differently, then both run Prettier. What do you get?',
      ['Nearly always the same thing', 'Two different layouts'],
      0,
      'It mostly throws your spacing away and prints from the meaning, though it does keep some blank lines.',
      2,
    ],
  },
  'microsoft/TypeScript': {
    is: 'cli',
    simple:
      'TypeScript is a spell-checker for code. It reads your program and points out mistakes before anyone runs it, then writes ordinary JavaScript.',
    icons: 'type book link scale',
    cards: [
      'Where tsc starts.',
      'Text becomes a tree: a function here, a name there.',
      'Works out which thing each name stands for.',
      'Asked over and over. A no is your red line.',
    ],
    steps: [
      [
        'The command you type',
        'tsc/cmd/tsc/main.go',
        'func main() {',
        'tsc starts here. Everything after this is about reading your code and looking for mistakes.',
        'main() starts the compiler’s command line, with other modes for the language server and API.',
      ],
      [
        'Reads your code',
        'tsc/internal/parser/parser.go',
        'func ParseSourceFile(',
        'First, read. Your code becomes a tree of pieces: this is a function, this is a name.',
        'ParseSourceFile() turns a file’s text into a syntax tree.',
      ],
      [
        'Links names to things',
        'tsc/internal/binder/binder.go',
        'func BindSourceFile(',
        'Then, who’s who. It links each name to the thing it stands for.',
        'BindSourceFile() creates symbols for declarations, sets up scopes and builds the control-flow graph.',
      ],
      [
        'Does this fit in there?',
        'tsc/internal/checker/relater.go',
        'func (c *Checker) isTypeAssignableTo(',
        'Then the big question, asked over and over: does this fit in there? If not, you get a red line.',
        'isTypeAssignableTo() decides whether one type can be used where another is expected, the heart of most errors.',
      ],
    ],
    quiz: [
      'By default, tsc finds a type error. Does it still write the JavaScript?',
      ['Yes', 'No'],
      0,
      'Checking and writing are separate jobs. It reports the error and still writes the file, unless you set noEmitOnError.',
      4,
    ],
  },
  'tailwindlabs/tailwindcss': {
    is: 'lib',
    simple:
      'Tailwind is a big box of labeled stickers for styling a page. You put the ones you want on, and it makes the styles for those and nothing else.',
    icons: 'door tag box wand',
    cards: [
      'Your stylesheet goes in, ready to make styles.',
      'hover:bg-red-500 is when, what and which color.',
      'Every sticker Tailwind knows, and what it does.',
      'Styles for the stickers on your page, nothing else.',
    ],
    steps: [
      [
        'The front door',
        'packages/tailwindcss/src/index.ts',
        'export async function compile(',
        'The front door. Your stylesheet goes in, and out comes something that can make styles on request.',
        'compile() parses your CSS and theme and returns a build() that takes class names.',
      ],
      [
        'Reads a sticker',
        'packages/tailwindcss/src/candidate.ts',
        'export function* parseCandidate(',
        '“hover:bg-red-500” is taken apart: when, what, which color.',
        'parseCandidate() splits a class name into its variants, utility, value and modifier.',
      ],
      [
        'The box of stickers',
        'packages/tailwindcss/src/utilities.ts',
        'export function createUtilities(',
        'Every one Tailwind knows, and what it does.',
        'createUtilities() registers every built-in utility and the CSS it makes.',
      ],
      [
        'Makes only what you used',
        'packages/tailwindcss/src/compile.ts',
        'export function compileCandidates(',
        'It makes the styles for the stickers on your page and puts them in the right order.',
        'compileCandidates() turns parsed candidates into CSS rules and sorts them by variant and property.',
      ],
    ],
    quiz: [
      'Your page uses 12 Tailwind classes. How many end up in your CSS file?',
      ['Every class Tailwind has', 'Just the ones you used'],
      1,
      'Styles are made on request from the class names it finds in your files.',
      4,
    ],
  },
  'bigskysoftware/htmx': {
    is: 'lib',
    simple:
      'htmx lets a plain web page talk to a server without writing JavaScript. You add a label to a button, and it fetches a piece of page and drops it in place.',
    icons: 'tag out mail swap',
    cards: [
      'Looks over the page and wakes up what has one.',
      'You clicked, so it gathers what’s needed and asks.',
      'Decides where the new piece belongs.',
      'The rest of the page stays as it was.',
    ],
    steps: [
      [
        'Finds your labels',
        'src/htmx.js',
        'function processNode(',
        'It looks over the page for your labels, and wakes up everything that has one.',
        'processNode() finds elements with hx- attributes in a subtree and sets each one up.',
      ],
      [
        'Asks the server',
        'src/htmx.js',
        'function issueAjaxRequest(',
        'You clicked. This gathers what’s needed and asks the server.',
        'issueAjaxRequest() collects values and headers, fires events, and sends the request with XMLHttpRequest.',
      ],
      [
        'Reads the answer',
        'src/htmx.js',
        'function handleAjaxResponse(',
        'The answer is back. It reads any notes the server left, and decides where the new piece belongs.',
        'handleAjaxResponse() reads the HX- response headers and picks the target and swap style.',
      ],
      [
        'Swaps the new piece in',
        'src/htmx.js',
        'function swap(',
        'It goes just where you asked, and the rest of the page is left alone.',
        'swap() inserts the returned HTML with the chosen swap style, then settles and processes it.',
      ],
    ],
    quiz: [
      'What does the server usually send back to htmx?',
      ['A list of data', 'A piece of web page', 'JavaScript to run'],
      1,
      'htmx puts HTML straight into the page, so the server sends the piece ready-made.',
      4,
    ],
  },
  'nodejs/node': {
    is: 'cli',
    simple:
      'Node.js lets JavaScript live outside the browser. The same language that runs web pages can open files, run servers and do jobs on a computer.',
    icons: 'power play loop doc',
    cards: [
      'Type node and it starts here, in C++.',
      'Node is ready, so your code gets its turn.',
      'Finds a file and runs it once. Next time, same copy.',
      'JavaScript carries on while the disk is read.',
    ],
    steps: [
      [
        'Wakes up',
        'src/node_main.cc',
        'int main(int argc',
        'You type node and it starts here, in C++, not JavaScript.',
        'main() passes the arguments to node::Start(), which sets up V8 and the platform.',
      ],
      [
        'Opens your file',
        'lib/internal/main/run_main_module.js',
        'Module.runMain(mainEntry)',
        'The hand-over: Node is ready, so now it opens your file.',
        'The main script for “node file.js”: it prepares the process, then runs your entry point.',
      ],
      [
        'What require() does',
        'lib/internal/modules/cjs/loader.js',
        'Module._load = function',
        'What require() does. If it’s been loaded before, you get the same copy. If not, it’s found and run once.',
        'Module._load() returns the cached module, a built-in one, or creates and loads a new Module.',
      ],
      [
        'Reads a file without waiting',
        'lib/fs.js',
        'function readFile(',
        'A good one to read next: how JavaScript asks the computer for a file without standing still while it waits.',
        'fs.readFile() checks its arguments and starts an asynchronous read through the C++ binding.',
      ],
    ],
    quiz: [
      'Two files both require("./counter.js"). How many times does counter.js run?',
      ['Once', 'Twice'],
      0,
      'The first require runs it and keeps the result. The second gets the same copy.',
      3,
    ],
  },
  'redis/redis': {
    is: 'app',
    simple:
      'Redis is a notepad kept in the computer’s memory. Other programs ask it to remember things, and it answers almost instantly because it needn’t open a drawer.',
    icons: 'power heart check pencil',
    cards: [
      'Reads its settings, loads its data, starts listening.',
      'Anyone asking? Deal with it. Look again.',
      'Is this allowed, and does it make sense? Then do it.',
      'Puts this value under this name.',
    ],
    steps: [
      [
        'Wakes up',
        'src/server.c',
        'int main(int argc, char **argv)',
        'It reads its settings, loads what it saved, and starts listening.',
        'main() loads the config, sets up the server, loads data from disk and enters the event loop.',
      ],
      [
        'The heartbeat',
        'src/ae.c',
        'void aeMain(',
        'The heartbeat. Round and round: has anyone asked for something? Deal with it, look again.',
        'aeMain() is the event loop: it handles ready sockets and timers until it’s told to stop.',
      ],
      [
        'One order',
        'src/server.c',
        'int processCommand(client *c)',
        'Say, SET or GET. It checks the order makes sense and is allowed, then does it.',
        'processCommand() looks up the command and checks arity, auth, memory and cluster rules before call().',
      ],
      [
        'SET, the most used order',
        'src/t_string.c',
        'void setGenericCommand(',
        'Put this value under this name.',
        'setGenericCommand() is behind SET: conditions, expiry, then writing the key to the database.',
      ],
    ],
    quiz: [
      'Two programs send a command at the same moment. What does Redis do?',
      ['Runs one, then the other', 'Mixes them together', 'Refuses the second'],
      0,
      'Commands run one at a time in the main loop, so one never sees another half done.',
      2,
    ],
  },
  'sqlite/sqlite': {
    is: 'lib',
    simple:
      'SQLite is a filing cabinet that fits in one file. Your phone uses it all day long: apps ask it questions, and it finds the right cards.',
    icons: 'in list play data',
    cards: [
      'Hand over SQL, get called back with each answer.',
      'SQL becomes small instructions.',
      'One tiny step at a time, like a little computer.',
      'Cards kept in order, so finding one is quick.',
    ],
    steps: [
      [
        'Takes your question',
        'src/legacy.c',
        'int sqlite3_exec(',
        'The simplest way in: hand over a question, get called back with each answer.',
        'sqlite3_exec() prepares each statement in the SQL, steps through it and calls you back for each row.',
      ],
      [
        'Makes a to-do list',
        'src/prepare.c',
        'static int sqlite3Prepare(',
        'Your question becomes small instructions the computer can follow.',
        'sqlite3Prepare() parses SQL and compiles it into a prepared statement of bytecode.',
      ],
      [
        'Follows the list',
        'src/vdbe.c',
        'int sqlite3VdbeExec(',
        'One tiny step at a time. It’s a small computer inside your computer.',
        'sqlite3VdbeExec() is the virtual machine: one big loop and switch over the bytecode’s opcodes.',
      ],
      [
        'The cabinet itself',
        'src/btree.c',
        'int sqlite3BtreeInsert(',
        'The cabinet itself: cards kept in order, so finding one never means checking them all.',
        'The B-tree layer keeps tables and indexes as sorted pages; this inserts one entry.',
      ],
    ],
    quiz: [
      'What does SQLite turn your question into before running it?',
      ['A web request', 'A list of small instructions', 'A C program'],
      1,
      'SQL is compiled to bytecode, and a little virtual machine runs that.',
      3,
    ],
  },
  'postgres/postgres': {
    is: 'app',
    simple:
      'PostgreSQL is a careful librarian for data. Programs ask it questions, it plans the quickest way to the answer, and it takes great care never to lose a page.',
    icons: 'power door route stack',
    cards: [
      'Works out what kind of helper it should be.',
      'Everyone who arrives gets a helper of their own.',
      'Read it, plan it, do it, send the answer.',
      'Follows the plan, row by row.',
    ],
    steps: [
      [
        'Wakes up',
        'src/backend/main/main.c',
        'main(int argc, char *argv[])',
        'First it works out what kind of helper it should be.',
        'main() does the early setup and dispatches to the postmaster, single-user or bootstrap mode.',
      ],
      [
        'The doorman',
        'src/backend/postmaster/postmaster.c',
        '^ServerLoop(void)',
        'The doorman. Each time somebody arrives, they get a helper of their own.',
        'ServerLoop() waits for connections and starts a separate backend process for each.',
      ],
      [
        'One question, start to finish',
        'src/backend/tcop/postgres.c',
        'exec_simple_query(const char *query_string)',
        'One question, start to finish: read it, plan it, do it, send the answer.',
        'exec_simple_query() parses, analyses, plans and executes a query string.',
      ],
      [
        'Fetches the rows',
        'src/backend/executor/execMain.c',
        '^standard_ExecutorRun(',
        'The doing part: it follows the plan and fetches the rows.',
        'standard_ExecutorRun() pulls rows through the plan tree and sends them to the destination.',
      ],
    ],
    quiz: [
      'Ten programs connect at once. How does Postgres look after them?',
      ['One helper serves all ten', 'Each gets its own helper'],
      1,
      'The postmaster starts a separate process for each connection, so one going wrong is kept apart.',
      2,
    ],
  },
  'git/git': {
    is: 'cli',
    simple:
      'Git is a time machine for your files. Each commit is a snapshot, and you can always go back to one.',
    icons: 'type plus camera data',
    cards: [
      'Reads the word after git and finds who does it.',
      'git add: this goes in the next photo.',
      'git commit: click, with a note about why.',
      'Each thing is filed under a name made from its contents.',
    ],
    steps: [
      [
        'The command you type',
        'git.c',
        'int cmd_main(int argc',
        'You type git something. This reads the “something” and finds who does that job.',
        'cmd_main() handles the global options, then finds a built-in command, alias or git- program.',
      ],
      [
        'Puts a file in the photo',
        'builtin/add.c',
        'int cmd_add(',
        'git add: put this file in the next photo.',
        'cmd_add() matches your paths and stages the files in the index.',
      ],
      [
        'Takes the photo',
        'builtin/commit.c',
        'int cmd_commit(',
        'git commit: take the photo, with a note about why.',
        'cmd_commit() writes a tree from the index, creates the commit object and moves the branch.',
      ],
      [
        'Where it’s all kept',
        'odb.c',
        'int odb_write_object_ext(',
        'Each thing is stored under a name worked out from its contents.',
        'odb_write_object_ext() hashes an object and hands it to the store, which skips it when it already has that hash.',
      ],
    ],
    quiz: [
      'Two files have exactly the same contents. How many copies does Git store?',
      ['One', 'Two'],
      0,
      'A file’s contents are stored under a name made from those contents. Same contents, same name, one copy.',
      4,
    ],
  },
  'curl/curl': {
    is: 'cli',
    simple:
      'curl fetches things from the internet when you type an address. It’s a browser with no window, and it lives inside phones, cars and televisions.',
    icons: 'type list tap gear',
    cards: [
      'You type curl and an address.',
      'One job for each address you gave.',
      'Any program can press it to fetch something.',
      'Find, connect, ask, receive, done.',
    ],
    steps: [
      [
        'The command you type',
        'src/tool_main.c',
        'int main(int argc',
        'You type curl and an address, and it starts here.',
        'main() does the early setup and hands your arguments to operate().',
      ],
      [
        'Lines up the jobs',
        'src/tool_operate.c',
        'CURLcode operate(',
        'It works out what you asked for, then makes one job for each address.',
        'operate() parses the options and runs the transfers, one after another or in parallel.',
      ],
      [
        'The famous button',
        'lib/easy.c',
        'CURLcode curl_easy_perform(',
        'The famous button. Any program can press it to say “go and fetch this”.',
        'curl_easy_perform() is libcurl’s simplest call: it runs one transfer and returns when it’s done.',
      ],
      [
        'What’s behind the button',
        'lib/multi.c',
        'static CURLMcode multi_runsingle(',
        'Find the address, connect, ask, receive, done, one stage at a time.',
        'multi_runsingle() is the state machine that takes a transfer from connecting to completed.',
      ],
    ],
    quiz: [
      'Can another program use curl’s fetching without running the curl command?',
      ['No', 'Yes, through its library'],
      1,
      'The command is a thin layer on top of libcurl, and any program can call that.',
      3,
    ],
  },
  'bitcoin/bitcoin': {
    is: 'app',
    simple:
      'Bitcoin Core is a shared account book that nobody owns. Every computer running it keeps its own copy and checks every page itself.',
    icons: 'power list mail shield',
    cards: [
      'Gets ready to join the others.',
      'Load the book, open the doors, find some friends.',
      'News from other computers: a payment, a new page.',
      'Trusts nobody. It checks every page itself.',
    ],
    steps: [
      [
        'Wakes up',
        'src/bitcoind.cpp',
        'MAIN_FUNCTION',
        'It reads its settings and gets ready to join the others.',
        'The daemon’s main function: it reads the arguments and starts the node.',
      ],
      [
        'The opening checklist',
        'src/init.cpp',
        'bool AppInitMain(',
        'The opening checklist: load the book, open the doors, find some friends.',
        'AppInitMain() starts the database, mempool, networking and other parts in order.',
      ],
      [
        'The post room',
        'src/net_processing.cpp',
        'void PeerManagerImpl::ProcessMessage(',
        'The post room. Messages from other computers land here: “here’s a new payment”, “here’s a new page”.',
        'ProcessMessage() handles each peer-to-peer message, such as tx, block and headers.',
      ],
      [
        'Checks every payment',
        'src/validation.cpp',
        'bool Chainstate::ConnectBlock(',
        'The strict bit. Before adding a page to the book, it checks every payment on it.',
        'ConnectBlock() validates a block’s transactions and scripts and applies them to the set of unspent coins.',
      ],
    ],
    quiz: [
      'Another computer sends you a page with a fake payment. What happens?',
      ['You accept it, since they sent it', 'Your copy checks it and says no', 'A bank decides'],
      1,
      'Every node checks every block for itself, so it doesn’t need to trust who sent it.',
      4,
    ],
  },
  'moby/moby': {
    is: 'app',
    simple:
      'Moby is the engine inside Docker. It runs programs in sealed lunchboxes, each with everything it needs, so they work the same on any computer.',
    icons: 'power door box play',
    cards: [
      'Sits in the background, waiting to be asked.',
      'Where the docker command knocks.',
      'Which image, what settings, what name. Not running yet.',
      'Now the program inside really runs.',
    ],
    steps: [
      [
        'Wakes up',
        'cmd/dockerd/main.go',
        'func main() {',
        'The engine starts here. It’s a helper that sits in the background waiting to be asked.',
        'main() builds the dockerd command and runs it until it’s told to stop.',
      ],
      [
        'Opens the door',
        'daemon/command/daemon.go',
        'func (cli *daemonCLI) start(',
        'It gets ready, then listens for the docker command to knock.',
        'start() loads the config, connects to containerd, makes the daemon and serves the HTTP API.',
      ],
      [
        'Packs the lunchbox',
        'daemon/create.go',
        'func (daemon *Daemon) containerCreate(',
        'Which image, what settings, what name. It isn’t running yet.',
        'containerCreate() checks the config and makes the container’s record and filesystem layer.',
      ],
      [
        'Opens the lunchbox',
        'daemon/start.go',
        'func (daemon *Daemon) containerStart(',
        'Now the program inside really runs.',
        'containerStart() mounts storage, sets up networking, builds the runtime spec and starts the task in containerd.',
      ],
    ],
    quiz: [
      'You create a container but don’t start it. Is its program running?',
      ['Yes', 'No'],
      1,
      'Creating packs the box. Starting is a separate step.',
      3,
    ],
  },
  'ollama/ollama': {
    is: 'app',
    simple:
      'Ollama runs AI models on your own computer. You ask for one by name, and it downloads it, loads it and lets you chat.',
    icons: 'type list chip chat',
    cards: [
      'ollama run: get the model, start the chat.',
      'Chat, download, list: all it can be asked to do.',
      'Models are huge, so some have to make room.',
      'Words come back as they’re made.',
    ],
    steps: [
      [
        'The command you type',
        'cmd/cmd.go',
        'func RunHandler(',
        'You type ollama run and this answers. It fetches the model if you don’t have it, then starts the chat.',
        'RunHandler() is behind “ollama run”: it checks for the model, pulls it if needed, then generates or goes interactive.',
      ],
      [
        'The menu',
        'server/routes.go',
        'func (s *Server) GenerateRoutes(',
        'Everything the helper in the background can do: chat, download, list.',
        'GenerateRoutes() registers the HTTP API, such as /api/chat, /api/generate and the OpenAI-style routes.',
      ],
      [
        'Decides who stays in memory',
        'server/sched.go',
        'func (s *Scheduler) processPending(',
        'Models are huge, so this decides which stay in memory and which must make room.',
        'The scheduler matches requests to loaded models, and loads or evicts runners by the memory available.',
      ],
      [
        'Answers your message',
        'server/routes.go',
        'func (s *Server) ChatHandler(',
        'Your message arrives. It’s given to the model, and the words come back as they’re made.',
        'ChatHandler() builds the prompt from the messages, gets a runner and streams the reply.',
      ],
    ],
    quiz: [
      'You ask for a second big model and memory is full. What does Ollama do?',
      ['Crashes', 'Makes room by unloading one', 'Sends it to the cloud'],
      1,
      'The scheduler unloads a model that isn’t busy, then loads the new one.',
      3,
    ],
  },
  'ggml-org/llama.cpp': {
    is: 'lib',
    simple:
      'llama.cpp runs AI chat models on ordinary computers. It does one thing over and over: look at the words so far and guess the next one.',
    icons: 'spark tap brain star',
    cards: [
      'Load a model, then guess one word at a time.',
      'What other programs can ask it to do.',
      'Words go in, a score for every next word comes out.',
      'Chooses from the scores, then it starts again.',
    ],
    steps: [
      [
        'The whole idea, small',
        'examples/simple/simple.cpp',
        'int main(int argc, char ** argv)',
        'Start with the smallest example. The whole idea is here: load a model, then guess one word at a time.',
        'A minimal program: load the model, tokenize the prompt, then loop: run the model, sample a token.',
      ],
      [
        'The buttons to press',
        'include/llama.h',
        'LLAMA_API int32_t llama_process(',
        'What other programs can ask it to do. This one says “read these words and think”.',
        'The public C API; llama_process() runs a batch of tokens through the model (it replaces llama_decode()).',
      ],
      [
        'The thinking',
        'src/llama-context.cpp',
        'int llama_context::decode(',
        'The thinking. The words so far go through the model, and out come scores for every possible next word.',
        'llama_context::decode() splits the batch, updates the KV cache, runs the compute graph and stores the logits.',
      ],
      [
        'Picks the next word',
        'src/llama-sampler.cpp',
        'llama_sampler_sample(',
        'The choosing. From all those scores it picks one word, and then it starts again.',
        'llama_sampler_sample() applies the sampler chain to the last logits and returns a token.',
      ],
    ],
    quiz: [
      'To write a ten-word answer, about how many times does the model run?',
      ['Once', 'Ten or more times'],
      1,
      'It makes one small piece at a time, and each one is fed back in to get the next.',
      1,
    ],
  },
  'karpathy/nanoGPT': {
    is: 'lib',
    simple:
      'nanoGPT is a tiny school for a text-writing AI. It reads lots of writing, plays guess-the-next-letter, and gets a little better each time.',
    icons: 'brain eye loop pencil',
    cards: [
      'The famous shape, small enough to read in one sitting.',
      'It looks at what came before and never peeks ahead.',
      'Guess, see how wrong it was, adjust, try again.',
      'The trained brain writes something new.',
    ],
    steps: [
      [
        'The brain',
        'model.py',
        'class GPT(nn.Module)',
        'The brain. It’s the same shape as the famous ones, small enough to read in one sitting.',
        'The GPT module: token and position embeddings, a stack of blocks, a final norm and the output head.',
      ],
      [
        'How a word looks back',
        'model.py',
        'class CausalSelfAttention(nn.Module)',
        'Each word checks the ones before it, to work out what matters. It may never peek ahead.',
        'Multi-head self-attention with a causal mask, using PyTorch’s fast version when it has it.',
      ],
      [
        'The school day',
        'train.py',
        'while True:',
        'On repeat: guess, see how wrong it was, adjust, try again.',
        'The training loop: set the learning rate, evaluate and save, accumulate gradients, step the optimizer.',
      ],
      [
        'The show',
        'sample.py',
        'model.generate(',
        'The show. The trained brain writes something new, one piece at a time.',
        'Sampling: load a checkpoint, encode the prompt and call generate().',
      ],
    ],
    quiz: [
      'While it learns, why can’t it look at the words that come next?',
      ['They’d use too much memory', 'It would be cheating'],
      1,
      'Its job is to guess the next word. The mask hides the answer so it has to learn.',
      2,
    ],
  },
  'karpathy/micrograd': {
    is: 'lib',
    simple:
      'micrograd shows how AI learns, in about 150 lines. Every number remembers how it was made, so you can ask which way to nudge it.',
    icons: 'tag link back brain',
    cards: [
      'It knows its value and where it came from.',
      'How to share the blame later.',
      'How much did each number matter to the answer?',
      'Made of nothing but those numbers.',
    ],
    steps: [
      [
        'A number with a memory',
        'micrograd/engine.py',
        'class Value:',
        'A number with a memory. It knows its value, and which numbers it came from.',
        'Value wraps a scalar with its gradient, the nodes that made it and a backward function.',
      ],
      [
        'What multiplying writes down',
        'micrograd/engine.py',
        'def __mul__(self, other)',
        'What happens when you multiply two of them. It also writes down how to pass the blame back.',
        '__mul__ computes the product and stores a closure that applies the chain rule to both inputs.',
      ],
      [
        'Passes the blame back',
        'micrograd/engine.py',
        'def backward(self)',
        'The magic part: walk back from the answer, telling every number how much it mattered.',
        'backward() sorts the graph topologically, then runs each node’s backward function in reverse.',
      ],
      [
        'A brain cell',
        'micrograd/nn.py',
        'class Neuron(Module)',
        'Made of nothing but those numbers: some to multiply by, one to add.',
        'Neuron: weights and a bias as Values, a weighted sum and an optional ReLU.',
      ],
    ],
    quiz: [
      'Why does each number keep a note of where it came from?',
      ['To save memory', 'So blame can be passed back', 'To print it nicely'],
      1,
      'Learning means asking how each number affected the answer, and that means walking back along those notes.',
      3,
    ],
  },
  'google/leveldb': {
    is: 'lib',
    simple:
      'LevelDB remembers things by name: give it a key and a value and it keeps them safe. It’s quick because it jots notes first and files them neatly later.',
    icons: 'data in board merge',
    cards: [
      'Open it, put in, get back, throw away.',
      'A line in the diary first, in case the power goes.',
      'New things land in memory, always in order.',
      'Merges old notes into neat files.',
    ],
    steps: [
      [
        'The front of the cabinet',
        'include/leveldb/db.h',
        'class LEVELDB_EXPORT DB {',
        'The front of the cabinet: open it, put something in, get it back, throw it away.',
        'The public interface: Open, Put, Delete, Write, Get and iterators.',
      ],
      [
        'Puts something in',
        'db/db_impl.cc',
        'Status DBImpl::Write(',
        'It writes a line in the diary first, in case the power goes out.',
        'DBImpl::Write() groups writers, appends the batch to the log, then applies it to the memtable.',
      ],
      [
        'The notepad',
        'db/memtable.cc',
        'void MemTable::Add(',
        'New things land here, in memory, always kept in order.',
        'MemTable::Add() encodes the entry and inserts it into a skip list.',
      ],
      [
        'Tidies up',
        'db/db_impl.cc',
        'Status DBImpl::DoCompactionWork(',
        'Tidying up. Old notes are merged into neat files, and crossed-out ones are dropped.',
        'DoCompactionWork() merges sorted tables into the next level, dropping overwritten and deleted keys.',
      ],
    ],
    quiz: [
      'The power cuts out just after a write. What saves your data?',
      ['The notes in memory', 'The log on disk'],
      1,
      'Each write goes to the log first, and it’s replayed on the next start. (To be sure of the very last write, ask for sync.)',
      2,
    ],
  },
  'etcd-io/raft': {
    is: 'lib',
    simple:
      'Raft helps a group of computers agree, even when some fall over. They vote for a leader, and nothing counts until most of them have written it down.',
    icons: 'tap mail vote check',
    cards: [
      'Suggest something, or ask what’s been agreed.',
      'What happens depends on who you are right now.',
      'No word from the leader? Ask everyone for a vote.',
      'More than half wrote it down, so it counts.',
    ],
    steps: [
      [
        'The buttons to press',
        'node.go',
        'type Node interface',
        'Your program uses these to suggest something, pass on a message, or find out what’s been agreed.',
        'The Node interface: Tick, Propose, Step, Ready and Advance.',
      ],
      [
        'Every message',
        'raft.go',
        'func (r *raft) Step(',
        'They all come through here. What happens next depends on who you are: leader, follower or candidate.',
        'Step() handles terms and votes, then passes the message to the current role’s step function.',
      ],
      [
        'The election',
        'raft.go',
        'func (r *raft) campaign(',
        'The election. No word from the leader? Then ask everyone: will you vote for me?',
        'campaign() becomes a candidate, or pre-candidate, and sends vote requests to its peers.',
      ],
      [
        'Makes it official',
        'raft.go',
        'func (r *raft) maybeCommit(',
        'Has more than half of the group written this down? Then it’s official.',
        'maybeCommit() advances the commit index once a quorum has the entry.',
      ],
    ],
    quiz: [
      'There are five computers and two break. Can the group still agree on things?',
      ['Yes', 'No'],
      0,
      'Three of five is still more than half, and that’s all it needs.',
      4,
    ],
  },
  'burntsushi/ripgrep': {
    is: 'cli',
    simple:
      'ripgrep finds words in files, extremely fast. Point it at a folder and it looks in many files at once, skipping the ones you wouldn’t care about.',
    icons: 'route folder search eye',
    cards: [
      'One file at a time, or many at once?',
      'And skips what .gitignore says to skip.',
      'Opens a file, looks for your word, reports back.',
      'Reads fast and still counts the lines.',
    ],
    steps: [
      [
        'Decides how to search',
        'crates/core/main.rs',
        'fn run(',
        'You type rg and a word. This decides how to search: one at a time, or many at once.',
        'run() turns the parsed arguments into a mode: search, parallel search, list files or print types.',
      ],
      [
        'Walks through your folders',
        'crates/ignore/src/walk.rs',
        'pub struct WalkBuilder',
        'It walks through your folders, and politely skips what .gitignore says to skip.',
        'WalkBuilder configures the directory walker, with ignore files, hidden files and threads.',
      ],
      [
        'One searcher',
        'crates/core/search.rs',
        'pub(crate) struct SearchWorker<',
        'One searcher. It opens a file, looks for your word and reports what it finds.',
        'SearchWorker joins a matcher, a searcher and a printer, and runs them on one file.',
      ],
      [
        'The careful reader',
        'crates/searcher/src/searcher/mod.rs',
        'pub struct Searcher {',
        'The careful reader: it reads a file in the quickest way and keeps count of the lines.',
        'Searcher reads by buffer or memory map, handles encodings, and reports matches with line numbers.',
      ],
    ],
    quiz: [
      'Your .gitignore lists node_modules. Does rg search in there?',
      ['Yes', 'Not unless you ask'],
      1,
      'It follows ignore files by default. That’s part of why it feels so quick.',
      2,
    ],
  },
  'junegunn/fzf': {
    is: 'cli',
    simple:
      'fzf is a search box for your terminal. Give it any long list, type a few letters, even with gaps, and the best match floats to the top.',
    icons: 'type people star page',
    cards: [
      'Reads your options and gets going.',
      'One reads, one matches, one draws, one keeps order.',
      'Better fits get more points.',
      'Listens to your keys and redraws as you type.',
    ],
    steps: [
      [
        'The command you type',
        'main.go',
        'func main() {',
        'You type fzf and it starts here, reading your options.',
        'main() parses the options, prints shell scripts if asked, and calls fzf.Run().',
      ],
      [
        'Sets four helpers going',
        'src/core.go',
        'func Run(',
        'One reads the list, one matches, one draws, one keeps order, all at once.',
        'Run() starts the reader, matcher and terminal as goroutines and coordinates them with an event box.',
      ],
      [
        'Scores each line',
        'src/algo/algo.go',
        'func FuzzyMatchV2(',
        'The clever bit: how well do your letters fit this line? Better fits get more points.',
        'FuzzyMatchV2() is a modified Smith-Waterman: it finds the best-scoring alignment, with bonuses for word starts.',
      ],
      [
        'The screen',
        'src/terminal.go',
        'func (t *Terminal) Loop(',
        'The screen: it listens to your keys and redraws the list as you type.',
        'Terminal.Loop() handles key events and actions, and renders the prompt, list and preview.',
      ],
    ],
    quiz: [
      'You type “mgo”. Can it match “main.go”?',
      ['No, the letters aren’t together', 'Yes'],
      1,
      'The letters only have to appear in order. Gaps are fine, though they score lower.',
      3,
    ],
  },
  'torvalds/linux': {
    is: 'os',
    simple:
      'Linux is the building manager of a computer. Programs are the tenants: they never touch the wiring themselves, they ask, and Linux decides who gets the processor, the memory and the disk.',
    icons: 'power clock chip doc',
    cards: [
      'Wakes every part, one after another.',
      'Picks which program gets the processor next.',
      'Finds a real piece just as a program needs it.',
      'Programs ask. Linux does the reading.',
    ],
    steps: [
      [
        'The computer wakes up',
        'init/main.c',
        'void start_kernel(void)',
        'The computer has just been switched on. This wakes every part of Linux, one after another, before any program can run.',
        'start_kernel() is the first architecture-independent C code: it sets up memory, the scheduler, interrupts and timers, then starts the first process.',
      ],
      [
        'Whose turn is it?',
        'kernel/sched/core.c',
        'notrace __schedule(int sched_mode)',
        'Hundreds of programs share a few processor cores. This picks who goes next, and swaps so fast that they all seem to run at once.',
        '__schedule() picks the next task from this CPU’s run queue and context-switches to it.',
      ],
      [
        'Hands out memory',
        'mm/memory.c',
        '^vm_fault_t handle_mm_fault(',
        'A program touched memory it was promised but hasn’t been given yet. This finds it a real piece, just in time.',
        'handle_mm_fault() resolves a page fault: it walks the page tables and fills in the missing page.',
      ],
      [
        'Reads a file',
        'fs/read_write.c',
        'SYSCALL_DEFINE3(read,',
        'A program asks and the request comes in here. Linux does the reading for it.',
        'The read() system call: it goes through ksys_read() and vfs_read() to whichever filesystem or driver owns the file.',
      ],
    ],
    quiz: [
      'A program wants to read a file from the disk. What does it do?',
      ['Reads the disk itself', 'Asks Linux to read it', 'Asks another program'],
      1,
      'Ordinary programs can’t touch the disk directly. They make a system call, such as read(), and Linux does the work.',
      4,
    ],
  },
};

// (a project that moved: its old name still finds its guide)
const MOVED = { 'react/react': 'facebook/react' };
const BY_NAME = new Map(Object.entries(GUIDES).map(([k, g]) => [k.toLowerCase(), g]));

/** @param {string} full @returns {Guide | null} */
export const guideOf = (full) => {
  const k = String(full).toLowerCase();
  return BY_NAME.get(MOVED[k] || k) || null;
};

/** the line a step opens at (1-based), or 0 when it isn't there any more @param {string} text @param {string} at */
export const lineAt = (text, at) => {
  const want = at.replace(/^\^/, '');
  return (
    String(text)
      .split('\n')
      .findIndex((l) => (at.startsWith('^') ? l.startsWith(want) : l.includes(want))) + 1
  );
};
