/* global count, pullOf */
// A fixed teaching example. Only an explicit submit opens a PR in the web
// reader. No pasted link, answer or code goes to the site's counter.
(() => {
  const get = (selector) => document.querySelector(selector);
  const ticket = get('.case');
  const proof = get('#proof');
  const restart = get('#restart');
  const share = get('#share');
  const manual = get('#manual');
  const link = get('#pull-link');
  const error = get('#pull-error');
  const mac = get('#mac');
  const sent = new Set();
  function note(action) {
    if (sent.has(action) || typeof count !== 'function') return;
    sent.add(action);
    count('click', 'checkout-' + action);
  }
  function show(view) {
    const first = view === 'guess';
    const phase = first ? 0 : view === 'fix' ? 1 : 2;
    ticket.dataset.state = view;
    get('#due').textContent = first ? '?' : '$5';
    get('#source').textContent = view === 'legacy' ? 'legacy' : 'shipping';
    get('#expected').textContent = phase < 2 ? '0' : '5';
    restart.hidden = first;
    proof.open = false;
    proof.hidden = first;
    if (view !== 'finish' && link) {
      mac.open = false;
      link.value = '';
      clearError();
    }
    document.querySelectorAll('.track li').forEach((li, i) => {
      if (i === phase) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
    });
    ticket.querySelectorAll('section').forEach((section) => {
      section.hidden = section.id !== view;
    });
    const heading = get('#' + view + ' h2');
    heading.focus({ preventScroll: true });
    // Keep the receipt visible when it fits. Otherwise reveal only the active question and controls.
    if (first) window.scrollTo({ top: 0, behavior: 'instant' });
    else {
      const bounds = heading.parentElement.getBoundingClientRect();
      if (view === 'finish' && matchMedia('(max-width: 700px)').matches) {
        const top = get('.work').getBoundingClientRect().top;
        const nav = get('.nav').getBoundingClientRect().bottom;
        // Keep the three-step progress and the handoff together on a phone.
        if (
          bounds.bottom - top < innerHeight - nav - 10 &&
          (bounds.bottom > innerHeight - 12 || get('.counter').getBoundingClientRect().top < nav)
        ) {
          window.scrollBy({ top: top - nav, behavior: 'instant' });
          return;
        }
      }
      if (bounds.top < 68 || bounds.bottom > innerHeight - 12) {
        const dy = Math.min(bounds.top - 68, Math.max(0, bounds.bottom - innerHeight + 12));
        window.scrollBy({ top: dy, behavior: 'instant' });
      }
    }
  }
  function predict(fee) {
    get('#feedback').textContent =
      (fee === '5' ? 'You got it. ' : 'That was the old price. ') +
      'At $75, this order falls short of $80, so shipping costs $5.';
    note('predict');
    show('fix');
  }
  ticket
    .querySelectorAll('[data-fee]')
    .forEach((button) => button.addEventListener('click', () => predict(button.dataset.fee)));
  // A homepage choice travels in the fragment only. Consume it once, before
  // showing the next step. Reload, copy and restart all give a fresh question.
  const picked = /^#fee-([05])$/.exec(location.hash);
  if (picked && location.search === '?from=home') {
    history.replaceState(null, '', location.pathname);
    note('home');
    predict(picked[1]);
  }
  get('#repair').addEventListener('click', () => {
    note('fix');
    show('check');
  });
  ticket.querySelectorAll('[data-done]').forEach((button) =>
    button.addEventListener('click', () => {
      get('#outcome').textContent =
        (button.dataset.done === 'no' ? 'Exactly. ' : 'There’s one more request. ') +
        'This test only checks shipping. Run it, then place a test order and look for the receipt in your inbox.';
      note('finish');
      show('finish');
    }),
  );
  get('#detour').addEventListener('click', () => {
    note('legacy');
    show('legacy');
  });
  get('#restore').addEventListener('click', () => show('check'));
  get('#next').addEventListener('click', () => note('next'));
  function clearError() {
    error.hidden = true;
    link.removeAttribute('aria-invalid');
  }
  link?.addEventListener('input', clearError);
  get('#review-pull')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const pull = pullOf(link.value.trim());
    if (!pull) {
      link.setAttribute('aria-invalid', 'true');
      error.hidden = false;
      link.focus();
      return;
    }
    note('pull');
    link.value = '';
    // As on the homepage, leave the project out of the HTTP request.
    location.assign('/try/?from=checkout#repo=' + encodeURIComponent(pull));
  });
  mac?.addEventListener('toggle', () => {
    if (mac.open) {
      note('mac');
      mac.scrollIntoView({ block: 'nearest' });
    }
  });
  restart.addEventListener('click', () => show('guess'));

  let reset;
  const closeManual = () => {
    manual.hidden = true;
    share.focus();
  };
  get('#manual button').addEventListener('click', closeManual);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !manual.hidden) closeManual();
  });
  document.addEventListener('click', (event) => {
    if (!manual.contains(event.target) && !share.contains(event.target)) manual.hidden = true;
  });
  share.addEventListener('click', async () => {
    const link = get('#manual input');
    try {
      await navigator.clipboard.writeText(link.value);
      note('copy');
      get('#share span').textContent = 'Link copied';
      clearTimeout(reset);
      reset = setTimeout(() => {
        get('#share span').textContent = 'Copy link';
      }, 2000);
    } catch {
      manual.hidden = false;
      link.focus();
      link.select();
    }
  });
})();
