// The site's explainer pages, built from what Bento already knows:
//
//   /algorithms/<slug>/      every puzzle (src/puzzles.js, src/think.js) and every clever idea (src/ideas.js and its
//                            ready-made lesson in src/ideas-prebuilt.json)
//   /system-design/<id>/     every design you break on purpose (src/designs.js)
//   /how/<slug>/             how a popular open-source project works (scripts/pages/repos.mjs, written by hand)
//
// plus an index page for each, and site/sitemap.xml. The pages are plain HTML with no script of their own; the
// drawings are Bento's own (ui/IdeaArt.jsx, ui/PatternArt.jsx), rendered here to SVG. Each page ends in
// a link that opens the same thing in the browser version, where the code runs.
//
//   node scripts/build-pages.mjs            write the pages into site/
//   node scripts/build-pages.mjs --check    fail if site/ doesn't match what would be written (npm test runs this)
//   node scripts/build-pages.mjs --verify   check every repo path against GitHub, and pin the pages to that commit
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { allPuzzles, allStations, TIERS } from '../src/puzzles.js';
import { THINK } from '../src/think.js';
import { IDEAS, THEMES } from '../src/ideas.js';
import { DESIGNS, FORCES, diagramAt, forceById, nodeWidth } from '../src/designs.js';
import { IDEA_NAMES, PUZZLE_NAMES } from './pages/names.mjs';
import { REPOS } from './pages/repos.mjs';
import { changes, challengePath } from '../src/atlas/changeChallenges.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = path.join(root, 'site');
const LOCK = path.join(root, 'scripts/pages/repos.lock.json');
const ORIGIN = 'https://takeitapart.app';
const UPDATED = '2026-12-11'; // the day the pages' words last changed (the sitemap's lastmod)
const MODE = process.argv[2] || '';

// ─────────────────────────────────────────────── small helpers
const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
/** a link to lines of code, [[3-5|like this]], as just its words */
const unlink = (text) => String(text ?? '').replace(/\[\[\d+(?:-\d+)?\|([^\]]+)\]\]/g, '$1');
/** Bento's small Markdown, as HTML: **bold**, *italic*, `code`, [text](url), and [[3-5|a link to lines]] as its text */
const md = (text) =>
  esc(unlink(text))
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>');
/** paragraphs, and lines that start with "- " as a list */
const prose = (text) =>
  String(text ?? '')
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block.split('\n').filter((l) => l.trim());
      if (lines.length && lines.every((l) => /^\s*[-•] /.test(l)))
        return `<ul>${lines.map((l) => `<li>${md(l.replace(/^\s*[-•] /, ''))}</li>`).join('')}</ul>`;
      return `<p>${md(lines.join(' '))}</p>`;
    })
    .join('\n');
const plain = (text) => unlink(text).replace(/[`*]/g, '').replace(/\s+/g, ' ').trim();
const clip = (text, n = 155) => {
  const t = plain(text);
  if (t.length <= n) return t;
  const cut = t.slice(0, n - 1);
  return `${cut.slice(0, cut.lastIndexOf(' '))}…`;
};

// Python, lightly coloured: comments, strings, keywords, numbers
const KEYWORDS =
  /^(?:def|class|return|if|elif|else|for|while|in|not|and|or|import|from|as|with|try|except|finally|raise|pass|break|continue|lambda|yield|None|True|False|is|global|nonlocal|assert|del)$/;
const TOKEN = /(#.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|([A-Za-z_]\w*)|(\d[\d_.]*)/gm;
const paint = (line) => {
  let out = '';
  let at = 0;
  for (const m of line.matchAll(TOKEN)) {
    out += esc(line.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1]) out += `<i class="c">${esc(m[1])}</i>`;
    else if (m[2]) out += `<i class="s">${esc(m[2])}</i>`;
    else if (m[3]) out += KEYWORDS.test(m[3]) ? `<b>${m[3]}</b>` : m[3];
    else out += `<i class="n">${m[0]}</i>`;
  }
  return out + esc(line.slice(at));
};
/** code with what each line means in plain words beside it: [[code, words], …] */
const sideBySide = (rows) =>
  `<div class="code2" role="group" aria-label="Code, with what each line means">${rows
    .map(
      ([code, words]) =>
        `<div class="ln${code.trim() ? '' : ' gap'}"><code>${paint(code) || ' '}</code><span>${esc(words || '')}</span></div>`,
    )
    .join('')}</div>`;
/** a puzzle's code as written in src/puzzles.js: each line is "code   #> what it means" */
const puzzleRows = (src) =>
  String(src || '')
    .replace(/^\n+|\s+$/g, '')
    .split('\n')
    .map((line) => {
      const i = line.indexOf('#>');
      return i < 0 ? [line.trimEnd(), ''] : [line.slice(0, i).trimEnd(), line.slice(i + 2).trim()];
    });
const py = (v) =>
  JSON.stringify(v)
    .replace(/\btrue\b/g, 'True')
    .replace(/\bfalse\b/g, 'False')
    .replace(/\bnull\b/g, 'None')
    .replace(/,(?=\S)/g, ', ');

// ─────────────────────────────────────────────── the page around everything
function page({ url, title, desc, crumbs, ld, body, type = 'article' }) {
  const crumbList = {
    '@type': 'BreadcrumbList',
    itemListElement: [['Bento', '/'], ...crumbs].map(([name, href], i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name,
      item: ORIGIN + href,
    })),
  };
  const json = JSON.stringify(
    {
      '@context': 'https://schema.org',
      '@graph': [{ ...ld, url: ORIGIN + url, breadcrumb: crumbList }],
    },
    null,
    2,
  ).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(desc)}" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(desc)}" />
    <meta property="og:image" content="${ORIGIN}/media/social.png" />
    <meta property="og:url" content="${ORIGIN}${url}" />
    <meta property="og:type" content="${type}" />
    <meta property="og:site_name" content="Bento" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="canonical" href="${ORIGIN}${url}" />
    <meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="#0a0a0a" media="(prefers-color-scheme: dark)" />
    <meta name="color-scheme" content="light dark" />
    <link rel="icon" href="/favicon.ico" sizes="48x48" />
    <link rel="icon" href="/img/icon-96.png" type="image/png" sizes="96x96" />
    <link rel="icon" href="/img/logo.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="/img/apple-touch-icon.png" />
    <link rel="stylesheet" href="/style.css" />
    <link rel="stylesheet" href="/pages.css" />
    <script type="application/ld+json">
${json}
    </script>
  </head>
  <body>
    <header class="nav">
      <a class="brand" href="/" aria-label="Bento, home"
        ><img src="/img/logo.svg" alt="" width="22" height="22" />Bento</a
      >
      <nav class="links" aria-label="Sections">
        <a href="/how/">How it works</a>
        <a href="/algorithms/">Algorithms</a>
        <a href="/system-design/">System design</a>
        <a href="/#open">Open source</a>
      </nav>
      <div class="nav-end">
        <a class="stars" href="https://github.com/lhz56/bento" aria-label="Bento on GitHub"
          ><img src="/img/github.svg" alt="" width="16" height="16" /><span data-stars></span
        ></a>
        <a class="btn sm" href="/try/?from=page">Try it</a>
      </div>
    </header>

    <main id="top" class="page pg">
      <nav class="pg-crumbs" aria-label="You are here">
        ${[['Bento', '/'], ...crumbs]
          .map(([name, href], i, all) =>
            i === all.length - 1
              ? `<span>${esc(name)}</span>`
              : `<a href="${href}">${esc(name)}</a>`,
          )
          .join('<i aria-hidden="true">/</i>')}
      </nav>
${body}
    </main>

    <footer class="foot">
      <span class="who"
        ><img src="/img/logo.svg" alt="" width="16" height="16" />Made by
        <a href="https://github.com/lhz56">Lin Zaw</a></span
      >
      <nav aria-label="Links">
        <a href="mailto:maxzaw2017@gmail.com">Contact: maxzaw2017@gmail.com</a>
        <a href="https://github.com/lhz56/bento">GitHub</a>
        <a href="/how/">How popular projects work</a>
        <a href="/algorithms/">Algorithms, explained</a>
        <a href="/system-design/">System design</a>
        <a href="/compare/">Bento vs DeepWiki</a>
        <a href="/badge/">Badge for your README</a>
        <a href="/#faq">FAQ</a>
        <a href="/privacy/">Privacy</a>
        <a href="/terms/">Terms</a>
        <a href="https://github.com/lhz56/bento/issues">Report a problem</a>
      </nav>
      <p class="count-note">
        This site and the browser version count visits and clicks anonymously: no cookies, nothing
        personal.
      </p>
    </footer>
    <script src="/main.js" defer></script>
  </body>
</html>
`;
}
const head = (eyebrow, h1, sub) => `      <section class="pg-head">
        <p class="eyebrow">${esc(eyebrow)}</p>
        <h1 class="pg-h1">${esc(h1)}</h1>
        <p class="sub">${md(sub)}</p>
      </section>`;
const cta = (h2, href, label, fine) => `      <section class="last pg-last">
        <h2>${esc(h2)}</h2>
        <div class="ctas">
          <a class="btn" href="${href}">${esc(label)}</a>
          <a
            class="btn ghost"
            href="https://github.com/lhz56/bento-releases/releases/latest/download/Bento-arm64.dmg"
            data-dl
            >Download for Mac</a
          >
        </div>
        <p class="fine">${esc(fine)}</p>
      </section>`;
const section = (h2, inner, cls = '') => `      <section class="pg-sec ${cls}">
        ${h2 ? `<h2>${esc(h2)}</h2>` : ''}
${inner}
      </section>`;
const cards = (items) =>
  `<div class="pg-cards">${items
    .map(
      (x) =>
        `<a class="pg-card" href="${x.href}"><b>${esc(x.name)}</b><span>${esc(clip(x.line, 110))}</span></a>`,
    )
    .join('')}</div>`;
/** what search engines are told about a lesson page */
const lessonLd = ({ name, description, teaches, beginner = true }) => ({
  '@type': 'LearningResource',
  name,
  description: clip(description, 300),
  learningResourceType: 'Tutorial',
  ...(beginner ? { educationalLevel: 'Beginner' } : {}),
  teaches,
  inLanguage: 'en',
  isAccessibleForFree: true,
  dateModified: UPDATED,
  isPartOf: { '@id': `${ORIGIN}/#site` },
});
const reveal = (summary, inner) =>
  `<details class="pg-more"><summary>${esc(summary)}</summary>${inner}</details>`;

// ─────────────────────────────────────────────── what there is
const stations = allStations();
const stationOf = Object.fromEntries(stations.map((s) => [s.id, s]));
const puzzles = allPuzzles().map((p) => {
  const [slug, name] = PUZZLE_NAMES[p.id] || [];
  if (!slug)
    throw new Error(`No page name for puzzle "${p.id}" (PUZZLE_NAMES in scripts/pages/names.mjs)`);
  return { ...p, slug, name, url: `/algorithms/${slug}/` };
});
const prebuilt = JSON.parse(fs.readFileSync(path.join(root, 'src/ideas-prebuilt.json'), 'utf8'));
const ideas = IDEAS.map((idea) => {
  const [slug, name] = IDEA_NAMES[idea.id] || [];
  if (!slug)
    throw new Error(`No page name for idea "${idea.id}" (IDEA_NAMES in scripts/pages/names.mjs)`);
  if (!prebuilt[idea.id]) throw new Error(`No ready-made lesson for idea "${idea.id}"`);
  return { ...idea, slug, name, url: `/algorithms/${slug}/`, lesson: prebuilt[idea.id] };
});
const ideaPage = Object.fromEntries(ideas.map((i) => [i.id, i]));
{
  const slugs = [...puzzles, ...ideas].map((x) => x.slug);
  const twice = slugs.find((s, i) => slugs.indexOf(s) !== i);
  if (twice) throw new Error(`Two pages would be /algorithms/${twice}/`);
}
const designs = DESIGNS.map((d) => ({ ...d, url: `/system-design/${d.id}/` }));
const repos = REPOS.map((r) => ({ ...r, url: `/how/${r.slug}/` }));
// at the end of a project's page: the others in its section first, then the first of the rest, six in all
const related = (r) => {
  const mine = HOW_GROUPS.find(([, slugs]) => slugs.includes(r.slug))?.[1] || [];
  const order = [
    ...mine,
    ...HOW_GROUPS.flatMap(([, slugs]) => slugs).filter((x) => !mine.includes(x)),
  ];
  return order
    .filter((slug) => slug !== r.slug)
    .slice(0, 6)
    .map((slug) => repos.find((x) => x.slug === slug));
};
// the /how/ index in sections a learner would look for; every page is in exactly one (checked here)
const HOW_GROUPS = [
  [
    'Websites and apps',
    ['react', 'preact', 'vue', 'svelte', 'nextjs', 'htmx', 'tailwindcss', 'redux', 'zustand'],
  ],
  [
    'Servers and the web',
    ['express', 'flask', 'django', 'fastapi', 'nodejs', 'requests', 'axios', 'curl'],
  ],
  ['Databases and storage', ['postgresql', 'sqlite', 'redis', 'leveldb', 'raft']],
  [
    'Developer tools',
    ['git', 'docker', 'typescript', 'vite', 'esbuild', 'webpack', 'babel', 'prettier', 'ripgrep'],
  ],
  ['AI', ['nanogpt', 'micrograd', 'ollama', 'llama-cpp']],
  ['Money', ['bitcoin']],
];
{
  const listed = HOW_GROUPS.flatMap(([, slugs]) => slugs);
  const missing = REPOS.filter((r) => !listed.includes(r.slug)).map((r) => r.slug);
  const extra = listed.filter(
    (slug, i) => !REPOS.some((r) => r.slug === slug) || listed.indexOf(slug) !== i,
  );
  if (missing.length || extra.length)
    throw new Error(
      `HOW_GROUPS in scripts/build-pages.mjs: put ${missing.join(', ') || 'nothing'} in a section${extra.length ? `; unknown or twice: ${extra.join(', ')}` : ''}`,
    );
}
const lock = fs.existsSync(LOCK) ? JSON.parse(fs.readFileSync(LOCK, 'utf8')) : {};

// ─────────────────────────────────────────────── drawings (Bento's own components, as SVG)
async function drawings() {
  const { createServer } = await import('vite');
  const vite = await createServer({
    root,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  });
  try {
    const { IdeaArt } = await vite.ssrLoadModule('/src/ui/IdeaArt.jsx');
    const { PatternArt } = await vite.ssrLoadModule('/src/ui/PatternArt.jsx');
    const svg = (component, kind) =>
      renderToStaticMarkup(createElement(component, { kind, big: true })).replace(
        'aria-hidden="true"',
        'aria-hidden="true" focusable="false"',
      );
    return {
      idea: Object.fromEntries(ideas.map((i) => [i.id, svg(IdeaArt, i.art)])),
      pattern: Object.fromEntries(stations.map((s) => [s.id, svg(PatternArt, s.art)])),
    };
  } finally {
    await vite.close();
  }
}

// ─────────────────────────────────────────────── a puzzle
function puzzlePage(p, art) {
  const st = stationOf[p.st];
  const think = THINK[p.id] || [];
  const examples = (p.tests || []).slice(0, 2).map(([args, want]) => {
    const call =
      /^[a-z_]\w*$/i.test(p.fn) && p.fn !== 'play'
        ? `${p.fn}(${args.map(py).join(', ')})`
        : py(args[0]);
    return `<div class="pg-eg"><code>${esc(call)}</code><i aria-hidden="true">→</i><code>${esc(py(want))}</code></div>`;
  });
  const same = puzzles.filter((x) => x.st === p.st && x.id !== p.id);
  const idea = p.scale?.idea && ideaPage[p.scale.idea];
  const body = [
    head(`Algorithms · ${st.name}`, p.name, p.hook),
    section(
      'The problem',
      `        <div class="pg-split">
          <div>
            ${prose(p.md)}
            ${examples.join('\n            ')}
          </div>
          <figure class="pg-art" aria-label="${esc(st.name)}: ${esc(st.motto)}">
            ${art}
            <figcaption><b>${esc(st.name)}.</b> ${esc(st.motto)}. ${esc(st.like)}</figcaption>
          </figure>
        </div>`,
    ),
    p.startWorks
      ? section(
          'Start with the way that works',
          `        <p>This version is correct. It is also the slow one. Read it first: the fast way is easier to find once you can see what the slow way wastes.</p>
        ${sideBySide(puzzleRows(p.start))}`,
        )
      : '',
    section(
      'Now ask: what if there were a billion?',
      `        <p class="pg-big">${md(p.scale?.text || '')}</p>
        <p class="pg-chips"><span>Aim for <b>${esc(p.target)}</b></span><span>${esc(TIERS[p.tier][0])} ${esc(TIERS[p.tier][1] || p.tier)}</span></p>`,
    ),
    think.length || p.hints?.length
      ? section(
          'Think it through',
          `        ${think
            .map(
              (q) => `<div class="pg-q">
          <p><b>${md(q.q)}</b></p>
          <ul>${q.a.map((a) => `<li>${md(a)}</li>`).join('')}</ul>
          ${reveal('Show the answer', `<p><b>${md(q.a[q.ok])}.</b> ${md(q.why)}</p>`)}
        </div>`,
            )
            .join('\n        ')}
        ${
          p.hints?.length
            ? reveal(
                `Stuck? ${p.hints.length} nudges, smallest first`,
                `<ol>${p.hints.map((h) => `<li>${md(h)}</li>`).join('')}</ol>`,
              )
            : ''
        }`,
        )
      : '',
    section(
      'The fast way',
      `        <p>Try it yourself before you open this. ${p.startWorks ? 'The slow version above already passes every test, so you can change it one step at a time.' : ''}</p>
        ${reveal('Show the fast version', sideBySide(puzzleRows(p.fast)))}`,
    ),
    p.scale?.real || idea
      ? section(
          'Where it’s used for real',
          `        <ul class="pg-links">
          ${p.scale?.real?.url ? `<li><a href="${esc(p.scale.real.url)}">${esc(p.scale.real.label)}</a></li>` : ''}
          ${p.scale?.real?.repo ? `<li><a href="https://github.com/${esc(p.scale.real.repo)}${p.scale.real.file ? `/blob/HEAD/${esc(p.scale.real.file)}` : ''}">${esc(p.scale.real.label)}</a></li>` : ''}
          ${idea ? `<li><a href="${idea.url}">${esc(idea.name)}: ${esc(idea.title)}</a></li>` : ''}
        </ul>`,
        )
      : '',
    cta(
      'Solve it yourself.',
      `/try/?puzzle=${p.id}&from=page`,
      'Open this puzzle in your browser',
      'It runs right in the page: the tests, the gremlins that try to break it, and a race up to a billion. Free, in your browser.',
    ),
    same.length
      ? section(
          `More with ${st.name.toLowerCase()}`,
          `        ${cards(same.map((x) => ({ href: x.url, name: x.name, line: x.hook })))}`,
        )
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  return page({
    url: p.url,
    title: `${p.name}, explained from the slow way to the fast way · Bento`,
    desc: clip(
      `${p.hook} ${plain(p.md)} Start from code that works, see why it is slow, and find the ${p.target} way. Runs in your browser.`,
    ),
    crumbs: [
      ['Algorithms', '/algorithms/'],
      [p.name, p.url],
    ],
    ld: lessonLd({
      name: p.name,
      description: `${p.hook} ${plain(p.md)}`,
      teaches: st.name,
    }),
    body,
  });
}

// ─────────────────────────────────────────────── a clever idea
function ideaPageHtml(idea, art) {
  const L = idea.lesson;
  const theme = THEMES.find(([id]) => id === idea.theme)?.[1] || 'Clever ideas';
  const story = L.story
    .map((b) => {
      if (b.t === 'h') return `<h2>${esc(b.text)}</h2>`;
      if (b.t === 'p') return `<p>${md(b.md)}</p>`;
      if (b.t === 'term')
        return `<aside class="pg-term"><b>${esc(b.term)}</b><span>${md(b.plain)}</span>${b.like ? `<i>Like: ${md(b.like)}</i>` : ''}</aside>`;
      if (b.t === 'quiz')
        return `<div class="pg-q">
          <p><b>${md(b.q)}</b></p>
          <ul>${b.choices.map((c) => `<li>${md(c)}</li>`).join('')}</ul>
          ${reveal('Show the answer', `<p><b>${md(b.choices[b.answer])}.</b> ${md(b.why)}</p>`)}
        </div>`;
      if (b.t === 'try')
        return `<div class="pg-try"><b>Change it and see</b><ul>${b.items.map((x) => `<li>${md(x)}</li>`).join('')}</ul></div>`;
      return '';
    })
    .filter(Boolean)
    .join('\n        ');
  const lines = String(L.code || '')
    .replace(/\s+$/, '')
    .split('\n');
  const rows = lines.map((code, i) => [code, L.pseudo?.[i] || '']);
  const notes = (L.notes || [])
    .map(
      (n) =>
        `<li><b>${esc(n.label)}</b> <small>line${n.from === n.to ? ` ${n.from}` : `s ${n.from}–${n.to}`}</small><span>${md(n.text)}</span></li>`,
    )
    .join('');
  const asks = L.story.find((b) => b.t === 'next')?.items || [];
  const same = ideas.filter((x) => x.theme === idea.theme && x.id !== idea.id).slice(0, 6);
  const body = [
    head(`Algorithms · ${theme}`, idea.name, `**${idea.title}.** ${idea.hook}`),
    `      <section class="pg-sec pg-story">
        <figure class="pg-art wide" aria-hidden="true">${art}</figure>
        ${story}
      </section>`,
    section(
      'The code',
      `        <p>${esc(L.lang === 'python' ? 'Python' : L.lang)}, with what each line means beside it. It compares the clever way with ${esc(idea.vs)}.</p>
        ${sideBySide(rows)}
        ${notes ? `<ul class="pg-notes">${notes}</ul>` : ''}`,
    ),
    section(
      'Read more',
      `        <ul class="pg-links">
          ${idea.link ? `<li><a href="${esc(idea.link)}">${esc(new URL(idea.link).hostname.replace(/^www\./, ''))}: ${esc(idea.name)}</a></li>` : ''}
          ${idea.repo ? `<li><a href="https://github.com/${esc(idea.repo)}${idea.file ? `/blob/HEAD/${esc(idea.file)}` : ''}">The real code: ${esc(idea.repo)}</a></li>` : ''}
          ${asks.map((q) => `<li class="ask">Ask Bento: ${esc(q)}</li>`).join('\n          ')}
        </ul>`,
    ),
    cta(
      'Run it. Then change it.',
      `/try/?idea=${idea.id}&from=page`,
      'Open this lesson in your browser',
      'The code runs right in the page and draws as it goes. Free, in your browser.',
    ),
    same.length
      ? section(
          `More on ${theme.toLowerCase()}`,
          `        ${cards(same.map((x) => ({ href: x.url, name: x.name, line: x.title })))}`,
        )
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  return page({
    url: idea.url,
    title: `${idea.name}, explained with code you can run · Bento`,
    desc: clip(`${idea.title}. ${idea.hook} ${plain(idea.brief)}`),
    crumbs: [
      ['Algorithms', '/algorithms/'],
      [idea.name, idea.url],
    ],
    ld: lessonLd({
      name: `${idea.name}: ${idea.title}`,
      description: `${idea.hook} ${plain(idea.brief)}`,
      teaches: idea.concepts,
    }),
    body,
  });
}

// ─────────────────────────────────────────────── a system design
// the diagram after k fixes: boxes joined by lines, on the same 100 × 56 board the app draws on
function designSvg(design, k, label) {
  const { nodes, edges } = diagramAt(design, k);
  const before = k > 0 ? diagramAt(design, k - 1).nodes : nodes;
  return `<svg class="pg-dia" viewBox="0 0 100 56" role="img" aria-label="${esc(label)}: ${esc(
    Object.values(nodes)
      .map((n) => n.label)
      .join(', '),
  )}">${edges
    .map(
      ([a, b]) =>
        `<line x1="${nodes[a].x}" y1="${nodes[a].y}" x2="${nodes[b].x}" y2="${nodes[b].y}"/>`,
    )
    .join('')}${Object.entries(nodes)
    .map(([id, n]) => {
      const w = nodeWidth(n.label);
      return `<g transform="translate(${n.x} ${n.y})"${before[id] ? '' : ' class="new"'}><rect x="${-w / 2}" y="-6" width="${w}" height="12" rx="3"/><text y="-0.4" text-anchor="middle" class="ico">${n.icon}</text><text y="4.1" text-anchor="middle" class="lab">${esc(n.label)}</text></g>`;
    })
    .join('')}</svg>`;
}
function designPage(d) {
  const breaks = d.breaks
    .map((b, k) => {
      const force = forceById(b.force);
      const right = b.options.find((o) => o.ok);
      const idea = right.idea && ideaPage[right.idea];
      return `      <section class="pg-sec pg-break">
        <p class="eyebrow">Break ${k + 1} of ${d.breaks.length} · ${force.icon} ${esc(force.name)}</p>
        <h2>${esc(b.t)}</h2>
        <p>${md(b.story)}</p>
        <p class="pg-bad">${esc(d.meter)}: <b>${esc(b.bad)}</b></p>
        <p class="pg-ask"><b>${esc(b.ask)}</b></p>
        <ul class="pg-opts">${b.options.map((o) => `<li>${md(o.label)}</li>`).join('')}</ul>
        ${reveal(
          'Show the fix',
          `<p><b>${md(right.label)}.</b> ${md(right.why)}</p>
          ${designSvg(d, k + 1, `${d.title} after fix ${k + 1}`)}
          <p class="pg-good">${esc(d.meter)}: <b>${esc(b.good)}</b></p>
          <p><b>Why not the others?</b></p>
          <ul>${b.options
            .filter((o) => !o.ok)
            .map((o) => `<li><b>${md(o.label)}.</b> ${md(o.why)}</li>`)
            .join('')}</ul>
          ${idea ? `<p>The idea behind it: <a href="${idea.url}">${esc(idea.name)}</a>.</p>` : ''}`,
        )}
      </section>`;
    })
    .join('\n\n');
  const body = [
    head(
      `System design · ${d.like}`,
      `Design ${d.title.toLowerCase() === 'chatgpt' ? 'ChatGPT' : `a ${d.title.toLowerCase()} system`}`,
      d.hook,
    ),
    section(
      'The interview question',
      `        <p class="pg-big">${esc(d.prompt)}</p>
        <p>Here is the simplest version that works. An interviewer doesn’t want the finished drawing. They want to watch you keep it standing while it breaks, one problem at a time.</p>
        ${designSvg(d, 0, `${d.title}, the simplest version`)}`,
    ),
    breaks,
    section(
      'Say it in the interview',
      `        <ol class="pg-say">${d.say.map((l) => `<li>${md(l)}</li>`).join('')}</ol>`,
    ),
    section(
      'The six forces behind every design',
      `        <p>Every break above is one of these. Learn the forces and the moves that answer them, and a design you have never seen stops being new.</p>
        <div class="pg-forces">${FORCES.map(
          (f) =>
            `<div><b>${f.icon} ${esc(f.name)}</b><span>${esc(f.line)}</span><ul>${f.moves
              .map(
                ([m, id]) =>
                  `<li>${ideaPage[id] ? `<a href="${ideaPage[id].url}">${esc(m)}</a>` : esc(m)}</li>`,
              )
              .join('')}</ul></div>`,
        ).join('')}</div>`,
    ),
    cta(
      'Break it yourself.',
      `/try/?design=${d.id}&from=page`,
      'Open this design in your browser',
      'The diagram is live: press Break it, watch what goes wrong, and pick the fix. Free, in your browser.',
    ),
    section(
      'More designs',
      `        ${cards(designs.filter((x) => x.id !== d.id).map((x) => ({ href: x.url, name: x.title, line: x.hook })))}`,
    ),
  ].join('\n\n');
  return page({
    url: d.url,
    title: `System design: ${d.title}, broken ${d.breaks.length} ways and fixed · Bento`,
    desc: clip(
      `${d.prompt} Start with the simplest version, then fix it as it breaks: ${d.breaks.map((b) => b.t.toLowerCase()).join(', ')}.`,
    ),
    crumbs: [
      ['System design', '/system-design/'],
      [d.title, d.url],
    ],
    ld: lessonLd({
      name: `System design: ${d.title}`,
      description: `${d.prompt} ${d.hook}`,
      teaches: 'System design',
      beginner: false,
    }),
    body,
  });
}

// ─────────────────────────────────────────────── how a project works
const gh = (r, target) => {
  const at = lock[r.repo]?.sha || 'HEAD';
  if (target.ext) return `https://github.com/${target.ext}`;
  if (!target.path) return null;
  return `https://github.com/${r.repo}/${lock[r.repo]?.dirs?.includes(target.path) ? 'tree' : 'blob'}/${at}/${target.path}`;
};
const fileLink = (r, target) => {
  const href = gh(r, target);
  if (!href) return '';
  return `<a class="pg-file" href="${href}">${esc(target.ext || target.path)}</a>`;
};
function repoPage(r) {
  const pinned = lock[r.repo];
  const see = (r.see || []).map((id) => ideaPage[id]).filter(Boolean);
  const body = [
    head(`How it works · ${r.kind}`, `How ${r.name} works`, r.one),
    section(
      '',
      `        <p class="pg-like"><b>Think of it like this.</b> ${md(r.like)}</p>
        ${r.note ? `<p class="pg-note">${md(r.note)}</p>` : ''}
        <ol class="pg-flow" aria-label="The parts of ${esc(r.name)}, in the order things flow">
          ${r.parts
            .map(
              (p) => `<li>
            <i aria-hidden="true">${p.icon}</i>
            <b>${esc(p.name)}</b>
            <span>${md(p.does)}</span>
            ${fileLink(r, p)}${p.note ? `<small>${esc(p.note)}</small>` : ''}
          </li>`,
            )
            .join('\n          ')}
        </ol>`,
      'pg-top',
    ),
    section(
      `Follow one thing through: ${r.journey.title}`,
      `        <ol class="pg-steps">
          ${r.journey.steps.map((s) => `<li><span>${md(s.t)}</span>${fileLink(r, s)}</li>`).join('\n          ')}
        </ol>`,
    ),
    section(
      `The clever bit: ${r.clever.title}`,
      `        <p class="pg-clever">${md(r.clever.md)}</p>
        <p>${fileLink(r, r.clever)}</p>`,
    ),
    section(
      'Words you’ll meet',
      `        <dl class="pg-terms">
          ${r.terms.map((t) => `<div><dt>${esc(t.term)}</dt><dd>${md(t.plain)}</dd></div>`).join('\n          ')}
        </dl>`,
    ),
    section(
      'Good questions to ask next',
      `        <ul class="pg-asks">${r.ask.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>
        <p>Open ${esc(r.name)} in Bento and ask them there. It reads the project in your browser, draws its parts as a map you can press, and opens the real code behind each one.</p>`,
    ),
    cta(
      `Take ${r.name} apart yourself.`,
      `/try/?repo=${r.repo}&from=page`,
      `Open ${r.repo} in your browser`,
      'Free and open source. Opens in your browser, no account.',
    ),
    see.length
      ? section(
          'Ideas inside it',
          `        ${cards(see.map((x) => ({ href: x.url, name: x.name, line: x.title })))}`,
        )
      : '',
    section(
      'More projects, taken apart',
      `        ${cards(related(r).map((x) => ({ href: x.url, name: `How ${x.name} works`, line: x.one })))}
        <p class="pg-all"><a href="/how/">All ${repos.length} projects, taken apart →</a></p>
        <p class="pg-src">Written by hand from the code${
          pinned
            ? ` as it was on ${pinned.date} (<a href="https://github.com/${r.repo}/tree/${pinned.sha}">commit ${pinned.sha.slice(0, 7)}</a>)`
            : ''
        }. ${esc(r.name)} belongs to its authors; this page is an independent explanation. Spot a mistake? <a href="https://github.com/lhz56/bento/issues">Tell us</a>.</p>`,
    ),
  ]
    .filter(Boolean)
    .join('\n\n');
  return page({
    url: r.url,
    title: `How ${r.name} works: its parts, in plain words · Bento`,
    desc: clip(
      `${r.one} The parts of ${r.name}, one request followed through the real code, and the clever idea inside it.`,
    ),
    crumbs: [
      ['How it works', '/how/'],
      [r.name, r.url],
    ],
    ld: {
      '@type': 'TechArticle',
      headline: `How ${r.name} works`,
      description: clip(r.one, 300),
      about: {
        '@type': 'SoftwareSourceCode',
        name: r.name,
        codeRepository: `https://github.com/${r.repo}`,
      },
      inLanguage: 'en',
      isAccessibleForFree: true,
      dateModified: pinned?.date || UPDATED,
      author: { '@type': 'Person', name: 'Lin Zaw' },
      isPartOf: { '@id': `${ORIGIN}/#site` },
    },
    body,
  });
}

// ─────────────────────────────────────────────── the index pages
function hub({ url, name, h1, sub, title, desc, groups }) {
  const body = [
    head(name, h1, sub),
    ...groups.map((g) =>
      section(
        g.name,
        `        ${g.line ? `<p>${esc(g.line)}</p>` : ''}\n        ${cards(g.items)}`,
      ),
    ),
    cta(
      'Or bring your own.',
      '/try/?from=page',
      'Open Bento in your browser',
      'Paste any public GitHub link and see how it’s built. Free, in your browser.',
    ),
  ].join('\n\n');
  return page({
    url,
    title,
    desc,
    type: 'website',
    crumbs: [[name, url]],
    ld: {
      '@type': 'CollectionPage',
      name: h1,
      description: desc,
      inLanguage: 'en',
      dateModified: UPDATED,
      isPartOf: { '@id': `${ORIGIN}/#site` },
    },
    body,
  });
}

// ─────────────────────────────────────────────── --verify: the repo pages against the real repos
async function verify() {
  const token = process.env.GITHUB_TOKEN;
  const api = async (p) => {
    const res = await fetch(`https://api.github.com/${p}`, {
      headers: {
        accept: 'application/vnd.github+json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    });
    if (!res.ok) throw new Error(`GitHub said ${res.status} for ${p}`);
    return res.json();
  };
  const next = {};
  let wrong = 0;
  for (const r of REPOS) {
    const info = await api(`repos/${r.repo}`);
    const commit = await api(`repos/${r.repo}/commits/${info.default_branch}`);
    const tree = await api(`repos/${r.repo}/git/trees/${commit.sha}?recursive=1`);
    const named = [...r.parts, ...r.journey.steps, r.clever].map((x) => x.path).filter(Boolean);
    const files = new Set(tree.tree.filter((x) => x.type === 'blob').map((x) => x.path));
    const dirs = new Set(tree.tree.filter((x) => x.type === 'tree').map((x) => x.path));
    // a repo too big for one list (webpack): each path the page names is asked about on its own, at the same commit
    if (tree.truncated)
      for (const p of new Set(named)) {
        if (files.has(p) || dirs.has(p)) continue;
        const got = await api(`repos/${r.repo}/contents/${p}?ref=${commit.sha}`).catch(() => null);
        if (Array.isArray(got)) dirs.add(p);
        else if (got?.type === 'file') files.add(p);
      }
    const missing = [...new Set(named)].filter((p) => !files.has(p) && !dirs.has(p));
    for (const p of missing) console.log(`✗ ${r.repo}: no such path: ${p}`);
    wrong += missing.length;
    next[r.repo] = {
      sha: commit.sha,
      date: commit.commit.committer.date.slice(0, 10),
      dirs: [...new Set(named)].filter((p) => dirs.has(p)).sort(),
    };
    if (!missing.length)
      console.log(`✓ ${r.repo}: ${new Set(named).size} paths, at ${commit.sha.slice(0, 7)}`);
  }
  if (wrong) {
    console.log(
      `\n${wrong} path${wrong === 1 ? '' : 's'} to fix in scripts/pages/repos.mjs. Nothing was written.`,
    );
    process.exit(1);
  }
  fs.writeFileSync(LOCK, `${JSON.stringify(next, null, 2)}\n`);
  console.log('\nWrote scripts/pages/repos.lock.json. Now run: node scripts/build-pages.mjs');
}

// ─────────────────────────────────────────────── build
async function build() {
  const art = await drawings();
  /** @type {Map<string, string>} path under site/ → contents */
  const out = new Map();
  // (forward slashes on every system: the sitemap's addresses are made from these)
  const put = (url, html) => out.set(`${url.replace(/^\//, '')}index.html`, html);

  for (const p of puzzles) put(p.url, puzzlePage(p, art.pattern[p.st]));
  for (const i of ideas) put(i.url, ideaPageHtml(i, art.idea[i.id]));
  for (const d of designs) put(d.url, designPage(d));
  for (const r of repos) put(r.url, repoPage(r));

  put(
    '/algorithms/',
    hub({
      url: '/algorithms/',
      name: 'Algorithms',
      h1: 'Algorithms, explained from the slow way up',
      sub: `${puzzles.length} interview classics and ${ideas.length} ideas that run the internet. Each starts from code that already works, and every one runs in your browser.`,
      title: 'Algorithms explained in plain words, with code you can run · Bento',
      desc: `${puzzles.length} interview algorithms and ${ideas.length} real-world ones (Bloom filters, consistent hashing, Raft), each explained from the slow way to the fast way, with code that runs in your browser.`,
      groups: [
        ...stations
          .map((s) => ({
            name: s.name,
            line: `${s.motto}. ${s.like}`,
            items: puzzles
              .filter((p) => p.st === s.id)
              .map((p) => ({ href: p.url, name: p.name, line: p.hook })),
          }))
          .filter((g) => g.items.length),
        ...THEMES.filter(([id]) => id !== 'all').map(([id, name]) => ({
          name: `In the real world: ${name.toLowerCase()}`,
          items: ideas
            .filter((i) => i.theme === id)
            .map((i) => ({ href: i.url, name: i.name, line: i.title })),
        })),
      ],
    }),
  );
  put(
    '/system-design/',
    hub({
      url: '/system-design/',
      name: 'System design',
      h1: 'System design, by breaking things',
      sub: 'Start with the simplest version that works. Then something breaks, and you fix it. That is the whole interview.',
      title: 'System design interview questions, broken and fixed step by step · Bento',
      desc: `Learn system design by breaking designs on purpose: ${DESIGNS.map((d) => d.title.toLowerCase()).join(', ')}. Each starts simple and is fixed one failure at a time.`,
      groups: [
        {
          name: 'Designs you break on purpose',
          items: designs.map((d) => ({ href: d.url, name: `Design: ${d.title}`, line: d.hook })),
        },
        {
          name: 'The moves, each with code you can run',
          line: 'Every fix in a design is one of a small set of ideas.',
          items: [...new Set(FORCES.flatMap((f) => f.moves.map(([, id]) => id)).filter(Boolean))]
            .map((id) => ideaPage[id])
            .filter(Boolean)
            .map((i) => ({ href: i.url, name: i.name, line: i.title })),
        },
      ],
    }),
  );
  put(
    '/how/',
    hub({
      url: '/how/',
      name: 'How it works',
      h1: 'How popular projects work',
      sub: 'Famous open-source code, taken apart in plain words: the parts, one request followed through the real files, and the clever idea inside.',
      title: 'How popular open-source projects work, in plain words · Bento',
      desc: `How ${REPOS.slice(0, 5)
        .map((r) => r.name)
        .join(
          ', ',
        )} and more work inside: their parts, one request followed through the real code, and the clever idea in each.`,
      groups: HOW_GROUPS.map(([name, slugs]) => ({
        name,
        items: slugs.map((slug) => {
          const r = repos.find((x) => x.slug === slug);
          return { href: r.url, name: `How ${r.name} works`, line: r.one };
        }),
      })),
    }),
  );

  // Challenge pages are generated by the web build. They share the same URL
  // helper as the reader, so a link from search opens the playable question.
  const playable = ['/', '/try/', ...changes.map(challengePath)];
  const fixed = [...playable, '/check/', '/compare/', '/badge/', '/ai/', '/privacy/', '/terms/'];
  const made = [...out.keys()].map((f) => `/${f.replace(/index\.html$/, '')}`).sort();
  const sitemapEntry = (url) => {
    const date =
      url === '/'
        ? '2026-12-16'
        : url === '/check/'
          ? '2026-12-15'
          : playable.includes(url)
            ? '2026-12-12'
            : UPDATED;
    return `  <url><loc>${ORIGIN}${url}</loc><lastmod>${date}</lastmod></url>`;
  };
  out.set(
    'sitemap.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...fixed, ...made].map(sitemapEntry).join('\n')}
</urlset>
`,
  );

  // what the browser version can offer for a question it has no AI for ("how does Git work?" → this page): the
  // pages' names and words, small enough to ship in the app (src/how-index.json)
  const HOW_INDEX = path.join(root, 'src/how-index.json');
  const howIndex = `${JSON.stringify(
    REPOS.map((r) => ({
      slug: r.slug,
      name: r.name,
      repo: r.repo,
      kind: r.kind,
      find: [r.one, r.clever?.title, r.journey?.title, ...(r.parts || []).map((x) => x.name)]
        .filter(Boolean)
        .join(' '),
    })),
    null,
    1,
  )}\n`;

  if (MODE === '--check') {
    if (
      !fs.existsSync(HOW_INDEX) ||
      fs.readFileSync(HOW_INDEX, 'utf8').replace(/\r\n/g, '\n') !== howIndex
    ) {
      console.log('✗ src/how-index.json is out of date.\n  Run: node scripts/build-pages.mjs');
      process.exit(1);
    }
    const stale = [...out].filter(
      ([file, text]) =>
        !fs.existsSync(path.join(SITE, file)) ||
        // (a Windows checkout may have turned the line ends into \r\n)
        fs.readFileSync(path.join(SITE, file), 'utf8').replace(/\r\n/g, '\n') !== text,
    );
    if (stale.length) {
      console.log(
        `✗ ${stale.length} of the site’s pages are out of date (${stale
          .slice(0, 3)
          .map(([f]) => f)
          .join(', ')}…).`,
      );
      console.log('  Run: node scripts/build-pages.mjs');
      process.exit(1);
    }
    const unpinned = REPOS.filter((r) => !lock[r.repo]);
    if (unpinned.length) {
      console.log(
        `✗ Not checked against the real repo yet: ${unpinned.map((r) => r.repo).join(', ')}`,
      );
      console.log('  Run: node scripts/build-pages.mjs --verify');
      process.exit(1);
    }
    console.log(`✓ the site’s ${out.size - 1} explainer pages are up to date`);
    return;
  }
  fs.writeFileSync(HOW_INDEX, howIndex);
  for (const [file, text] of out) {
    fs.mkdirSync(path.dirname(path.join(SITE, file)), { recursive: true });
    fs.writeFileSync(path.join(SITE, file), text);
  }
  console.log(
    `Wrote ${out.size - 1} pages: ${puzzles.length + ideas.length} algorithms, ${DESIGNS.length} designs, ${REPOS.length} projects, 3 index pages, and the sitemap.`,
  );
}

if (MODE === '--verify') await verify();
else await build();
process.exit(0);
