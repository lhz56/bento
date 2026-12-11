// Atlas's reading of a project, with nothing in it that needs a computer's file system: every file's language, layer
// and imports (resolved to files), the outside packages, the manifests, entry points and what a question's words hit.
// Pure text in, facts out, no model. The Mac app hands it files from disk (atlas.cjs); the web version hands it files
// it fetched from GitHub (src/web/repo.js), so both see a project the same way.

// the version of what analyze() finds; saved projects from an older one are read again (keep it equal to
// ANALYSIS_VERSION in src/atlas/analyze.js)
const ANALYSIS_VERSION = 10;

const SKIP = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'out',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.venv',
  'venv',
  'env',
  '__pycache__',
  '.DS_Store',
  'Pods',
  '.turbo',
  'coverage',
  'target',
  'vendor',
  '.cache',
  '.idea',
  '.vscode',
  'bower_components',
  '.expo',
  '.parcel-cache',
  'release',
  'site-packages',
  '.mypy_cache',
  '.pytest_cache',
  '.gradle',
]);
const LANG = {
  ts: 'TypeScript',
  tsx: 'TypeScript',
  mts: 'TypeScript',
  cts: 'TypeScript',
  js: 'JavaScript',
  jsx: 'JavaScript',
  mjs: 'JavaScript',
  cjs: 'JavaScript',
  py: 'Python',
  go: 'Go',
  rs: 'Rust',
  rb: 'Ruby',
  php: 'PHP',
  java: 'Java',
  kt: 'Kotlin',
  swift: 'Swift',
  dart: 'Dart',
  c: 'C',
  h: 'C',
  cc: 'C++',
  cpp: 'C++',
  cxx: 'C++',
  hpp: 'C++',
  cs: 'C#',
  html: 'HTML',
  htm: 'HTML',
  css: 'CSS',
  scss: 'CSS',
  sass: 'CSS',
  less: 'CSS',
  vue: 'Vue',
  svelte: 'Svelte',
  astro: 'Astro',
  sh: 'Shell',
  bash: 'Shell',
  zsh: 'Shell',
  sql: 'SQL',
  lua: 'Lua',
  ex: 'Elixir',
  exs: 'Elixir',
  scala: 'Scala',
  r: 'R',
  jl: 'Julia',
  zig: 'Zig',
  nim: 'Nim',
  nims: 'Nim',
  hs: 'Haskell',
  lhs: 'Haskell',
  ml: 'OCaml',
  mli: 'OCaml',
  erl: 'Erlang',
  hrl: 'Erlang',
  clj: 'Clojure',
  cljs: 'Clojure',
  cljc: 'Clojure',
  m: 'Objective-C',
  mm: 'Objective-C',
  fs: 'F#',
  fsi: 'F#',
  fsx: 'F#',
  cr: 'Crystal',
  odin: 'Odin',
  gleam: 'Gleam',
  nix: 'Nix',
  pl: 'Perl',
  pm: 'Perl',
  f90: 'Fortran',
  f95: 'Fortran',
  f03: 'Fortran',
  sol: 'Solidity',
  sc: 'Scala',
  kts: 'Kotlin',
  groovy: 'Groovy',
  elm: 'Elm',
  purs: 'PureScript',
  rkt: 'Racket',
  scm: 'Scheme',
  lisp: 'Lisp',
  el: 'Emacs Lisp',
  hx: 'Haxe',
  ps1: 'PowerShell',
  vb: 'Visual Basic',
  pas: 'Pascal',
  adb: 'Ada',
  ads: 'Ada',
  asm: 'Assembly',
  cu: 'CUDA',
  mojo: 'Mojo',
  coffee: 'CoffeeScript',
};
// the languages whose imports Bento follows (file to file); in the others it sees files and folders, not links
const READS_IMPORTS = new Set([
  'TypeScript',
  'JavaScript',
  'Vue',
  'Svelte',
  'Astro',
  'Python',
  'Go',
]);
const DOC = /\.(md|mdx|markdown|txt|rst)$/i;
const DATA =
  /\.(json|jsonc|ya?ml|toml|ini|cfg|csv|xml|env|example|lock|prisma|graphql|gql|proto)$/i;
const ASSET =
  /\.(png|jpe?g|gif|svg|webp|avif|ico|icns|bmp|tiff?|mp4|webm|mov|mp3|wav|ogg|m4a|woff2?|ttf|otf|eot|pdf|zip|gz|wasm|glb|gltf|obj|psd|sketch|fig)$/i;
const LOCK =
  /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|poetry\.lock|Cargo\.lock|Gemfile\.lock|composer\.lock|go\.sum|uv\.lock)$/;

// Code a project carries but didn't write: copied in from another project (vendor/, third_party/, deps/…) or made by
// a tool (minified, bundled, generated from a schema). Still listed and openable, but not counted as the project's own
// when Bento says what it's built with, which languages it uses, or where it could hurt.
const VENDOR_D = new Set([
  'vendor',
  'vendored',
  'third_party',
  'third-party',
  'thirdparty',
  '3rdparty',
  '3rd_party',
  'extern',
  'external',
  'externals',
  'deps',
  'submodules',
  'bundled',
  'generated',
  '__generated__',
]);
const MADE_BY_TOOL =
  /\.(min|bundle|generated|pb)\.[a-z]+$|_pb2(_grpc)?\.py$|\.g\.dart$|\.freezed\.dart$|_generated\.[a-z]+$/i;
// wrappers/ and contrib/ hold a project's own code (bindings, extensions) as often as a copied-in library: only a
// library's own folder inside one (wrappers/linenoise/), in a language other than the project's, counts as copied in
const SOFT_VENDOR_D = new Set(['wrappers', 'contrib']);
/**
 * Whether a file looks copied in or made by a tool, by its name and folders alone.
 * @param {string} filePath @param {string} [main] the project's main language, when known
 */
const isVendored = (filePath, main) => {
  if (MADE_BY_TOOL.test(filePath)) return true;
  const dirs = filePath.toLowerCase().split('/').slice(0, -1);
  if (dirs.some((d) => VENDOR_D.has(d))) return true;
  const soft = dirs.findIndex((d) => SOFT_VENDOR_D.has(d));
  const lang = LANG[extOf(filePath)];
  return soft >= 0 && soft < dirs.length - 1 && !!lang && lang !== main;
};

// paths here always use "/", on every system (the two pieces of node:path this needs, so it also runs in a browser)
const posix = {
  join(...parts) {
    const out = [];
    for (const part of parts.join('/').split('/')) {
      if (!part || part === '.') continue;
      if (part === '..' && out.length && out[out.length - 1] !== '..') out.pop();
      else out.push(part);
    }
    return out.join('/') || '.';
  },
  dirname(p) {
    const i = p.lastIndexOf('/');
    return i < 0 ? '.' : p.slice(0, i);
  },
};

// the files worth looking at: no dependencies, no build output, no hidden files but the few that say something
const SHOWN_DOTFILES = new Set([
  '.github',
  '.env.example',
  '.env.sample',
  '.env.local.example',
  '.eslintrc',
  '.eslintrc.json',
  '.eslintrc.js',
  '.eslintrc.cjs',
  '.prettierrc',
  '.babelrc',
  '.prettierrc.json',
]);
const skipName = (name) => SKIP.has(name) || (name.startsWith('.') && !SHOWN_DOTFILES.has(name));

const segs = (p) => p.toLowerCase().split('/');
const has = (dirs, list) => dirs.some((d) => list.includes(d));
const TEST_D = [
  '__tests__',
  'test',
  'tests',
  'spec',
  'specs',
  'e2e',
  'cypress',
  'playwright',
  '__mocks__',
  'fixtures',
  'testing',
  'testdata',
  'expected',
  '__snapshots__',
];
const DOC_D = ['docs', 'doc', 'documentation', 'examples', 'example', 'demo', 'demos', 'samples'];
const SCRIPT_D = [
  'scripts',
  'script',
  'tools',
  'bin',
  '.github',
  'deploy',
  'infra',
  'terraform',
  'ci',
  'config',
  'configs',
  'k8s',
  'helm',
];
const DATA_D = [
  'models',
  'model',
  'schema',
  'schemas',
  'db',
  'database',
  'databases',
  'migrations',
  'migration',
  'prisma',
  'entities',
  'entity',
  'repositories',
  'repository',
  'seeds',
  'seed',
  'supabase',
  'drizzle',
  'sql',
  'dal',
  'orm',
  'convex',
  'store',
  'stores',
  'redux',
  'state',
];
const SERVER_D = [
  'api',
  'apis',
  'server',
  'servers',
  'backend',
  'routes',
  'route',
  'routers',
  'router',
  'controllers',
  'controller',
  'handlers',
  'handler',
  'endpoints',
  'middleware',
  'middlewares',
  'functions',
  'lambda',
  'lambdas',
  'webhooks',
  'resolvers',
  'graphql',
  'trpc',
  'actions',
  'cli',
  'commands',
  'command',
  'cmd',
  'cogs',
  'electron',
  'workers',
  'jobs',
  'tasks',
  'services',
  'service',
  'socket',
  'sockets',
  'bot',
  'netlify',
  'edge',
];
const UI_D = [
  'components',
  'component',
  'pages',
  'page',
  'app',
  'views',
  'view',
  'screens',
  'screen',
  'layouts',
  'layout',
  'ui',
  'templates',
  'template',
  'styles',
  'style',
  'css',
  'widgets',
  'public',
  'static',
  'assets',
  'theme',
  'themes',
  'frontend',
  'client',
  'web',
  'www',
  'renderer',
  'icons',
  'partials',
  'sections',
  'blocks',
  'features',
];
const UI_GENERIC = [
  'app',
  'client',
  'web',
  'www',
  'frontend',
  'renderer',
  'features',
  'public',
  'static',
];
const CONFIG_NAME =
  /^(package\.json|tsconfig.*\.json|jsconfig\.json|.*\.config\.[cm]?[jt]s|.*rc(\.json|\.js|\.cjs)?|dockerfile|docker-compose.*|compose\.ya?ml|makefile|procfile|requirements.*\.txt|setup\.py|setup\.cfg|pyproject\.toml|go\.mod|cargo\.toml|gemfile|composer\.json|.*\.toml|.*\.ya?ml|\.env\..*|manage\.py|vercel\.json|netlify\.toml|components\.json|turbo\.json|nx\.json|pubspec\.yaml|deno\.jsonc?|biome\.jsonc?|index\.d\.ts|.*\.d\.ts|next-env\.d\.ts)$/i;
const SERVER_NAME =
  /^(route|server|api|app|main|wsgi|asgi|views|urls|routes|bot|handler|handlers|worker|cli|index)\.(py|go|rb|php)$|^(route|server|api|middleware|worker|handler|main|preload)\.[cm]?[jt]s$/i;
const DATA_NAME =
  /^(models?|schema|db|database|store|entities|repository)\.(py|[cm]?[jt]s|rb|go)$|\.(sql|prisma)$/i;

function classify(filePath, lang) {
  const parts = segs(filePath);
  const name = parts[parts.length - 1];
  const dirs = parts.slice(0, -1);
  if (
    /\.(test|spec|e2e|stories|story)\.[a-z]+$/.test(name) ||
    /^test_.*\.py$|_test\.(py|go)$/.test(name) ||
    has(dirs, TEST_D) ||
    name === 'conftest.py'
  )
    return ['support', 'tests'];
  if (DOC.test(name) || has(dirs, DOC_D)) return ['support', 'docs'];
  if (CONFIG_NAME.test(name) && (dirs.length <= 1 || !lang || /\.d\.ts$|config\./.test(name)))
    return ['support', 'config'];
  if (has(dirs, SCRIPT_D) || /^(scripts?|tools)\//.test(filePath)) return ['support', 'scripts'];
  if (DATA.test(name) && !lang) return ['support', 'config'];
  if (!lang && !/\.(sql|prisma)$/.test(name))
    return [
      'support',
      /^(license|licence|readme|changelog|changes|authors|contributing|notice|copying)/.test(name)
        ? 'docs'
        : 'config',
    ];
  if (DATA_NAME.test(name) || has(dirs, DATA_D)) return ['data', ''];
  if (has(dirs, SERVER_D) || SERVER_NAME.test(name)) {
    if (/\.(css|scss|html|svg)$/.test(name)) return ['ui', ''];
    return ['server', ''];
  }
  if (
    /\.(jsx|tsx|vue|svelte|astro|html|htm|css|scss|sass|less)$/.test(name) ||
    /^use[A-Z]/.test(filePath.split('/').pop())
  )
    return ['ui', ''];
  // plain .ts/.js/.py files only count as UI when they sit in a clearly visual folder
  if (dirs.some((d) => UI_D.includes(d) && !UI_GENERIC.includes(d))) return ['ui', ''];
  return ['logic', ''];
}

// what counts as evidence for a screen layer or a server layer (packages from any of the manifests Bento reads)
const UI_DEPS = [
  'react',
  'react-dom',
  'vue',
  'svelte',
  'preact',
  'solid-js',
  '@angular/core',
  'next',
  'nuxt',
  'astro',
  'lit',
  'gatsby',
  'react-native',
  'expo',
  'electron',
  '@sveltejs/kit',
  '@remix-run/react',
  '@builder.io/qwik',
  'ember-source',
  'alpinejs',
  'htmx.org',
  'jquery',
  '@tauri-apps/api',
  'django',
  'flask',
  'streamlit',
  'gradio',
  'dash',
  'nicegui',
  'pyqt5',
  'pyqt6',
  'pyside6',
  'kivy',
  'rails',
  'sinatra',
  'laravel/framework',
  'tauri',
  'yew',
  'leptos',
  'dioxus',
  'egui',
  'eframe',
  'iced',
  'gtk',
  'github.com/a-h/templ',
  'fyne.io/fyne',
  'github.com/wailsapp/wails',
];
const SERVER_DEPS = [
  'express',
  'fastify',
  'koa',
  'hono',
  '@nestjs/core',
  '@hapi/hapi',
  'restify',
  'polka',
  'h3',
  'elysia',
  'next',
  'nuxt',
  '@remix-run/node',
  '@sveltejs/kit',
  'socket.io',
  'ws',
  '@apollo/server',
  'apollo-server',
  'graphql-yoga',
  '@trpc/server',
  'discord.js',
  'telegraf',
  'grammy',
  '@slack/bolt',
  'electron',
  'firebase-functions',
  '@netlify/functions',
  '@vercel/node',
  'wrangler',
  'flask',
  'django',
  'fastapi',
  'starlette',
  'tornado',
  'aiohttp',
  'sanic',
  'bottle',
  'pyramid',
  'falcon',
  'quart',
  'litestar',
  'discord.py',
  'python-telegram-bot',
  'aiogram',
  'slack-bolt',
  'uvicorn',
  'gunicorn',
  'rails',
  'sinatra',
  'rack',
  'hanami',
  'roda',
  'laravel/framework',
  'symfony/http-kernel',
  'slim/slim',
  'github.com/gin-gonic/gin',
  'github.com/labstack/echo',
  'github.com/gofiber/fiber',
  'github.com/go-chi/chi',
  'github.com/gorilla/mux',
  'github.com/julienschmidt/httprouter',
  'github.com/bwmarrin/discordgo',
  'google.golang.org/grpc',
  'connectrpc.com/connect',
  'actix-web',
  'axum',
  'rocket',
  'warp',
  'tide',
  'poem',
  'tonic',
  'serenity',
  'teloxide',
];
// folders and names that are a server's doors for certain (not cli/, cmd/ or main.go, which every command-line tool has)
const DOOR_D = new Set([
  'api',
  'apis',
  'server',
  'servers',
  'backend',
  'routes',
  'route',
  'routers',
  'router',
  'controllers',
  'controller',
  'handlers',
  'handler',
  'endpoints',
  'middleware',
  'middlewares',
  'lambda',
  'lambdas',
  'webhooks',
  'resolvers',
  'graphql',
  'trpc',
  'socket',
  'sockets',
  'bot',
  'netlify',
  'functions',
  'electron',
]);
// a program serving the web with its language's own library: Go's net/http, Node's http, Python's http.server
const SERVES =
  /\bhttp\.(?:ListenAndServe(?:TLS)?|HandleFunc|NewServeMux)\(|\bhttps?\.createServer\(|\bHTTPServer\(\s*\(/;
const DOOR_NAME =
  /^(route|routes|server|api|urls|wsgi|asgi|views|handler|handlers|middleware|bot)\.[a-z]+$|^\+server\.[jt]s$/;

// --------------------------------------------------------------------------- imports
const JS_RX =
  /(?:^|[^\w.$])(?:import|export)\s+(?:type\s+)?(?:[\w*${}\s,]+\s+from\s+)?['"]([^'"\n]+)['"]|require\(\s*['"]([^'"\n]+)['"]\s*\)|import\(\s*['"]([^'"\n]+)['"]\s*\)/g;
// names may span lines only inside parentheses: `from x import (a,\n b)`
const PY_RX =
  /^[ \t]*from[ \t]+([.\w]+)[ \t]+import[ \t]+(?:\(([^)]*)\)|([\w*, \t]+))|^[ \t]*import[ \t]+([\w., \t]+)/gm;
// an import block, or one import with or without its own name for the package (`import yaml "gopkg.in/yaml.v3"`)
const GO_RX = /import\s*(?:\(\s*([\s\S]*?)\)|(?:([\w.]+)\s+)?"([^"]+)")/g;
const GO_IMPORT_LINE = /(?:^|\n)[ \t]*(?:([\w.]+)[ \t]+)?"([^"]+)"/g;
// before a name that isn't a field or method of something (x.Name): not a letter or a dot, except `...Name`
const GO_NOT_FIELD = String.raw`(^|[^\w.]|\.\.\.)`;
const GO_NAME = new RegExp(String.raw`${GO_NOT_FIELD}([A-Za-z_]\w*)`, 'g');
// the names a short variable declaration makes: `a, err := ...`
const GO_LOCAL = /(^|[^\w.])([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*:=/g;
// Go's comments and strings, taken out so a name in them isn't taken for a use of it (a line that starts a
// declaration still starts one: a comment or string spanning lines ends before it)
const GO_NOISE = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|`[^`]*`|'(?:\\.|[^'\\\n])+'/g;
/** @param {string} text */
const goCode = (text) => text.replace(GO_NOISE, ' ');
/** the names a Go file declares at its top level: funcs, types, vars and consts (methods belong to a type)
 * @param {string} code */
function goDeclared(code) {
  const names = new Set();
  /** @param {string} list `a, b` */
  const add = (list) => list.split(',').forEach((n) => names.add(n.trim()));
  let inBlock = false;
  for (const line of code.split('\n')) {
    if (inBlock) {
      if (line.startsWith(')')) inBlock = false;
      else {
        const m = /^\t([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)/.exec(line);
        if (m) add(m[1]);
      }
      continue;
    }
    let m;
    if ((m = /^func\s+([A-Za-z_]\w*)/.exec(line))) names.add(m[1]);
    else if (/^(?:type|var|const)\s*\(/.test(line)) inBlock = true;
    else if ((m = /^(?:type|var|const)\s+([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)/.exec(line)))
      add(m[1]);
  }
  for (const n of ['_', 'init', 'main']) names.delete(n);
  return names;
}
const NODE_BUILTIN = new Set(
  'assert buffer child_process cluster crypto dgram dns events fs http http2 https module net os path perf_hooks process querystring readline stream string_decoder timers tls tty url util v8 vm worker_threads zlib'.split(
    ' ',
  ),
);
const PY_STD = new Set(
  '__future__ abc argparse array ast asyncio base64 bisect builtins calendar collections concurrent contextlib copy csv ctypes dataclasses datetime decimal difflib email enum errno functools gc getpass glob gzip hashlib heapq hmac html http importlib inspect io ipaddress itertools json logging math mimetypes multiprocessing operator os pathlib pickle platform pprint queue random re secrets select shlex shutil signal socket sqlite3 ssl statistics string struct subprocess sys tempfile textwrap threading time timeit tkinter traceback types typing unittest urllib uuid warnings weakref xml zipfile zoneinfo code readline rlcompleter _typeshed sysconfig site atexit codecs locale numbers fractions cmath gettext keyword token tokenize dis pdb profile cProfile tracemalloc unicodedata binascii fnmatch filecmp graphlib http.server wsgiref xmlrpc sqlite3 curses getopt optparse configparser pkgutil runpy symtable stat struct marshal'.split(
    ' ',
  ),
);
const PY_ALIAS = {
  sklearn: 'scikit-learn',
  cv2: 'opencv-python',
  PIL: 'pillow',
  bs4: 'beautifulsoup4',
  yaml: 'pyyaml',
  discord: 'discord.py',
  telegram: 'python-telegram-bot',
  jwt: 'pyjwt',
  dotenv: 'python-dotenv',
  psycopg2: 'psycopg2',
  googleapiclient: 'google-api-python-client',
  slack_sdk: 'slack-sdk',
  slack_bolt: 'slack-bolt',
  socketio: 'python-socketio',
  huggingface_hub: 'huggingface-hub',
  torch: 'torch',
};
const JS_EXT = [
  '',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.vue',
  '.svelte',
  '.astro',
  '.json',
  '/index.ts',
  '/index.tsx',
  '/index.js',
  '/index.jsx',
  '/index.mjs',
  '/index.vue',
];

// JSON with comments and trailing commas, as tsconfig.json allows. Strings are stepped over whole, so a "./src/*"
// in paths and a "**/*.ts" in include aren't read as the start and end of a /* comment */ (which threw the file away)
const JSON_STRING = /"(?:\\.|[^"\\\n])*"/.source;
const JSON_COMMENTS = new RegExp(`(${JSON_STRING})|//[^\\n]*|/\\*[\\s\\S]*?\\*/`, 'g');
const JSON_TRAILING_COMMAS = new RegExp(`(${JSON_STRING})|,(\\s*[}\\]])`, 'g');
function jsonLoose(text) {
  try {
    return JSON.parse(
      String(text)
        .replace(JSON_COMMENTS, (_m, str) => str || '')
        .replace(JSON_TRAILING_COMMAS, (_m, str, close) => str || close),
    );
  } catch {
    return null;
  }
}

const extOf = (p) => (/\.([^./]+)$/.exec(p)?.[1] || '').toLowerCase();
const isTextPath = (p) =>
  !!(
    LANG[extOf(p)] ||
    DOC.test(p) ||
    DATA.test(p) ||
    /(^|\/)(Dockerfile|Makefile|Procfile|Gemfile|CNAME|LICENSE|artisan)$/i.test(p)
  );
const skipPath = (p) =>
  LOCK.test(p) ||
  ASSET.test(p) ||
  /\.min\.(js|css)$/.test(p) ||
  /(^|\/)(generated|__generated__)\//.test(p);
// Big projects (monorepos with apps/web, apps/server, packages/…) have more files than Bento reads. Instead of
// the first 3,000 in alphabetical order (which can skip whole apps), every part of the project gets a fair turn,
// with source before tests, examples and docs.
const MONO =
  /^(apps|packages|libs|lib|services|crates|modules|plugins|extensions|projects|components|sdks|tools)$/;
// Files every reading needs, whatever the sample: the readme and the manifests that name the project's tools.
const ALWAYS =
  /^([^/]+\/)?(readme[^/]*|package\.json|pyproject\.toml|requirements[^/]*\.txt|setup\.py|pipfile|go\.mod|cargo\.toml|gemfile|composer\.json|pubspec\.yaml|[^/]+\.nimble|tsconfig\.json|jsconfig\.json|dockerfile|(docker-)?compose[^/]*\.ya?ml|\.env\.(example|sample))$/i;
const TESTY =
  /(^|\/)(__tests__|tests?|spec|specs|e2e|fixtures?|__mocks__|mocks?|testing|stories|__snapshots__|testdata|expected)(\/|$)|\.(test|spec|stories)\.[a-z]+$/i;
const DOCSY = /(^|\/)(docs?|examples?|demos?|samples?|benchmarks?)(\/|$)/i;
const NOT_MAIN = new Set(['HTML', 'CSS', 'Shell', 'SQL']);
/**
 * What the project's own code is, decided on every file before any sampling (tests and docs left out): its main
 * language, and whether the code that looks copied in is a small enough part to be called copied in. A project
 * whose own code lives in deps/, external/ or wrappers/ is still its own.
 * @param {string[]} all @returns {{ main: string, markVendored: boolean }}
 */
function ownCodeOf(all) {
  const code = all.filter(
    (p) => LANG[extOf(p)] && !skipPath(p) && !TESTY.test(p) && !DOCSY.test(p),
  );
  const top = (list) => {
    const n = {};
    for (const p of list) {
      const lang = LANG[extOf(p)];
      if (!NOT_MAIN.has(lang)) n[lang] = (n[lang] || 0) + 1;
    }
    return Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  };
  const main = top(code.filter((p) => !isVendored(p))) || top(code);
  const vendored = code.filter((p) => isVendored(p, main)).length;
  return { main, markVendored: vendored > 0 && vendored < code.length - vendored };
}
/**
 * @param {string[]} all @param {number} [max] @param {{ main: string, markVendored: boolean }} [own]
 * @param {string[]} [prefer] files read whatever else is left out: where the project starts (entryCandidates)
 */
function pickFiles(all, max = 3000, own = ownCodeOf(all), prefer = []) {
  const cands = all.filter((p) => !skipPath(p) && isTextPath(p));
  if (cands.length <= max) return { picked: cands, of: cands.length };
  const area = (p) => {
    const s = p.split('/');
    return s.length > 2 && MONO.test(s[0]) ? `${s[0]}/${s[1]}` : s.length > 1 ? s[0] : '.';
  };
  const rank = (filePath) =>
    (TESTY.test(filePath) ? 3 : 0) +
    (DOCSY.test(filePath) ? 2 : 0) +
    (LANG[extOf(filePath)] ? 0 : 1) +
    (own.markVendored && isVendored(filePath, own.main) ? 2 : 0) +
    filePath.split('/').length * 0.05;
  // the project's own code (not tests, docs, settings or copied-in code) is what a reading is for
  const isOwn = (p) => rank(p) < 1;
  // (and each project's own package.json, tsconfig and go.mod in a repo of several: they say what it's called and
  // what its imports mean)
  const candSet = new Set(cands);
  const keep = new Set(prefer.filter((p) => candSet.has(p)).slice(0, Math.floor(max / 4)));
  for (const p of cands
    .filter(
      (p) =>
        ALWAYS.test(p) ||
        (MONO.test(p.split('/')[0]) &&
          /^[^/]+\/[^/]+\/(package\.json|tsconfig\.json|jsconfig\.json|go\.mod)$/.test(p)),
    )
    .slice(0, Math.floor(max / 10)))
    keep.add(p);
  // every part of the project gets a fair turn, round by round, best files first
  const fill = (list, upTo) => {
    const groups = new Map();
    for (const p of list) {
      if (keep.has(p)) continue;
      const a = area(p);
      if (!groups.has(a)) groups.set(a, []);
      groups.get(a).push(p);
    }
    const queues = [...groups.values()].map((g) => g.sort((x, y) => rank(x) - rank(y)));
    for (let i = 0; keep.size < upTo; i++) {
      let added = false;
      for (const q of queues)
        if (i < q.length && keep.size < upTo) {
          keep.add(q[i]);
          added = true;
        }
      if (!added) break;
    }
  };
  // most of the sample is source; tests, docs and the rest share what's left (and all of it when there's little source)
  fill(cands.filter(isOwn), Math.floor(max * 0.8));
  fill(cands, max);
  return { picked: cands.filter((p) => keep.has(p)), of: cands.length };
}

// --------------------------------------------------------------------------- where a project says it starts
// The files a project names as where it starts, read from its own manifests before anything else: package.json
// (bin, exports, main, the start and dev scripts), pyproject.toml / setup.cfg / setup.py (its commands), Cargo.toml,
// a Dockerfile or Procfile, the script an index.html loads, and a framework's own files (Next.js, Django). The web
// version fetches these first (gatherFiles), so the 400-file sample never leaves out where a project begins.
const MANIFEST =
  /(^|\/)(readme(\.[a-z]+)?|package\.json|pyproject\.toml|setup\.py|setup\.cfg|go\.mod|go\.work|cargo\.toml|dockerfile|procfile|manage\.py|index\.html|pnpm-workspace\.yaml|lerna\.json|tsconfig\.json|jsconfig\.json|requirements[^/]*\.txt|gemfile|composer\.json|pubspec\.yaml|deno\.jsonc?)$/i;
// folders whose manifests are someone else's example, never the project's own
const ASIDE =
  /(^|\/)(examples?|samples?|demos?|playgrounds?|fixtures?|templates?|template-[\w-]+|sandbox|benchmarks?|bench|e2e|docs?|website|site)(\/|$)/i;
/** the manifests and readme a reading needs before choosing its sample @param {string[]} all */
function fetchFirst(all) {
  return all
    .filter(
      (p) =>
        MANIFEST.test(p) &&
        p.split('/').length <= 3 &&
        (!/(^|\/)readme/i.test(p) || !p.includes('/')) &&
        !TESTY.test(p) &&
        !ASIDE.test(p) &&
        !isVendored(p),
    )
    .sort((a, b) => a.split('/').length - b.split('/').length)
    .slice(0, 60);
}
const BUILT_DIR = /^(dist|build|lib|out|es|esm|cjs|umd|types)\//;
/** the file a path means, as JavaScript resolves it: x → x.ts, x/index.ts … */
function findJs(set, base) {
  for (const e of JS_EXT) if (set.has(base + e)) return base + e;
  const stripped = base.replace(/\.(js|jsx|mjs|cjs|d\.ts|d\.mts|d\.cts)$/, '');
  for (const e of JS_EXT) if (set.has(stripped + e)) return stripped + e;
  return null;
}
/**
 * A path a manifest names (./dist/node/index.js), as the file in the repo it's built from (src/node/index.ts).
 * @param {Set<string>} set @param {string} dir the manifest's folder ('' at the top) @param {string} spec
 */
function sourceOf(set, dir, spec) {
  if (typeof spec !== 'string' || !spec || /^[a-z]+:/i.test(spec)) return null;
  const rel = spec.replace(/^\.\//, '').replace(/^\//, '');
  const at = posix.join(dir || '.', rel);
  const direct = set.has(at) ? at : findJs(set, at);
  if (direct) return direct;
  if (BUILT_DIR.test(rel)) {
    const src = rel.replace(BUILT_DIR, '').replace(/\.(d\.)?[cm]?[jt]sx?$/, '');
    for (const guess of [`src/${src}`, src, `src/${src.split('/').pop()}`])
      if (guess) {
        const found = findJs(set, posix.join(dir || '.', guess));
        if (found) return found;
      }
  }
  return null;
}
/** a Python module (pkg.sub) as its file, from the project's folder or its src/ @param {Set<string>} set */
function pyFile(set, dir, mod) {
  const rel = String(mod).replace(/\./g, '/');
  for (const root of [dir, dir ? `${dir}/src` : 'src'].filter((x) => x !== undefined)) {
    const b = root ? `${root}/${rel}` : rel;
    if (set.has(`${b}.py`)) return `${b}.py`;
    if (set.has(`${b}/__init__.py`)) return `${b}/__init__.py`;
  }
  return null;
}
const tomlSection = (text, name) => {
  const rx = new RegExp(
    `^\\[${name.replace(/[.[\]]/g, '\\$&')}\\][ \\t]*$([\\s\\S]*?)(?=^\\[|(?![\\s\\S]))`,
    'm',
  );
  return rx.exec(text)?.[1] || '';
};
/** "mod.sub:func" entries in a block of `name = "mod:func"` lines */
const scriptLines = (block) =>
  [
    ...block.matchAll(
      /^\s*["']?([\w.-]+)["']?\s*=\s*["']?([\w.]+):([\w.]+)["']?\s*(\[[^\]]*\])?/gm,
    ),
  ].map((m) => ({ name: m[1], mod: m[2], fn: m[3].split('.').pop(), extra: !!m[4] }));
/** the commands a script line runs, followed once through `npm run x` / `node --run x` / `pnpm x` */
const runsOf = (scripts, cmd, depth = 0) => {
  const s = String(cmd || '');
  const via = /(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?([\w:.-]+)|node\s+--run\s+([\w:.-]+)/.exec(s);
  const next = via && (via[1] || via[2]);
  if (next && depth < 2 && scripts[next] && !/^(install|i|add|exec|dlx|x|--)$/.test(next))
    return [s, ...runsOf(scripts, scripts[next], depth + 1)];
  return [s];
};
/**
 * Everything the manifests say about where the project starts.
 * @param {string[]} all @param {(p: string) => string | null} read
 * @returns {{ p: string, why: string, how: string, dir: string, fn?: string, optional?: boolean }[]}
 */
function declaredEntries(all, read) {
  const set = new Set(all);
  /** @type {{ p: string, why: string, how: string, dir: string, fn?: string, optional?: boolean }[]} */
  const out = [];
  const add = (p, why, how, dir, extra = {}) => {
    if (p && set.has(p) && !out.some((x) => x.p === p && x.how === how))
      out.push({ p, why, how, dir, ...extra });
  };
  const manifests = fetchFirst(all);
  for (const m of manifests) {
    const name = m.split('/').pop().toLowerCase();
    const dir = posix.dirname(m) === '.' ? '' : posix.dirname(m);
    const text = read(m);
    if (text == null) continue;
    if (name === 'package.json') {
      const j = jsonLoose(text);
      if (!j) continue;
      const bins = typeof j.bin === 'string' ? [j.bin] : Object.values(j.bin || {});
      for (const b of bins) add(sourceOf(set, dir, b), 'bin in package.json', 'bin', dir);
      // exports["."]: the condition that names the source first, then the rest
      let dot = typeof j.exports === 'string' ? j.exports : j.exports?.['.'];
      if (
        dot == null &&
        j.exports &&
        typeof j.exports === 'object' &&
        !Object.keys(j.exports).some((k) => k.startsWith('.'))
      )
        dot = j.exports;
      const targets = [];
      const walk = (v, depth = 0) => {
        if (typeof v === 'string') targets.push(v);
        else if (v && typeof v === 'object' && depth < 4) {
          const keys = Object.keys(v).filter((k) => k !== 'types' && k !== 'typings');
          keys.sort((a, b) => Number(!/source/.test(b)) - Number(!/source/.test(a)));
          for (const k of keys) walk(v[k], depth + 1);
        }
      };
      walk(dot);
      for (const t of targets) add(sourceOf(set, dir, t), 'exports in package.json', 'main', dir);
      for (const k of ['source', 'module', 'main'])
        if (typeof j[k] === 'string')
          add(sourceOf(set, dir, j[k]), `${k} in package.json`, 'main', dir);
      const scripts = j.scripts || {};
      const deps = { ...j.dependencies, ...j.devDependencies };
      for (const key of ['start', 'dev', 'serve', 'start:server', 'server'])
        for (const run of runsOf(scripts, scripts[key])) {
          for (const tok of run.match(/[\w./@()[\]-]+\.(?:[cm]?[jt]sx?|py)\b/g) || [])
            add(sourceOf(set, dir, tok), `${key} script in package.json`, 'start', dir);
          const into = /(?:--dir|--prefix|--cwd|-C)\s+([\w./-]+)|\bcd\s+([\w./-]+)\s*&&/.exec(run);
          if (into) {
            const sub = posix.join(dir || '.', into[1] || into[2]);
            const subPkg = jsonLoose(read(`${sub}/package.json`) || '');
            if (subPkg) {
              const html = `${sub}/index.html`;
              if (set.has(html))
                for (const s of htmlScripts(read(html), sub, set))
                  add(s, `${key} script in package.json`, 'start', sub);
              if (typeof subPkg.main === 'string')
                add(sourceOf(set, sub, subPkg.main), `${key} script in package.json`, 'start', sub);
            }
          }
          if (/\belectron\s+\.(\s|$)/.test(run) && typeof j.main === 'string')
            add(sourceOf(set, dir, j.main), 'opens the app window (electron)', 'start', dir);
          if (/\breact-scripts\s+start/.test(run))
            add(
              findJs(set, posix.join(dir || '.', 'src/index')),
              'start script in package.json',
              'start',
              dir,
            );
        }
      if (deps.next || /\bnext\s+(dev|start)/.test(Object.values(scripts).join(' ')))
        for (const base of [
          'app/layout',
          'src/app/layout',
          'pages/_app',
          'src/pages/_app',
          'app/page',
          'src/app/page',
        ])
          add(
            findJs(set, posix.join(dir || '.', base)),
            'Next.js starts every page here',
            'framework',
            dir,
          );
      if (deps.electron && typeof j.main === 'string')
        add(sourceOf(set, dir, j.main), 'opens the app window (electron)', 'start', dir);
    } else if (name === 'pyproject.toml' || name === 'setup.cfg' || name === 'setup.py') {
      const optionalCli = /\[project\.optional-dependencies\][\s\S]*?^\s*cli\s*=/m.test(text);
      const blocks =
        name === 'pyproject.toml'
          ? [tomlSection(text, 'project.scripts'), tomlSection(text, 'tool.poetry.scripts')]
          : name === 'setup.cfg'
            ? [/console_scripts\s*=\s*\n((?:[ \t]+.*\n?)*)/.exec(text)?.[1] || '']
            : [
                (/console_scripts['"]?\s*[:=]\s*\[([\s\S]*?)\]/.exec(text)?.[1] || '').replace(
                  /["',]/g,
                  '\n',
                ),
              ];
      for (const block of blocks)
        for (const s of scriptLines(block))
          add(pyFile(set, dir, s.mod), `command in ${name}`, 'script', dir, {
            fn: s.fn,
            optional: s.extra || optionalCli,
          });
    } else if (name === 'cargo.toml') {
      const hasPackage = /^\[package\]/m.test(text);
      for (const bin of text.split(/^\[\[bin\]\]/m).slice(1)) {
        const body = bin.split(/^\[/m)[0];
        const path = /^\s*path\s*=\s*"([^"]+)"/m.exec(body)?.[1];
        const binName = /^\s*name\s*=\s*"([^"]+)"/m.exec(body)?.[1];
        const guess = path
          ? posix.join(dir || '.', path)
          : [`src/bin/${binName}.rs`, `src/bin/${binName}/main.rs`, 'src/main.rs']
              .map((x) => posix.join(dir || '.', x))
              .find((x) => set.has(x));
        add(guess, '[[bin]] in Cargo.toml', 'bin', dir);
      }
      if (hasPackage) {
        const at = (x) => posix.join(dir || '.', x);
        add(at('src/main.rs'), 'src/main.rs: the program', 'bin', dir);
        for (const p of all)
          if (
            p.startsWith(at('src/bin/')) &&
            /^[^/]+(\.rs|\/main\.rs)$/.test(p.slice(at('src/bin/').length))
          )
            add(p, 'a program in src/bin', 'bin', dir);
        const lib = /^\[lib\][\s\S]*?^\s*path\s*=\s*"([^"]+)"/m.exec(text)?.[1];
        add(lib ? at(lib) : at('src/lib.rs'), 'src/lib.rs: the library', 'main', dir);
      }
    } else if (name === 'dockerfile' || name === 'procfile') {
      const lines =
        name === 'dockerfile'
          ? text.match(/^\s*(?:CMD|ENTRYPOINT)\s+.*$/gim) || []
          : text.match(/^\s*web\s*:.*$/gim) || [];
      for (const line of lines) {
        for (const tok of line.match(/[\w./-]+\.(?:[cm]?[jt]s|py)\b/g) || [])
          add(
            sourceOf(set, '', tok),
            `${name === 'dockerfile' ? 'the Dockerfile' : 'the Procfile'} runs it`,
            'start',
            '',
          );
        const wsgi =
          /\b(?:gunicorn|uvicorn|waitress-serve|daphne)\b[^\n]*?\s([\w.]+)(?::\w+)?(\s|$)/.exec(
            line,
          );
        if (wsgi)
          add(
            pyFile(set, '', wsgi[1]),
            `${name === 'dockerfile' ? 'the Dockerfile' : 'the Procfile'} runs it`,
            'start',
            '',
          );
      }
    } else if (name === 'index.html' && !/(^|\/)public\//.test(m)) {
      for (const s of htmlScripts(text, dir, set)) add(s, 'index.html loads it', 'start', dir);
    } else if (
      name === 'manage.py' &&
      /DJANGO_SETTINGS_MODULE|execute_from_command_line/.test(text)
    ) {
      add(m, 'Django starts here', 'start', dir);
    }
  }
  // python -m <package>: a package's __main__.py
  for (const p of all)
    if (
      /(^|\/)__main__\.py$/.test(p) &&
      p.split('/').length <= 4 &&
      !TESTY.test(p) &&
      !ASIDE.test(p)
    )
      add(p, '__main__.py: what python -m runs', 'pymain', posix.dirname(p));
  return out;
}
/** the local scripts an HTML page loads @returns {string[]} */
function htmlScripts(text, dir, set) {
  const out = [];
  for (const m of String(text || '').matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)) {
    const src = m[1];
    if (/^(https?:)?\/\//.test(src)) continue;
    const found =
      sourceOf(set, dir, src.replace(/^\//, '')) || sourceOf(set, '', src.replace(/^\//, ''));
    if (found) out.push(found);
  }
  return out;
}
// files whose names say "a program starts here", wherever a project of any kind keeps them
const NAMED_START =
  /^(?:([\w@.-]+\/){0,2})(main|index|app|server|cli|__main__|manage)\.(?:[cm]?[jt]sx?|py|go|rs|c|cc|cpp)$|^cmd\/[^/]+\/main\.go$|^(?:[\w.-]+\/)?src\/(main|lib)\.rs$|^(?:[\w.-]+\/){0,2}src\/(main|index|app|server|cli)\.(?:[cm]?[jt]sx?|c)$/;
/**
 * The files worth reading before choosing a sample: what the manifests name, files named like a start, and the
 * files those import directly (one step), so a short start file's real work is read too.
 * @param {string[]} all @param {(p: string) => string | null} read
 */
function entryCandidates(all, read) {
  const set = new Set(all);
  const declared = declaredEntries(all, read).map((x) => x.p);
  const named = all.filter(
    (p) =>
      NAMED_START.test(p) && !TESTY.test(p) && !ASIDE.test(p) && !isVendored(p) && !skipPath(p),
  );
  const first = [...new Set([...declared, ...named.slice(0, 40)])];
  const near = [];
  const goDirs = new Map();
  for (const p of all)
    if (p.endsWith('.go') && !p.endsWith('_test.go')) {
      const d = posix.dirname(p);
      if (!goDirs.has(d)) goDirs.set(d, []);
      goDirs.get(d).push(p);
    }
  const goName = /^module\s+(\S+)/m.exec(read('go.mod') || '')?.[1] || '';
  for (const p of first.slice(0, 30))
    near.push(...stepFrom(p, read(p), set, goDirs, goName).slice(0, 6));
  return [...new Set([...first, ...near])].slice(0, 80);
}
/** the project's own files one file imports, read plainly (no aliases or workspaces): for choosing what to fetch */
function stepFrom(p, text, set, goDirs = new Map(), goName = '') {
  if (!text) return [];
  const out = [];
  const dir = posix.dirname(p) === '.' ? '' : posix.dirname(p);
  if (/\.(?:[cm]?[jt]sx?|vue|svelte)$/.test(p)) {
    for (const m of text.matchAll(/(?:from|import|require)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const f =
        sourceOf(set, dir, m[1].replace(/^\.\//, '')) || findJs(set, posix.join(dir || '.', m[1]));
      if (f) out.push(f);
    }
  } else if (/\.py$/.test(p)) {
    for (const m of text.matchAll(/^[ \t]*from[ \t]+(\.+)([\w.]*)[ \t]+import[ \t]+([\w, ]+)/gm)) {
      let base = dir;
      for (let i = 1; i < m[1].length; i++)
        base = posix.dirname(base) === '.' ? '' : posix.dirname(base);
      const mods = m[2] ? [m[2]] : m[3].split(',').map((x) => x.trim().split(/\s/)[0]);
      for (const mod of mods) {
        const f = pyFile(set, base, mod);
        if (f) out.push(f);
      }
    }
    for (const m of text.matchAll(/^[ \t]*(?:from|import)[ \t]+([A-Za-z_][\w.]*)/gm)) {
      const f = pyFile(set, '', m[1]) || pyFile(set, '', m[1].split('.').slice(0, -1).join('.'));
      if (f) out.push(f);
    }
  } else if (/\.go$/.test(p)) {
    const name = goName;
    for (const m of text.matchAll(/"([\w.-]+\.[\w.-]+\/[^"]+)"/g)) {
      const rel = name && m[1].startsWith(`${name}/`) ? m[1].slice(name.length + 1) : null;
      const dir = rel ?? [...goDirs.keys()].find((d) => d !== '.' && m[1].endsWith(`/${d}`));
      if (dir && goDirs.has(dir)) out.push(...goDirs.get(dir).slice(0, 8));
    }
  } else if (/\.rs$/.test(p)) {
    for (const m of text.matchAll(/^\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+(\w+)\s*;/gm))
      for (const c of [`${dir}/${m[1]}.rs`, `${dir}/${m[1]}/mod.rs`].map((x) =>
        x.replace(/^\//, ''),
      ))
        if (set.has(c)) out.push(c);
  } else if (/\.(c|cc|cpp|h)$/.test(p)) {
    for (const m of text.matchAll(/^\s*#\s*include\s+"([^"]+)"/gm)) {
      const h = posix.join(dir || '.', m[1]);
      if (set.has(h)) out.push(h);
      const c = h.replace(/\.h$/, '.c');
      if (c !== h && set.has(c)) out.push(c);
    }
  }
  return [...new Set(out)].filter((x) => x !== p);
}
/**
 * What the web version fetches, in order, and the fetching: the manifests, then where the project starts and
 * what those files import, then the rest of the sample, small files first, until the budget is used.
 * @param {{ all: string[], sizes: Map<string, number>, get: (p: string) => Promise<string | null>, max?: number,
 *   maxFile?: number, maxTotal?: number, atOnce?: number, onProgress?: (pct: number) => void }} o
 */
async function gatherFiles({
  all,
  sizes,
  get,
  max = 400,
  maxFile = 400_000,
  maxTotal = 12_000_000,
  atOnce = 16,
  onProgress,
}) {
  const texts = new Map();
  let total = 0;
  let done = 0;
  let planned = 0;
  const fetchAll = async (list) => {
    const todo = list
      .filter((p) => !texts.has(p) && (sizes.get(p) || 0) <= maxFile)
      .filter((p) => (total += sizes.get(p) || 0) <= maxTotal);
    planned += todo.length;
    let next = 0;
    const worker = async () => {
      while (next < todo.length) {
        const path = todo[next++];
        const text = await get(path);
        if (text != null) texts.set(path, text);
        onProgress?.(Math.round((++done / Math.max(planned, max / 4)) * 100));
      }
    };
    await Promise.all(Array.from({ length: atOnce }, worker));
    return todo;
  };
  const first = await fetchAll(fetchFirst(all));
  const read = (p) => texts.get(p) ?? null;
  // (twice: what the manifests name, then what those files import)
  const prefer = entryCandidates(all, read);
  const second = await fetchAll(prefer);
  const prefer2 = entryCandidates(all, read);
  const third = await fetchAll(prefer2.filter((p) => !prefer.includes(p)));
  const { picked, of } = pickFiles(all, max, undefined, entryCandidates(all, read));
  const rest = picked
    .filter((p) => !texts.has(p))
    .sort((a, b) => (sizes.get(a) || 0) - (sizes.get(b) || 0));
  const fourth = await fetchAll(rest);
  return { texts, picked, of, wanted: [...first, ...second, ...third, ...fourth] };
}

// the languages whose imports are followed in files outside the sample, and how much of that is read: about 250 MB
// of text or 10 seconds, whichever comes first (a sample that says how far it got is better than a frozen window)
const FOLLOWED = new Set(['TypeScript', 'JavaScript', 'Vue', 'Svelte', 'Astro', 'Python', 'Go']);
const FOLLOW_CHARS = 250_000_000;
const FOLLOW_MS = 10_000;
/**
 * Everything Bento can tell about a project from its files alone.
 * @param {{ all: string[], read: (path: string) => string | null, size?: (path: string) => number, root: string, name: string, max?: number }} project
 *   all: every file's path; read: a file's text (null when it's missing or too big); max: how many files to read
 */
function analyzeFiles({ all, read, size = () => 0, root, name, max }) {
  const set = new Set(all);
  const files = [];
  const idx = new Map();
  let assets = 0,
    assetBytes = 0;
  for (const filePath of all)
    if (ASSET.test(filePath) && !LOCK.test(filePath)) {
      assets++;
      if (assets <= 4000) {
        assetBytes += size(filePath);
      }
    }
  // copied-in code only counts as copied while it's a small part (decided on every file, before sampling)
  const ownCode = ownCodeOf(all);
  // where the project starts is always read, whatever the sample leaves out
  const { picked, of } = pickFiles(all, max, ownCode, entryCandidates(all, read));
  // .m is Objective-C beside C headers or an Xcode project, and MATLAB everywhere else
  const objc = all.some((p) => /\.(h|mm|pbxproj)$/.test(p));
  const langOf = (filePath) => {
    const ext = extOf(filePath);
    if (ext === 'm' && !objc) return 'MATLAB';
    return LANG[ext] || null;
  };
  for (const filePath of picked) {
    const lang = langOf(filePath);
    const text = read(filePath);
    const lines = text == null ? 0 : text.split('\n').length;
    const [layer, sub] = classify(filePath, lang);
    const file = { p: filePath, lang, lines, layer, sub, imp: [], ext: [] };
    if (ownCode.markVendored && isVendored(filePath, ownCode.main)) file.vendored = true;
    else if (MADE_BY_TOOL.test(filePath)) file.vendored = true;
    if (text && lang) file._t = text;
    idx.set(filePath, files.length);
    files.push(file);
  }

  // tsconfig paths ("@/*": ["./src/*"]), read the way TypeScript does: from baseUrl when there is one, otherwise
  // from the folder of the file that lists them, which may be one this file extends (./tsconfig.base.json)
  /** @param {string} tc a tsconfig's path @returns {[string, string][]} */
  const aliasesIn = (tc) => {
    /** @type {[string, string][]} */
    const out = [];
    const dir = posix.dirname(tc) === '.' ? '' : posix.dirname(tc);
    let j = jsonLoose(read(tc) || '');
    let at = dir;
    if (!j?.compilerOptions?.paths && typeof j?.extends === 'string' && j.extends.startsWith('.')) {
      const base = [j.extends, `${j.extends}.json`]
        .map((x) => posix.join(dir, x))
        .find((x) => set.has(x));
      const parent = base && jsonLoose(read(base) || '');
      if (parent?.compilerOptions?.paths) {
        j = parent;
        at = posix.dirname(base) === '.' ? '' : posix.dirname(base);
      }
    }
    const ps = j?.compilerOptions?.paths || {};
    const baseUrl = posix.join(at, (j?.compilerOptions?.baseUrl || '.').replace(/^\.\/?/, ''));
    for (const [k, v] of Object.entries(ps)) {
      const from = k.replace(/\*$/, '');
      const to = String(v?.[0] || '')
        .replace(/^\.\//, '')
        .replace(/\*$/, '');
      out.push([from, posix.join(baseUrl === '.' ? '' : baseUrl, to)]);
    }
    return out;
  };
  const aliases = [];
  for (const tc of ['tsconfig.json', 'jsconfig.json'])
    if (set.has(tc)) aliases.push(...aliasesIn(tc));
  // A repo of several projects: each app's own tsconfig or jsconfig (apps/web/tsconfig.json) says what "@/…" means
  // for the files under it. Those are tried first, nearest folder first, before the top one.
  const nested = [];
  for (const p of all) {
    if (!/\/(tsconfig|jsconfig)\.json$/.test(p) || p.split('/').length > 6 || skipPath(p)) continue;
    if (TESTY.test(p) || DOCSY.test(p)) continue;
    const list = aliasesIn(p);
    if (list.length) nested.push({ dir: `${posix.dirname(p)}/`, list });
  }
  nested.sort((a, b) => b.dir.length - a.dir.length);
  if (!aliases.some((a) => a[0] === '@/'))
    aliases.push(
      ['@/', set.has('src') || all.some((p) => p.startsWith('src/')) ? 'src/' : ''],
      ['~/', all.some((p) => p.startsWith('src/')) ? 'src/' : ''],
    );
  aliases.sort(([a], [b]) => Number(!a) - Number(!b)); // try catch-all paths last

  /** the file a path without its ending means: x → x.ts, x/index.ts … @param {string} base */
  const tryJs = (base) => {
    for (const e of JS_EXT) {
      const c = base + e;
      if (set.has(c)) return c;
    }
    const stripped = base.replace(/\.(js|jsx|mjs|cjs)$/, ''); // TS imports "./x.js" meaning x.ts
    for (const e of JS_EXT) {
      const c = stripped + e;
      if (set.has(c)) return c;
    }
    return null;
  };
  // The repo's own packages (a workspace: packages/ui is named "@acme/ui" in its package.json, and the apps import
  // it by that name). Each name is mapped to its folder and the file it starts from, so those imports are followed
  // into the repo and not listed as outside libraries. Packages inside tests, examples and docs are left out: a
  // fixture can be named after a real library.
  const workspace = [];
  for (const p of all) {
    if (!/\/package\.json$/.test(p) || p.split('/').length > 6) continue;
    if (skipPath(p) || TESTY.test(p) || DOCSY.test(p)) continue;
    const j = jsonLoose(read(p) || '');
    if (!j || typeof j.name !== 'string' || !j.name || workspace.some((w) => w.name === j.name))
      continue;
    const exported = j.exports && (typeof j.exports === 'string' ? j.exports : j.exports['.']);
    const starts = [j.source, j.types, j.typings, j.module, j.main]
      .concat(
        typeof exported === 'string'
          ? [exported]
          : exported && typeof exported === 'object'
            ? [exported.source, exported.types, exported.import, exported.default, exported.require]
            : [],
      )
      .filter((x) => typeof x === 'string');
    workspace.push({ name: j.name, dir: posix.dirname(p), starts });
  }
  workspace.sort((a, b) => b.name.length - a.name.length);
  /** @param {string} spec @returns {string | null} a file, '' (this repo's, but no file found), or null (not this repo's) */
  const fromWorkspace = (spec) => {
    const pkg = workspace.find((w) => spec === w.name || spec.startsWith(`${w.name}/`));
    if (!pkg) return null;
    const sub = spec.slice(pkg.name.length + 1);
    if (sub) return tryJs(posix.join(pkg.dir, sub)) || tryJs(posix.join(pkg.dir, 'src', sub)) || '';
    for (const start of pkg.starts) {
      const at = posix.join(pkg.dir, start);
      // a built file that isn't in the repo (dist/index.js) stands for the source it's built from
      const found =
        tryJs(at) ||
        tryJs(at.replace(/\.d\.ts$/, '')) ||
        tryJs(
          posix.join(
            pkg.dir,
            start
              .replace(/^\.\//, '')
              .replace(/^(dist|build|lib|out)\//, 'src/')
              .replace(/\.d\.ts$|\.[cm]?js$/, ''),
          ),
        );
      if (found) return found;
    }
    return tryJs(posix.join(pkg.dir, 'src/index')) || tryJs(posix.join(pkg.dir, 'index')) || '';
  };
  // (imports are looked up among every file in the project, not only the ones in the sample: a file outside the
  // sample is still this project's own, never an outside library)
  const resolveJs = (from, spec) => {
    let base = null;
    let catchAll = false;
    if (spec.startsWith('.')) base = posix.join(posix.dirname(from), spec);
    else {
      for (const config of nested) {
        if (!from.startsWith(config.dir)) continue;
        for (const [a, to] of config.list) {
          const found = a && spec.startsWith(a) && tryJs(posix.join(to, spec.slice(a.length)));
          if (found) return found;
        }
      }
      for (const [a, to] of aliases)
        if (spec.startsWith(a)) {
          base = posix.join(to, spec.slice(a.length));
          catchAll = a === '';
          break;
        }
    }
    if (base == null) return fromWorkspace(spec);
    const found = tryJs(base);
    if (found) return found;
    return catchAll ? fromWorkspace(spec) : '';
  };
  const pyRoots = ['', 'src/', 'app/'];
  // A repo of several projects (a monorepo: apps/api/src/myapp, packages/common/src/common) has a Python project
  // wherever a pyproject.toml, setup.py or setup.cfg is, and its packages sit in that folder or its src/
  const projectRoots = [];
  for (const p of all) {
    const m = /^(.+\/)(?:pyproject\.toml|setup\.py|setup\.cfg)$/.exec(p);
    if (!m) continue;
    for (const r of [m[1], `${m[1]}src/`])
      if (!pyRoots.includes(r) && !projectRoots.includes(r)) projectRoots.push(r);
  }
  const resolvePy = (from, mod, names) => {
    const out = [];
    // the project the file is in comes first (two apps can each have a package called "app"), then the top, then
    // the other projects (an app importing the repo's shared package)
    const roots = projectRoots.length
      ? [
          ...projectRoots.filter((r) => from.startsWith(r)).sort((a, b) => b.length - a.length),
          ...pyRoots,
          ...projectRoots.filter((r) => !from.startsWith(r)),
        ]
      : pyRoots;
    const tryMod = (moduleName, dir) => {
      const rel = moduleName.replace(/\./g, '/');
      for (const r of dir != null ? [dir] : roots) {
        const b = r ? posix.join(r, rel) : rel;
        if (set.has(`${b}.py`)) return `${b}.py`;
        if (set.has(`${b}/__init__.py`)) return `${b}/__init__.py`;
      }
      return null;
    };
    if (mod.startsWith('.')) {
      const dots = /^\.+/.exec(mod)[0].length;
      let dir = posix.dirname(from);
      for (let i = 1; i < dots; i++) dir = posix.dirname(dir);
      if (dir === '.') dir = '';
      const rest = mod.slice(dots);
      if (rest) {
        const r = tryMod(rest, dir);
        if (r) out.push(r);
      } else
        for (const n of names) {
          const r = tryMod(n, dir);
          if (r) out.push(r);
        }
      return { files: out, ext: null };
    }
    const found =
      tryMod(mod) || (names.length ? names.map((n) => tryMod(`${mod}.${n}`)).find(Boolean) : null);
    if (found) return { files: [found], ext: null };
    // a sibling module in the same folder (scripts often import each other by bare name)
    const sib = tryMod(mod, posix.dirname(from) === '.' ? '' : posix.dirname(from));
    if (sib) return { files: [sib], ext: null };
    const top = mod.split('.')[0];
    if (PY_STD.has(top)) return { files: [], ext: null };
    return { files: [], ext: PY_ALIAS[top] || top };
  };
  // every Go module in the repo (a go.mod at the top, or one per service: services/api/go.mod), longest name first
  const goModules = [];
  for (const p of all) {
    if (!/(^|\/)go\.mod$/.test(p) || p.split('/').length > 6 || skipPath(p)) continue;
    const name = /^module\s+(\S+)/m.exec(read(p) || '')?.[1];
    if (name) goModules.push({ name, dir: posix.dirname(p) === '.' ? '' : posix.dirname(p) });
  }
  goModules.sort((a, b) => b.name.length - a.name.length);
  const dirFiles = new Map();
  for (const f of files)
    if (f.lang === 'Go') {
      const d = posix.dirname(f.p);
      if (!dirFiles.has(d)) dirFiles.set(d, []);
      dirFiles.get(d).push(f.p);
    }
  // a Go folder's package: its name, which of its files declares each top-level name, and the file that stands for
  // it when an import of it shows none of its names (a blank import, or only methods)
  const goPackages = new Map();
  const goCodes = new Map();
  /** a map file's Go code without comments and strings, worked out once @param {string} p @param {string} [text] */
  const goCodeOf = (p, text) => {
    if (!goCodes.has(p)) goCodes.set(p, goCode(text ?? (files[idx.get(p)]._t || read(p) || '')));
    return goCodes.get(p);
  };
  /** @param {string} dir */
  const goPackage = (dir) => {
    if (goPackages.has(dir)) return goPackages.get(dir);
    const paths = dirFiles.get(dir) || [];
    const notTests = paths.filter((p) => !p.endsWith('_test.go'));
    let pkg = null;
    const names = new Map();
    for (const p of notTests) {
      const code = goCodeOf(p);
      pkg = pkg || /^package\s+(\w+)/m.exec(code)?.[1] || null;
      for (const n of goDeclared(code)) {
        if (!names.has(n)) names.set(n, []);
        names.get(n).push(p);
      }
    }
    const found = paths.length ? { pkg, names, standIn: notTests[0] || paths[0] } : null;
    goPackages.set(dir, found);
    return found;
  };

  /** what one file imports: this project's files (paths) and outside libraries @param {{ p: string, lang: string | null }} file @param {string} text */
  const importsOf = (file, text) => {
    const imp = new Set(),
      ext = new Set();
    if (['TypeScript', 'JavaScript', 'Vue', 'Svelte', 'Astro'].includes(file.lang)) {
      let match;
      JS_RX.lastIndex = 0;
      while ((match = JS_RX.exec(text))) {
        const spec = match[1] || match[2] || match[3];
        if (!spec) continue;
        const resolved = resolveJs(file.p, spec);
        if (resolved) imp.add(resolved);
        else if (resolved === null && !spec.startsWith('.') && !spec.startsWith('/')) {
          if (spec.startsWith('node:') || NODE_BUILTIN.has(spec.split('/')[0])) continue;
          const pkg = spec.startsWith('@')
            ? spec.split('/').slice(0, 2).join('/')
            : spec.split('/')[0];
          if (pkg && !/^[$~#]/.test(pkg)) ext.add(pkg);
        }
      }
    } else if (file.lang === 'Python') {
      let match;
      PY_RX.lastIndex = 0;
      while ((match = PY_RX.exec(text))) {
        if (match[1]) {
          const names = (match[2] || match[3] || '')
            .split(/[,\s()]+/)
            .filter((x) => x && x !== '*' && x !== 'as');
          const resolved = resolvePy(file.p, match[1], names);
          resolved.files.forEach((x) => imp.add(x));
          if (resolved.ext) ext.add(resolved.ext);
        } else if (match[4])
          for (const part of match[4].split(',')) {
            const mod = part.trim().split(/\s+/)[0];
            if (!mod) continue;
            const r = resolvePy(file.p, mod, []);
            r.files.forEach((x) => imp.add(x));
            if (r.ext) ext.add(r.ext);
          }
      }
    } else if (file.lang === 'Go') {
      // Go imports a folder, not a file, so which file is used shows in the code: `gin.Context` is the file of
      // the gin folder that declares Context. And a package's own files use each other's names with no import.
      const code = idx.has(file.p) ? goCodeOf(file.p, text) : goCode(text);
      const ownPackage = goPackage(posix.dirname(file.p));
      const ownPkgName = /^package\s+(\w+)/m.exec(code)?.[1];
      /** @type {[string | undefined, string][]} what it imports: [its own name for it, if any, path] */
      const imports = [];
      let match;
      GO_RX.lastIndex = 0;
      while ((match = GO_RX.exec(text)))
        if (match[3]) imports.push([match[2], match[3]]);
        else
          for (const line of (match[1] || '').matchAll(GO_IMPORT_LINE))
            imports.push([line[1], line[2]]);
      // this repo's packages it imports, and the name each goes by in this file
      const repoImports = [];
      // names that mean something else in this file: what it calls its imports (`json` for encoding/json, beside
      // a build-tagged twin's `var json`), what it makes a local variable of (`tracer := ...` beside a type called
      // tracer), and what it declares itself (a build-tagged twin declares it too)
      const locals = new Set([ownPkgName]);
      for (const [alias, importPath] of imports) {
        const mod = goModules.find(
          (m) => importPath === m.name || importPath.startsWith(`${m.name}/`),
        );
        if (mod) {
          const dir = posix.join(mod.dir, importPath.slice(mod.name.length + 1));
          const imported = goPackage(dir === '' ? '.' : dir);
          if (!imported) continue;
          repoImports.push({ imported, nameHere: alias || imported.pkg });
          locals.add(alias || imported.pkg || '');
        } else {
          if (importPath.includes('.')) ext.add(importPath.split('/').slice(0, 3).join('/'));
          const lastPart =
            importPath
              .split('/')
              .filter((part) => !/^v\d+$/.test(part))
              .pop() || '';
          locals.add(alias || lastPart.replace(/\.v\d+$/, '').replace(/^go-|-go$/g, ''));
        }
      }
      if (ownPackage && ownPkgName && ownPkgName === ownPackage.pkg) {
        for (const m of code.matchAll(GO_LOCAL))
          m[2].split(',').forEach((n) => locals.add(n.trim()));
        for (const m of code.matchAll(GO_NAME)) {
          const declaredIn = ownPackage.names.get(m[2]);
          if (declaredIn && !locals.has(m[2]) && !declaredIn.includes(file.p))
            declaredIn.forEach((p) => imp.add(p));
        }
      }
      for (const { imported, nameHere } of repoImports) {
        let named = false;
        if (nameHere && nameHere !== '_') {
          const uses =
            nameHere === '.'
              ? new RegExp(`${GO_NOT_FIELD}([A-Z]\\w*)`, 'g')
              : new RegExp(`${GO_NOT_FIELD}${nameHere}\\.([A-Z]\\w*)`, 'g');
          for (const m of code.matchAll(uses))
            for (const p of imported.names.get(m[2]) || []) {
              imp.add(p);
              named = true;
            }
        }
        // (an import that shows none of its names, like a blank one: the package's first file stands for it)
        if (!named) imp.add(imported.standIn);
      }
    }
    imp.delete(file.p);
    return { imp, ext };
  };
  for (const file of files) {
    if (!file._t) continue;
    const { imp, ext } = importsOf(file, file._t);
    file.imp = [...imp].map((p) => idx.get(p)).filter((x) => x != null);
    file.ext = [...ext].slice(0, 30);
  }

  // in-degree, entry points
  const inDeg = new Array(files.length).fill(0);
  files.forEach((f) =>
    f.imp.forEach((j) => {
      inDeg[j]++;
    }),
  );
  // A big project: the map shows a sample, but "what uses this file" shouldn't depend on which files made the
  // sample. So every other code file's imports are read too (only its imports: it isn't drawn or described), and
  // each sampled file learns how many more files use it (more) and the first few of them (by).
  const followed = { read: 0, of: 0 };
  if (of > files.length) {
    const rest = all.filter(
      (p) => !idx.has(p) && FOLLOWED.has(langOf(p)) && !skipPath(p) && !MADE_BY_TOOL.test(p),
    );
    followed.of = rest.length;
    const until = Date.now() + FOLLOW_MS;
    let chars = 0;
    for (const p of rest) {
      if (chars > FOLLOW_CHARS || Date.now() > until) break;
      const text = read(p);
      if (text == null) continue;
      chars += text.length;
      followed.read++;
      for (const target of importsOf({ p, lang: langOf(p) }, text).imp) {
        const j = idx.get(target);
        if (j == null) continue;
        inDeg[j]++;
        const file = files[j];
        file.more = (file.more || 0) + 1;
        if (!file.by) file.by = [];
        if (file.by.length < 24) file.by.push(p);
      }
    }
  }
  files.forEach((f, i) => {
    f.used = inDeg[i];
  });

  // ------------------------------------------------------------ manifests
  const sig = {
    npm: {},
    pip: [],
    go: [],
    gem: [],
    cargo: [],
    composer: [],
    env: [],
    dock: [],
    prisma: [],
    scripts: {},
    pkgName: '',
    bins: [],
    mains: [],
  };
  for (const file of files) {
    const name = file.p.split('/').pop();
    const depth = file.p.split('/').length;
    // examples/, tests/ and copied-in projects' manifests aren't the app's own stack
    if (file.sub === 'docs' || file.sub === 'tests' || file.vendored) continue;
    if (name === 'package.json' && depth <= 4) {
      const j = jsonLoose(read(file.p) || '');
      if (!j) continue;
      for (const [k, v] of Object.entries({
        ...(j.dependencies || {}),
        ...(j.peerDependencies || {}),
      }))
        sig.npm[k] = sig.npm[k] || { v: String(v), dev: false, where: file.p };
      for (const [k, v] of Object.entries(j.devDependencies || {}))
        sig.npm[k] = sig.npm[k] || { v: String(v), dev: true, where: file.p };
      if (depth === 1) {
        sig.scripts = j.scripts || {};
        sig.pkgName = j.name || '';
        sig.pkgDesc = j.description || '';
        if (j.main) sig.mains.push(String(j.main).replace(/^\.\//, ''));
        if (j.bin)
          sig.bins.push(
            ...(typeof j.bin === 'string' ? [j.bin] : Object.values(j.bin)).map((b) =>
              String(b).replace(/^\.\//, ''),
            ),
          );
      }
    }
    if (/^requirements.*\.txt$/.test(name))
      for (const l of (read(file.p) || '').split('\n')) {
        const m = /^\s*([A-Za-z0-9][\w.-]*)/.exec(l);
        if (m && !l.trim().startsWith('#') && !l.trim().startsWith('-'))
          sig.pip.push(m[1].toLowerCase());
      }
    if (name === 'pyproject.toml' || name === 'Pipfile' || name === 'setup.py') {
      const text = read(file.p) || '';
      for (const arr of text.matchAll(
        /(?:dependencies|requires|install_requires|dev)\s*=\s*\[([\s\S]*?)\]/g,
      ))
        for (const m of arr[1].matchAll(/["']([A-Za-z][\w.-]*)/g))
          if (m[1].length > 1) sig.pip.push(m[1].toLowerCase());
      const poetry =
        /\[tool\.poetry\.(?:dev-)?dependencies\]([\s\S]*?)(\n\[|$)/.exec(text)?.[1] || '';
      for (const m of poetry.matchAll(/^([A-Za-z][\w.-]*)\s*=/gm)) sig.pip.push(m[1].toLowerCase());
      const pipfile = /\[(?:dev-)?packages\]([\s\S]*?)(\n\[|$)/.exec(text)?.[1] || '';
      for (const m of pipfile.matchAll(/^([A-Za-z][\w.-]*)\s*=/gm))
        sig.pip.push(m[1].toLowerCase());
    }
    if (name === 'go.mod')
      for (const m of (read(file.p) || '').matchAll(
        /^\s*(?:require\s+)?([\w.-]+\.[\w.-]+\/[\w.\-/]+)\s+v/gm,
      ))
        sig.go.push(m[1]);
    if (name === 'Gemfile')
      for (const m of (read(file.p) || '').matchAll(/^\s*gem\s+['"]([\w-]+)['"]/gm))
        sig.gem.push(m[1]);
    if (name === 'Cargo.toml') {
      const t = read(file.p) || '';
      for (const [, deps] of t.matchAll(
        /(?:^|\n)[ \t]*\[(?:dev-)?dependencies\]([\s\S]*?)(?=\n[ \t]*\[|$)/g,
      ))
        for (const m of deps.matchAll(/^[ \t]*([\w-]+)[ \t]*=/gm)) sig.cargo.push(m[1]);
    }
    if (name === 'composer.json') {
      const j = jsonLoose(read(file.p) || '');
      sig.composer.push(...Object.keys(j?.require || {}));
    }
    if (/^\.env\.(example|sample|local\.example|template)$|^env\.example$/.test(name))
      for (const m of (read(file.p) || '').matchAll(/^\s*([A-Z][A-Z0-9_]+)\s*=/gm))
        sig.env.push(m[1]);
    if (/^(docker-)?compose.*\.ya?ml$/.test(name))
      for (const m of (read(file.p) || '').matchAll(/image:\s*["']?([\w.\-/]+)/g))
        sig.dock.push(m[1].split('/').pop());
    if (name === 'Dockerfile')
      for (const m of (read(file.p) || '').matchAll(/^FROM\s+([\w.\-/]+)/gm))
        sig.dock.push(m[1].split('/').pop());
    if (/\.prisma$/.test(name))
      for (const m of (read(file.p) || '').matchAll(/provider\s*=\s*"(\w+)"/g))
        sig.prisma.push(m[1]);
  }
  // env keys used in code even without an .env.example (not in tests, whose sample code would count as the project's)
  const envSeen = new Set(sig.env);
  for (const f of files)
    if (f._t && f.sub !== 'tests' && !f.vendored)
      for (const m of f._t.matchAll(
        /(?:process\.env\.|import\.meta\.env\.|os\.environ(?:\.get)?\(\s*["']|os\.getenv\(\s*["']|getenv\(\s*["'])([A-Z][A-Z0-9_]{2,})/g,
      ))
        envSeen.add(m[1]);
  sig.env = [...envSeen].slice(0, 120);
  sig.pip = [...new Set(sig.pip)];

  // A layer needs evidence: an .html file or a cmd/ folder alone doesn't make a command-line tool a website with a
  // server. Without a UI tool, UI-only file types or enough screen files, "what you see" goes; without a server or
  // bot tool or a few real route and handler files, so do "doors to the outside". What's left is drawn by folder.
  // A tool counts when a manifest lists it or the project's own files import it (a Flask app with no
  // requirements.txt is still a Flask app).
  const own = files.filter((f) => f.lang && f.layer !== 'support' && !f.vendored);
  const tiny = own.length <= 8;
  const deps = new Set([
    ...Object.keys(sig.npm),
    ...sig.pip,
    ...sig.gem,
    ...sig.cargo,
    ...sig.composer,
    ...own.flatMap((f) => f.ext),
  ]);
  // Go modules match by whole path segments: github.com/labstack/echo/v4 is echo, echo-contrib isn't
  const goDeps = [...sig.go, ...own.filter((f) => f.lang === 'Go').flatMap((f) => f.ext)];
  const anyDep = (list) =>
    list.some((d) => deps.has(d) || goDeps.some((g) => g === d || g.startsWith(`${d}/`)));
  const uiFiles = own.filter((f) => f.layer === 'ui');
  const uiOk =
    anyDep(UI_DEPS) ||
    uiFiles.some((f) => /\.(jsx|tsx|vue|svelte|astro)$/.test(f.p)) ||
    (uiFiles.length >= 2 && uiFiles.length >= own.length * 0.1) ||
    // a one-page site: index.html at the top of a tiny project, or pages making up half of a small one
    (tiny && uiFiles.some((f) => /^index\.html?$/i.test(f.p))) ||
    (own.length <= 12 && uiFiles.length >= own.length / 2);
  if (!uiOk)
    for (const f of uiFiles) {
      if (/\.(html?|css|scss|sass|less)$/.test(f.p)) [f.layer, f.sub] = ['support', 'assets'];
      else f.layer = 'logic';
    }
  const serverFiles = own.filter((f) => f.layer === 'server');
  const doors = serverFiles.filter((f) => {
    const parts = segs(f.p);
    return parts.slice(0, -1).some((d) => DOOR_D.has(d)) || DOOR_NAME.test(parts[parts.length - 1]);
  });
  // a server written with only the language's own library (Go's net/http, Node's http) is seen by what it calls,
  // where a program starts or in a tiny project: a command-line tool with a --listen option isn't a web server
  const START =
    /^(cmd\/[^/]+\/)?main\.go$|^(server|index|app|main)\.[cm]?[jt]s$|^(app|main|server)\.py$/;
  const serves = own.some((f) => f._t && SERVES.test(f._t) && (tiny || START.test(f.p)));
  const serverOk =
    anyDep(SERVER_DEPS) || serves || doors.length >= 2 || (tiny && doors.length >= 1);
  if (!serverOk) for (const f of serverFiles) f.layer = 'logic';

  // entry points: the files you'd open first
  const ENTRY =
    /^(index\.html|src\/(main|index|app)\.[cm]?[jt]sx?|src\/app\/(page|layout)\.[jt]sx?|app\/(page|layout)\.[jt]sx?|pages\/(index|_app)\.[jt]sx?|src\/pages\/(index|_app)\.[jt]sx?|main\.py|app\.py|manage\.py|bot\.py|server\.[cm]?[jt]s|index\.[cm]?[jt]s|main\.go|cmd\/[^/]+\/main\.go|src\/main\.rs|src\/lib\.rs|src\/App\.(vue|svelte|[jt]sx?)|electron\/main\.[cm]?[jt]s|src\/routes\/\+page\.svelte|src\/[\w-]+\/__main__\.py|[\w-]+\/__main__\.py)$/;
  const entries = new Set([...sig.mains, ...sig.bins].filter((p) => idx.has(p)));
  for (const f of files) if (ENTRY.test(f.p)) entries.add(f.p);
  for (const s of Object.values(sig.scripts))
    for (const m of String(s).matchAll(/([\w./-]+\.(?:[cm]?[jt]s|py))/g))
      if (idx.has(m[1].replace(/^\.\//, ''))) entries.add(m[1].replace(/^\.\//, ''));
  files.forEach((f) => {
    if (entries.has(f.p)) f.entry = true;
  });

  // readme
  const readmeP = all.find((p) => /^readme(\.md|\.markdown|\.rst|\.txt)?$/i.test(p));
  const readme = readmeP ? (read(readmeP) || '').slice(0, 7000) : '';

  // languages by lines (code only)
  const langs = {};
  for (const f of files)
    if (f.lang && f.sub !== 'docs' && !f.vendored) langs[f.lang] = (langs[f.lang] || 0) + f.lines;

  // cycles (a ↔ b)
  const cycles = [];
  files.forEach((f, i) =>
    f.imp.forEach((j) => {
      if (j > i && files[j].imp.includes(i)) cycles.push([i, j]);
    }),
  );

  // short heads of the most telling files for the model (entries, hubs, biggest per layer)
  const pick = new Set();
  files
    .filter((f) => f.entry)
    .slice(0, 5)
    .forEach((f) => pick.add(f.p));
  [...files]
    .filter((f) => f.lang)
    .sort((a, b) => b.used - a.used)
    .slice(0, 5)
    .forEach((f) => f.used > 1 && pick.add(f.p));
  for (const layer of ['server', 'data', 'ui', 'logic'])
    [...files]
      .filter((f) => f.layer === layer && f.lang && !/\.(css|scss|html)$/.test(f.p))
      .sort((a, b) => b.lines - a.lines)
      .slice(0, 2)
      .forEach((f) => pick.add(f.p));
  const heads = [...pick].slice(0, 14).map((p) => {
    const f = files[idx.get(p)];
    return { p, head: (f._t || '').split('\n').slice(0, 70).join('\n').slice(0, 3200) };
  });

  for (const f of files) delete f._t;
  return {
    root,
    name,
    files,
    langs,
    sig,
    readme,
    readmeP,
    heads,
    cycles,
    assets,
    assetBytes,
    totals: {
      files: files.length,
      lines: files.reduce((a, f) => a + (f.lang ? f.lines : 0), 0),
      code: files.filter((f) => f.lang).length,
    },
    analyzedAt: Date.now(),
    v: ANALYSIS_VERSION,
    readOf: of,
    // (a big project) how many files outside the sample had their imports followed, of how many there are
    ...(followed.read ? { followed: followed.read, followedOf: followed.of } : {}),
  };
}

// --------------------------------------------------------------------------- search, file lists, sizes
// Which files actually talk about this? A plain word search through the project's files (no AI), so a question like
// "where does it copy the last answer" finds the message components even when no file is called "copy".
// code files worth searching: every language Bento reads, but pages and styles
const SEARCH_CODE = new RegExp(
  `\\.(${Object.keys(LANG)
    .filter((ext) => !['HTML', 'CSS'].includes(LANG[ext]))
    .join('|')})$`,
  'i',
);
const SEARCH_NOISE =
  /(^|\/)(__tests__|tests?|spec|specs|e2e|evals?|fixtures?|__mocks__|mocks?|testing|examples?|docs?|stories|benchmarks?|dist[\w-]*|build|out|vendor|pyodide)(\/|$)|\.(test|spec|stories|d|min)\.[a-z]+$/i;
/**
 * Which files talk about these words, best first.
 * @param {string[]} all @param {string[]} ws
 * @param {(path: string) => string | null} read a file's text (null to skip it)
 */
function searchFiles(all, ws, read) {
  // every code file in the project, not just the ones Bento analysed (big projects have more than it reads)
  const out = [];
  for (const item of all
    .filter((p) => SEARCH_CODE.test(p) && !SEARCH_NOISE.test(p))
    .slice(0, 12000)) {
    const text = read(item)?.toLowerCase();
    if (text == null) continue;
    // a bundled or minified file (very long lines) is built from other code, not written by the project
    if (text.length > 20000 && text.length / (text.split('\n').length || 1) > 400) continue;
    const name = item.toLowerCase().split('/').pop();
    let score = 0,
      kinds = 0,
      first = -1;
    const words = [];
    for (const w of ws) {
      let i = text.indexOf(w),
        hits = 0;
      while (i >= 0 && hits < 25) {
        if (first < 0 || i < first) first = i;
        hits++;
        i = text.indexOf(w, i + w.length);
      }
      if (hits) {
        kinds++;
        score += 1 + Math.log2(1 + hits);
        words.push(w);
      }
      if (name.includes(w)) score += 10; // a file named after the thing is usually the place
    }
    if (kinds) out.push({ p: item, score: score * (1 + 0.35 * (kinds - 1)), at: first, words });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 30);
}

module.exports = {
  ANALYSIS_VERSION,
  READS_IMPORTS,
  analyzeFiles,
  declaredEntries,
  entryCandidates,
  fetchFirst,
  gatherFiles,
  isVendored,
  pickFiles,
  searchFiles,
  skipName,
};
