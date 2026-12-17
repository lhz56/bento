// The homepage, read as files. Its chat example quotes socketio/chat-example's pinned lines exactly, links each one at
// the pinned commit, keeps the teaching order (Sam gets the message before the confirmation is lost, the retry keeps
// A-0 and is refused, the same words sent again get A-1), credits the project and says it is a simulation. The hero's
// art ships as the approved picture in WebP, not as a page screenshot. The shipping quiz and the React challenge are
// gone from the homepage while their own pages and old links stay, the box keeps the pasted project out of the request,
// the examples and PR #3 sit just below the hero, the anchors land, and every ?v= on the site's own files is the hash
// of what ships (so a changed file is never served from an old cache).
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
const js = read('site/home.js');
const css = read('site/home.css');
const main = read('site/main.js');
const SHA = '07a183a618aea3e1c7f63c8d9bb1fcb78a1e99e8';
const BLOB = `https://github.com/socketio/chat-example/blob/${SHA}/`;

// the upstream copies are the pinned files, byte for byte
const upstream = {
  'index.html': read('test/fixtures/chat-example/index.html.txt'),
  'index.js': read('test/fixtures/chat-example/index.js.txt'),
};
check(
  sha256(upstream['index.html']) ===
    'df2cdeccb2f919d9b68b8f3c904387369982b21f21a6e8aa044eb714e3225e66' &&
    sha256(upstream['index.js']) ===
      '8f2922671753b13bdd884efe60d2782aa5511729be55663e3ef8b17f7322e7c1',
  `test/fixtures/chat-example is chat-example's index.html and index.js at ${SHA.slice(0, 7)}`,
);
const license = read('test/fixtures/chat-example/LICENSE.txt');
check(
  /The MIT License/.test(license) && /Copyright \(c\) 2014-2023 Guillermo Rauch/.test(license),
  'the pinned license is MIT, by Guillermo Rauch',
);
const L = (file, n) => upstream[file].split('\n')[n - 1].trim();

// the hero
const cutAt = home.indexOf('<section class="cut"');
const cut = home.slice(cutAt, home.indexOf('\n      </section>', cutAt));
const words = decode(cut);
// (the markup with the formatter's line breaks inside tags taken out)
const flat = cut.replace(/\s*\n\s*/g, '');
check(
  /<h1 id="cut-title">Take <br class="br" \/>software <br \/>apart<em>\.<\/em><\/h1>/.test(cut),
  'the headline is “Take software apart.”, three lines on a computer and two on a phone',
);
check(
  /Your Wi‑Fi drops\. Does Sam get two texts\?/.test(words) &&
    /Coffee at 3\? Send/.test(words) &&
    /Two attempts\. One message\./.test(words) &&
    /Same words\. Two messages\./.test(words),
  'the question, the draft, and both answers are there',
);
check(
  ['cut-1', 'cut-2', 'cut-3'].every((id) => cut.includes(`id="${id}"`)) &&
    /<label class="go" for="cut-2"\s*>Send/.test(cut) &&
    /<label class="go" for="cut-3"\s*>Send it again/.test(cut) &&
    /<label class="go" for="cut-1">Start over/.test(cut) &&
    /id="cut-1"[^>]*checked/.test(cut),
  'without a script, Send, Send it again and Start over still move between the three moments',
);
check(
  /:where\(#cut-2:checked\) ~ \.scene \.tag > span:nth-child\(2\)/.test(css) &&
    /<span>Server<\/span><span>Retry A-0<\/span><span>Send A-1<\/span>/.test(flat) &&
    /<span>Storage<\/span><span>1 saved<\/span><span>2 saved<\/span>/.test(flat) &&
    /Coffee at 3\?<b>A-0<\/b>/.test(cut) &&
    /Coffee at 3\?<b>A-1<\/b>/.test(cut),
  'the pins and Sam’s bubbles say Retry A-0 / 1 saved, then Send A-1 / 2 saved',
);

// the pinned lines the moments show
const shown = [
  ...cut.matchAll(
    /<a\s+href="([^"]+)"\s*>([\w.]+) · (\d+) <svg[\s\S]*?<\/a>\s*<code>([^<]+)<\/code>/g,
  ),
].map((m) => ({ href: m[1], file: m[2], n: Number(m[3]), code: decode(m[4]) }));
check(
  shown.map((s) => `${s.file}:${s.n}:${s.code}`).join() ===
    'index.js:30:client_offset TEXT UNIQUE,index.html:43:counter++',
  'one message rests on index.js 30 (UNIQUE), two messages on index.html 43 (counter++)',
  JSON.stringify(shown),
);
for (const s of shown) {
  check(
    s.href === `${BLOB}${s.file}#L${s.n}` && L(s.file, s.n).includes(s.code),
    `${s.file} ${s.n} is quoted from the pinned line and linked at ${SHA.slice(0, 7)}`,
    `${s.href} / “${L(s.file, s.n)}”`,
  );
}
check(
  L('index.js', 30) === 'client_offset TEXT UNIQUE,' &&
    L('index.html', 43) === 'const clientOffset = `${socket.id}-${counter++}`;',
  'line 30 is the UNIQUE column and line 43 makes a new ID on every Send',
);

// the steps home.js plays in between quote the pinned lines exactly
const quoted = Object.fromEntries(
  [...js.matchAll(/const (\w+) = line\('([\w.]+)', (\d+), (['"`])((?:\\.|(?!\4).)*)\4\);/g)].map(
    (m) => [m[1], { file: m[2], n: Number(m[3]), code: m[5].replace(/\\(.)/g, '$1') }],
  ),
);
check(Object.keys(quoted).length === 6, 'six pinned lines play between the moments');
for (const [name, q] of Object.entries(quoted))
  check(
    L(q.file, q.n).includes(q.code),
    `${name}: ${q.file} ${q.n} quotes “${q.code}”`,
    `the line is “${L(q.file, q.n)}”`,
  );
check(
  js.includes(`const BLOB =\n    '${BLOB}';`) &&
    /href="\$\{BLOB\}\$\{code\.file\}#L\$\{code\.n\}"/.test(js),
  'each step links its line at the pinned commit',
);
const body = (name) => {
  const a = js.indexOf(`const ${name} = async () => {`);
  return js.slice(a, js.indexOf('\n  };', a));
};
const order = (src) => [...src.matchAll(/show\((\w+)\)/g)].map((m) => m[1]).join(' ');
check(
  order(body('lostConfirmation')) === 'MAKE_ID INSERT EMIT CONFIRM RETRY REFUSED',
  'Send: the ID, the row, Sam gets it (61), then the confirmation (62) is lost, the retry (33) is refused (54)',
  order(body('lostConfirmation')),
);
check(
  body('lostConfirmation').indexOf('arrive(sam[0])') <
    body('lostConfirmation').indexOf("'Reply lost'") &&
    /say\(pin\.b, 'Retry A-0'/.test(body('lostConfirmation')) &&
    !/A-1/.test(body('lostConfirmation')) &&
    /say\(pin\.c, '1 saved'/.test(body('lostConfirmation')) &&
    !/2 saved/.test(body('lostConfirmation')),
  'Sam has the message before the confirmation is lost, and the retry keeps A-0 and one saved row',
);
check(
  order(body('sameWordsAgain')) === 'MAKE_ID INSERT EMIT' &&
    /send\('A-1'\)/.test(body('sameWordsAgain')) &&
    /saved\('2 saved'/.test(body('sameWordsAgain')) &&
    /arrive\(sam\[1\]\)/.test(body('sameWordsAgain')),
  'Send it again: a new ID A-1, a second row and a second message for Sam',
);
check(
  L('index.js', 52).includes('INSERT INTO messages (content, client_offset)') &&
    L('index.js', 61) === "io.emit('chat message', msg, result.lastID);" &&
    L('index.js', 62) === 'callback();' &&
    L('index.html', 33) === 'retries: 3,' &&
    L('index.js', 54).startsWith('if (e.errno === 19') &&
    L('index.js', 55) === 'callback();' &&
    L('index.js', 59) === 'return;',
  'upstream: 61 sends to everyone before 62 confirms, and a duplicate is confirmed and returns before 61',
);
check(
  /The confirmation got lost\. Your app retried with ID A-0, so the database blocked the duplicate\./.test(
    words,
  ) && /The same words got a new ID, A-1, so Sam sees both texts\./.test(words),
  'the plain words say what those lines do',
);
check(
  !/exactly[- ]once|guarantee|every chat|all chat|always deliver|never (lost|twice)|read receipt/i.test(
    words,
  ),
  'no claim of exactly-once delivery, guarantees, every chat app or read receipts',
);

// a simulation, credited, that sends and keeps nothing
check(
  /Simulated, nothing is sent\./.test(words) &&
    /chat-example © Guillermo Rauch, MIT/.test(words) &&
    cut.includes(`https://github.com/socketio/chat-example/blob/${SHA}/LICENSE`) &&
    cut.includes(`https://github.com/socketio/chat-example/tree/${SHA}`),
  'it says it is a simulation and credits chat-example, its author and license at the pinned commit',
);
check(
  !/fetch\(|sendBeacon|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB|count\(|import\(/.test(
    js,
  ),
  'the example loads, sends, counts and keeps nothing',
);
check(
  /<a href="try\/\?repo=socketio\/chat-example&amp;from=home" data-demo-open\s*>Open the chat project/.test(
    cut,
  ) &&
    /data-demo-open'\)\) count\('click', 'home-demo-open'\)/.test(main) &&
    (main.match(/home-demo-open/g) || []).length === 1,
  'only the “Open the chat project” handoff into /try is counted, as home-demo-open',
);
check(
  /prefers-reduced-motion: reduce/.test(js) && /!still\.matches/.test(js),
  'with reduced motion the moments change without the steps playing',
);

// the art: the approved picture, as WebP, loaded first, never a screenshot of the mock
const webp = (file) => {
  const b = fs.readFileSync(path.join(root, file));
  const vp8x = b.indexOf('VP8X');
  return {
    ok: b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP',
    alpha: vp8x > 0 && (b[vp8x + 8] & 0x10) !== 0,
    w: vp8x > 0 ? 1 + b.readUIntLE(vp8x + 12, 3) : 0,
    h: vp8x > 0 ? 1 + b.readUIntLE(vp8x + 15, 3) : 0,
    size: b.length,
  };
};
const big = webp('site/media/cutaway.webp');
const small = webp('site/media/cutaway-1024.webp');
check(
  big.ok && big.alpha && big.w === 1536 && big.h === 1024 && big.size < 260000,
  'the art is a 1536×1024 WebP with transparency, under 260 KB',
  JSON.stringify(big),
);
check(
  small.ok && small.alpha && small.w === 1024 && small.h === 683 && small.size < 130000,
  'and a 1024px one for phones',
  JSON.stringify(small),
);
check(
  /<img\s+src="media\/cutaway\.webp"\s+srcset="media\/cutaway-1024\.webp 1024w, media\/cutaway\.webp 1536w"[\s\S]*?width="1536"\s+height="1024"\s+fetchpriority="high"/.test(
    cut,
  ),
  'the art has its size in the page and loads first',
);
check(
  !/data:image|base64|New concept|Previous|concept/i.test(home) &&
    !/url\((?!#)/.test(css) &&
    !/https?:\/\/(?!github\.com|takeitapart\.app|schema\.org|www\.producthunt|news\.ycombinator|opensource\.org|api\.github)/.test(
      cut,
    ),
  'no screenshot, preview chrome, concept label or outside asset in the page',
);

// the shipping quiz and the React challenge are gone from the homepage; their pages and old links stay
const page = decode(home.slice(home.indexOf('<main'), home.indexOf('</main>')));
check(
  !/shipping|checkout|\$75|\$80|p-limit|upload|Can a failed test pass/i.test(page),
  'the homepage has no shipping quiz, upload exercise or React challenge',
);
check(
  !/href="[^"]*check\//.test(home) &&
    !/data-home-fee|data-checkout|data-challenge|try\/challenge\//.test(home),
  'the homepage links neither /check/ nor the React challenge',
);
const checkJs = read('site/check/checkout.js');
check(
  checkJs.includes('/^#fee-([05])$/') && checkJs.includes("location.search === '?from=home'"),
  'old /check/?from=home#fee-0 and #fee-5 links are still read on /check/',
);
const sitemap = read('site/sitemap.xml');
check(
  /<loc>https:\/\/takeitapart\.app\/check\/<\/loc>/.test(sitemap) &&
    /<loc>https:\/\/takeitapart\.app\/try\/challenge\/react-exit\/<\/loc>/.test(sitemap),
  '/check/ and the React challenge are still in the sitemap',
);

// the box, the examples and the anchors
check(
  /<form class="field" action="try\/" method="get" data-paste>/.test(home) &&
    /<input type="hidden" name="from" value="home" \/>/.test(home) &&
    /data-paste-bad hidden/.test(home) &&
    !/pattern=/.test(cut),
  'without a script the box still goes to /try, and with it main.js checks what was pasted',
);
check(
  /location\.href = `try\/\?from=home#repo=\$\{encodeURIComponent\(full\)\}`/.test(main) &&
    /count\('click', 'home-paste'\)/.test(main),
  'the pasted project travels in the fragment only, counted as a paste',
);
const getIt = home.slice(home.indexOf('<section class="get-it"'));
check(
  home.indexOf('<section class="get-it"') > cutAt &&
    home.indexOf('<section class="get-it"') < home.indexOf('<section class="ais"') &&
    [
      'shadcn-ui/taxonomy',
      'fabston/TradingView-Webhook-Bot',
      'HungryTurtleCode/multiplayerSnake',
    ].every((r) => getIt.includes(`try/?repo=${r}&amp;from=home" data-ex`)) &&
    getIt.includes('try/?repo=lhz56/bento/pull/3&amp;from=home" data-pull-example'),
  'the three projects and PR #3 sit just below the hero, counted as before',
);
check(
  /id="downloads"/.test(getIt.slice(0, getIt.indexOf('</section>'))) &&
    (getIt.match(/data-dl/g) || []).length >= 2 &&
    /media\/atlas\.mp4/.test(getIt.slice(0, getIt.indexOf('</section>'))),
  'the recording and the downloads (#downloads) follow them',
);
const ids = new Set([...home.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const anchors = [...home.matchAll(/<a [^>]*href="#([^"]+)"/g)].map((m) => m[1]);
check(
  anchors.length > 3 && anchors.every((a) => ids.has(a)),
  `every link to a part of the page lands (${[...new Set(anchors)].join(', ')})`,
  anchors.filter((a) => !ids.has(a)).join(),
);
check(
  /<a class="get" href="#downloads">Download<\/a>/.test(home) &&
    /<a class="how" href="#learn">How it works<\/a>/.test(home),
  'the header leads to the downloads and to how it works',
);
check(
  /closest\('\.get-it \.ctas, \.last \.ctas'\)/.test(main) && /\$\('\.get-it \.fine'\)/.test(main),
  'main.js still picks the download for the visitor’s computer',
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
  /href="home\.css\?v=/.test(home) && /src="home\.js\?v=[0-9a-f]+" defer/.test(home),
  'the homepage loads home.css and home.js',
);

if (fail) {
  console.log(`\n${fail} homepage check(s) failed`);
  process.exit(1);
}
console.log('\nThe homepage checks pass.');
