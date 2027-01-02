// Recordings play only while you can see them, sections fade in once, the feature tabs play through by themselves,
// the nav marks where you are. The version and star count come from GitHub.
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// things that aren't out yet: a <template data-flag="x"> joins the page only when x is true here, so nobody reads about
// it early. To look at one before then, add ?preview=x to the address.
// chatgpt: Bento Code is in OpenAI's review. Turn it on once it's published there.
const FLAGS = { chatgpt: false };
const preview = new URLSearchParams(location.search).get('preview');
$$('template[data-flag]').forEach((t) => {
  if (!FLAGS[t.dataset.flag] && preview !== t.dataset.flag) return;
  $(`[data-flag-slot="${t.dataset.into}"]`)?.replaceWith(t.content.cloneNode(true));
});

// recordings: play in view, pause out of it
const vids = new IntersectionObserver(
  (es) =>
    es.forEach((e) => {
      if (e.isIntersecting && !still) e.target.play().catch(() => {});
      else e.target.pause();
    }),
  { threshold: 0.25 },
);
$$('video').forEach((v) => vids.observe(v));

// the film: what plays by itself has no sound in it at all (Safari can refuse to start one that does, even muted). The
// one with music comes, from the top, when someone asks for it: the button, or the picture itself
$$('[data-sound]').forEach((b) => {
  const v = $('video', b.parentElement);
  const quiet = v.getAttribute('src');
  const say = () => {
    b.setAttribute('aria-pressed', String(!v.muted));
    b.textContent = v.muted ? 'Play with sound' : 'Sound off';
  };
  b.addEventListener('click', () => {
    const on = v.muted;
    v.muted = !on;
    if (on && v.getAttribute('src') === quiet) v.src = b.dataset.sound;
    if (on) {
      v.currentTime = 0;
      v.play().catch(() => {});
    }
    say();
  });
  v.addEventListener('click', () => (v.paused || v.muted ? b.click() : v.pause()));
});

// arrivals
const once = new IntersectionObserver(
  (es) =>
    es.forEach((e) => {
      if (!e.isIntersecting) return;
      once.unobserve(e.target);
      e.target.classList.add('in');
    }),
  { threshold: 0.15 },
);
$$(
  '.ais, .said, .feature .copy, .feature .window, .tabs, .facts, .open > *, .faq-list, .which-grid, .last',
).forEach((el) => {
  el.classList.add('rv');
  once.observe(el);
});

// nav: a hairline once you scroll, and the section you're in
const nav = $('.nav');
// (only links to a part of this page; on another page they lead back to the home page's parts)
const marks = $$('.links a[href^="#"]')
  .map((a) => [a, $(a.getAttribute('href'))])
  .filter(([, s]) => s);
const onScroll = () => {
  nav?.classList.toggle('scrolled', scrollY > 8);
  const y = innerHeight * 0.4;
  let cur = null;
  for (const [a, s] of marks) {
    const b = s.getBoundingClientRect();
    if (b.top < y && b.bottom > y) cur = a;
  }
  marks.forEach(([a]) => a.classList.toggle('on', a === cur));
};
addEventListener('scroll', onScroll, { passive: true });
onScroll();

// feature tabs: each opens its recording; the open one fills as it plays, then the next one opens
const stage = $('.stage');
if (stage) {
  const v = $('video', stage);
  const tabs = $$('.tabs button');
  const line = $('[data-line]');
  let cur = 0;
  const lines = {
    practice: 'Push a puzzle to a billion and watch the answers race.',
    toolbelt: 'Every tool an app uses, and why it was picked.',
    hotspots: 'Where an app could break, in plain words.',
    files: 'Every file, sorted by what it does. Find any one.',
    path: 'From zero to a real app, one short stop at a time.',
  };
  const show = async (i) => {
    cur = (i + tabs.length) % tabs.length;
    const name = tabs[cur].dataset.clip;
    tabs.forEach((t, j) => t.setAttribute('aria-selected', String(j === cur)));
    stage.style.setProperty('--p', 0);
    stage.classList.add('swap');
    line.classList.add('swap');
    await sleep(200);
    v.poster = `media/${name}.jpg`;
    v.src = `media/${name}.mp4`;
    v.load();
    line.textContent = lines[name] || '';
    stage.classList.remove('swap');
    line.classList.remove('swap');
    if (!still) v.play().catch(() => {});
  };
  tabs.forEach((t, i) => t.addEventListener('click', () => show(i)));
  v.addEventListener('timeupdate', () => {
    if (v.duration) stage.style.setProperty('--p', (v.currentTime / v.duration).toFixed(3));
  });
  v.addEventListener('ended', () => show(cur + 1));
  v.addEventListener('playing', () => {
    const n = tabs[(cur + 1) % tabs.length].dataset.clip;
    const l = document.createElement('link');
    l.rel = 'prefetch';
    l.href = `media/${n}.mp4`;
    document.head.appendChild(l);
  });
}

// copy the build commands
$$('[data-copy]').forEach((b) =>
  b.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(b.dataset.copy);
      b.textContent = 'Copied';
    } catch {
      b.textContent = 'Select and copy';
    }
    setTimeout(() => {
      b.textContent = 'Copy';
    }, 1600);
  }),
);

// an Intel Mac says so only in some browsers; when it does, its buttons get the Intel build
if (navigator.userAgentData?.platform === 'macOS') {
  navigator.userAgentData
    .getHighEntropyValues?.(['architecture'])
    .then((h) => {
      if (h.architecture === 'x86')
        $$('[data-dl]').forEach((a) => {
          a.href = a.href.replace('arm64', 'x64');
        });
    })
    .catch(() => {});
}

if ($('[data-version]'))
  fetch('https://api.github.com/repos/lhz56/bento-releases/releases/latest')
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => {
      if (j?.tag_name)
        $$('[data-version]').forEach((s) => {
          s.textContent = `· ${j.tag_name}`;
        });
    })
    .catch(() => {});
if ($('[data-stars]'))
  fetch('https://api.github.com/repos/lhz56/bento')
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((j) => {
      const n = j?.stargazers_count;
      // (when GitHub doesn't answer, the link says where it goes instead: never a made-up count)
      const text = !Number.isFinite(n)
        ? 'GitHub'
        : n < 10
          ? 'Star'
          : n >= 1000
            ? `${(n / 1000).toFixed(1)}k`
            : String(n);
      $$('[data-stars]').forEach((s) => {
        s.textContent = text;
      });
    });

// visit and click counts for Lin's dashboard: one anonymous row per event (no cookies, no IP, no ID), sent to a small
// counter that only adds rows. Where a visit came from is just the other site's name (x.com, news.ycombinator.com).
const COUNT = 'https://qpuocdtzpmfomyjhvksl.supabase.co/rest/v1/rpc/bento_hit';
const KEY = 'sb_publishable_BENPY0bPbL1wH-8qhGyGQA_36owUQGg';
const from = (() => {
  try {
    const q =
      new URLSearchParams(location.search).get('ref') ||
      new URLSearchParams(location.search).get('utm_source');
    if (q && document.body.dataset.page !== '/check/') return q.slice(0, 40);
    const h = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : '';
    return h && h !== location.hostname ? h : null;
  } catch {
    return null;
  }
})();
const dev = matchMedia('(max-width: 700px)').matches ? 'phone' : 'computer';
const count = (ev, detail) => {
  try {
    fetch(COUNT, {
      method: 'POST',
      keepalive: true,
      headers: { apikey: KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ ev, detail: detail || null, ref: from, dev }),
    }).catch(() => {});
  } catch {}
};
window.bentoCount = count; // (toy.js counts what's played with, the same way)
// (the home page is a plain view; another page says which, like /compare/)
// (a missing page is just "404": what was typed could be anything)
count(
  'view',
  document.body.dataset.page || (location.pathname === '/' ? null : location.pathname.slice(0, 80)),
);
document.addEventListener(
  'click',
  (e) => {
    const a = e.target.closest && e.target.closest('a');
    if (!a) return;
    const h = a.getAttribute('href') || '';
    // (one of the hero's examples: counted as an example, never which; the Snake question is also counted on its own,
    // the one example that opens on a puzzle)
    if (a.hasAttribute('data-snake')) count('click', 'home-snake');
    if (a.hasAttribute('data-ex')) count('click', 'home-example');
    else if (a.hasAttribute('data-pull-example')) count('click', 'home-pull');
    else if (a.hasAttribute('data-challenge')) count('click', 'home-challenge');
    else if (/\.dmg$/.test(h)) count('click', 'download');
    else if (/\.exe$/.test(h)) count('click', 'download-win');
    else if (/\.AppImage$/.test(h)) count('click', 'download-linux');
    else if (/^\/?try\/?$/.test(h)) count('click', 'try');
    else if (/github\.com\/lhz56\/bento(\/|$)/.test(h)) count('click', 'github');
  },
  true,
);

// the hero's box: a GitHub link or owner/name opens it in /try (and is counted as a paste, never what was pasted).
// Without this script the form still goes there: /try reads ?repo= either way.
const paste = $('[data-paste]');
const bad = $('[data-paste-bad]');
// Both the homepage and the checkout challenge accept PR links. Return only
// the canonical address, never a pasted query, fragment or subpage.
const pullOf = (input) => {
  const pull =
    /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?([\w-]+\/(?!\.+(?:\/|#))[\w.-]+)(?:\/pull\/|#)([1-9]\d{0,9})(?:[/?#][^\s]*)?$/i.exec(
      input,
    );
  return pull && pull[1].length <= 200 ? `${pull[1]}/pull/${pull[2]}` : null;
};
const repoOf = (text) => {
  const input = String(text).trim();
  const pull = pullOf(input);
  if (pull) return pull;
  if (/^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?[\w-]+\/[\w.-]+\/pull(?:[/?#]|$)/i.test(input))
    return null;
  const m =
    /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?(?:[/?#].*)?$/.exec(
      String(text).trim(),
    );
  return m && !/^\.+$/.test(m[2]) ? `${m[1]}/${m[2]}` : null;
};
paste?.addEventListener('submit', (e) => {
  e.preventDefault();
  const full = repoOf(paste.elements.repo.value);
  if (bad) bad.hidden = !!full;
  if (!full) return paste.elements.repo.focus();
  count('click', 'home-paste');
  // Keep pasted names (including private ones) out of the request for the page itself.
  location.href = `try/?from=home#repo=${encodeURIComponent(full)}`;
});
paste?.elements.repo.addEventListener('input', () => bad && (bad.hidden = true));

// a phone or tablet can't install a Mac app: there, trying it is the main button, and the download becomes "send it to
// my Mac" (share, or copy the link). An iPad says it's a Mac, but a Mac has no touch screen.
const handheld =
  /iPhone|iPad|Android/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
// a Windows or Linux computer can't run the Mac app either: there, trying it in the browser comes first too, and the
// Mac download stays second, for anyone who also has a Mac
const otherComputer = !handheld && !/Macintosh|Mac OS X/.test(navigator.userAgent);
const windows = otherComputer && /Windows/.test(navigator.userAgent);
// (Android says Linux too, but it's a phone or tablet: handheld above)
const linux = otherComputer && /Linux|X11/.test(navigator.userAgent);
const LINUX_BUILD =
  'https://github.com/lhz56/bento-releases/releases/download/v0.3.21/Bento-0.3.21-x86_64.AppImage';
const WINDOWS_BUILD =
  'https://github.com/lhz56/bento-releases/releases/download/v0.3.21/Bento-0.3.21-x64.exe';
if (handheld || otherComputer) {
  // (only the home page has these two; the other pages have just the download links)
  const tryIt = $('[data-try]');
  if (tryIt && handheld) tryIt.textContent = 'Try it in your browser';
  $$('[data-dl]').forEach((a) => {
    const ctas = a.closest('.hero .ctas, .last .ctas');
    if (ctas) {
      // beside a button that already opens it in the browser: that one goes first, and on a phone the download goes
      // (not in the hero: there the box to paste a project into is what comes first)
      const inBrowser = ctas.classList.contains('get')
        ? null
        : ctas.querySelector('a[href*="try/"]');
      if (inBrowser) {
        inBrowser.classList.remove('ghost');
        ctas.prepend(inBrowser);
      }
      if (handheld) a.hidden = true;
      else {
        a.classList.add('ghost');
        // Windows has an early build of its own (not signed yet: Windows asks before it runs)
        if (windows) {
          a.textContent = 'Download for Windows (early)';
          a.href = WINDOWS_BUILD;
        }
        // Linux has one too: an AppImage, which the person marks as runnable and opens
        if (linux) {
          a.textContent = 'Download for Linux (early)';
          a.href = LINUX_BUILD;
        }
      }
      return;
    }
    a.textContent = 'Try it';
    a.href = '/try/';
  });
  // (their own build is the button now, and a phone can't install one, so the line pointing at them goes)
  $('.hero .fine.also')?.remove();
  const eyebrow = $('.hero .eyebrow');
  if (eyebrow) eyebrow.textContent = 'Free and open source · in your browser';
  const fine = $('.hero .fine:not(.made, .in-browser)');
  if (fine)
    fine.textContent = windows
      ? 'The Windows app is an early build and not signed yet, so Windows asks before it runs. No account needed.'
      : linux
        ? 'The Linux app is an early AppImage: mark it as runnable, then open it. No account needed.'
        : 'No account needed. The full app is for Mac, with early Windows and Linux builds.';
}
if (handheld) {
  const send = $('[data-send]');
  if (send) send.hidden = false;
  send?.addEventListener('click', async () => {
    count('click', 'send-to-mac');
    const url =
      'https://takeitapart.app/' + (send.dataset.send === 'downloads' ? '#downloads' : '');
    try {
      if (navigator.share) await navigator.share({ title: 'Bento for Mac', url });
      else {
        await navigator.clipboard.writeText(url);
        send.textContent = 'Link copied';
      }
    } catch (error) {
      const address = $('#mac-address');
      if (address && error.name !== 'AbortError') address.hidden = false;
    }
  });
}
