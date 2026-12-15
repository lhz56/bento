/* global count */
// A fixed teaching example. No project access, submitted code, answer logs or saved progress.
(() => {
  const get = (selector) => document.querySelector(selector);
  const ticket = get('.case');
  const proof = get('#proof');
  const restart = get('#restart');
  const share = get('#share');
  const manual = get('#manual');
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
      if (bounds.top < 68 || bounds.bottom > innerHeight - 12) {
        const dy = Math.min(bounds.top - 68, Math.max(0, bounds.bottom - innerHeight + 12));
        window.scrollBy({ top: dy, behavior: 'instant' });
      }
    }
  }
  ticket.querySelectorAll('[data-fee]').forEach((button) =>
    button.addEventListener('click', () => {
      get('#feedback').textContent =
        (button.dataset.fee === '5' ? 'You got it. ' : 'That was the old price. ') +
        'At $75, this order falls short of $80, so shipping costs $5.';
      note('predict');
      show('fix');
    }),
  );
  get('#repair').addEventListener('click', () => {
    note('fix');
    show('check');
  });
  ticket.querySelectorAll('[data-done]').forEach((button) =>
    button.addEventListener('click', () => {
      get('#outcome').textContent =
        (button.dataset.done === 'no' ? 'Exactly. ' : 'There’s one more request. ') +
        'These edits cover shipping. They don’t tell us whether the store sends an email.';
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
