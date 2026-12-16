// Keeping an open /try current. Every update replaces the whole site, so a tab opened before it is running the old
// version, and the parts it hasn't loaded yet (a project's reader, a language's runner) are gone from the server. Two
// things keep that from showing: a part that fails to load reloads the page once, onto the new version; and coming
// back to the tab checks whether there's a new version, and if so says so, with a way to switch (ui/WebBar.jsx listens
// for "bento:fresh").
const MINUTES = 10;
const AGAIN = 'bento.web.reloaded';

// the version this page is: its main script's name, which changes with every update
const entry = (html) => /assets\/index-[\w-]+\.js/.exec(html)?.[0] || null;
const mine = entry(
  [...document.querySelectorAll('script[type=module][src]')]
    .map((s) => s.getAttribute('src'))
    .join(' '),
);

let checked = 0;
let told = false;
async function check() {
  if (told || !mine || document.hidden || Date.now() - checked < MINUTES * 60_000) return;
  checked = Date.now();
  try {
    const res = await fetch(location.pathname.replace(/[^/]*$/, ''), { cache: 'no-store' });
    const now = res.ok ? entry(await res.text()) : null;
    if (now && now !== mine) {
      told = true;
      dispatchEvent(new CustomEvent('bento:fresh'));
    }
  } catch {}
}

// Vite emits preloadError just before the import promise rejects. A nonessential
// part can fail without taking down a working project. Match the actual error,
// so an unrelated failure in the same turn still gets the normal retry.
let optionalLoads = 0;
const handled = new WeakSet();
export async function optionalPart(load) {
  optionalLoads++;
  try {
    return await load();
  } catch (error) {
    if (error instanceof Error) handled.add(error);
    return null;
  } finally {
    optionalLoads--;
  }
}

export function keepFresh() {
  // (leaving the page cancels whatever it was still loading, like the editor it fetches while idle: that's not an
  // old version, and reloading then would pull you back from where you were going)
  let leaving = false;
  addEventListener('beforeunload', () => (leaving = true));
  addEventListener('pagehide', () => (leaving = true));
  addEventListener('pageshow', () => (leaving = false));
  // a part of the old version that's gone: start again on the new one (once a minute at most, so it can't loop)
  const retry = (e = null) => {
    if (leaving) return;
    try {
      const last = +sessionStorage.getItem(AGAIN) || 0;
      if (Date.now() - last < 60_000) return;
      sessionStorage.setItem(AGAIN, String(Date.now()));
    } catch {
      return;
    }
    e?.preventDefault();
    location.reload();
  };
  addEventListener('vite:preloadError', (e) => {
    if (!optionalLoads) return retry(e);
    // Let the import reject so optionalPart can identify its own error.
    setTimeout(() => {
      if (!handled.has(e.payload)) retry();
    }, 0);
  });
  checked = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
  addEventListener('focus', check);
  setInterval(check, MINUTES * 60_000);
}
