// takeitapart.app/try on a phone, for someone new: the first screen is already in the page (index.html, from
// src/web/first-paint.html), kept aside, so it can be there while the app loads. This decides whether to show it, and remembers a press
// made before the app could answer (ui/FirstPlay.jsx picks both up). Only the web build's page has it.
(() => {
  const html = document.documentElement;
  const read = (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  };
  if (
    !matchMedia('(max-width: 760px)').matches ||
    !matchMedia('(pointer: coarse)').matches ||
    location.search ||
    location.hash ||
    !/\/try\/(index\.html)?$/.test(location.pathname) ||
    read('bento.web.seen') ||
    read('bento.eli5') === 'false'
  )
    return;
  const copy = /** @type {HTMLTemplateElement | null} */ (document.getElementById('first-copy'));
  if (!copy) return;
  document.body.append(copy.content.cloneNode(true));
  document.body.classList.add('browser', 'web', 'touch');
  document.addEventListener('click', (e) => {
    const at = /** @type {Element} */ (e.target);
    if (at.closest('#first .e5-go')) html.dataset.go = '1';
    const tab = at.closest('#first .fp-tabs button');
    if (tab) html.dataset.tab = String([...tab.parentNode.children].indexOf(tab));
  });
})();
