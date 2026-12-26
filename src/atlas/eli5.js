// ELI5: a project as a story you can play. You press something, follow it down through the project's layers and back
// up, then pull a layer out to see what stops working. ui/atlas/eli5/ draws it.
//
// The famous projects are written by hand, on top of their reading guides (guides.js: the layers, their names and
// their words). Any other project is told from what its code shows: its layers, or the walk through its files. Nothing
// here is made up about a project: where Bento only knows what kind of layer something is, it says only that.

/**
 * @typedef {{ name: string, say: string, off: string, icon: string, p?: string | null, line?: number | null,
 *   find?: string, real?: string | null,
 *   code?: { full: string, sha: string, path: string, from: number, to: number } }} Part
 *   off: what stops working without it; code: its lines in the project, at one commit (toyCode.js)
 * @typedef {{ press: string, end: string, parts: Part[], guess?: boolean, about?: string | null }} Story
 *   press: what you do, as words on a button; end: what you get back; guess: told from the code, not written by hand;
 *   about: what kind of thing it is, as a picture, when nobody has written that down
 */

/** What you press, what comes back, and what's lost without each step of the guide, in order.
 * @type {Record<string, [press: string, end: string, off: string[]]>} */
export const PLAYS = {
  'benfred/implicit': [
    'Finish a show',
    'Your next one, worked out from what everyone watched.',
    [
      'It knows every show there is, and nothing about who likes what.',
      'It can say what you watched last night, but not what you like.',
      'It knows your taste, and never holds a single show up to it.',
      'Here’s the show you finished last night, again.',
    ],
  ],
  'google/zopfli': [
    'Squeeze a file',
    'Much smaller, and every bit of it is still there.',
    [
      'It can’t tell if it has seen something before.',
      'The same words are written out in full, a thousand times.',
      'It spots every repeat, and has no short way to say so.',
      'The letter e takes up as much room as the letter z.',
    ],
  ],
  'rtklibexplorer/RTKLIB': [
    'Ask where you are',
    'One dot, somewhere on the whole Earth.',
    [
      'It hears them all, and has no idea where any of them are.',
      'It knows where they are, but not how far from you.',
      'The air adds a few meters, and you’re in the house next door.',
      'It has all the distances, and nobody to put them together.',
    ],
  ],
  'official-stockfish/Stockfish': [
    'Make your move',
    'Its answer, out of millions of boards it looked at.',
    [
      'It can’t think about a move it never wrote down.',
      'It grabs your pawn, and never sees the trap behind it.',
      'It sees a thousand futures, and can’t tell a good one from a bad one.',
      'It wastes its time on hopeless moves, and the clock runs out.',
    ],
  ],
  'apache/spamassassin': [
    'Open your inbox',
    'Marked as spam, before you ever saw it.',
    [
      'It sees one long blob, and no two emails are ever the same.',
      'It has all the words, and no idea which ones are bad news.',
      '“Winner” and “meeting” look just the same to it.',
      'Half the words say spam, half say fine, and nobody decides.',
    ],
  ],
  'Project-OSRM/osrm-backend': [
    'Ask for the way home',
    'The fastest way, out of millions of roads.',
    [
      'It knows every road there is, but not which one you’re on.',
      'It tries street after street after street, and you’re still waiting.',
      'One search has to spread out over the whole country on its own.',
      'It says “hop to the next city” and never tells you where to turn.',
    ],
  ],
  'ageitgey/face_recognition': [
    'Look at the camera',
    'It’s you, in a photo it has never seen before.',
    [
      'It can’t tell you from the wall behind you.',
      'Tilt your head, and you look like somebody else.',
      'It has two photos of you, and no two photos ever match.',
      'It has your numbers, and nobody to say whose they are.',
    ],
  ],
  'wolfgarbe/SymSpell': [
    'Type “speling”',
    '“Spelling.” Fixed before you noticed.',
    [
      '“Speling” looks fine to it. It has never seen a real word.',
      'It has to check your typo against every single word there is.',
      '“Speling” isn’t in the book, so it gives up.',
      'Spelling? Spewing? Spieling? It can’t make up its mind.',
    ],
  ],
  'nayuki/QR-Code-generator': [
    'Make one',
    'Spill a little coffee on it, and it still scans.',
    [
      'There’s nothing to draw. Your link is still just letters.',
      'One coffee stain, and the whole thing is useless.',
      'The camera can’t find it, or tell which way up it goes.',
      'Big blank patches, and the camera loses its place.',
    ],
  ],
  'worldveil/dejavu': [
    'Hold up your phone',
    'It knows the song, from a few noisy seconds.',
    [
      'It has a noisy recording and nothing to look at.',
      'Every cough and clinking glass counts too, so nothing ever matches.',
      'One note on its own is in thousands of songs.',
      'Fifty songs each get a lucky match, and nobody picks the winner.',
    ],
  ],
  'xai-org/x-algorithm': [
    'Open your feed',
    'The top posts that pass one last check land on your screen.',
    [
      'There’s nothing to choose from, so your feed is empty.',
      'Last week’s posts turn up again, and so do people you blocked.',
      'It can’t tell a post you’d love from one you’d report.',
      'It has a guess about every post and no way to pick a winner.',
    ],
  ],
  'CompVis/stable-diffusion': [
    'Ask for a cat in space',
    'A cat in space, out of nothing but static.',
    [
      'It can’t tell what you asked for, so it draws whatever it likes.',
      'There’s nothing to start from, so there’s nothing to clean up.',
      'You asked for a cat and got a screen full of static.',
      'Your cat is finished, but only as a tiny grid of numbers.',
    ],
  ],
  'signalapp/libsignal': [
    'Send “hi” to a friend',
    'Your friend reads “hi”. Nobody in between could.',
    [
      'One key opens everything, so one lucky thief reads it all.',
      'Anyone who carries your message can read it, like a postcard.',
      'The words are safe, but Signal can see who’s writing to who.',
      'It arrives safely and nobody can open it.',
    ],
  ],
  'chrislgarry/Apollo-11': [
    'Land on the Moon',
    'Touchdown. “The Eagle has landed.”',
    [
      'The astronauts have no way to tell it anything.',
      'Too many jobs arrive at once, and nobody decides what can wait.',
      'Everything is ready, and the engine never lights.',
      'You’re falling, and nobody works out how to slow down.',
    ],
  ],
  'id-Software/DOOM': [
    'Step forward',
    'You’re one step closer to the door. So are they.',
    [
      'You press and press. Nobody hears you.',
      'You walk straight through every wall.',
      'They stand there like statues and never notice you.',
      'It’s all still happening. You just can’t see any of it.',
    ],
  ],
  'gabrielecirulli/2048': [
    'Press an arrow key',
    'The tiles slide, and you see your new score.',
    [
      'You press and press. Nobody hears you.',
      'It hears your key and has no idea what a move is.',
      'You can still play. Close the page and your best score is gone.',
      'The game goes on in the dark. Nothing on the screen moves.',
    ],
  ],
  'expressjs/express': [
    'Visit a page',
    'The page appears in your browser.',
    [
      'There’s no app, so nobody is there when a visitor arrives.',
      'No helpers join the line, so nobody checks a visit on its way.',
      'Visits still arrive, but your code has to dig through them by hand.',
      'Your code knows the answer and has no easy way to send it.',
    ],
  ],
  'pallets/flask': [
    'Visit a page',
    'The visitor sees the page your function made.',
    [
      'There’s nowhere to keep your pages, so there are none.',
      'Your functions are there, but no address leads to them.',
      'A visitor knocks and nobody finds the right function.',
      'Your code can’t tell what the visitor asked for.',
    ],
  ],
  'fastapi/fastapi': [
    'Send in an order',
    'The answer comes back, neat and correct.',
    [
      'There’s nowhere to hang your addresses, so there are none.',
      'Orders arrive and nobody carries them to your code.',
      'Half-empty orders reach your code, and it trips over them.',
      'It still works, but nobody can see what they’re able to ask for.',
    ],
  ],
  'django/django': [
    'Visit a page',
    'The finished page appears.',
    [
      'A visit arrives and nobody walks it through.',
      'It can’t tell which of your functions should answer.',
      'The page can’t ask for your data, so it has nothing to show.',
      'You get the facts, with no page to put them on.',
    ],
  ],
  'facebook/react': [
    'Tap a button',
    'Only the bit that changed gets repainted.',
    [
      'Your code has no way to say “something changed”.',
      'React has no box to draw in, so the page stays empty.',
      'Your pieces never run, so there’s nothing to draw.',
      'Nobody works out what changed, so the screen stays as it was.',
    ],
  ],
  'vercel/next.js': [
    'Start the site',
    'The page arrives ready to read.',
    [
      'You type the command and nothing starts.',
      'The site has no way in, so every visit stops outside.',
      'A visit comes in and nobody knows which page it wants.',
      'It finds the right page and can’t cook it.',
    ],
  ],
  'vuejs/core': [
    'Change a number',
    'Every place that shows it is up to date.',
    [
      'Vue has no box on the page to look after.',
      'You change a number and no bell rings.',
      'The bell rings and nobody is listening.',
      'Everyone knows what changed, and the page still shows the old picture.',
    ],
  ],
  'vitejs/vite': [
    'Open the workshop',
    'You save a file, and the open page changes by itself.',
    [
      'You type vite and nothing opens.',
      'There’s no server, so your browser has nothing to show.',
      'Your browser gets files it may not understand.',
      'It still works, but you have to reload the page yourself.',
    ],
  ],
  'sveltejs/svelte': [
    'Hand in your page',
    'A value changes, and only its spot on the page moves.',
    [
      'Your component never gets in.',
      'It’s a pile of letters. Nobody knows what’s a tag and what’s code.',
      'It can’t tell which values change, so it can’t write good instructions.',
      'The page opens, then never updates.',
    ],
  ],
  'preactjs/preact': [
    'Draw something',
    'The page matches your data again.',
    [
      'Nobody tells it where to draw.',
      'Your tags mean nothing to it.',
      'It can’t tell old from new, so nothing on the page changes.',
      'Pieces that need redrawing never get their turn.',
    ],
  ],
  'reduxjs/redux': [
    'Hand in a note',
    'The next page is written, and everyone watching knows.',
    [
      'Nobody can say what happened, so nothing ever changes.',
      'One giant rule has to look after the whole notebook.',
      'Notes still get filed, but nobody can check them first.',
      'The helpers can’t pass a note down the line.',
    ],
  ],
  'pmndrs/zustand': [
    'Change a line',
    'Only the parts watching that line redraw.',
    [
      'There’s no whiteboard. Every part of the screen keeps its own notes.',
      'The board changes and the screen never finds out.',
      'It works until you close the tab. Then the board is blank.',
    ],
  ],
  'axios/axios': [
    'Ask for something',
    'The answer is in your app’s hands.',
    [
      'There’s no messenger to send.',
      'Your instructions never get put together, so nothing leaves.',
      'Replies arrive still wrapped, and your app has to open them.',
      'The message is packed and never leaves the building.',
    ],
  ],
  'psf/requests': [
    'Visit an address',
    'The page is inside your program.',
    [
      'The one-line way in is gone. You set up every visit yourself.',
      'Nobody makes the visit, and nobody remembers your cookies.',
      'The letter has no proper address, so it can’t go.',
      'There’s a finished letter and nobody to carry it.',
    ],
  ],
  'webpack/webpack': [
    'Start packing',
    'A few neat suitcases, ready to travel.',
    [
      'There’s no packing list, so it can’t tell what you want.',
      'The list is ready and nobody starts the job.',
      'The boss is ready and nothing gets packed.',
    ],
  ],
  'babel/babel': [
    'Hand in new code',
    'Older browsers understand it too.',
    [
      'Three good workers, and nobody to put them in order.',
      'It can’t read what you wrote, so it can’t translate it.',
      'Your code comes out exactly as new as it went in.',
      'It’s translated and never written down.',
    ],
  ],
  'evanw/esbuild': [
    'Ask for a parcel',
    'One small parcel, done in a blink.',
    [
      'You type esbuild and nobody hears you.',
      'It packs nothing, because it can’t find anything.',
      'It has your files and can’t make sense of them.',
      'Lots of pieces, never joined together.',
    ],
  ],
  'prettier/prettier': [
    'Hand in messy code',
    'The same code, laid out neatly.',
    [
      'Your messy code has no way in.',
      'It’s inside, and nobody knows what to do first.',
      'It understands your code and has no idea how to lay it out.',
      'It can’t tell what fits, so it can’t tell where to break a line.',
    ],
  ],
  'microsoft/typescript': [
    'Check some code',
    'Mistakes are underlined before anyone runs it.',
    [
      'You type tsc and nothing starts.',
      'Your code is only letters, so there’s nothing to check.',
      'It sees a name and can’t tell what it stands for.',
      'It reads everything and never spots a mistake.',
    ],
  ],
  'tailwindlabs/tailwindcss': [
    'Put on a sticker',
    'Your page has its colors, and nothing extra.',
    [
      'Your stylesheet never gets in.',
      'It sees your sticker and can’t tell what you mean.',
      'It knows what you asked for and has no such sticker.',
      'It finds the sticker and never makes its style.',
    ],
  ],
  'bigskysoftware/htmx': [
    'Tap the button',
    'A new piece appears, right where you asked.',
    [
      'Your labels are only text, so the button does nothing special.',
      'It hears your tap and never asks the server.',
      'The answer comes back and nobody reads it.',
      'It has the new piece and never puts it on the page.',
    ],
  ],
  'nodejs/node': [
    'Run a file',
    'Your program is running, with no browser in sight.',
    [
      'You type node and nothing wakes up.',
      'Node is awake and never opens your file.',
      'Your file can’t borrow anything from other files.',
      'Your program runs, but it can’t read a file this way.',
    ],
  ],
  'redis/redis': [
    'Ask it to remember',
    'It’s remembered, almost instantly.',
    [
      'It never wakes up.',
      'It’s awake, but it never looks to see who’s asking.',
      'It hears an order and nobody carries it out.',
      'It hears you, and never writes anything down.',
    ],
  ],
  'sqlite/sqlite': [
    'Ask a question',
    'The right cards, in a moment.',
    [
      'The simplest way in is gone.',
      'It can’t turn your question into steps.',
      'The to-do list is ready and nobody follows it.',
      'It knows exactly what to do, and there are no cards to look at.',
    ],
  ],
  'postgres/postgres': [
    'Ask a question',
    'The rows you asked for.',
    [
      'It never wakes up.',
      'You arrive and nobody opens the door.',
      'You get a helper who never takes your question.',
      'There’s a good plan and nobody fetches the rows.',
    ],
  ],
  'git/git': [
    'Save your work',
    'A snapshot you can always go back to.',
    [
      'You type git and it can’t tell what you want.',
      'You can’t choose what goes in the photo.',
      'Everything is ready and nobody takes the photo.',
      'The photo is taken and there’s nowhere to keep it.',
    ],
  ],
  'curl/curl': [
    'Fetch an address',
    'The page lands on your computer.',
    [
      'You type curl and nobody’s listening.',
      'It hears you and never makes a job of it.',
      'The job is ready and there’s no button to press.',
      'You press the button and there’s nothing behind it.',
    ],
  ],
  'bitcoin/bitcoin': [
    'Start it up',
    'Your copy of the book matches everyone else’s.',
    [
      'It never wakes up.',
      'It’s awake, with no book and no friends.',
      'News arrives and nobody opens the post.',
      'It would believe anyone, even about a payment that’s fake.',
    ],
  ],
  'moby/moby': [
    'Run a program',
    'It runs, sealed off from everything else.',
    [
      'There’s nobody in the background to ask.',
      'The engine is running, and the docker command can’t reach it.',
      'There’s no lunchbox to put the program in.',
      'The lunchbox is packed and never opened.',
    ],
  ],
  'ollama/ollama': [
    'Ask for a model',
    'It answers you, from your own computer.',
    [
      'You type ollama run and nothing answers.',
      'The helper is there and can’t be asked for anything.',
      'Nobody makes room, so the model never gets loaded.',
      'The model is ready and never hears your message.',
    ],
  ],
  'ggml-org/llama.cpp': [
    'Say hello',
    'It says hello back, one word at a time.',
    [
      'Your message goes in whole, and it can’t read any of it.',
      'The pieces are ready and nobody presses go.',
      'It hears your words and can’t think about them.',
      'It has a score for every word and never picks one.',
    ],
  ],
  'karpathy/nanogpt': [
    'Send it to school',
    'It writes something new.',
    [
      'There’s no brain, so there’s nothing to teach.',
      'Each word stands alone. It can’t see what came before.',
      'It never goes to school, so it only writes nonsense.',
      'It’s trained, and you never see it write.',
    ],
  ],
  'karpathy/micrograd': [
    'Do a sum',
    'Every number knows which way to move.',
    [
      'Numbers are only numbers, with no memory.',
      'Two numbers can’t be multiplied, and nearly every sum needs that.',
      'It gets an answer and never learns from it.',
      'The numbers work, but you build each brain cell by hand.',
    ],
  ],
  'google/leveldb': [
    'Put something in',
    'Safe, and quick to find again.',
    [
      'There’s no way to open the cabinet.',
      'You can look things up and never add any.',
      'New things have nowhere quick to land.',
      'It keeps working while old notes pile up.',
    ],
  ],
  'etcd-io/raft': [
    'Suggest something',
    'The whole group agrees.',
    [
      'Your program can’t talk to the group.',
      'Messages arrive and nobody acts on them.',
      'The leader falls over and nobody takes charge.',
      'Everyone writes it down and nobody says it’s final.',
    ],
  ],
  'burntsushi/ripgrep': [
    'Search for a word',
    'Every match, in a blink.',
    [
      'You type a word and nobody decides how to start.',
      'It can’t walk into your folders.',
      'It finds your files and never looks inside.',
      'It opens a file and can’t read it.',
    ],
  ],
  'junegunn/fzf': [
    'Type a few letters',
    'The best match is at the top.',
    [
      'You type fzf and nothing starts.',
      'Nobody reads the list, so there’s nothing to search.',
      'Every line looks equally good.',
      'It finds the best match and can’t show you.',
    ],
  ],
  'torvalds/linux': [
    'Switch it on',
    'Your programs run, and never notice the work.',
    [
      'The computer gets power and nothing wakes up.',
      'One program keeps the processor while the rest wait.',
      'Programs ask for memory and get none.',
      'Your files are on the disk and no program can read them.',
    ],
  ],
};

/** Where a guide's own words are for someone who codes a little: the step, and what it's called and does here.
 * @type {Record<string, Record<number, [name: string | null, say: string | null]>>} */
export const PLAINER = {
  'expressjs/express': {
    0: [null, 'It makes your app, ready for visitors.'],
    1: ['The line of helpers', 'Helpers stand in a line, and every visit walks past them.'],
  },
  'pallets/flask': {
    1: ['The name tags', 'It writes down which function answers which address.'],
  },
  'facebook/react': {
    0: ['The note you leave', 'You leave a note that says “this changed”.'],
    1: ['The empty box', 'You give React one empty box on the page. It looks after the rest.'],
    2: ['Your building pieces', 'It asks each piece: how should you look now?'],
    3: [null, 'It works in small steps, so your typing never has to wait.'],
  },
  'vercel/next.js': {
    0: [null, 'It hears what you asked for and sends the job on.'],
    3: [null, 'It puts the page together before sending it to you.'],
  },
  'vitejs/vite': { 0: [null, 'You ask for the workshop, and it opens the door.'] },
  'reduxjs/redux': { 3: ['The passing line', 'Each helper hands the note to the next one.'] },
  'pmndrs/zustand': { 1: [null, 'A part of the screen wakes only when its line changes.'] },
  'moby/moby': { 2: [null, 'What goes in, which settings, what name. Not running yet.'] },
  'vuejs/core': { 0: [null, 'It takes over one box on the page.'] },
  'sveltejs/svelte': { 0: [null, 'Your component goes in, and plain code comes out.'] },
  'axios/axios': { 0: [null, 'It gets a messenger ready, for whenever you call.'] },
  'psf/requests': {
    0: [null, 'It opens a visit, makes the call and closes up after.'],
    2: [null, 'The address is checked, and it’s ready to post.'],
  },
  'webpack/webpack': {
    2: [null, 'It finds everything that’s needed, then decides what goes where.'],
  },
  'evanw/esbuild': { 1: [null, 'It follows the trail from file to file, many at once.'] },
  'microsoft/typescript': {
    0: [null, 'You ask for a check, and it starts here.'],
    2: ['Works out who’s who', null],
  },
  'tailwindlabs/tailwindcss': {
    0: [null, 'Your page’s style goes in here.'],
    1: [null, 'It works out when, what and which color.'],
  },
  'nodejs/node': {
    0: [null, 'You type its name, and it wakes up.'],
    2: ['The lending desk', 'Your file asks for another one. It finds it and hands it over.'],
    3: [null, 'Your program carries on while the disk is read.'],
  },
  'redis/redis': { 3: ['Writes it down', null] },
  'sqlite/sqlite': {
    0: [null, 'Hand over a question, and it calls back with each answer.'],
    1: [null, 'Your question becomes a list of small steps.'],
  },
  'git/git': {
    0: [null, 'It reads what you asked for and finds who does that job.'],
    1: [null, 'You pick what goes in the next photo.'],
    2: [null, 'Click. With a note about why.'],
  },
  'ggml-org/llama.cpp': {
    0: ['The word chopper', 'It chops your message into small pieces it can read.'],
    1: ['The big button', 'Press it, and the pieces go in.'],
    2: [null, 'It gives every possible next word a score.'],
    3: ['The picker', 'It picks one word, adds it on, and goes round again.'],
  },
  'curl/curl': { 0: [null, 'You type an address, and it starts here.'] },
  'ollama/ollama': { 0: [null, 'It gets the model and starts the chat.'] },
  'burntsushi/ripgrep': { 1: [null, 'And skips the ones you’d never care about.'] },
};

/** The ready-made projects (atlas-featured.json), whole: they have no guide.
 * @type {Record<string, Story>} */
export const STORIES = {
  'shadcn-ui/taxonomy': {
    press: 'Save a post',
    end: 'Your page says it’s saved.',
    parts: [
      {
        name: 'The page you see',
        icon: 'page',
        say: 'It shows your post, with room to write.',
        off: 'There’s nothing on the screen to write in.',
        p: 'app/(editor)/editor/[postId]/page.tsx',
        real: 'A page built on the server that loads one post and hands it to the editor.',
      },
      {
        name: 'The writing desk',
        icon: 'pencil',
        say: 'You press Save. It gathers your words and sends them off.',
        off: 'You can see your post and can’t change a word.',
        p: 'components/editor.tsx',
        real: 'A React component that sends the title and content to the API.',
      },
      {
        name: 'The front desk',
        icon: 'bell',
        say: 'It takes what you sent and checks nothing is wrong with it.',
        off: 'You press Save and nobody answers.',
        p: 'app/api/posts/[postId]/route.ts',
        real: 'An API route handler that checks the data’s shape with Zod.',
      },
      {
        name: 'The guard',
        icon: 'shield',
        say: 'Is this really your post? Only its owner gets past.',
        off: 'Nobody checks who you are, so anyone could change your post.',
        p: 'lib/auth.ts',
        real: 'NextAuth: it knows who is signed in.',
      },
      {
        name: 'The filing cabinet',
        icon: 'data',
        say: 'It keeps your post, so it’s still there tomorrow.',
        off: 'Nothing is kept. Come back tomorrow and your post is gone.',
        p: 'lib/db.ts',
        real: 'The database, reached through Prisma.',
      },
    ],
  },
  'HungryTurtleCode/multiplayerSnake': {
    press: 'Press an arrow key',
    end: 'Both screens redraw, so you both see your snake turn.',
    parts: [
      {
        name: 'The game on your screen',
        icon: 'page',
        say: 'It hears your key and passes it on. It doesn’t decide anything.',
        off: 'You press and press. Nobody hears you.',
        p: 'frontend/index.js',
        real: 'The browser page: it draws the board and sends key presses.',
      },
      {
        name: 'The open phone line',
        icon: 'link',
        say: 'It stays connected, so messages go both ways at once.',
        off: 'Your key never leaves your computer.',
        p: 'server/server.js',
        real: 'Socket.IO: a connection that stays open between the browser and the server.',
      },
      {
        name: 'The referee',
        icon: 'people',
        say: 'It knows which game you’re in, and who you’re playing.',
        off: 'Keys arrive and nobody knows whose game they’re for.',
        p: 'server/server.js',
        real: 'The game server: it keeps the rooms and runs the clock.',
      },
      {
        name: 'The rules',
        icon: 'scale',
        say: 'Over and over, it moves both snakes and looks for a crash.',
        off: 'The snakes never move, and nobody ever wins.',
        p: 'server/game.js',
        real: 'The game loop: it moves both players, spots crashes and places food.',
      },
    ],
  },
  'fabston/TradingView-Webhook-Bot': {
    press: 'A price jumps',
    end: 'Your phone pings with the news.',
    parts: [
      {
        name: 'The front door',
        icon: 'door',
        say: 'It waits all day for somebody to bring an alert.',
        off: 'The alert knocks and nobody’s home.',
        p: 'main.py',
        real: 'A small web server with one address, /webhook.',
      },
      {
        name: 'The secret word',
        icon: 'shield',
        say: 'No secret word, no way in.',
        off: 'Strangers could send you fake alerts.',
        p: 'config.py',
        real: 'The key in the message is compared with the one in the settings.',
      },
      {
        name: 'The sender',
        icon: 'out',
        say: 'It copies the message to every app you switched on.',
        off: 'The alert gets in and goes nowhere.',
        p: 'handler.py',
        real: 'send_alert posts to Telegram, Discord, Slack, X and email.',
      },
    ],
  },
};

const same = (table, full) => {
  const want = String(full || '').toLowerCase();
  const key = want && Object.keys(table).find((k) => k.toLowerCase() === want);
  return key ? table[key] : null;
};

/** Whether its story was written by hand @param {string | null} full @returns {boolean} */
export const written = (full) => !!(same(STORIES, full) || same(PLAYS, full));

/** the layers of an app, as a shop: what you see, the counter, the kitchen and the storeroom */
const SHOP = {
  ui: {
    name: 'The shop window',
    icon: 'page',
    say: 'What you see and touch.',
    off: 'It’s all still working back there, but you have nothing to look at and nothing to press.',
    real: 'The front end: screens and buttons.',
  },
  server: {
    name: 'The front desk',
    icon: 'bell',
    say: 'It takes what you asked for and passes it to the right place.',
    off: 'You press, and nobody answers.',
    real: 'The server and its routes: where requests come in.',
  },
  logic: {
    name: 'The kitchen',
    icon: 'pot',
    say: 'Where the real work gets done.',
    off: 'It hears what you want and has no idea how to do it.',
    real: 'The core logic.',
  },
  data: {
    name: 'The storeroom',
    icon: 'data',
    say: 'It keeps things, so they’re still there next time.',
    off: 'It works, then forgets everything.',
    real: 'Data and storage.',
  },
};

/** a step of Bento's own walk (structure.js guidedTour), as a layer @type {Record<string, any>} */
const STEP = {
  door: {
    name: 'The front door',
    icon: 'door',
    say: 'Everything starts here.',
    off: 'There’s no way in, so nothing starts.',
  },
  work: {
    name: 'The hallway',
    icon: 'route',
    say: 'The front door sends you straight here, where the work begins.',
    off: 'You get through the door and there’s nowhere to go.',
  },
  hub: {
    name: 'The meeting point',
    icon: 'people',
    say: 'Lots of other files come here for help.',
    off: 'Everyone who counted on it is stuck.',
  },
  core: {
    name: 'The engine room',
    icon: 'gear',
    say: 'The biggest piece of the work happens here.',
    off: 'It looks ready, and the big job never gets done.',
  },
  end: {
    name: 'The storeroom',
    icon: 'data',
    say: 'Where it keeps things and fetches them back.',
    off: 'It works, then forgets everything.',
  },
  caller: {
    name: 'A real customer',
    icon: 'person',
    say: 'Somebody’s code using it, so you can see what it’s for.',
    off: 'It still works. You lose the example that shows how to use it.',
  },
};

const code = (f) =>
  !!f.lang && f.sub !== 'docs' && f.sub !== 'tests' && f.layer !== 'support' && !f.vendored;
/** what kind of thing it is, when all there is to go on is what kind of thing it is */
const PICTURE = {
  lib: (who) =>
    `${who} is a toolbox. Other programs borrow its tools instead of building their own.`,
  cli: (who) =>
    `${who} is a helper you talk to by typing. You give it a job and it tells you how it went.`,
};
const base = (p) => String(p).split('/').pop();
const titled = (full) =>
  String(full || 'This project')
    .split('/')
    .pop()
    .replace(/^./, (c) => c.toUpperCase());
const count = (n, one) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;

/**
 * The project's story, or null when there's too little to tell (the page then shows everything, as before).
 * @param {{ full?: string | null, facts: any, guide?: any[] | null, five?: any[], button?: string | null }} from
 *   guide: its reading guide's steps, found in the code (useGuide.js); five: Bento's own walk;
 *   button: the words on a real button of its screens
 * @returns {Story | null}
 */
export function storyOf({ full, facts, guide, five = [], button }) {
  const written = same(STORIES, full);
  const has = new Set((facts?.files || []).map((f) => f.p));
  if (written)
    return { ...written, parts: written.parts.map((x) => (has.has(x.p) ? x : { ...x, p: null })) };
  const play = same(PLAYS, full);
  const plainer = same(PLAINER, full);
  if (guide?.length >= 3)
    return {
      press: play?.[0] || 'See it work',
      end: play?.[1] || 'And that’s the whole trip.',
      parts: guide.map((s) => ({
        name: plainer?.[s.at]?.[0] || s.name,
        say: plainer?.[s.at]?.[1] || s.card,
        off: play?.[2][s.at] || 'This step never happens, and the trip stops here.',
        icon: s.icon,
        p: s.p,
        line: s.line,
        real: s.real,
      })),
    };
  const files = (facts?.files || []).filter(code);
  const layers = Object.keys(SHOP).filter((id) => files.some((f) => f.layer === id));
  const steps = five.filter((s) => STEP[s.kind]);
  const about = PICTURE[facts?.kind]?.(titled(full)) || null;
  // (a toolbox or a typed helper has no shop window: it's told as the walk through it, when there is one)
  const app =
    (layers.includes('ui') || layers.includes('server')) &&
    (!['lib', 'cli'].includes(facts?.kind) || steps.length < 2);
  if (app && layers.length >= 2) {
    const press = button ? `Press “${button}”` : 'Press a button';
    const screen = layers.includes('ui');
    return {
      press: screen ? press : 'Ask it something',
      end: screen ? 'The answer shows up on your screen.' : 'The answer comes back to you.',
      guess: true,
      parts: layers.map((id) => {
        const mine = files.filter((f) => f.layer === id);
        const top = [...mine].sort(
          (a, b) =>
            Number(!!b.entry) - Number(!!a.entry) ||
            (b.used || 0) - (a.used || 0) ||
            (b.lines || 0) - (a.lines || 0),
        )[0];
        const L = SHOP[id];
        return {
          ...L,
          p: top.p,
          find: 'main',
          real: `${L.real} ${count(mine.length, 'file')} here, such as ${base(top.p)}.`,
        };
      }),
    };
  }
  if (steps.length < 2) return null;
  // (two steps of one kind: the second says which file it is)
  const seen = new Set();
  return {
    press: { lib: 'Borrow a tool', cli: 'Type its name' }[facts?.kind] || 'Start it',
    end: 'And that’s the way through it.',
    guess: true,
    about,
    parts: steps.map((s) => {
      const x = STEP[s.kind];
      const twin = seen.has(s.kind);
      seen.add(s.kind);
      return {
        ...x,
        name: twin ? `${x.name}: ${base(s.p)}` : x.name,
        p: s.p,
        line: s.line || null,
        find: s.find || 'main',
        real: `${base(s.p)}. ${s.why}`,
      };
    }),
  };
}

/** the layer to find in "something's missing": one that wasn't pulled out yet, and never one that breaks nothing.
 * Which one is different from story to story, and from one go to the next. @param {Story} story
 * @param {number[]} pulled @param {number} [turn] how many times it's been fixed before */
export function missing(story, pulled, turn = 0) {
  const fits = story.parts
    .map((x, i) => i)
    .filter((i) => !/^It (all )?still works/.test(story.parts[i].off));
  const left = fits.filter((i) => !pulled.includes(i));
  const from = left.length ? left : fits;
  const seed = [...story.parts.map((x) => x.off).join('')].reduce(
    (h, c) => (h * 31 + c.charCodeAt(0)) >>> 0,
    7,
  );
  return from[(seed + turn) % from.length] ?? 0;
}
