// The block on the homepage, on a phone: Bento's ELI5, to play with before you've clicked on anything. It comes apart as you
// arrive; press something and follow it down and back, pull a layer out, then find the one that's missing. The app's own
// is src/ui/atlas/eli5; the stories, the shape and the look are copied from it (scripts/build-toy.mjs).
(() => {
  const root = document.querySelector('[data-toy]');
  const B = window.BENTO_TOY;
  if (!root || !B) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const count = (what) => window.bentoCount?.('click', `toy-${what}`);
  const told = new Set();
  const once = (what) => told.has(what) || (told.add(what), count(what));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const room = root.querySelector('[data-toy-room]');
  const card = root.querySelector('[data-toy-card]');
  const tabs = root.querySelector('[data-toy-tabs]');
  root.hidden = false;
  // (it's a phone's: on a laptop the page keeps its recording, and this stays out of sight: style.css)
  const phone = matchMedia('(max-width: 760px)');
  const box = document.querySelector('[data-paste] input[name="repo"]');
  const asked = box?.placeholder;
  const invite = () => {
    if (box) box.placeholder = phone.matches ? 'Paste a GitHub link, or play below' : asked;
  };
  phone.addEventListener('change', invite);
  invite();

  let toy;
  let S; // what's going on: phase, at, out, pulled, lost, wrong
  let el; // the drawing's parts
  let run = 0; // each run of the light, so an old one stops when a new one starts
  let idle = 0;
  let touched = false;
  let seen = false;

  const plate = (cls = '', extra = B.FACE) =>
    `<rect class="${cls}" x="-50" y="-50" width="100" height="100" rx="16" transform="${extra}"/>`;
  const layer = (x, i, sh) => `
    <g class="e5-layer" data-i="${i}" style="--tone:var(--e5-${i + 1});--y:${sh.y[i]}px;--shut:${sh.shut[i]}px;--i:${i}">
      <g class="e5-ghost">${plate()}</g>
      <g class="e5-solid">
        <g class="e5-side">${plate('', `translate(0 ${B.T}) ${B.FACE}`)}<rect x="${-B.EDGE}" width="${B.EDGE * 2}" y="0" height="${B.T}"/></g>
        <g class="e5-side e5-side-r"><path d="M0 ${B.HH - 5} L${B.EDGE} 0 V${B.T} L0 ${B.HH + B.T - 5} Z"/></g>
        ${plate('e5-top')}${plate('e5-sheen')}
        <rect class="e5-tray" x="-41" y="-41" width="82" height="82" rx="10" transform="${B.FACE}"/>
        ${i ? plate('e5-cast') : ''}
        <g class="e5-icon">${[-1, 0, 1, 2, 3, 4, 5]
          .map(
            (up) => `<path d="${x.icon}" transform="translate(-39 ${-21 - up}) scale(3.25 1.95)"/>`,
          )
          .join(
            '',
          )}<path class="on" d="${x.icon}" transform="translate(-39 -27) scale(3.25 1.95)"/></g>
        ${plate('e5-ring')}
      </g>
    </g>`;

  const draw = () => {
    const n = toy.parts.length;
    const sh = B.shapes[n];
    const roads = [...sh.legs, sh.back];
    const pct = (v, of) => `${(v / of) * 100}%`;
    room.innerHTML = `
      <div class="e5-block is-shut" style="--w:${B.W};--h:${sh.h};--n:${n};--drop:${sh.shut[n - 1] - sh.y[n - 1]}px">
        <svg viewBox="0 0 ${B.W} ${sh.h}" aria-hidden="true">
          <defs>
            <radialGradient id="e5-floor"><stop offset="0" stop-color="var(--e5-shade)" stop-opacity=".34"/><stop offset="1" stop-color="var(--e5-shade)" stop-opacity="0"/></radialGradient>
            <linearGradient id="e5-gloss" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".42"/><stop offset=".55" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#000" stop-opacity=".08"/></linearGradient>
            <radialGradient id="e5-glow"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="var(--e5-light)" stop-opacity=".9"/><stop offset="1" stop-color="var(--e5-light)" stop-opacity="0"/></radialGradient>
          </defs>
          <ellipse class="e5-floor" cx="${B.CX}" cy="${sh.y[n - 1] + B.HH + B.T}" rx="${B.HW * 1.05}" ry="24" fill="url(#e5-floor)"/>
          <g class="e5-cable">${roads.map((d) => `<path d="${d}" data-road/>`).join('')}</g>
          ${toy.parts
            .map((x, i) => layer(x, i, sh))
            .reverse()
            .join('')}
          <g class="e5-cable on">${roads.map((d) => `<path d="${d}" pathLength="1" data-lit/>`).join('')}</g>
          <g class="e5-ball" data-ball><circle r="17" fill="url(#e5-glow)"/><circle r="5" fill="#fff"/></g>
        </svg>
        <div class="e5-you" style="left:${pct(B.CX, B.W)};top:${pct(26, sh.h)}"><span>You</span></div>
        ${toy.parts
          .map(
            (x, i) =>
              `<button type="button" class="e5-name" data-i="${i}" style="left:${pct(B.CX + B.EDGE + 24, B.W)};top:${pct(sh.y[i] + B.T / 2, sh.h)};--i:${i}"><span>${esc(x.name)}</span></button>`,
          )
          .join('')}
      </div>`;
    const all = (s) => [...room.querySelectorAll(s)];
    el = {
      block: room.firstElementChild,
      layers: all('.e5-layer').reverse(),
      names: all('.e5-name'),
      roads: all('[data-road]'),
      lit: all('[data-lit]'),
      ball: room.querySelector('[data-ball]'),
      you: room.querySelector('.e5-you'),
    };
    clearTimeout(draw.open);
    if (calm) el.block.classList.replace('is-shut', 'is-apart');
    else if (seen)
      draw.open = setTimeout(() => el.block.classList.replace('is-shut', 'is-apart'), 420);
  };

  // the light, along the cable to where it's wanted
  const put = (leg, t) => {
    const road = el.roads[leg];
    const p = road.getPointAtLength(road.getTotalLength() * t);
    el.ball.setAttribute('transform', `translate(${p.x} ${p.y})`);
    el.lit[leg].style.strokeDashoffset = 1 - t;
  };
  const light = (from, to, landed) => {
    const mine = ++run;
    const n = toy.parts.length;
    el.lit.forEach((x, i) => (x.style.strokeDashoffset = i <= Math.min(from, to) ? 0 : 1));
    el.ball.classList.toggle('on', to >= 0);
    if (to < 0) return put(0, 0);
    if (calm || to <= from) {
      for (let i = 0; i <= to; i++) put(i, 1);
      return landed(to);
    }
    let leg = from + 1;
    let start = 0;
    const step = (now) => {
      if (mine !== run) return;
      start ||= now;
      const t = Math.min(1, (now - start) / (leg === n ? 1050 : 560));
      put(leg, t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
      if (t >= 1) {
        landed(leg);
        if (leg === to) return;
        leg++;
        start = now;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  const mark = () => {
    const n = toy.parts.length;
    const talk =
      S.phase === 'follow' && S.at < n ? S.at : S.phase === 'break' && S.out != null ? S.out : -1;
    const live = S.phase === 'break' || S.phase === 'mend';
    el.block.classList.toggle('is-live', live);
    el.layers.forEach((g, i) => {
      const c = g.classList;
      c.toggle('is-out', S.phase === 'break' && S.out === i);
      c.toggle(
        'is-dark',
        S.phase === 'mend' || (S.phase === 'break' && S.out != null && i > S.out),
      );
      c.toggle('is-dim', talk >= 0 && talk !== i);
      c.toggle('is-lit', talk === i && S.landed >= i);
      c.toggle('is-done', S.phase === 'done');
    });
    el.names.forEach((b, i) => {
      b.classList.toggle('is-dim', talk >= 0 && talk !== i);
      b.classList.toggle('is-out', S.phase === 'break' && S.out === i);
      b.disabled = !live;
      if (live)
        b.setAttribute(
          'aria-label',
          `${S.phase === 'break' ? 'Pull out' : 'Put back'} ${toy.parts[i].name}`,
        );
      else b.removeAttribute('aria-label');
    });
    el.you.firstElementChild.textContent = S.phase === 'follow' && S.at < n ? toy.press : 'You';
    el.you.classList.toggle('got', S.landed >= n);
  };

  const tapIcon = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="${B.tap}"/></svg>`;
  const btn = (act, text, cls = 'btn') =>
    `<button type="button" class="${cls}" data-act="${act}">${text}</button>`;
  const words = () => {
    const n = toy.parts.length;
    const part = toy.parts[S.at];
    const stages = (now) =>
      `<ol class="toy-stages" aria-hidden="true">${['Follow it', 'Break it', 'Fix it']
        .map((x, i) => `<li class="${i < now ? 'past' : i === now ? 'now' : ''}">${x}</li>`)
        .join('')}</ol>`;
    const say = (k, h, p, acts = '', tone = '') =>
      `<p class="toy-k" ${tone === '' ? '' : `style="--c:var(--e5-${tone + 1})"`}>${k}</p><h2>${h}</h2>${p ? `<p class="toy-say">${p}</p>` : ''}${acts ? `<div class="toy-acts">${acts}</div>` : ''}`;
    const back = `<button type="button" class="toy-back" data-act="back" aria-label="Back">←</button>`;
    if (S.phase === 'look')
      return `<h2 class="toy-h">${esc(toy.head)}</h2>${toy.more ? `<p class="toy-say">${esc(toy.more)}</p>` : ''}
        <button type="button" class="toy-go" data-act="press">${tapIcon}${esc(toy.press)}</button>
        <p class="toy-hint">From the real code: <a href="https://github.com/${esc(toy.full)}">${esc(toy.full)}</a></p>`;
    if (S.phase === 'follow' && part)
      return (
        stages(0) +
        say(
          `Stop ${S.at + 1} of ${n}`,
          esc(part.name),
          esc(part.say),
          back + btn('next', S.at + 1 === n ? 'And back up to you' : 'Then what?'),
          S.at,
        )
      );
    if (S.phase === 'follow')
      return (
        stages(0) +
        say(
          'Back with you',
          esc(toy.end),
          `One trip: ${n} layers down, and back up to you. Now see why each one is there.`,
          back + btn('break', 'Break it'),
        )
      );
    if (S.phase === 'break' && S.out != null)
      return (
        stages(1) +
        say(
          `Without “${esc(toy.parts[S.out].name)}”`,
          esc(toy.parts[S.out].off),
          '',
          btn('restore', 'Put it back', 'btn ghost') + btn('mend', 'Let me fix one'),
          S.out,
        )
      );
    if (S.phase === 'break')
      return (
        stages(1) +
        say(
          'Break it',
          S.pulled.length ? 'Good as new. Pull out another?' : 'Pull out any layer.',
          S.pulled.length
            ? 'Or see if you can fix one yourself.'
            : 'Tap one, and see what stops working.',
          S.pulled.length ? btn('mend', 'Let me fix one') : '',
        )
      );
    if (S.phase === 'mend')
      return (
        stages(2) +
        say(
          'Your turn: something’s missing',
          esc(toy.parts[S.lost].off),
          S.wrong == null
            ? 'Tap the layer that would fix it.'
            : `Not “${esc(toy.parts[S.wrong].name)}”. ${esc(toy.parts[S.wrong].say)} Try another.`,
        )
      );
    return `<p class="toy-k toy-yes">You fixed it</p><h2>It was “${esc(toy.parts[S.lost].name)}”.</h2>
      <p class="toy-say">You just took ${esc(toy.name)} apart, broke it and put it back together. Any app opens like this.</p>
      <div class="toy-acts">${btn('yours', 'Take apart another app')}<a class="btn ghost" href="try/?repo=${esc(toy.full)}&amp;from=home" data-ex>Open it in Bento</a></div>`;
  };
  const show = (focus = true) => {
    const body = document.createElement('div');
    body.className = 'toy-body';
    body.innerHTML = words();
    card.replaceChildren(body);
    mark();
    if (focus) card.focus({ preventScroll: true });
  };

  const goTo = (at) => {
    const from = S.at;
    S.at = at;
    if (at < from) S.landed = at;
    show();
    light(from, at, (leg) => {
      S.landed = leg;
      mark();
    });
    if (at === toy.parts.length) once('end');
  };
  const fresh = (phase = 'look') => ({
    phase,
    at: -1,
    landed: -1,
    out: null,
    pulled: S?.pulled || [],
    lost: null,
    wrong: null,
  });
  const enter = (phase, more = {}) => {
    S = { ...fresh(phase), ...more };
    light(-1, -1);
    show();
  };
  const acts = {
    press: () => {
      once('press');
      S = fresh('follow');
      light(-1, -1);
      goTo(0);
    },
    next: () => goTo(S.at + 1),
    back: () => (S.at > 0 ? goTo(S.at - 1) : enter('look')),
    break: () => {
      once('break');
      enter('break');
    },
    restore: () => enter('break'),
    mend: () => {
      const fits = toy.parts
        .map((x, i) => i)
        .filter((i) => !/^It (all )?still works/.test(toy.parts[i].off));
      enter('mend', { lost: fits.filter((i) => !S.pulled.includes(i)).at(-1) ?? fits.at(-1) });
    },
    yours: () => {
      once('yours');
      box.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
      box.focus({ preventScroll: true });
    },
  };
  const pick = (i) => {
    if (S.phase === 'break') {
      once('pull');
      const pulled = [...new Set([...S.pulled, i])];
      if (S.out === i) enter('break', { pulled });
      else enter('break', { out: i, pulled });
    } else if (S.phase === 'mend') {
      if (i !== S.lost) {
        S.wrong = i;
        return show();
      }
      once('done');
      S = { ...S, phase: 'done', wrong: null, at: toy.parts.length };
      show();
      light(-1, S.at, (leg) => {
        S.landed = leg;
        mark();
      });
    }
  };

  // before anyone touches it: the light runs through by itself now and then, so you can see it's alive
  const alive = () => {
    clearTimeout(idle);
    if (calm || touched || !seen) return;
    idle = setTimeout(() => {
      if (touched || document.hidden || S.phase !== 'look') return alive();
      const n = toy.parts.length;
      light(-1, n, (leg) => {
        if (S.phase !== 'look') return;
        el.layers.forEach((g, i) => g.classList.toggle('is-lit', i === leg));
        el.you.classList.toggle('got', leg === n);
        if (leg === n)
          idle = setTimeout(() => {
            if (touched) return;
            el.you.classList.remove('got');
            light(-1, -1);
            alive();
          }, 1800);
      });
    }, 2600);
  };

  const open = (i, focus) => {
    toy = B.toys[i];
    S = { ...fresh(), pulled: [] };
    draw();
    light(-1, -1);
    show(focus);
    [...tabs.children].forEach((b, k) => {
      b.setAttribute('aria-pressed', String(k === i));
    });
    alive();
  };
  tabs.innerHTML = B.toys
    .map(
      (t) =>
        `<button type="button"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="${t.icon}"/></svg>${esc(t.tab)}</button>`,
    )
    .join('');
  tabs.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    once('switch');
    open([...tabs.children].indexOf(b), false);
  });
  root.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act || e.target.closest('.is-live')) {
      touched = true;
      clearTimeout(idle);
    }
    if (act) return acts[act]();
    const at = e.target.closest('.is-live [data-i]');
    if (at) pick(+at.dataset.i);
  });
  open(0, false);
  new IntersectionObserver(
    ([e]) => {
      if (!e.isIntersecting || seen) return;
      seen = true;
      once('seen');
      if (!calm) setTimeout(() => el.block.classList.replace('is-shut', 'is-apart'), 500);
      alive();
    },
    { threshold: 0.3 },
  ).observe(room);
})();
