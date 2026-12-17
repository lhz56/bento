// The homepage's chat example: a simulation of socketio/chat-example at 07a183a, played on the cutaway of a message.
// Its three moments are radios in the page (index.html), so they work without this script. Here they become buttons,
// and between two moments the steps play quickly: the message travels down through the layers, the pins say what each
// layer did and the demo bar shows the exact line of the project that does it, linked at the pinned commit.
// Send: Sam gets the message, the confirmation is lost on the way back, the app retries with the same ID (A-0) and the
// UNIQUE column refuses the copy. Send it again: new words get a new ID (A-1), so Sam gets a second message.
// Nothing is sent, stored or counted here (main.js counts only the "Open the chat project" link).
(() => {
  const cut = document.querySelector('.cut');
  if (!cut) return;
  const BLOB =
    'https://github.com/socketio/chat-example/blob/07a183a618aea3e1c7f63c8d9bb1fcb78a1e99e8/';
  // the pinned lines, quoted exactly (test/site-home.test.mjs checks each one against the project's file)
  const line = (file, n, code) => ({ file, n, code });
  const MAKE_ID = line('index.html', 43, '`${socket.id}-${counter++}`');
  const INSERT = line('index.js', 52, 'INSERT INTO messages (content, client_offset)');
  const EMIT = line('index.js', 61, "io.emit('chat message', msg, result.lastID);");
  const CONFIRM = line('index.js', 62, 'callback();');
  const RETRY = line('index.html', 33, 'retries: 3,');
  const REFUSED = line('index.js', 54, 'if (e.errno === 19 /* SQLITE_CONSTRAINT */ ) {');

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const moments = [1, 2, 3].map((n) => document.getElementById(`cut-${n}`));
  const status = cut.querySelector('[data-cut-status]');
  const art = cut.querySelector('.art');
  const packet = cut.querySelector('.packet');
  const led = cut.querySelector('.led');
  const pin = {
    a: cut.querySelector('.pa'),
    b: cut.querySelector('.pb'),
    c: cut.querySelector('.pc'),
  };
  const sam = [...cut.querySelectorAll('.sam')];

  // the labels become buttons (same look), and the radios leave the keyboard's way
  const buttons = [...cut.querySelectorAll('label.go')].map((label) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = label.className;
    button.innerHTML = label.innerHTML;
    button.dataset.to = label.htmlFor.slice(-1);
    label.replaceWith(button);
    return button;
  });
  moments.forEach((r) => (r.hidden = true));

  const now = () => moments.findIndex((r) => r.checked) + 1;
  let timers = [];
  let playing = false;
  const wait = (ms) => new Promise((resolve) => timers.push(setTimeout(resolve, ms)));
  const move = (from, to, ms) =>
    packet.animate(
      [
        { left: from[0] + '%', top: from[1] + '%' },
        { left: to[0] + '%', top: to[1] + '%' },
      ],
      { duration: ms, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'forwards' },
    );
  const fx = (el, keys, opts) => el.animate(keys, opts);
  // where the message passes, as a share of the art: the bubble, the chip, the case
  const BUBBLE = [49, 25];
  const CHIP = [47, 53];
  const CASE = [50, 73];

  const say = (p, text, tone) => {
    p.querySelector('.live').textContent = text;
    p.dataset.tone = tone;
    fx(p.querySelector('.tag'), { scale: [1, 1.08, 1] }, { duration: 220, easing: 'ease-out' });
  };
  const show = (code) => {
    let trace = cut.querySelector('.trace');
    if (!trace) {
      trace = document.createElement('p');
      trace.className = 'mini trace';
      cut.querySelector(`.f${now()} .mini`).after(trace);
    }
    trace.innerHTML = `<a href="${BLOB}${code.file}#L${code.n}">${code.file} · ${code.n} <svg class="up" aria-hidden="true"><use href="#i-up" /></svg></a> <code></code>`;
    trace.querySelector('code').textContent = code.code;
  };
  const send = (id, from = BUBBLE) => {
    packet.className = 'packet on' + (id === 'A-1' ? ' a1' : id === 'OK' ? ' ok' : '');
    packet.querySelector('b').textContent = id;
    packet.style.left = from[0] + '%';
    packet.style.top = from[1] + '%';
    packet.getAnimations().forEach((a) => a.cancel());
    fx(packet, { scale: [0.6, 1], opacity: [0, 1] }, { duration: 140, easing: 'ease-out' });
  };
  const saved = (text, tone) => {
    packet.classList.remove('on');
    fx(led, { opacity: [0, 1, 0] }, { duration: 520, easing: 'ease-out' });
    fx(art, { translate: ['0 0', '0 0.28cqw', '0 0'] }, { duration: 200, easing: 'ease-out' });
    say(pin.c, text, tone);
  };
  const arrive = (bubble) => {
    bubble.classList.add('in');
    fx(
      bubble,
      { opacity: [0, 1], scale: [0.86, 1], translate: ['0 0.4em', '0 0'] },
      { duration: 280, easing: 'cubic-bezier(.2,.9,.3,1.2)' },
    );
  };

  // Send: delivered, the confirmation lost on its way back, the retry with the same ID refused
  const lostConfirmation = async () => {
    say(pin.a, 'Send A-0', 'dark');
    say(pin.b, 'Server', 'plain');
    say(pin.c, 'Storage', 'plain');
    show(MAKE_ID);
    send('A-0');
    await wait(120);
    move(BUBBLE, CHIP, 330);
    await wait(330);
    say(pin.b, 'Save A-0', 'dark');
    show(INSERT);
    move(CHIP, CASE, 300);
    await wait(300);
    saved('1 saved', 'saved');
    await wait(140);
    pin.a.dataset.gone = '';
    arrive(sam[0]);
    show(EMIT);
    await wait(420);
    show(CONFIRM);
    send('OK', CASE);
    move(CASE, [53, 43], 360);
    await wait(300);
    say(pin.b, 'Reply lost', 'lost');
    fx(
      packet,
      { opacity: [1, 0], translate: ['0 0', '0 0.9cqw'] },
      { duration: 260, fill: 'forwards' },
    );
    await wait(420);
    show(RETRY);
    say(pin.b, 'Retry A-0', 'dark');
    send('A-0');
    await wait(80);
    move(BUBBLE, CHIP, 300);
    await wait(300);
    move(CHIP, CASE, 280);
    await wait(280);
    show(REFUSED);
    packet.classList.remove('on');
    say(pin.c, '1 saved', 'saved');
    fx(
      pin.c.querySelector('.tag'),
      { translate: ['0 0', '3px 0', '-3px 0', '2px 0', '0 0'] },
      { duration: 300 },
    );
    await wait(560);
  };
  // Send it again: the same words, a new ID, a second row and a second message
  const sameWordsAgain = async () => {
    say(pin.b, 'Send A-1', 'dark');
    say(pin.c, '1 saved', 'saved');
    pin.a.dataset.gone = '';
    sam[0].classList.add('in');
    show(MAKE_ID);
    send('A-1');
    await wait(100);
    move(BUBBLE, CHIP, 320);
    await wait(320);
    show(INSERT);
    move(CHIP, CASE, 290);
    await wait(290);
    saved('2 saved', 'saved2');
    await wait(140);
    arrive(sam[1]);
    show(EMIT);
    await wait(520);
  };

  const settle = (to) => {
    timers.forEach(clearTimeout);
    timers = [];
    cut.classList.remove('playing');
    cut.querySelector('.trace')?.remove();
    packet.className = 'packet';
    packet.getAnimations().forEach((a) => a.cancel());
    for (const p of Object.values(pin)) {
      delete p.dataset.tone;
      delete p.dataset.gone;
      p.querySelector('.live').textContent = '';
    }
    sam.forEach((s) => s.classList.remove('in'));
    moments[to - 1].checked = true;
    buttons.forEach((b) => b.removeAttribute('aria-disabled'));
    playing = false;
    const frame = cut.querySelector(`.f${to}`);
    status.textContent =
      to === 1
        ? 'Back to the start.'
        : `${frame.querySelector('h2').textContent} ${frame.querySelector('.say').textContent.trim()}`;
  };

  const go = async (to, from) => {
    if (playing) return;
    const focused = from === document.activeElement;
    if (to !== 1 && !still.matches) {
      playing = true;
      buttons.forEach((b) => b.setAttribute('aria-disabled', 'true'));
      cut.classList.add('playing');
      await (to === 2 ? lostConfirmation() : sameWordsAgain());
    }
    settle(to);
    if (focused) cut.querySelector(`.a${to} .go`).focus({ preventScroll: true });
  };
  buttons.forEach((b) => b.addEventListener('click', () => go(Number(b.dataset.to), b)));
})();
