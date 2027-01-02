// Static analysis checks on a tiny fake project: layers, import resolution, entry points, manifests.
// node test/atlas.test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { analyze } = require('../electron/atlas.cjs');
const { detectStack } = await import('../src/atlas/analyze.js');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bento-atlas-'));
const put = (p, s) => {
  fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true });
  fs.writeFileSync(path.join(root, p), s);
};
put(
  'package.json',
  JSON.stringify({
    name: 'demo',
    dependencies: { next: '14', react: '18', stripe: '14', '@prisma/client': '5' },
    devDependencies: { vitest: '1' },
  }),
);
put(
  'tsconfig.json',
  JSON.stringify({ compilerOptions: { paths: { '*': ['./src/*'], '@/*': ['./src/*'] } } }),
);
put('src/start.ts', "import 'lib/utils';\nimport '@prisma/client/runtime';\n");
put(
  'Cargo.toml',
  '[dev-dependencies]\ncriterion = "0.5"\n\n[dependencies]\nserde = "1"\n\n[build-dependencies]\ncc = "1"\n',
);
put(
  'src/app/page.tsx',
  "import { Button } from '@/components/button';\nimport { getPosts } from '../lib/db';\nexport default function Page() { return <Button /> }\n",
);
put(
  'src/components/button.tsx',
  "import { cn } from '@/lib/utils';\nexport function Button() { return <button className={cn('a')} /> }\n",
);
put('src/lib/utils.ts', 'export const cn = (...a) => a.join(" ");\n');
put(
  'src/lib/db.ts',
  "import { PrismaClient } from '@prisma/client';\nexport const getPosts = () => new PrismaClient();\n",
);
put(
  'src/app/api/pay/route.ts',
  "import Stripe from 'stripe';\nimport { cn } from '@/lib/utils';\nexport async function POST() { return new Stripe(process.env.STRIPE_SECRET_KEY) }\n",
);
put('prisma/schema.prisma', 'datasource db { provider = "postgresql" }\n');
put('tools/report.py', 'from helpers import fmt\nimport requests\nprint(fmt(1))\n');
put('tools/helpers.py', 'def fmt(x):\n    return str(x)\n');
put('src/lib/utils.test.ts', "import { cn } from './utils';\n");
put(
  'website/package.json',
  JSON.stringify({
    name: 'docs',
    devDependencies: { '@docusaurus/core': '3', 'styled-components': '6' },
  }),
);
put(
  'website/src/pages/index.js',
  "import styled from 'styled-components';\nexport default () => null;\n",
);
// a test whose sample code mentions a tool the project doesn't use (as Bento's own analyzer test does)
put(
  'test/samples.test.mjs',
  'const sample = "import { createClient } from \'@supabase/supabase-js\';\\nconst url = process.env.SUPABASE_URL;";\n',
);
put('LICENSE', 'MIT');
put('README.md', '# demo');

const F = analyze(root, { name: 'demo' });
const by = Object.fromEntries(F.files.map((f) => [f.p, f]));
const idx = new Map(F.files.map((f, i) => [f.p, i]));
const imports = (p) => by[p].imp.map((i) => F.files[i].p).sort();
let fail = 0;
const check = (name, ok, got) => {
  if (!ok) fail++;
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : ` → ${JSON.stringify(got)}`}`);
};

check('page is UI', by['src/app/page.tsx'].layer === 'ui', by['src/app/page.tsx'].layer);
check(
  'api route is a door to the outside',
  by['src/app/api/pay/route.ts'].layer === 'server',
  by['src/app/api/pay/route.ts'].layer,
);
check('db helper is memory', by['src/lib/db.ts'].layer === 'data', by['src/lib/db.ts'].layer);
check(
  'test file is backstage',
  by['src/lib/utils.test.ts'].layer === 'support',
  by['src/lib/utils.test.ts'].layer,
);
check('LICENSE is backstage', by['LICENSE'].layer === 'support', by['LICENSE'].layer);
check(
  'alias @/ resolves',
  imports('src/app/page.tsx').includes('src/components/button.tsx'),
  imports('src/app/page.tsx'),
);
check(
  'relative import resolves',
  imports('src/app/page.tsx').includes('src/lib/db.ts'),
  imports('src/app/page.tsx'),
);
check('utils used by 4 files', by['src/lib/utils.ts'].used === 4, by['src/lib/utils.ts'].used);
check('catch-all resolves local files', imports('src/start.ts').includes('src/lib/utils.ts'));
check(
  'catch-all preserves external scoped package imports',
  by['src/start.ts'].ext.includes('@prisma/client'),
  by['src/start.ts'].ext,
);
check(
  'Cargo reads both dependency sections when dev-dependencies comes first',
  [...F.sig.cargo].sort().join() === 'criterion,serde',
  F.sig.cargo,
);
check(
  'python sibling import resolves',
  imports('tools/report.py').includes('tools/helpers.py'),
  imports('tools/report.py'),
);
check(
  'outside packages recorded',
  by['src/app/api/pay/route.ts'].ext.includes('stripe') &&
    by['tools/report.py'].ext.includes('requests'),
  [by['src/app/api/pay/route.ts'].ext, by['tools/report.py'].ext],
);
check('entry point found', by['src/app/page.tsx'].entry === true, by['src/app/page.tsx'].entry);
check('env key found', F.sig.env.includes('STRIPE_SECRET_KEY'), F.sig.env);
const stack = detectStack(F).map((s) => s.id);
for (const id of ['next', 'react', 'stripe', 'prisma', 'postgres', 'vitest'])
  check(`detects ${id}`, stack.includes(id), stack);
check(
  'a tool only in a test’s sample code is not the project’s',
  !stack.includes('supabase'),
  stack,
);
check('env keys in tests are not the project’s', !F.sig.env.includes('SUPABASE_URL'), F.sig.env);
const stripe = detectStack(F).find((s) => s.id === 'stripe');
check(
  'stripe linked to the file that uses it',
  stripe.used.includes(idx.get('src/app/api/pay/route.ts')),
  stripe.used,
);

fs.rmSync(root, { recursive: true, force: true });
{
  const st = detectStack(F);
  const sc = st.find((x) => x.id === 'styled');
  check(
    'docs-site-only tool is set aside',
    sc?.side && sc.workshop,
    sc && { side: sc.side, ev: sc.evidence },
  );
  check('real tools are not set aside', !st.find((x) => x.id === 'stripe')?.side);
}
// asking about a project: which files get read, and what the tutor is shown
{
  const { pickFiles, excerpt, lessonLanguage, buildLanguage, answerAboutProject, definedNames } =
    await import('../src/atlas/questions.js');
  const picked = pickFiles([
    { p: 'src/a/one.js', score: 5, words: ['claude'] },
    { p: 'src/a/two.js', score: 4.9, words: ['claude'] },
    { p: 'src/a/three.js', score: 4.8, words: ['claude'] },
    { p: 'src/b/codex.js', score: 2, words: ['codex'] },
  ]).map((x) => x.p);
  check(
    'a question naming two things reads a file for each, and at most 2 from one folder',
    picked.join() === 'src/a/one.js,src/b/codex.js,src/a/two.js',
    picked.join(),
  );
  const long = 'some line\n'.repeat(400) + 'THE MATCH\n' + 'more\n'.repeat(10);
  check(
    'a file excerpt starts near where the words were found',
    /from character/.test(excerpt('f.js', long, 4000)) &&
      excerpt('f.js', long, 4000).includes('THE MATCH'),
  );
  check(
    'lessons about a project pick its language',
    lessonLanguage({ langs: { Python: 9 }, files: [] }) === 'python' &&
      lessonLanguage({ langs: { Python: 9, TypeScript: 1 }, files: [] }) === 'javascript' &&
      buildLanguage({ langs: { TypeScript: 9 }, files: [] }) === 'typescript',
  );
  check(
    'the telling names in a file leave out ones every project has',
    definedNames('a.py', 'def main():\n  pass\ndef parse_rows(x):\n  pass').join() === 'parse_rows',
  );
  const atlas = {
    key: 'me/demo',
    name: 'me/demo',
    src: { root: '/tmp/demo' },
    facts: { files: [{ p: 'src/pay.js', lang: 'JavaScript' }], langs: { JavaScript: 1 } },
  };
  let prompt = '';
  const answer = await answerAboutProject({
    quick: async (_model, p) => ((prompt = p), JSON.stringify({ answer: 'It charges cards.' })),
    model: 'm',
    level: 'student',
    atlas,
    question: 'how does paying work?',
    readFile: async () => 'export function charge() {}',
    search: async () => [{ p: 'src/pay.js', score: 3, words: ['paying'], at: 0 }],
    noAnswer: 'none',
  });
  check(
    'a project question is answered from the files that matched, shown to the tutor',
    answer.a === 'It charges cards.' &&
      answer.files.join() === 'src/pay.js' &&
      prompt.includes('--- src/pay.js ---\nexport function charge() {}'),
    JSON.stringify(answer),
  );
}
// a workspace: the repo's own packages are imported by name, and followed into the repo
{
  const { analyzeFiles } = require('../electron/atlas-core.cjs');
  const files = {
    'README.md': '# shop',
    'package.json': JSON.stringify({ name: 'shop', workspaces: ['apps/*', 'packages/*'] }),
    'packages/ui/package.json': JSON.stringify({ name: '@shop/ui', main: './dist/index.js' }),
    'packages/ui/src/index.ts': "export * from './button';\n",
    'packages/ui/src/button.tsx': 'export const Button = () => null;\n',
    'packages/lib/package.json': JSON.stringify({ name: '@shop/lib', main: 'index.ts' }),
    'packages/lib/index.ts': 'export const one = 1;\n',
    'packages/lib/money.ts': 'export const cents = (x: number) => x;\n',
    'packages/config/package.json': JSON.stringify({
      name: 'shop-config',
      exports: { '.': { types: './src/main.ts', default: './dist/main.js' } },
    }),
    'packages/config/src/main.ts': 'export const config = {};\n',
    'examples/demo/package.json': JSON.stringify({ name: 'zod' }),
    'examples/demo/index.ts': 'export const fake = 1;\n',
    'apps/web/package.json': JSON.stringify({
      name: 'web',
      dependencies: { '@shop/ui': 'workspace:*', zod: '3' },
    }),
    'apps/web/src/page.tsx':
      "import { Button } from '@shop/ui';\nimport { cents } from '@shop/lib/money';\nimport { one } from '@shop/lib';\nimport { config } from 'shop-config';\nimport { gone } from '@shop/lib/not-there';\nimport { z } from 'zod';\n",
  };
  const facts = analyzeFiles({
    all: Object.keys(files),
    read: (p) => files[p] ?? null,
    root: '/x/shop',
    name: 'shop',
  });
  const page = facts.files.find((f) => f.p === 'apps/web/src/page.tsx');
  const imports = page.imp.map((i) => facts.files[i].p).sort();
  check(
    'a workspace package is followed by its name: its main file (the source, when it points at a build), a file inside it, and its exports',
    imports.join() ===
      'packages/config/src/main.ts,packages/lib/index.ts,packages/lib/money.ts,packages/ui/src/index.ts',
    imports,
  );
  check(
    'so the repo’s own packages aren’t outside libraries, and a real library still is (even when an example is named after it)',
    page.ext.join() === 'zod',
    page.ext,
  );
}
// a repo of several projects: each app's own tsconfig says what "@/" means there, and each Go service has its go.mod
{
  const { analyzeFiles } = require('../electron/atlas-core.cjs');
  const files = {
    'README.md': '# many',
    'tsconfig.base.json': JSON.stringify({
      compilerOptions: { baseUrl: '.', paths: { '#shared/*': ['shared/src/*'] } },
    }),
    'shared/src/dates.ts': 'export const today = 1;\n',
    'apps/web/tsconfig.json': JSON.stringify({
      compilerOptions: { paths: { '@/*': ['./src/*'] } },
    }),
    'apps/web/src/lib/api.ts': 'export const api = 1;\n',
    'apps/web/src/page.tsx':
      "import { api } from '@/lib/api';\nimport { today } from '#shared/dates';\n",
    'apps/admin/tsconfig.json': JSON.stringify({
      compilerOptions: { baseUrl: 'src', paths: { '@/*': ['*'] } },
    }),
    'apps/admin/src/lib/api.ts': 'export const api = 2;\n',
    'apps/admin/src/page.tsx': "import { api } from '@/lib/api';\n",
    'apps/blog/tsconfig.json': JSON.stringify({ extends: '../../tsconfig.base.json' }),
    'apps/blog/page.tsx': "import { today } from '#shared/dates';\n",
    'services/api/go.mod': 'module example.com/shop/api\n\ngo 1.22\n',
    'services/api/main.go':
      'package main\n\nimport (\n\t"fmt"\n\t"example.com/shop/api/store"\n\t"example.com/shop/common/money"\n\t"github.com/gin-gonic/gin"\n)\n',
    'services/api/store/store_test.go': 'package store\n',
    'services/api/store/store.go': 'package store\n',
    'services/common/go.mod': 'module example.com/shop/common\n',
    'services/common/money/money.go': 'package money\n',
  };
  const facts = analyzeFiles({
    all: Object.keys(files).sort(),
    read: (p) => files[p] ?? null,
    root: '/x/many',
    name: 'many',
  });
  /** @param {string} p */
  const importsOf = (p) =>
    facts.files
      .find((f) => f.p === p)
      .imp.map((i) => facts.files[i].p)
      .sort();
  check(
    'each app’s own tsconfig says what “@/” means for its files',
    importsOf('apps/web/src/page.tsx').includes('apps/web/src/lib/api.ts') &&
      importsOf('apps/admin/src/page.tsx').join() === 'apps/admin/src/lib/api.ts',
    [importsOf('apps/web/src/page.tsx'), importsOf('apps/admin/src/page.tsx')],
  );
  check(
    'and paths a tsconfig gets from the one it extends are read from that file’s folder',
    importsOf('apps/blog/page.tsx').join() === 'shared/src/dates.ts',
    importsOf('apps/blog/page.tsx'),
  );
  const main = facts.files.find((f) => f.p === 'services/api/main.go');
  check(
    'a Go service below the top follows its own packages and the repo’s other modules',
    importsOf('services/api/main.go').join() ===
      'services/api/store/store.go,services/common/money/money.go' &&
      main.ext.join() === 'github.com/gin-gonic/gin',
    [importsOf('services/api/main.go'), main.ext],
  );
}
// Go imports a folder, not a file: the names a file uses say which files of the folder it uses
{
  const { analyzeFiles } = require('../electron/atlas-core.cjs');
  const files = {
    'go.mod': 'module example.com/shop\n',
    'cart/cart.go':
      'package cart\n\n// Cart holds an Item or more\ntype Cart struct{ Items []Item }\n\nfunc New() *Cart { return &Cart{} }\n',
    'cart/cart_test.go': 'package cart\n\nfunc TestNew() { cart := New(); _ = cart }\n',
    'cart/doc.go': '// Package cart keeps what you buy.\npackage cart\n',
    'cart/encode.go':
      'package cart\n\nimport "encoding/json"\n\nfunc Encode(c *Cart) { json.Marshal(c) }\n',
    'cart/item.go':
      'package cart\n\ntype (\n\tItem struct{ Price int }\n\tItems []Item\n)\n\nfunc total(items []Item) int { return 0 }\n',
    'cart/json.go': '//go:build !fast\n\npackage cart\n\nvar json = 1\n',
    'cart/json_fast.go': '//go:build fast\n\npackage cart\n\nvar json = 2\n',
    'cart/shadow.go': 'package cart\n\nfunc shadow() int { total := 3; return total }\n',
    'cart/sum.go': 'package cart\n\nfunc (c *Cart) Total() int { return total(c.Items) }\n',
    'shop/blank.go': 'package main\n\nimport _ "example.com/shop/cart"\n',
    'shop/main.go':
      'package main\n\nimport (\n\t"fmt"\n\tc "example.com/shop/cart"\n)\n\nfunc main() { fmt.Println(c.New(), "c.Item") }\n',
    'shop/pay.go':
      'package main\n\nimport "example.com/shop/cart"\n\nfunc pay(items ...cart.Item) {}\n',
  };
  const facts = analyzeFiles({
    all: Object.keys(files).sort(),
    read: (p) => files[p] ?? null,
    root: '/x/shop',
    name: 'shop',
  });
  /** @param {string} p */
  const importsOf = (p) =>
    facts.files
      .find((f) => f.p === p)
      .imp.map((i) => facts.files[i].p)
      .sort()
      .join();
  /** @param {string} p */
  const used = (p) => facts.files.find((f) => f.p === p).used;
  check(
    'a Go import counts for the files that declare the names used (by the name it’s imported as), not ones in a string',
    importsOf('shop/main.go') === 'cart/cart.go' && importsOf('shop/pay.go') === 'cart/item.go',
    [importsOf('shop/main.go'), importsOf('shop/pay.go')],
  );
  check(
    'a package’s files use each other with no import, but a local variable or an import’s name isn’t that',
    importsOf('cart/sum.go') === 'cart/cart.go,cart/item.go' &&
      importsOf('cart/encode.go') === 'cart/cart.go' &&
      importsOf('cart/shadow.go') === '' &&
      importsOf('cart/cart_test.go') === 'cart/cart.go',
    ['sum', 'encode', 'shadow', 'cart_test'].map((n) => importsOf(`cart/${n}.go`)),
  );
  check(
    'so a comment-only doc.go and two build-tagged twins aren’t used, and a blank import still links the package',
    used('cart/doc.go') === 0 &&
      used('cart/json.go') === 0 &&
      used('cart/json_fast.go') === 0 &&
      importsOf('shop/blank.go') === 'cart/cart.go',
    [used('cart/doc.go'), used('cart/json.go'), importsOf('shop/blank.go')],
  );
}
// a project bigger than the sample: files outside it still count as users of the files inside it
{
  const { analyzeFiles } = require('../electron/atlas-core.cjs');
  const files = { 'README.md': '# big', 'package.json': '{"name":"big"}' };
  files['src/core/money.ts'] = 'export const cents = (x: number) => x;\n';
  for (let i = 0; i < 40; i++)
    files[`src/features/f${i}/view.ts`] =
      `import { cents } from '../../core/money';\nexport const v${i} = cents(${i});\n`;
  const facts = analyzeFiles({
    all: Object.keys(files),
    read: (p) => files[p] ?? null,
    root: '/x/big',
    name: 'big',
    max: 12,
  });
  const money = facts.files.find((f) => f.p === 'src/core/money.ts');
  const inSample = facts.files.filter((f) => f.imp.length).length;
  check(
    'in a project bigger than the sample, a file’s users outside the sample are counted and named',
    facts.files.length === 12 &&
      money &&
      money.used === 40 &&
      money.more === 40 - inSample &&
      money.by.length === Math.min(24, money.more) &&
      money.by.every((p) => !facts.files.some((f) => f.p === p)) &&
      facts.followed === 40 - inSample,
    money && [facts.files.length, money.used, money.more, inSample, facts.followed],
  );
  const whole = analyzeFiles({
    all: Object.keys(files),
    read: (p) => files[p] ?? null,
    root: '/x/big',
    name: 'big',
  });
  check(
    'and a project read whole needs no second pass',
    whole.followed === undefined && whole.files.every((f) => !f.more),
    whole.followed,
  );
}
// with no AI, a question is answered by where the code says it
{
  const { answerFromCode, lineFor } = await import('../src/atlas/questions.js');
  const text =
    '// charge a card\nimport x from "y";\n\nexport function charge(card) {\n  return card;\n}\n';
  const at = lineFor(text, ['charge']);
  check(
    'the line shown is the one that defines the thing, not the first mention',
    at.line === 4 && at.text === 'export function charge(card) {',
    JSON.stringify(at),
  );
  const atlas = {
    key: 'me/demo',
    name: 'me/demo',
    src: { root: '/tmp/demo' },
    facts: {
      files: [
        { p: 'src/pay.js', lang: 'JavaScript', used: 3, lines: 6 },
        { p: 'src/app/cart.js', lang: 'JavaScript', used: 0, lines: 9 },
      ],
      langs: { JavaScript: 2 },
    },
  };
  const found = await answerFromCode({
    atlas,
    question: 'where is the card charged?',
    readFile: async () => text,
    search: async () => [{ p: 'src/pay.js', score: 3, words: ['charge'], at: 0 }],
  });
  check(
    'with no AI, a question gets the file, its line and how many files use it',
    found.plain &&
      found.found.length === 1 &&
      found.found[0].p === 'src/pay.js' &&
      found.found[0].line === 4 &&
      found.found[0].note === '3 files use it' &&
      /mentions/.test(found.a),
    JSON.stringify(found),
  );
  const none = await answerFromCode({
    atlas,
    question: 'where is the zebra?',
    readFile: async () => text,
    search: async () => [],
  });
  check(
    'and when nothing matches it says so',
    none.found.length === 0 && /Nothing in the code mentions \*\*zebra\*\*/.test(none.a),
    none.a,
  );
}
// the words a question is searched for, and the files the search may return
{
  const { searchWords } = await import('../src/atlas/analyze.js');
  const words = searchWords(
    'How does a lesson get from the AI onto the screen while it is being written?',
  );
  check(
    '“AI” is searched as agent, model and provider',
    ['agent', 'model', 'provider'].every((w) => words.includes(w)),
    words,
  );
  check(
    'filler words are not searched',
    !['onto', 'while', 'being'].some((w) => words.includes(w)),
    words,
  );
  check('“being written” also looks for streaming', words.includes('stream'), words);
  const { search } = require('../electron/atlas.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bento-search-'));
  const write = (p, s) => {
    fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
    fs.writeFileSync(path.join(dir, p), s);
  };
  write('src/stream.js', 'export function streamLesson() {}\n');
  write('dist-web/assets/app-1234.js', 'function streamLesson(){}\n');
  write('public/pyodide/pyodide.mjs', 'stream\n');
  write('src/bundle.js', `${'var stream=1;'.repeat(4000)}\n`);
  const found = search(dir, ['stream']).map((hit) => hit.p);
  check(
    'search skips build output, vendored and minified files',
    found.join() === 'src/stream.js',
    found,
  );
  fs.rmSync(dir, { recursive: true, force: true });
}
// what the reading says about projects it can't follow as well: other languages, command-line tools, big samples
{
  const { analyzeFiles, pickFiles } = require('../electron/atlas-core.cjs');
  const { guessRole, measuredHotspots, mainLanguage, mapNote } =
    await import('../src/atlas/analyze.js');
  const { fallbackFlow } = await import('../src/atlas/flow.js');
  /** @param {Record<string, string>} files */
  const read = (name, files) =>
    analyzeFiles({
      all: Object.keys(files),
      read: (p) => files[p] ?? null,
      root: `/x/${name}`,
      name,
    });
  const lines = (n, line = 'x = 1') => Array.from({ length: n }, () => line).join('\n');

  // Go's own list of packages is read, whatever else is left out
  const goList = ['go.mod', 'main.go', 'web.go'];
  check(
    'go.mod is one of the files Bento reads',
    pickFiles(goList).picked.includes('go.mod'),
    pickFiles(goList),
  );
  // a text editor in Rust with a handlers/ folder, and a C library with a lambda/ folder, aren't servers
  for (const [who, files] of [
    [
      'an editor in Rust',
      {
        'src/main.rs': lines(300),
        'src/handlers/save.rs': lines(90),
        'src/handlers/lsp.rs': lines(90),
      },
    ],
    [
      'a C library',
      { 'libc/str.c': lines(300), 'tool/lambda/lam.c': lines(90), 'tool/lambda/bru.c': lines(90) },
    ],
  ]) {
    for (let i = 0; i < 9; i++)
      files[`src/part${i}.${who.includes('Rust') ? 'rs' : 'c'}`] = lines(50);
    const f = read('x', files);
    check(`${who} isn't drawn as a server`, !f.files.some((x) => x.layer === 'server'), f.files);
  }
  // and a Python helper script doesn't put a Python tool in the picture of a Rust project
  const zed = read('zed', {
    'src/main.rs': lines(900),
    'script/requirements.txt': 'requests==2\n',
    'script/bump.py': 'import requests\n',
  });
  check(
    'a helper script’s tools stay aside',
    detectStack(zed).find((x) => x.id === 'requests')?.workshop === true,
    detectStack(zed).map((x) => [x.id, x.workshop]),
  );

  // a compiler written in Nim, with a C library copied in and its docs' generated pages
  const nimFiles = {
    'readme.md': '# Nim',
    'lib/wrappers/linenoise/linenoise.c': lines(1300, 'int x = 1;'),
    'lib/wrappers/linenoise/linenoise.h': lines(60, 'int x;'),
    'lib/nimbase.h': lines(200, '#define X 1'),
    'doc/nimdoc.css': lines(400, 'a { color: red }'),
    'nimdoc/testproject/expected/index.html': lines(300, '<p>x</p>'),
    'nimdoc/testproject/expected/theindex.html': lines(300, '<p>x</p>'),
    'tools/dochack/dochack.nim': lines(200),
    'lib/wrappers/openssl.nim': lines(900),
  };
  for (let i = 0; i < 30; i++) nimFiles[`compiler/part${i}.nim`] = lines(300 + i * 10);
  for (let i = 0; i < 12; i++) nimFiles[`lib/pure/mod${i}.nim`] = lines(200);
  const nim = read('nim', nimFiles);
  const nimBy = Object.fromEntries(nim.files.map((f) => [f.p, f]));
  check(
    'Nim files are read as Nim',
    nimBy['compiler/part0.nim']?.lang === 'Nim',
    nimBy['compiler/part0.nim'],
  );
  check('a Nim project’s main language is Nim', mainLanguage(nim) === 'Nim', nim.langs);
  check(
    'a Nim project says its picture is a map by folder',
    /can’t follow Nim imports/.test(mapNote(nim)),
    mapNote(nim),
  );
  const nimStack = detectStack(nim).map((s) => s.id);
  check(
    'a compiler’s doc styles don’t make it “built with plain CSS”',
    !nimStack.includes('cssmod'),
    nimStack,
  );
  check(
    'copied-in C code is marked vendored',
    nimBy['lib/wrappers/linenoise/linenoise.c']?.vendored === true,
    nimBy['lib/wrappers/linenoise/linenoise.c'],
  );
  check('the project’s own C header is not vendored', !nimBy['lib/nimbase.h']?.vendored);
  check(
    'a wrapper written in the project’s own language is its own code',
    nimBy['lib/wrappers/openssl.nim'] && !nimBy['lib/wrappers/openssl.nim'].vendored,
    nimBy['lib/wrappers/openssl.nim'],
  );
  const nimHot = measuredHotspots(nim).map((h) => h.p);
  check(
    'copied-in code is never a hot spot',
    !nimHot.includes('lib/wrappers/linenoise/linenoise.c'),
    nimHot,
  );
  check(
    'a long file is a plain fact, not a guess about how it’s written',
    measuredHotspots(nim).every((h) => !/probably|hard to read|several jobs/i.test(h.md)),
    measuredHotspots(nim).map((h) => h.md),
  );
  check(
    'generated doc pages are not “what you see”',
    nim.files.every((f) => f.layer !== 'ui'),
    nim.files.filter((f) => f.layer === 'ui').map((f) => f.p),
  );
  const nimFlow = fallbackFlow(nim, []);
  check(
    'a compiler is drawn by its folders',
    nimFlow.nodes.some((n) => n.term === 'compiler/') &&
      !nimFlow.nodes.some((n) => ['ui', 'server'].includes(n.id)),
    nimFlow.nodes.map((n) => n.label),
  );

  // a project whose own code lives in deps/ is still its own
  const inDeps = read('indeps', {
    'deps/core/a.c': lines(900, 'int a;'),
    'deps/core/b.c': lines(400, 'int b;'),
    'main.c': lines(30, 'int m;'),
  });
  check(
    'code is only called vendored while it’s a small part of the project',
    inDeps.files.every((f) => !f.vendored) &&
      measuredHotspots(inDeps).some((h) => h.p === 'deps/core/a.c'),
    inDeps.files.map((f) => [f.p, f.vendored]),
  );

  // a Go command-line tool with one HTML report template
  const cli = read('tool', {
    'go.mod': 'module example.com/tool\n\nrequire github.com/spf13/cobra v1.8.0\n',
    'cmd/tool/main.go':
      'package main\n\nimport "example.com/tool/internal/report"\n\nfunc main() { report.Run() }\n',
    'cli/flags.go': 'package cli\n\nfunc Flags() {}\n',
    'cli/root.go': 'package cli\n\nfunc Root() {}\n',
    'internal/report/report.go': `package report\n\n${lines(120, '// x')}\nfunc Run() {}\n`,
    'internal/report/table.go': 'package report\n\nfunc Table() {}\n',
    'internal/scan/scan.go': `package scan\n\n${lines(200, '// x')}\n`,
    'internal/scan/walk.go': 'package scan\n\nfunc Walk() {}\n',
    'templates/report.html': '<html><body>{{.}}</body></html>\n',
    'main.go': 'package main\n\nfunc main() {}\n',
  });
  const cliFlow = fallbackFlow(
    cli,
    detectStack(cli).filter((t) => !t.workshop),
  );
  const labels = cliFlow.nodes.map((n) => n.label);
  check(
    'a command-line tool gets no invented “front end” or “server”',
    !cliFlow.nodes.some((n) => ['ui', 'server'].includes(n.id)) &&
      !labels.some((l) => /what you see|front door|server/i.test(l)),
    labels,
  );
  check(
    'one HTML template doesn’t make a screen layer',
    cli.files.every((f) => f.layer !== 'ui' && f.layer !== 'server'),
    cli.files.map((f) => [f.p, f.layer]),
  );
  check(
    'a command-line tool is drawn by its folders',
    cliFlow.nodes.some((n) => n.term === 'internal/'),
    cliFlow.nodes.map((n) => n.term),
  );
  // ...while a web app with real screens and routes keeps both
  check(
    'a Next.js app keeps its screens and its doors',
    F.files.some((f) => f.layer === 'ui') && F.files.some((f) => f.layer === 'server'),
  );

  check(
    'a file whose name says nothing gets no made-up job',
    guessRole({ p: 'src/engine.go', lang: 'Go', layer: 'logic', lines: 300, used: 0 }) === '' &&
      guessRole({ p: 'cmd/serve.go', lang: 'Go', layer: 'server', lines: 30, used: 0 }) === '' &&
      guessRole({ p: 'web/panel.html', lang: 'HTML', layer: 'ui', lines: 30, used: 0 }) === '',
  );
  check(
    'a file whose name does say gets its job',
    guessRole({
      p: 'src/components/Nav.tsx',
      lang: 'TypeScript',
      layer: 'ui',
      lines: 30,
      used: 1,
    }) !== '',
  );

  // "no tests" only when Bento read every file, in a language whose tests it knows how to find
  const untested = {
    files: Array.from({ length: 12 }, (_, i) => ({
      p: `src/f${i}.js`,
      lang: 'JavaScript',
      layer: 'logic',
      lines: 40,
      used: 0,
      imp: [],
    })),
    langs: { JavaScript: 480 },
    totals: { files: 12, lines: 480, code: 12 },
    cycles: [],
    sig: { npm: {} },
  };
  const kinds = (facts) => measuredHotspots(facts).map((h) => h.kind);
  check(
    'a small untested project says no test files were found',
    kinds({ ...untested, readOf: 12 }).includes('tests'),
  );
  check(
    '“no tests” is never said of a sample',
    !kinds({ ...untested, readOf: 5000 }).includes('tests'),
  );
  check(
    '“no tests” is never said of a language Bento doesn’t know (Rust keeps tests inside the code)',
    !kinds({ ...untested, langs: { Rust: 480 }, readOf: 12 }).includes('tests'),
  );

  // GitHub's main language is only used when Bento read no code it can follow, and never a notebook or a style sheet
  const notebook = read('nb', {
    'train.py': 'import torch\nfrom model import Net\n',
    'model.py': `import torch\n\n${lines(80)}\nclass Net: pass\n`,
    'notebooks/explore.ipynb': '{"cells": []}',
  });
  check(
    'a Python project GitHub calls “Jupyter Notebook” is Python, with no “can’t follow” note',
    mainLanguage(notebook, 'Jupyter Notebook') === 'Python' &&
      mapNote(notebook, 'Jupyter Notebook') === '',
    [mainLanguage(notebook, 'Jupyter Notebook'), mapNote(notebook, 'Jupyter Notebook')],
  );
  check(
    'a TypeScript project GitHub calls “SCSS” is TypeScript',
    mainLanguage({ langs: { TypeScript: 900, CSS: 4000 } }, 'SCSS') === 'TypeScript' &&
      mapNote({ langs: { TypeScript: 900, CSS: 4000 } }, 'SCSS') === '',
  );
  check(
    'a C project whose docs site makes GitHub say JavaScript is still C, with the folder-map note',
    mainLanguage({ langs: { C: 20000 } }, 'JavaScript') === 'C' &&
      /C imports/.test(mapNote({ langs: { C: 20000 } }, 'JavaScript')),
    [
      mainLanguage({ langs: { C: 20000 } }, 'JavaScript'),
      mapNote({ langs: { C: 20000 } }, 'JavaScript'),
    ],
  );
  check(
    'a page-only project gets no "can’t follow HTML imports" note',
    mapNote({ langs: { HTML: 40 } }, 'HTML') === '' &&
      mapNote({ langs: { HTML: 40 } }, null) === '',
    mapNote({ langs: { HTML: 40 } }, 'HTML'),
  );
  check(
    'the picture never throws on a project with nothing in it',
    fallbackFlow({}, []).nodes.length >= 2 && fallbackFlow({ files: [] }).nodes.length >= 2,
  );
  check(
    'a Python project with its own C helpers is still Python when GitHub says “Cython”',
    mainLanguage({ langs: { Python: 900, C: 300 } }, 'Cython') === 'Python',
  );
  check(
    'a language Bento doesn’t know is still named from GitHub, alias and all',
    mainLanguage({ langs: { Shell: 40 } }, 'Pony') === 'Pony' &&
      /can’t follow Pony imports/.test(mapNote({ langs: { Shell: 40 } }, 'Pony')) &&
      mainLanguage({ langs: {} }, 'Cuda') === 'CUDA' &&
      mainLanguage({ langs: { Python: 10 } }, 'Makefile') === 'Python',
  );

  // a project whose real code lives in wrappers/ or external/, big enough to be sampled: still its own code,
  // whatever share of the sample its tests and examples take
  for (const home of ['wrappers/engine', 'external/engine']) {
    const paths = ['readme.md', 'main.c'];
    for (let i = 0; i < 300; i++) paths.push(`${home}/f${i}.cpp`);
    for (let i = 0; i < 200; i++) paths.push(`tests/t${i}.cpp`);
    for (let i = 0; i < 200; i++) paths.push(`examples/e${i}.cpp`);
    const facts = analyzeFiles({
      all: paths,
      read: (p) => (p.endsWith('.md') ? '# x' : lines(40, 'int x;')),
      root: `/x/${home}`,
      name: 'engine',
      max: 300,
    });
    const inHome = facts.files.filter((f) => f.p.startsWith(`${home}/`));
    check(
      `own code in ${home}/ isn’t hidden as copied in, even in a sample`,
      facts.readOf > facts.files.length &&
        inHome.length >= 150 &&
        inHome.every((f) => !f.vendored) &&
        facts.langs['C++'] > 0,
      [facts.files.length, inHome.length, inHome.filter((f) => f.vendored).length, facts.langs],
    );
  }

  // a one-page site keeps its page: index.html alone, or with one script
  const pageOnly = read('page', { 'index.html': lines(40, '<p>hello</p>') });
  const pageFlow = fallbackFlow(pageOnly, detectStack(pageOnly));
  check(
    'index.html alone is a screen, drawn as one',
    pageOnly.files.some((f) => f.layer === 'ui') && pageFlow.nodes.some((n) => n.id === 'ui'),
    [pageOnly.files.map((f) => [f.p, f.layer]), pageFlow.nodes.map((n) => n.id)],
  );
  const pageApp = read('page2', {
    'index.html': '<html><body><script src="app.js"></script></body></html>\n',
    'app.js': lines(60, 'document.body.append("x");'),
  });
  const pageAppFlow = fallbackFlow(pageApp, detectStack(pageApp));
  check(
    'index.html with app.js keeps the page and the script',
    pageAppFlow.nodes.some((n) => n.id === 'ui') && pageAppFlow.nodes.length >= 3,
    pageAppFlow.nodes.map((n) => n.id),
  );
  const empty = fallbackFlow({ files: [{ p: 'readme.md', layer: 'support', sub: 'docs' }] }, []);
  check(
    'a project with no code still gets a box beside “You”',
    empty.nodes.length >= 2 && empty.edges.length >= 1,
    empty.nodes.map((n) => n.label),
  );

  // small servers written with what the language comes with, or with no requirements file, keep their server
  const goServer = read('gosrv', {
    'go.mod': 'module example.com/srv\n\ngo 1.22\n',
    'main.go':
      'package main\n\nimport "net/http"\n\nfunc main() {\n\thttp.HandleFunc("/", hello)\n\thttp.ListenAndServe(":8080", nil)\n}\n',
    'handler.go':
      'package main\n\nimport "net/http"\n\nfunc hello(w http.ResponseWriter, r *http.Request) {}\n',
  });
  check(
    'a small Go net/http server has a server layer',
    goServer.files.some((f) => f.layer === 'server') &&
      fallbackFlow(goServer, []).nodes.some((n) => n.id === 'server' || n.layer === 'server'),
    goServer.files.map((f) => [f.p, f.layer]),
  );
  const flaskApp = read('flaskapp', {
    'app.py':
      'from flask import Flask\n\napp = Flask(__name__)\n\n@app.route("/")\ndef home():\n    return "hi"\n',
  });
  check(
    'a Flask app with no requirements file has a server layer',
    flaskApp.files.some((f) => f.layer === 'server'),
    flaskApp.files.map((f) => [f.p, f.layer]),
  );
  // ...while a command-line tool with one server.go (fzf's --listen) stays a command-line tool
  const fzfFiles = {
    'go.mod': 'module github.com/junegunn/fzf\n\nrequire github.com/mattn/go-runewidth v0.0.15\n',
    'main.go':
      'package main\n\nimport fzf "github.com/junegunn/fzf/src"\n\nfunc main() { fzf.Run() }\n',
    'src/server.go':
      'package fzf\n\nimport (\n\t"net"\n\t"net/http"\n)\n\nfunc startHttpServer() { http.ListenAndServe(":0", nil) }\n',
  };
  for (let i = 0; i < 20; i++)
    fzfFiles[`src/part${i}.go`] = `package fzf\n\n${lines(100, '// x')}\n`;
  const fzf = read('fzf', fzfFiles);
  check(
    'a command-line tool with one server.go is not a server',
    fzf.files.every((f) => f.layer !== 'server') &&
      !fallbackFlow(fzf, detectStack(fzf)).nodes.some((n) => n.id === 'server'),
    fzf.files.filter((f) => f.layer === 'server').map((f) => f.p),
  );

  // a big project's sample is mostly its own code, not its docs
  const big = [];
  for (let i = 0; i < 2000; i++) big.push(`doc/page${i}.md`);
  for (let i = 0; i < 2000; i++) big.push(`compiler/f${i}.nim`);
  big.push('readme.md');
  const { picked } = pickFiles(big, 400);
  const docShare = picked.filter((p) => p.startsWith('doc/')).length / picked.length;
  check('a big project’s sample is at most a fifth docs', docShare <= 0.2, docShare);
  check('the readme is always read', picked.includes('readme.md'));
}
// a Python monorepo: each project's packages live in its own folder or its src/, beside a pyproject.toml or setup.py
{
  const { analyzeFiles } = require('../electron/atlas-core.cjs');
  const files = {
    'README.md': '# shop',
    'apps/api/pyproject.toml': '[project]\nname = "shopapi"\n',
    'apps/api/src/shopapi/__init__.py': '',
    'apps/api/src/shopapi/store.py': 'from .db import connect\n',
    'apps/api/src/shopapi/db.py': 'import sqlalchemy\n',
    'apps/api/src/shopapi/main.py':
      'from shopapi.store import get_store\nfrom shared.money import cents\nimport fastapi\n',
    'apps/api/src/shopapi/auth.py': 'import shopapi.db\n',
    'apps/worker/setup.py': 'from setuptools import setup\nsetup(name="app")\n',
    'apps/worker/app/__init__.py': '',
    'apps/worker/app/jobs.py': 'from app.config import settings\n',
    'apps/worker/app/config.py': 'settings = {}\n',
    'apps/web/pyproject.toml': '[project]\nname = "app"\n',
    'apps/web/app/__init__.py': '',
    'apps/web/app/config.py': 'settings = {}\n',
    'apps/web/app/views.py': 'from app.config import settings\n',
    'packages/shared/pyproject.toml': '[project]\nname = "shared"\n',
    'packages/shared/src/shared/__init__.py': '',
    'packages/shared/src/shared/money.py': 'def cents(x):\n    return x\n',
  };
  const facts = analyzeFiles({
    all: Object.keys(files),
    read: (p) => files[p] ?? null,
    root: '/x/shop',
    name: 'shop',
  });
  const at = new Map(facts.files.map((f, i) => [f.p, i]));
  /** @param {string} p */
  const importsOf = (p) => facts.files[at.get(p)].imp.map((i) => facts.files[i].p).sort();
  /** @param {string} p */
  const outsideOf = (p) => facts.files[at.get(p)].ext;
  check(
    'a monorepo app’s own package is followed from its src/ folder, not called an outside library',
    importsOf('apps/api/src/shopapi/main.py').includes('apps/api/src/shopapi/store.py') &&
      importsOf('apps/api/src/shopapi/auth.py').includes('apps/api/src/shopapi/db.py') &&
      !outsideOf('apps/api/src/shopapi/main.py').includes('shopapi') &&
      outsideOf('apps/api/src/shopapi/main.py').includes('fastapi'),
    [importsOf('apps/api/src/shopapi/main.py'), outsideOf('apps/api/src/shopapi/main.py')],
  );
  check(
    'an app importing the repo’s shared package finds it in that package’s own folder',
    importsOf('apps/api/src/shopapi/main.py').includes('packages/shared/src/shared/money.py'),
    importsOf('apps/api/src/shopapi/main.py'),
  );
  check(
    'two apps that each have a package called “app” each find their own',
    importsOf('apps/worker/app/jobs.py').join() === 'apps/worker/app/config.py' &&
      importsOf('apps/web/app/views.py').join() === 'apps/web/app/config.py',
    [importsOf('apps/worker/app/jobs.py'), importsOf('apps/web/app/views.py')],
  );
  check(
    'so the ripple counts every file that uses a module',
    facts.files[at.get('apps/api/src/shopapi/db.py')].used === 2,
    facts.files[at.get('apps/api/src/shopapi/db.py')].used,
  );
}
// tsconfig.json as people write it: a "./src/*" in paths and a "**/*.ts" in include, comments, a trailing comma
{
  const { analyzeFiles } = require('../electron/atlas-core.cjs');
  const files = {
    'README.md': '# app',
    'package.json': JSON.stringify({ name: 'app', dependencies: { zod: '3' } }),
    'tsconfig.json': `{
  // the compiler's settings
  "compilerOptions": {
    "baseUrl": ".",
    /* where imports point */
    "paths": {
      "@lib/*": ["./packages/lib/src/*"],
      "@core": ["./packages/core/src/index.ts"],
    },
  },
  "include": ["**/*.ts", "**/*.tsx"],
  "exclude": ["node_modules"],
  "$schema": "https://json.schemastore.org/tsconfig",
}`,
    'packages/lib/src/money.ts': 'export const cents = (x: number) => x;\n',
    'packages/core/src/index.ts': 'export const core = 1;\n',
    'apps/web/src/page.ts':
      "import { cents } from '@lib/money';\nimport { core } from '@core';\nimport { z } from 'zod';\n",
  };
  const facts = analyzeFiles({
    all: Object.keys(files),
    read: (p) => files[p] ?? null,
    root: '/x/app',
    name: 'app',
  });
  const page = facts.files.find((f) => f.p === 'apps/web/src/page.ts');
  const imports = page.imp.map((i) => facts.files[i].p).sort();
  check(
    'a tsconfig with "/*" in paths and "*/" in include still gives its aliases (it isn’t a comment)',
    imports.join() === 'packages/core/src/index.ts,packages/lib/src/money.ts' &&
      page.ext.join() === 'zod',
    [imports, page.ext],
  );
}
{
  // coming back to a project on the web version: what changed since its map was made
  const { dayWord, sumUp, filesOf, firstLine, groupChanges } =
    await import('../src/web/changes.js');
  const now = new Date(2026, 11, 10, 9, 0).getTime(); // a Thursday morning
  const day = 86_400_000;
  check(
    'a map’s day is said the way you’d say it: earlier today, yesterday, a weekday, then a date',
    dayWord(now - 3_600_000, now) === 'earlier today' &&
      dayWord(now - 10 * 3_600_000, now) === 'yesterday' &&
      dayWord(now - 2 * day, now) === 'Tuesday' &&
      dayWord(now - 9 * day, now) === 'Dec 1',
    [dayWord(now - 10 * 3_600_000, now), dayWord(now - 2 * day, now), dayWord(now - 9 * day, now)],
  );
  const sum = sumUp([
    {
      sha: 'c',
      commit: { message: 'Fix the cart total\n\nlonger words' },
      parents: [{ sha: 'b' }],
    },
    { sha: 'b', commit: { message: 'Add coupons' }, parents: [{ sha: 'a' }] },
  ]);
  check(
    'new commits are counted, the newest one is quoted, and files are compared from just before the oldest',
    sum.n === 2 && !sum.more && sum.base === 'a' && sum.says === 'Fix the cart total',
    sum,
  );
  check(
    'no commits is nothing new, and an error page is "don’t know"',
    sumUp([]).n === 0 && sumUp({ message: 'rate limit' }) === null,
  );
  const files = filesOf({
    files: [
      { filename: 'old.js', status: 'removed', additions: 0, deletions: 90 },
      { filename: 'src/cart.js', status: 'modified', additions: 4, deletions: 1 },
      { filename: 'src/big.js', status: 'modified', additions: 40, deletions: 10 },
      { filename: 'src/coupons.js', status: 'added', additions: 30, deletions: 0 },
    ],
  });
  check(
    'changed files: new ones first, then the most changed, and removed ones last',
    files.map((f) => `${f.kind} ${f.p}`).join() ===
      'new src/coupons.js,changed src/big.js,changed src/cart.js,gone old.js',
    files,
  );
  check(
    'a changed file opens at its first changed line: the first added line of the first hunk',
    firstLine('@@ -10,6 +12,7 @@ function total() {\n   a\n   b\n-  c\n+  d\n   e') === 14 &&
      firstLine('@@ -1,3 +1,2 @@\n a\n-b\n c') === 1 &&
      firstLine('@@ -0,0 +1,3 @@\n+x\n+y\n+z') === 1 &&
      firstLine('@@ -1,2 +0,0 @@\n-x\n-y') === null &&
      firstLine(undefined) === null &&
      filesOf({
        files: [{ filename: 'a.js', status: 'modified', patch: '@@ -5,2 +5,3 @@\n x\n+y' }],
      })[0].line === 6,
    firstLine('@@ -10,6 +12,7 @@ function total() {\n   a\n   b\n-  c\n+  d\n   e'),
  );
  const groups = groupChanges(files, (p) =>
    p.startsWith('src/c') ? 'logic' : p === 'src/big.js' ? 'ui' : null,
  );
  check(
    'changed files are grouped by the box of the picture they’re in, the busiest box first, the rest last',
    groups.map((g) => `${g.id}:${g.files.length}`).join() === 'logic:2,ui:1,null:1',
    groups,
  );
}

// "Explain it line by line" with no AI: notes read from the code itself (src/atlas/walk.js)
{
  const { walkFile } = await import('../src/atlas/walk.js');
  const js = walkFile(
    [
      "import { useState } from 'react';",
      "import { add } from './add.js';",
      '',
      '/** Adds up a cart. @param {number[]} xs */',
      'export function total(xs) {',
      '  return xs.reduce((a, b) => add(a, b), 0);',
      '}',
      '',
      '// ──────────── helpers',
      'const double = (n) => n * 2;',
    ].join('\n'),
    'JavaScript',
  );
  const at = (n) => js.find((x) => x.from === n);
  check(
    'a walk says what a file brings in, from the project and from outside',
    /From this project: \.\/add\.js\. From outside: react\./.test(at(1)?.text || ''),
    js,
  );
  check(
    'a walk names a function, what it takes and its author’s words, without tags or markup',
    at(5)?.label === 'total' &&
      at(5).text === 'Makes total, a function that takes xs. Its author says: “Adds up a cart.”',
    at(5),
  );
  check(
    'a divider is not a comment',
    at(10)?.text === 'Makes double, a function that takes n.',
    at(10),
  );
  check('a pattern Bento knows gets its own note', !!at(6) && at(6).label !== 'total', at(6));
  const py = walkFile(
    'import os\n\nclass Store:\n    """Keeps things."""\n    def get(self, key, default=None):\n        return 1\n',
    'Python',
  );
  check(
    'in Python, a class says its docstring and a method skips self',
    /Keeps things/.test(py.find((x) => x.label === 'Store')?.text || '') &&
      /takes key and default\./.test(py.find((x) => x.label === 'get')?.text || ''),
    py,
  );
  check(
    'a language with no patterns still gets its functions',
    walkFile('package main\n\nfunc Run(n int) {}\n', 'Go')[0]?.label === 'Run',
  );
  const said = (src) => walkFile(src, 'TypeScript')[0]?.text || '';
  check(
    'a block comment whose lines have no * is read whole',
    /says: “Options are the same as fetch”/.test(
      said('/**\nOptions are the same as fetch\n*/\nexport interface Options {\n}\n'),
    ) &&
      /says: “Plain block on two lines”/.test(
        said('/* Plain block\n   on two lines */\nfunction d() {}\n'),
      ),
  );
  check(
    'a comment after code on the line above is not the author describing the function',
    !/says/.test(said('const x = 1; /* not this */\nfunction c() {}\n')),
  );
}
// ------------------------------------------------------------------ what kind of project, and where it starts
{
  const { analyzeFiles, entryCandidates, pickFiles } = require('../electron/atlas-core.cjs');
  /** @param {Record<string, string>} files */
  const take = (files, name = 'me/thing', max) =>
    analyzeFiles({
      all: Object.keys(files),
      read: (p) => files[p] ?? null,
      root: 'gh:x',
      name,
      max,
    });
  // a command-line tool: package.json's bin, even in bin/ (a folder of scripts everywhere else)
  const cli = take({
    'package.json': JSON.stringify({ name: 'thing', bin: { thing: './bin/thing.js' } }),
    'bin/thing.js': "#!/usr/bin/env node\nrequire('../lib/run.js')(process.argv);\n",
    'lib/run.js': "const x = require('./x');\nmodule.exports = (a) => x(a);\n",
    'lib/x.js': 'module.exports = (a) => a;\n',
    'test/run.test.js': "require('../lib/run.js');\n",
  });
  check(
    'a command-line tool starts at its bin, and its short start hands over to the real work',
    cli.kind === 'cli' &&
      cli.entries[0]?.p === 'bin/thing.js' &&
      cli.entries[0].why === 'bin in package.json' &&
      cli.entries[0].then === 'lib/run.js' &&
      cli.entryConf === 'sure',
    cli.entries,
  );
  // a library: Node's own index.js when package.json names nothing, and a dist path stands for its source
  const lib = take({
    'package.json': JSON.stringify({ name: 'thing' }),
    'index.js': "module.exports = require('./lib/thing');\n",
    'lib/thing.js': 'module.exports = {};\n',
  });
  check(
    'a library with no main starts at index.js',
    lib.kind === 'lib' &&
      lib.entries[0]?.p === 'index.js' &&
      lib.entries[0].then === 'lib/thing.js',
    lib.entries,
  );
  const built = take({
    'package.json': JSON.stringify({
      name: 'thing',
      exports: { '.': { import: './dist/index.mjs' } },
    }),
    'src/index.ts': "export * from './core';\n",
    'src/core.ts': 'export const a = 1;\n',
  });
  check(
    'exports pointing at dist/ mean the source in src/',
    built.entries[0]?.p === 'src/index.ts',
    built.entries,
  );
  // Python: the command in pyproject.toml, at its function's line; a library's own package beats its helper command
  const py = take({
    'pyproject.toml': '[project]\nname = "thing"\n\n[project.scripts]\nthing = "thing.cli:main"\n',
    'thing/__init__.py': '',
    'thing/cli.py': 'import sys\nfrom .core import go\n\ndef main():\n    go(sys.argv)\n',
    'thing/core.py': 'def go(a):\n    return a\n',
  });
  check(
    'a Python command starts at its function, on its line',
    py.kind === 'cli' &&
      py.entries[0]?.p === 'thing/cli.py' &&
      py.entries[0].line === 4 &&
      py.entries[0].why === 'command in pyproject.toml',
    py.entries,
  );
  const pylib = take({
    'pyproject.toml': '[project]\nname = "thing"\n\n[project.scripts]\nthing = "thing.cli:main"\n',
    'thing/__init__.py':
      'from .app import App\nfrom .ctx import ctx\nfrom .helpers import a, b\nfrom .globals import g\nfrom .cli import main\n',
    'thing/app.py': 'class App:\n    pass\n',
    'thing/ctx.py': 'ctx = 1\n',
    'thing/helpers.py': 'a = b = 1\n',
    'thing/globals.py': 'g = 1\n',
    'thing/cli.py': 'def main():\n    pass\n',
  });
  check(
    'a library with a helper command starts at its package',
    pylib.kind === 'lib' && pylib.entries[0]?.p === 'thing/__init__.py',
    { kind: pylib.kind, entries: pylib.entries },
  );
  // the code says so: Go's func main, C's int main (but not one kept for a test build), Rust's mod tree
  const go = take({
    'go.mod': 'module example.com/thing\n',
    'main.go': 'package main\n\nimport "example.com/thing/run"\n\nfunc main() {\n\trun.Go()\n}\n',
    'run/run.go': 'package run\n\nfunc Go() {}\n',
  });
  check(
    'Go starts at func main(), and says which line',
    go.entries[0]?.p === 'main.go' &&
      go.entries[0].line === 5 &&
      go.entries[0].why === 'defines main()',
    go.entries,
  );
  const c = take({
    'src/server.c': '#include "server.h"\n\nint main(int argc, char **argv) {\n  return 0;\n}\n',
    'src/server.h': '#define X 1\n',
    'src/sha.c': '#include "sha.h"\n#ifdef SHA_TEST\nint main(void) { return 0; }\n#endif\n',
    'src/sha.h': '',
  });
  check(
    'C: a main() kept for a test build is not where it starts; #include is followed',
    c.entries[0]?.p === 'src/server.c' &&
      !c.entries.some((e) => e.p === 'src/sha.c') &&
      c.files.find((f) => f.p === 'src/server.c').imp.length === 1,
    c.entries,
  );
  const rs = take({
    'Cargo.toml': '[package]\nname = "thing"\n',
    'src/main.rs': 'mod flags;\nmod search;\n\nfn main() {\n    search::go();\n}\n',
    'src/flags.rs': 'pub fn parse() {}\n',
    'src/search.rs': 'use crate::flags;\npub fn go() { flags::parse(); }\n',
    'build.rs': 'fn main() {}\n',
  });
  check(
    'Rust: src/main.rs, its mod tree followed, never build.rs',
    rs.entries[0]?.p === 'src/main.rs' &&
      rs.entries[0].line === 4 &&
      rs.files.find((f) => f.p === 'src/main.rs').imp.length === 2 &&
      rs.files.find((f) => f.p === 'src/search.rs').imp.length === 1 &&
      !rs.entries.slice(0, 2).some((e) => e.p === 'build.rs'),
    rs.entries,
  );
  // the languages whose programs start their own way, and the traps beside them
  const starts = (what, files, p, kind) => {
    const r = take(files);
    check(
      `${what} starts at ${p || 'nothing it can name'}`,
      (p ? r.entries[0]?.p === p : !r.entries.length) && (!kind || r.kind === kind),
      { kind: r.kind, entries: r.entries },
    );
  };
  const J = 'src/main/java/org/acme/samples/shop';
  starts(
    'a Spring app, in a package called samples,',
    {
      'pom.xml': '<project></project>',
      [`${J}/ShopApplication.java`]:
        '@SpringBootApplication\npublic class ShopApplication {\n  public static void main(String[] args) {}\n}\n',
      [`${J}/Cart.java`]: 'public class Cart {}\n',
      'src/test/java/org/acme/CartTests.java':
        'class CartTests {\n  public static void main(String[] a) {}\n}\n',
    },
    `${J}/ShopApplication.java`,
    'app',
  );
  starts(
    'a Java library with a benchmark to run',
    {
      'pom.xml': '<project></project>',
      'gson/src/main/java/com/Gson.java': 'public class Gson {}\n',
      'metrics/src/main/java/com/ParseBenchmark.java':
        'class ParseBenchmark {\n  public static void main(String[] a) {}\n}\n',
    },
    null,
    'lib',
  );
  starts(
    'a Laravel app',
    {
      'public/index.php': '<?php\n$app->handleRequest(Request::capture());\n',
      'config/app.php': '<?php\nreturn [];\n',
    },
    'public/index.php',
    'app',
  );
  starts(
    'a Rails app with a small Node helper',
    {
      'config/application.rb':
        'module Shop\n  class Application < Rails::Application\n  end\nend\n',
      'app/models/order.rb': `class Order\n${'  def a; end\n'.repeat(300)}end\n`,
      'package.json': JSON.stringify({
        private: true,
        scripts: { start: 'node streaming/index.js' },
      }),
      'streaming/index.js': "const app = require('express')();\napp.listen(4000);\n",
    },
    'config/application.rb',
    'app',
  );
  starts(
    'a Go app others build on, whose only main() writes types for it,',
    {
      'go.mod': 'module example.com/base\n',
      'base.go': 'package base\n\nfunc New() {}\n',
      'plugins/vm/internal/types/types.go': 'package main\n\nfunc main() {}\n',
    },
    'base.go',
  );
  starts(
    'a C editor with a small web demo',
    {
      'src/nvim/main.c': `int main(int argc, char **argv) {\n${'  x();\n'.repeat(300)}}\n`,
      'src/wasm/index.html': '<script type="module" src="app.js"></script>',
      'src/wasm/app.js': 'run();\n',
    },
    'src/nvim/main.c',
  );
  starts(
    'a Swift library with a script of its own',
    {
      'Package.swift': 'let p = Package(products: [.library(name: "Args", targets: ["Args"])])\n',
      'Sources/Args/Args.swift': 'public struct Args {}\n',
      'Plugins/Docs/Docs.swift': '@main\nstruct Docs {}\n',
    },
    null,
    'lib',
  );
  // an app: what index.html loads, and Next.js' layout
  const web = take({
    'package.json': JSON.stringify({
      name: 'site',
      private: true,
      scripts: { dev: 'vite' },
      dependencies: { react: '18', 'react-dom': '18' },
    }),
    'index.html': '<div id="root"></div><script type="module" src="/src/main.jsx"></script>',
    'src/main.jsx':
      "import { createRoot } from 'react-dom/client';\nimport App from './App';\ncreateRoot(document.getElementById('root')).render(<App />);\n",
    'src/App.jsx': 'export default function App() { return null; }\n',
  });
  check(
    'an app starts at the script its page loads',
    web.kind === 'app' &&
      web.entries[0]?.p === 'src/main.jsx' &&
      web.entries[0].why === 'index.html loads it',
    web.entries,
  );
  // nothing says where: Bento says it isn't sure
  const unsure = take({ 'a.py': 'x = 1\n', 'b.py': 'import a\n' });
  check('with nothing to go on, it says it isn’t sure', unsure.entryConf === 'unsure', unsure);
  // examples and tests never come first
  const ex = take({
    'package.json': JSON.stringify({ name: 'thing', main: 'thing.js' }),
    'thing.js': 'module.exports = 1;\n',
    'examples/server/index.js': "const app = require('express')();\napp.listen(3000);\n",
  });
  check(
    'an example that starts a server is not where a library starts',
    ex.entries[0]?.p === 'thing.js',
    ex.entries,
  );
  // a big project: where it starts is read even when the sample would leave it out
  const big = { 'package.json': JSON.stringify({ name: 'big', bin: 'zz/deep/start.js' }) };
  for (let i = 0; i < 60; i++) big[`src/f${i}.js`] = 'module.exports = 1;\n';
  big['zz/deep/start.js'] = "require('../../src/f1.js');\n";
  const prefer = entryCandidates(Object.keys(big), (p) => big[p] ?? null);
  const { picked } = pickFiles(Object.keys(big), 20, undefined, prefer);
  check(
    'the sample always holds where it starts and what that imports',
    picked.includes('zz/deep/start.js') && picked.includes('src/f1.js'),
    prefer,
  );
}
// ------------------------------------------------------------------ questions its structure answers, with no AI
{
  const { analyzeFiles } = require('../electron/atlas-core.cjs');
  const { intentOf } = await import('../src/atlas/structure.js');
  const { answerFromCode } = await import('../src/atlas/questions.js');
  const asks = {
    'Where does this app start?': 'start',
    'what is the entry point': 'start',
    'Where do you start using it?': 'start',
    'What runs when you type it?': 'start',
    'Where does it start?': 'start',
    'Which file should I read first?': 'first',
    'where should I start reading?': 'first',
    'How does data flow through it?': 'flow',
    'how do the parts fit together': 'flow',
    'what is this project?': 'overview',
    'how does it work?': 'overview',
    'where is add?': 'search',
    'what does add do?': 'search',
  };
  const wrong = Object.entries(asks).filter(([q, want]) => intentOf(q) !== want);
  check(
    'each question goes to the answer it asks for',
    !wrong.length,
    wrong.map(([q]) => `${q} → ${intentOf(q)}`),
  );
  const { asksFor } = await import('../src/atlas/asks.js');
  check(
    'the first suggested question fits the kind of project',
    asksFor('lib')[0].q === 'Where do you start using it?' &&
      asksFor('cli')[0].q === 'What runs when you type it?' &&
      asksFor('app')[0].q === 'Where does this app start?' &&
      ['lib', 'cli', 'app', 'monorepo', undefined].every((k) => asksFor(k)[0].intent === 'start'),
  );
  check(
    'a suggested question’s intent wins over its words',
    intentOf('anything', 'flow') === 'flow',
  );
  const files = {
    'package.json': JSON.stringify({ name: 'shop', bin: { shop: 'bin/shop.js' } }),
    'bin/shop.js': "require('../lib/cli.js')();\n",
    'lib/cli.js': "const cart = require('./cart');\nmodule.exports = () => cart.total([]);\n",
    'lib/cart.js': "const price = require('./price');\nexports.total = (xs) => xs.map(price.of);\n",
    'lib/price.js': 'exports.of = (x) => x.n * 2;\n',
    'lib/utils.js': 'exports.id = (x) => x;\n',
  };
  const facts = analyzeFiles({
    all: Object.keys(files),
    read: (p) => files[p] ?? null,
    root: 'gh:me/shop',
    name: 'me/shop',
  });
  const atlas = { key: 'me/shop', name: 'me/shop', src: { root: 'gh:me/shop' }, facts };
  const searched = [];
  const ask = (question, intent) =>
    answerFromCode({
      atlas,
      question,
      intent,
      readFile: async (_r, p) => files[p] ?? '',
      search: async (_r, words) => (searched.push(...words), []),
    });
  const start = await ask('Where does this app start?', 'start');
  check(
    'where it starts: the file, why, its line, and where the real work is — never a search',
    start.intent === 'start' &&
      start.found[0]?.p === 'bin/shop.js' &&
      start.found[0].why === 'bin in package.json' &&
      start.found[0].then === 'lib/cli.js' &&
      start.found[0].line === 1 &&
      /require/.test(start.found[0].text || '') &&
      !searched.length,
    start,
  );
  const first = await ask('Which file should I read first?', 'first');
  check(
    'what to read first: where its work starts, then the files it leans on, each with why',
    first.found[0]?.p === 'lib/cli.js' &&
      first.found.length >= 2 &&
      first.found.every((f) => f.why),
    first.found,
  );
  const flow = await ask('How does data flow through it?', 'flow');
  check(
    'who calls on whom: a chain of imports from where it starts',
    flow.chain?.join(' → ') === 'bin/shop.js → lib/cli.js → lib/cart.js → lib/price.js',
    flow,
  );
  await ask('where should I start reading?');
  check('the words start, read and first are never searched for', !searched.length, searched);
}
// "Read it in 5 steps": the line each step opens at, found in its code
{
  const { defLine, firstCode } = await import('../src/atlas/structure.js');
  const barrel = "/**\n * @module\n */\nimport {\n  Hono,\n} from './hono'\n\nexport { Hono }";
  check('a file with no definitions opens on its code, not its comments', firstCode(barrel) === 4);
  check('and past its imports, on what it hands out', firstCode(barrel, true) === 8);
  check(
    'a file that is only imports opens on the first',
    firstCode('# x\nfrom . import a', true) === 2,
  );
  const js =
    "var bodyParser = require('body-parser');\nvar mixin = require('merge');\n\nfunction createApplication() {\n  return 1;\n}\nexports = module.exports = createApplication;";
  check('a step opens at its first function, not a require', defLine(js, 'lib/express.js') === 4);
  check(
    'a step opens at the definition named like its file',
    defLine('import x from "y";\nexport const a = 1;\nexport class Cart {}', 'src/cart.js') === 3,
  );
  check(
    'a Python step skips the file’s own helpers',
    defLine('def _private():\n  pass\n\nclass Command:\n  pass', 'src/click/core.py') === 4,
  );
  check(
    'a C step finds its functions',
    defLine('#include "x.h"\nstatic int helper(void);\nint run(int a) {\n}', 'src/run.c') === 3,
  );
  check(
    'a caller opens where it brings the library in',
    defLine(
      "const fs = require('fs');\nconst express = require('../../');",
      'examples/a.js',
      'express',
    ) === 2,
  );
  check(
    'a package’s own file opens at the top',
    defLine('from .app import Flask\n\ndef x(): pass', 'src/flask/__init__.py') === null,
  );
}
// the featured projects ship ready-made facts: read by today's engine (scripts/featured-facts.mjs, no AI), so where
// each one starts is said from its structure, not "not sure"
{
  const featured = JSON.parse(
    fs.readFileSync(new URL('../src/atlas-featured.json', import.meta.url), 'utf8'),
  );
  const { ANALYSIS_VERSION } = require('../electron/atlas-core.cjs');
  const { startAnswer } = await import('../src/atlas/structure.js');
  for (const [full, { facts }] of Object.entries(featured)) {
    check(
      `${full}: its facts are today’s reading (run node scripts/featured-facts.mjs)`,
      facts.v === ANALYSIS_VERSION && facts.entries?.length > 0,
      facts.v,
    );
    check(`${full}: it says where it starts`, startAnswer(facts).conf !== 'unsure');
  }
}
process.exit(fail ? 1 : 0);
