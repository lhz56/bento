// Add two ordinary links to GitHub's repository and PR headers. Nothing is fetched or stored by the extension.
// Only a canonical project address can leave the page, and only by following a link.
(() => {
  const id = 'bento-github-launch';
  const route =
    /^\/([\w-]+\/(?!\.+(?:\/|$))[\w.-]+)(?:\/pull\/([1-9]\d{0,9})(?:\/.*)?|\/tree\/.+)?\/?$/;
  let mounted = null;
  let current = '';
  let queued = false;

  function place(pull) {
    const repo =
      document.getElementById('repo-content-pjax-container') || document.querySelector('main');
    if (!repo) return null;
    // GitHub serves both the newer React header and its older markup, even on different tabs of a single PR.
    const targets = pull
      ? [
          '[data-component="PageHeader"] [data-component="PH_Actions"]',
          '.gh-header-show .gh-header-actions',
          '[data-component="PageHeader.Description"] > div:first-child',
          '.gh-header-meta',
        ]
      : ['[data-testid="repo-header-actions"]', '#repo-title-component', '.pagehead-actions'];
    for (const selector of targets) {
      const el = repo.querySelector(selector);
      if (el && getComputedStyle(el).display !== 'none' && el.getClientRects().length) return el;
    }
    return null;
  }

  function buttons(target, key, pull) {
    const group = document.createElement(target.matches('ul,ol') ? 'li' : 'span');
    group.id = id;
    group.setAttribute('data-turbo-temporary', '');
    group.setAttribute('data-turbo', 'false');
    const web = document.createElement('a');
    // Fragments stay in the browser and aren't sent to the host serving /try.
    web.href = 'https://takeitapart.app/try/?from=github#repo=' + encodeURIComponent(key);
    web.rel = 'noopener noreferrer';
    web.target = '_blank';
    web.title = 'Open in a new Bento tab';
    const brand = document.createElement('span');
    brand.setAttribute('aria-hidden', 'true');
    web.append(brand, pull ? 'Explain with Bento' : 'Open in Bento');

    const desktop = document.createElement('a');
    desktop.title = 'Open in the Bento desktop app';
    desktop.setAttribute('aria-label', desktop.title);
    desktop.href = 'bento://open?u=' + encodeURIComponent('https://github.com/' + key);
    desktop.rel = 'noreferrer';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const screen = document.createElementNS(svg.namespaceURI, 'path');
    screen.setAttribute(
      'd',
      'M2.5 2.5h11a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1ZM8 11v2.5M5.5 13.5h5',
    );
    svg.append(screen);
    desktop.append(svg);
    group.append(web, desktop);
    return group;
  }

  function update() {
    queued = false;
    current = location.pathname;
    const match = route.exec(current);
    const name = document.querySelector(
      'meta[name="octolytics-dimension-repository_nwo"]',
    )?.content;
    const repo = match?.[1];
    const pull = match?.[2];
    const target =
      repo && repo.length <= 200 && repo.toLowerCase() === name?.toLowerCase() && place(pull);
    const key = pull ? `${repo}/pull/${pull}` : repo;
    if (target && mounted?.parentElement === target && mounted?.dataset.project === key) return;
    mounted?.remove();
    mounted = null;
    document.getElementById(id)?.remove();
    if (!target) return;
    mounted = buttons(target, key, pull);
    mounted.dataset.project = key;
    // Keep GitHub's own controls in their order, including the merge and review actions.
    if (target.matches('ul,ol')) target.prepend(mounted);
    else target.append(mounted);
  }

  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(update);
  }
  // GitHub often replaces just a header, with no page load. Ignore churn below an unchanged header.
  new MutationObserver(() => {
    if (location.pathname !== current || (!mounted?.isConnected && route.test(location.pathname)))
      schedule();
  }).observe(document.documentElement, { childList: true, subtree: true });
  for (const event of ['pageshow', 'popstate', 'turbo:render', 'turbo:load', 'pjax:end', 'resize'])
    window.addEventListener(event, schedule);
  window.navigation?.addEventListener('navigatesuccess', schedule);
  update();
})();
