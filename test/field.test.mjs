// Mistakes Bento made on real projects it hadn't seen (field tests, December 2026), each as a small copy of the code
// that caused it. The names in brackets are the projects they were found on.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { detectStack, guessRole, measuredHotspots } from '../src/atlas/analyze.js';
import { describe } from '../src/atlas/describe.js';
import { ownPackageFile } from '../src/atlas/featureIndex.js';
import { changeSuggestions } from '../src/atlas/whereToChange.js';

const { analyzeFiles } = createRequire(import.meta.url)('../electron/atlas-core.cjs');
/** @param {Record<string, string>} files */
const read = (files, name = 'me/thing') =>
  analyzeFiles({ all: Object.keys(files), read: (p) => files[p] ?? null, root: '/x', name });
const builtWith = (files) =>
  detectStack(read(files))
    .filter((t) => !t.workshop)
    .map((t) => t.id);
const loops = (files) => {
  const facts = read(files);
  return facts.cycles.map((pair) => pair.map((i) => facts.files[i].p));
};

test('a Go project’s tools come from go.mod, without its tools’ own tools (glow)', () => {
  const files = {
    'go.mod':
      'module example.com/glow\n\nrequire (\n\tcharm.land/bubbletea/v2 v2.0.1\n\tgithub.com/spf13/cobra v1.8.0\n\tgithub.com/gin-gonic/gin v1.9.0 // indirect\n)\n',
    'main.go': 'package main\n\nfunc main() {}\n',
    Dockerfile: 'FROM scratch\nCOPY glow /glow\n',
  };
  assert.deepEqual(builtWith(files).sort(), ['bubbletea', 'cobra']);
});

test('a server only the tests use isn’t the frame; one the code uses is (ky, plausible)', () => {
  const pkg = JSON.stringify({ name: 'ky', devDependencies: { express: '^5' } });
  const lib = { 'package.json': pkg, 'source/index.js': 'export const ky = 1;\n' };
  assert.ok(
    !builtWith({ ...lib, 'test/a.js': "import express from 'express';\n" }).includes('express'),
  );
  assert.ok(
    builtWith({ ...lib, 'source/s.js': "import express from 'express';\n" }).includes('express'),
  );
  // Next.js is run, not imported, and is often listed with the dev tools
  const next = JSON.stringify({ devDependencies: { next: '15' } });
  assert.ok(
    builtWith({ 'package.json': next, 'app/page.jsx': 'export default () => null;\n' }).includes(
      'next',
    ),
  );
});

test('Phoenix is an Elixir app’s frame, and Tailwind its look (plausible)', () => {
  const got = builtWith({
    'mix.exs':
      'defmodule A.MixProject do\n  defp deps do\n    [\n      {:phoenix, "~> 1.8.2"},\n      {:tailwind, "~> 0.5.0"}\n    ]\n  end\nend\n',
    'lib/a.ex': 'defmodule A do\nend\n',
    'assets/css/app.css': "@import 'tailwindcss';\n",
  });
  assert.ok(
    got.includes('phoenix') && got.includes('tailwind') && !got.includes('cssmod'),
    got.join(),
  );
});

test('a Python tool only the dev group asks for isn’t what it’s built with (datasette)', () => {
  const files = {
    'pyproject.toml':
      '[project]\nname = "d"\ndependencies = [\n  "click>=7",\n]\n\n[dependency-groups]\ndev = [\n  "beautifulsoup4>=4",\n]\n',
    'd/cli.py': 'import click\n',
    'tests/test_html.py': 'from bs4 import BeautifulSoup\n',
  };
  const got = builtWith(files);
  assert.ok(got.includes('click') && !got.includes('bs4'), got.join());
});

test('files of one Go package, and a Rust module and its child, are no import loop (memos, atuin)', () => {
  assert.deepEqual(
    loops({
      'go.mod': 'module example.com/m\n',
      'main.go': 'package main\n\nfunc main() { load() }\nfunc Name() string { return "" }\n',
      'config.go': 'package main\n\nfunc load() { Name() }\n',
    }),
    [],
  );
  assert.deepEqual(
    loops({
      'Cargo.toml': '[package]\nname = "a"\n',
      'src/main.rs': 'mod tui;\nfn main() {}\n',
      'src/tui/mod.rs': 'pub mod state;\nuse self::state::S;\npub struct P;\n',
      'src/tui/state.rs': 'use super::P;\npub struct S;\n',
    }),
    [],
  );
});

test('an import only a type checker reads is no loop; a real one still is (datasette, plausible)', () => {
  assert.deepEqual(
    loops({
      'd/app.py': 'from .tokens import T\nclass App: pass\n',
      'd/tokens.py':
        'from typing import TYPE_CHECKING\n\nif TYPE_CHECKING:\n    from .app import App\n\nclass T: pass\n',
      'd/__init__.py': '',
    }),
    [],
  );
  const modal =
    "import { useCtx } from './ctx';\nexport type Modal = 'a' | 'b';\nexport const m = useCtx;\n";
  for (const line of [
    "import { Modal } from './modal';",
    "import type { Modal } from './modal';",
    "import { type Modal } from './modal';",
  ])
    assert.deepEqual(
      loops({ 'src/modal.ts': modal, 'src/ctx.ts': `${line}\nexport const useCtx = 1;\n` }),
      [],
      line,
    );
  assert.equal(
    loops({
      'src/modal.ts': modal,
      'src/ctx.ts': "import { m } from './modal';\nexport const useCtx = () => m;\n",
    }).length,
    1,
  );
  assert.equal(
    loops({ 'd/__init__.py': '', 'd/a.py': 'from . import b\n', 'd/b.py': 'from . import a\n' })
      .length,
    1,
  );
});

test('user.go is not screen behaviour; useCart.ts is (memos)', () => {
  const role = (p, lang) => guessRole({ p, lang, layer: 'logic', lines: 50, used: 1 });
  assert.doesNotMatch(role('store/user.go', 'Go'), /screen/);
  assert.doesNotMatch(role('src/users.ts', 'TypeScript'), /screen/);
  assert.match(role('src/useCart.ts', 'TypeScript'), /screen/);
  assert.match(role('src/hooks/use-cart.ts', 'TypeScript'), /screen/);
});

test('the longest file says what it leaves out', () => {
  const files = { 'src/a.js': 'x;\n'.repeat(900), 'test/a.test.js': 'x;\n'.repeat(2000) };
  const big = measuredHotspots(read(files)).find((h) => h.kind === 'size');
  assert.equal(big?.p, 'src/a.js');
  assert.match(big.md, /leaving out tests/);
});

test('an emoji with a skin tone goes whole (glow)', () => {
  assert.equal(describe('Render markdown, with pizzazz! 💅🏻'), 'Render markdown, with pizzazz!');
  assert.equal(describe('Version 2 #1'), 'Version 2 #1');
});

test('the story’s first press is a real button, never a text field or a delete (documenso)', async () => {
  const files = {
    'app/components/account-delete-dialog.tsx':
      'export const D = () => <div><Input aria-label="Confirm Email" onChange={setEmail} /><Button onClick={go}>Confirm Deletion</Button></div>;\n',
    'app/components/email-form.tsx':
      'export const E = () => <div><Input aria-label="Your Email" onChange={setEmail} /><Button onClick={send}>Send document</Button></div>;\n',
  };
  const facts = read(files);
  const found = await changeSuggestions({ facts, readFile: async (p) => files[p], press: true });
  assert.deepEqual(found, ['Send document']);
});

test('a repo’s own package is its own code; an outside one, or two that fit, isn’t guessed (documenso)', () => {
  const paths = new Set(['packages/lib/universal/id.ts', 'packages/a/x/y.ts', 'libs/a/x/y.ts']);
  assert.equal(
    ownPackageFile('@documenso/lib/universal/id', paths),
    'packages/lib/universal/id.ts',
  );
  assert.equal(ownPackageFile('@radix/slot/thing', paths), '');
  assert.equal(ownPackageFile('@me/a/x/y', paths), '');
  assert.equal(ownPackageFile('lodash/get', paths), '');
});

test('a comment or a $ in an import’s names never stops a project opening', () => {
  const b = "import { a } from './a';\nexport const c = 1;\nexport const b = () => a();\n";
  assert.deepEqual(
    loops({
      'src/a.ts':
        "import { c } from './b';\nimport { b /* (the old name */ } from './b';\nexport const a = () => b(c);\n",
      'src/b.ts': b,
    }),
    [['src/a.ts', 'src/b.ts']],
  );
  assert.deepEqual(
    loops({
      'src/a.ts': "import { $b } from './b';\nexport const a = 1;\n",
      'src/b.ts': "import { a } from './a';\nexport type $b = typeof a;\n",
    }),
    [],
  );
});

test('a Go tool made of commands isn’t a server; one that answers web requests is (gh, hugo, pocketbase)', () => {
  const mod =
    'module example.com/x\n\nrequire (\n\tgithub.com/spf13/cobra v1.8.0\n\tgoogle.golang.org/grpc v1.8.0\n)\n';
  /** @type {Record<string, string>} */
  const gh = { 'go.mod': mod, 'cmd/gh/main.go': 'package main\n\nfunc main() {}\n' };
  for (let i = 0; i < 12; i++) gh[`api/client${i}.go`] = `package api\n\nfunc C${i}() {}\n`;
  const server = (files) => read(files).files.some((f) => f.layer === 'server');
  assert.equal(server(gh), false);
  const web = 'package apis\n\nfunc H(w http.ResponseWriter, r *http.Request) {}\n';
  assert.equal(server({ ...gh, 'web/a.go': web, 'web/b.go': web, 'cmd/c.go': web }), true);
  assert.equal(
    server({ ...gh, 'go.mod': mod.replace('google.golang.org/grpc', 'github.com/go-chi/chi') }),
    true,
  );
});

test('a Python module brought in from its package is the one linked, not the package’s first file (fastapi template)', () => {
  const files = {
    'app/__init__.py': '',
    'app/crud.py': 'def create(x):\n    return x\n',
    'app/users.py': 'from app import crud\n\ndef sign_up(x):\n    return crud.create(x)\n',
    'app/both.py': 'from app import crud, VERSION\n',
  };
  const { files: read } = analyzeFiles({
    all: Object.keys(files),
    read: (p) => files[p] ?? null,
    root: '/x',
    name: 'x',
  });
  const uses = (p) =>
    read
      .find((f) => f.p === p)
      .imp.map((i) => read[i].p)
      .sort();
  assert.deepEqual(uses('app/users.py'), ['app/crud.py']);
  assert.deepEqual(uses('app/both.py'), ['app/__init__.py', 'app/crud.py']);
});

test('an import written inside a string is an example, not something the file uses (Bento’s own tests)', () => {
  const files = read({
    'package.json': '{"name":"x","main":"src/a.js"}',
    'src/a.js':
      "import { b } from './b.js';\nconst word = `the ${require('left-pad')('x')} expression`;\nexport const a = () => b(word);\nexport const later = () => import('chalk');\n",
    'src/b.js': 'export const b = (x) => x;\n',
    'src/c.js': 'export const c = 1;\n',
    'src/try.js':
      "import { a } from './a.js';\nconst file = `import express from 'express';\nimport { c } from './c.js';\n`;\nconst one = \"const r = require('react-hook-form')\";\nexport default [a, file, one];\n",
  }).files;
  const of = (p) => files.find((f) => f.p === p);
  assert.deepEqual(of('src/try.js').ext, []);
  assert.deepEqual(
    of('src/try.js').imp.map((i) => files[i].p),
    ['src/a.js'],
  );
  // (what's in a template's ${ } is real code)
  assert.deepEqual(of('src/a.js').ext.sort(), ['chalk', 'left-pad']);
});
