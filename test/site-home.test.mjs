// The homepage, read as files. It is the centered "Take software apart." again: the Hacker News and Product Hunt
// badges above the title, the box for a project or pull request, two walkthroughs, Snake, the React challenge and PR #3,
// the block to play with (toy.js) and the downloads, with the header's GitHub star count read live from GitHub (never written
// into the page). The shipping quiz and the cutaway are gone while /check/ and its old links stay, the box keeps the
// pasted project out of the request, every Windows link is one installer, the anchors land, and every ?v= on the site's own
// files is the hash of what ships (so a changed file is never served from an old cache).
// node test/site-home.test.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
let fail = 0;
const check = (ok, label, extra = '') => {
  if (!ok) fail++;
  console.log(`${ok ? '✓' : '✗'} ${label}${ok ? '' : ` → ${extra}`}`);
};
const decode = (html) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

const home = read('site/index.html');
const main = read('site/main.js');

// the hero
const heroAt = home.indexOf('<section class="hero">');
const hero = home.slice(heroAt, home.indexOf('\n      </section>', heroAt));
check(
  heroAt > 0 && heroAt < home.indexOf('<section', home.indexOf('<main')) + 1,
  'the hero is the first section of the page',
);
const at = (s) => hero.indexOf(s);
const order = [
  'class="seen"',
  'class="eyebrow"',
  '<h1>Take software apart.</h1>',
  'class="sub on-wide"',
  'data-paste>',
  'class="toy" data-toy hidden',
  'class="examples"',
  'class="hero-changes"',
  'class="window hero-win',
  'id="downloads"',
];
check(
  order.every((s, i) => at(s) >= 0 && (i === 0 || at(order[i - 1]) < at(s))),
  'badges, title, box, the block to play with, examples, the React challenge and PR #3, recording, downloads, in that order',
  order.map((s) => `${s}@${at(s)}`).join(' '),
);
check(
  /href="https:\/\/news\.ycombinator\.com\/item\?id=50796407"[\s\S]*?Front page of <b>Hacker News<\/b>/.test(
    hero,
  ) &&
    /href="https:\/\/www\.producthunt\.com\/products\/bento-11"[\s\S]*?Featured on <b>Product Hunt<\/b>/.test(
      hero,
    ),
  'the Hacker News and Product Hunt badges sit above the title',
);
check(
  /class="sub on-wide">\s*See how the things you use every day work, from real code\./.test(hero) &&
    /class="sub on-phone">\s*See how the things you use every day work, then break them\./.test(
      hero,
    ),
  'the line under the title: what Bento shows you, on a laptop and a phone',
);
check(
  ['song', 'map'].every((x) =>
    hero.includes(`class="on-wide" href="try/?play=${x}&amp;from=home" data-ex`),
  ) &&
    /href="try\/\?repo=HungryTurtleCode\/multiplayerSnake&amp;from=home"\s+data-ex\s+data-snake\s/.test(
      hero,
    ) &&
    hero.includes('href="try/challenge/react-exit/?from=home" data-challenge') &&
    hero.includes('try/?repo=lhz56/bento/pull/3&amp;from=home"\n            data-pull-example'),
  'two walkthroughs, Snake, the React challenge and PR #3 open /try, each marked to be counted',
);
check(
  /src="media\/film\.mp4"\s+poster="media\/film\.jpg"/.test(hero) &&
    fs.existsSync(path.join(root, 'site/media/film.mp4')) &&
    fs.existsSync(path.join(root, 'site/media/film.jpg')),
  'the film is there for a laptop',
);
check(
  !fs.readFileSync(path.join(root, 'site/media/film.mp4')).includes('mp4a') &&
    fs.readFileSync(path.join(root, 'site/media/film-sound.mp4')).includes('mp4a') &&
    hero.includes('data-sound="media/film-sound.mp4"'),
  'the film that starts by itself has no sound in it (Safari can refuse one that does); the one with music is asked for',
);
{
  // Safari plays a long moving picture slower and slower: 357 frames were down to half speed after ten seconds
  const frames = fs.readFileSync(path.join(root, 'docs/media/bento.webp'), 'latin1').split('ANMF');
  check(frames.length - 1 <= 130, 'the GitHub page’s moving picture is short enough for Safari');
}
// the block: its files load after main.js (it counts through it), and without JavaScript nothing empty shows
{
  const toy = read('site/toy.js');
  const data = read('site/toy-data.js');
  const at = (f) => home.search(new RegExp(`src="${f.replace('.', '\\.')}\\?v=`));
  check(
    at('main.js') > 0 && at('main.js') < at('toy-data.js') && at('toy-data.js') < at('toy.js'),
    'the block loads after main.js, its stories before its script',
  );
  check(
    /window\.bentoCount = count/.test(main) && !/fetch\(|XMLHttpRequest|sendBeacon/.test(toy),
    'it counts through main.js, and asks the network for nothing',
  );
  const { toys } = JSON.parse(data.slice(data.indexOf('{'), data.lastIndexOf('}') + 1));
  check(
    toys.length === 3 &&
      toys.every(
        (t) => t.parts.length === 4 && t.head.endsWith('?') && t.parts.every((x) => x.off),
      ),
    'three things to open, each a question with four layers',
  );
}
check(
  /if \(a\.hasAttribute\('data-ex'\)\) count\('click', 'home-example'\)/.test(main) &&
    /hasAttribute\('data-pull-example'\)\) count\('click', 'home-pull'\)/.test(main) &&
    /hasAttribute\('data-challenge'\)\) count\('click', 'home-challenge'\)/.test(main),
  'main.js counts an example, the challenge and PR #3 by kind, never which',
);
// the Snake example asks its puzzle's question, names Snake, and is also counted on its own
{
  const snake = hero.slice(
    hero.lastIndexOf('<a', hero.indexOf('data-snake')),
    hero.indexOf('</a', hero.indexOf('data-snake')),
  );
  check(
    /<b>Snake<\/b><span>Both players crash\. Who wins\?<\/span>/.test(snake) &&
      /class="ex-q"/.test(snake) &&
      /aria-label="Snake: Both players crash\. Who wins\?"/.test(snake) &&
      (hero.match(/data-snake/g) || []).length === 1 &&
      (hero.match(/multiplayerSnake/g) || []).length === 1,
    'the Snake example asks “Both players crash. Who wins?” once, with Snake named',
  );
  check(
    /if \(a\.hasAttribute\('data-snake'\)\) count\('click', 'home-snake'\);\n\s*if \(a\.hasAttribute\('data-ex'\)\)/.test(
      main,
    ),
    'main.js counts a Snake click as home-snake as well as home-example',
  );
  const css = read('site/style.css');
  check(
    /@media \(max-width: 735px\) \{\s*\.examples span \{\s*display: none;\s*\}\s*\.examples \.ex-q span \{\s*display: inline;/.test(
      css,
    ),
    'the question stays readable on a phone, where the other examples drop their words',
  );
}

// the GitHub star count: GitHub's own number, or the word GitHub, never one written into the page
const navAt = home.indexOf('<header class="nav">');
const nav = home.slice(navAt, home.indexOf('</header>', navAt));
check(
  /<a class="stars" href="https:\/\/github\.com\/lhz56\/bento" aria-label="Bento on GitHub"\s*><img src="img\/github\.svg"[^>]*\/><span data-stars><\/span\s*><\/a>/.test(
    nav,
  ),
  'the header links GitHub with an empty star count for main.js to fill',
);
check(
  main.includes("fetch('https://api.github.com/repos/lhz56/bento')") &&
    /stargazers_count/.test(main) &&
    /!Number\.isFinite\(n\)\s*\? 'GitHub'/.test(main),
  'main.js reads the count from GitHub and says GitHub when it can’t',
);
check(
  !/<span data-stars>[^<]/.test(home) && !/stargazers_count\s*[:=]\s*\d/.test(main),
  'no star count is written by hand',
);

// what left: the shipping quiz and the cutaway; /check/ and its old links stay
const page = decode(home.slice(home.indexOf('<main'), home.indexOf('</main>')));
check(
  !/shipping|checkout|\$75|\$80|p-limit|Wi‑Fi|Coffee at 3|chat-example/i.test(page) &&
    !/href="[^"]*check\//.test(home) &&
    !/data-home-fee|data-checkout|data-demo-open|cutaway|home\.(css|js)/.test(home),
  'the homepage has no shipping quiz, /check/ link or cutaway',
);
check(
  [
    'site/home.css',
    'site/home.js',
    'site/media/cutaway.webp',
    'site/media/cutaway-1024.webp',
  ].every((f) => !fs.existsSync(path.join(root, f))) &&
    !/home-demo-open|data-home-fee|data-checkout/.test(main),
  'the cutaway’s files and counters are gone',
);
const checkJs = read('site/check/checkout.js');
check(
  checkJs.includes('/^#fee-([05])$/') && checkJs.includes("location.search === '?from=home'"),
  'old /check/?from=home#fee-0 and #fee-5 links are still read on /check/',
);
const sitemap = read('site/sitemap.xml');
check(
  /<loc>https:\/\/takeitapart\.app\/<\/loc><lastmod>2026-12-16<\/lastmod>/.test(sitemap) &&
    /<loc>https:\/\/takeitapart\.app\/check\/<\/loc>/.test(sitemap) &&
    /<loc>https:\/\/takeitapart\.app\/try\/challenge\/react-exit\/<\/loc>/.test(sitemap),
  'the homepage, /check/ and the React challenge are in the sitemap',
);

// the box, the downloads and the anchors
check(
  /<form class="paste" action="try\/" method="get" data-paste>/.test(hero) &&
    /<input type="hidden" name="from" value="home" \/>/.test(hero) &&
    /data-paste-bad hidden/.test(hero) &&
    !/pattern=/.test(hero),
  'without a script the box still goes to /try, and with it main.js checks what was pasted',
);
check(
  /location\.href = `try\/\?from=home#repo=\$\{encodeURIComponent\(full\)\}`/.test(main) &&
    /count\('click', 'home-paste'\)/.test(main),
  'the pasted project travels in the fragment only, counted as a paste',
);
// (the installer the site offers: WINDOWS_BUILD in site/main.js, moved to each release's build)
const exe = /const WINDOWS_BUILD =\s*'([^']+)'/.exec(main)?.[1] || '(no WINDOWS_BUILD)';
check(
  (home.match(/Bento-[\d.]+-x64\.exe/g) || []).length === 3 &&
    home.split(exe).length - 1 === 3 &&
    main.includes(`'${exe}'`) &&
    /\/releases\/download\/v([\d.]+)\/Bento-\1-x64\.exe$/.test(exe),
  `every Windows link is the same installer (${exe.split('/').pop()})`,
);
check(
  (hero.match(/data-dl/g) || []).length >= 1 &&
    /closest\('\.hero \.ctas, \.last \.ctas'\)/.test(main) &&
    /\$\('\.hero \.fine:not\(\.made, \.in-browser\)'\)/.test(main),
  'main.js still picks the download for the visitor’s computer',
);
const ids = new Set([...home.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const anchors = [...home.matchAll(/<a [^>]*href="#([^"]+)"/g)].map((m) => m[1]);
check(
  anchors.length > 3 && anchors.every((a) => ids.has(a)),
  `every link to a part of the page lands (${[...new Set(anchors)].join(', ')})`,
  anchors.filter((a) => !ids.has(a)).join(),
);
check(
  ['learn', 'apart', 'more', 'open'].every((id) => nav.includes(`<a href="#${id}">`)),
  'the header leads to Learn, Take apart, Features and Open source',
);
check(
  /COUNT = 'https:\/\/qpuocdtzpmfomyjhvksl\.supabase\.co\/rest\/v1\/rpc\/bento_hit'/.test(main) &&
    /counters receive no question text, code or personal identifiers/.test(decode(home)),
  'the counter is Bento’s own project, and the page says what it counts',
);

// cache busting: each ?v= is the first 10 hex of the file's sha256
for (const file of ['site/index.html', 'site/check/index.html']) {
  const html = read(file);
  const refs = [...html.matchAll(/(?:href|src)="(\.?\/?)([\w./-]+\.(?:css|js))\?v=([0-9a-f]+)"/g)];
  check(refs.length >= 2, `${file} versions its own files`);
  for (const m of refs) {
    const target = m[1] === '/' ? path.join('site', m[2]) : path.join(path.dirname(file), m[2]);
    // Hash the text as read(), with CRLF folded to LF: a Windows checkout (core.autocrlf) turns the LF in git into CRLF
    // in the working tree, so raw bytes would hash differently from the LF files that are deployed. Only CSS/JS match
    // the pattern above; images and other binaries are never hashed through read().
    const hash = sha256(read(target)).slice(0, 10);
    check(hash === m[3], `${file}: ${m[2]}?v= matches what ships`, `${m[3]} ≠ ${hash}`);
  }
}
check(
  /href="style\.css\?v=/.test(home) && /src="main\.js\?v=[0-9a-f]+" defer/.test(home),
  'the homepage loads its versioned style.css and main.js',
);

if (fail) {
  console.log(`\n${fail} homepage check(s) failed`);
  process.exit(1);
}
console.log('\nThe homepage checks pass.');
