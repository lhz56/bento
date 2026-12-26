// The web version's two additions (web.js): on a computer, a small pill pointing at the Mac app; and one sheet, opened
// by anything that needs an AI ("connect one", with a free one ready to use right here) or the Mac app itself. On a
// device that isn't a Mac, "get the app" becomes "send it to my Mac", since a download would be a dead end.
import { useEffect, useRef, useState } from 'react';
import { DOWNLOAD, aiReady, count, lessonsNear, lessonsToTry, used } from '../web.js';
import { cameBack, connect, disconnect } from '../web/ai.js';
import { wikiSummary } from '../web/wiki.js';

const AI = {
  lesson: 'Bring an AI to ask that.',
  quick: 'Bring an AI to ask that.',
  explain: 'Let an AI explain it.',
  atlas: 'Let an AI explain it.',
  file: 'Let an AI explain it.',
  pull: 'Learn from this change.',
  connect: 'Bring an AI.',
};
// what an AI adds, said for where the sheet was opened (one line)
const ADDS = {
  lesson: 'It writes a lesson for your exact question, with code that runs right here.',
  quick: 'It reads this project’s code and answers in plain words, pointing at the lines.',
  pull: 'It can turn the selected change into a lesson. Once connected, choose the change to send.',
  file: 'It explains each line in plain words and answers your follow-ups.',
  explain: 'It draws the real map of this project and walks you through each part.',
  atlas: 'It draws the real map of this project and walks you through each part.',
  connect: 'It answers any question with a lesson, and explains any project you open.',
};
// (an iPad says it's a Mac; a Mac has no touch screen)
const ON_MAC = /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints < 2;
// a Windows computer has an app of its own now (an early build), so there the sheet offers that, not "send it to my Mac"
const ON_WIN = /Windows/.test(navigator.userAgent);
// (and so does Linux: an AppImage. Android says Linux too, but it has a touch screen and no app)
const ON_LINUX =
  !ON_WIN && /Linux|X11/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent);
const APP = ON_WIN ? 'the Windows app' : ON_LINUX ? 'the Linux app' : 'the Mac app';
const MAC = {
  site: `Taking a website apart needs ${APP}.`,
  folder: `Opening your own code needs ${APP}.`,
  github: `That needs ${APP}.`,
  mac: ON_WIN ? 'Bento for Windows.' : ON_LINUX ? 'Bento for Linux.' : 'Bento for Mac.',
};

export default function WebBar() {
  const [ask, setAsk] = useState(null); // { what, then }
  const [sent, setSent] = useState(false);
  const [going, setGoing] = useState('');
  const [on, setOn] = useState(aiReady);
  // the opening of Wikipedia's article on what was asked, when no lesson here is squarely about it
  const [wiki, setWiki] = useState(null);
  const sheet = useRef(null);
  const back = useRef(null);
  useEffect(() => {
    const show = (e) => {
      back.current = document.activeElement;
      setSent(false);
      setGoing('');
      setOn(aiReady());
      // a question nobody here can answer yet: the lessons that ship with Bento and are about it come first
      const d = e.detail || {};
      // (asked from the ready-made lesson that already opened for this question: the others, not that one again)
      const near = (!aiReady() && d.what === 'lesson' ? lessonsNear(d.then?.q) : []).filter(
        (l) => !(d.then?.open && l.exact),
      );
      if (near.length) used('near-shown');
      setWiki(null);
      if (!aiReady() && d.what === 'lesson' && d.then?.q && !near.some((l) => !l.loose)) {
        const q = d.then.q;
        wikiSummary(q).then((w) => {
          if (!w) return;
          used('wiki-shown');
          // (kept with its question: the sheet shows it only while it's still the one asked)
          setWiki({ ...w, q });
        });
      }
      // nothing here is about it: a few lessons worth opening anyway go under "bring an AI"
      const others =
        !aiReady() && d.what === 'lesson' && !near.length && !d.then?.open ? lessonsToTry() : [];
      if (others.length) used('try-shown');
      // (the first step toward connecting one: the sheet offering it; never what it was opened for)
      if (!aiReady() && !(d.what in MAC)) used('connect-sheet');
      setAsk({ ...d, near, others });
    };
    addEventListener('bento:needs-mac', show);
    return () => removeEventListener('bento:needs-mac', show);
  }, []);
  const close = () => {
    setAsk(null);
    back.current?.focus?.();
  };
  useEffect(() => {
    if (!ask) return undefined;
    sheet.current?.querySelector('button, a')?.focus();
    const key = (e) => {
      if (e.key === 'Escape') close();
      if (e.key !== 'Tab') return;
      const all = [...sheet.current.querySelectorAll('button, a')];
      const edge = e.shiftKey ? all[0] : all[all.length - 1];
      if (document.activeElement !== edge) return;
      e.preventDefault();
      (e.shiftKey ? all[all.length - 1] : all[0]).focus();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [ask]);
  useEffect(() => {
    document.body.classList.toggle('web-ai', on);
  }, [on]);
  // a new version is out (web/fresh.js): one press to switch to it
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    const show = () => setFresh(true);
    addEventListener('bento:fresh', show);
    return () => removeEventListener('bento:fresh', show);
  }, []);

  // the Back button from OpenRouter can bring this page back exactly as it was left, "Opening OpenRouter…" and all:
  // the sign-in is offered again
  useEffect(() => {
    const shown = (e) => {
      if (!e.persisted) return;
      setGoing('');
      if (cameBack()) used('connect-back');
    };
    addEventListener('pageshow', shown);
    return () => removeEventListener('pageshow', shown);
  }, []);
  const signIn = async () => {
    setGoing('Opening OpenRouter…');
    used('connect');
    try {
      await connect(ask.then);
    } catch {
      used('connect-blocked');
      setGoing('This browser blocked the sign-in. Try again outside a private window.');
    }
  };
  const send = async () => {
    count('get_mac', 'send');
    const link = { title: 'Bento for Mac', url: DOWNLOAD };
    try {
      if (navigator.share) await navigator.share(link);
      else {
        await navigator.clipboard.writeText(DOWNLOAD);
        setSent(true);
      }
    } catch {}
  };
  const mac = ON_LINUX ? (
    <a
      className="wst-opt"
      href={DOWNLOAD}
      target="_top"
      onClick={() => count('get_mac', 'sheet-linux')}
    >
      <b>Get Bento for Linux</b>
      <span>An early build. Uses the Claude, ChatGPT, Gemini or Copilot you already have.</span>
    </a>
  ) : ON_WIN ? (
    <a
      className="wst-opt"
      href={DOWNLOAD}
      target="_top"
      onClick={() => count('get_mac', 'sheet-win')}
    >
      <b>Get Bento for Windows</b>
      <span>An early build. Uses the Claude, ChatGPT, Gemini or Copilot you already have.</span>
    </a>
  ) : ON_MAC ? (
    <a className="wst-opt" href={DOWNLOAD} target="_top" onClick={() => count('get_mac', 'sheet')}>
      <b>Get Bento for Mac</b>
      <span>Uses the Claude, ChatGPT, Gemini or Copilot you already have.</span>
    </a>
  ) : (
    <button className="wst-opt" type="button" onClick={send}>
      <b>{sent ? 'Link copied' : 'Send it to my Mac'}</b>
      <span>There it uses the Claude, ChatGPT, Gemini or Copilot you already have.</span>
    </button>
  );
  const what = ask?.what;
  const wantsAI = ask && !(what in MAC);
  const near = (!on && ask?.near) || [];
  const asked = String(ask?.then?.q || '');
  const wikiNow = !on && wiki && ask?.then?.q === wiki.q ? wiki : null;
  return (
    <>
      <a
        className="web-pill"
        href={DOWNLOAD}
        target="_top"
        onClick={(e) => {
          count('get_mac', ON_WIN ? 'pill-win' : ON_LINUX ? 'pill-linux' : 'pill');
          if (ON_MAC || ON_WIN || ON_LINUX) return;
          e.preventDefault();
          setAsk({ what: 'mac' });
        }}
      >
        <span>
          <span className="web-dot" aria-hidden="true" />
          In your browser
        </span>
        <b>
          {ON_MAC
            ? 'Get the Mac app'
            : ON_WIN
              ? 'Get the Windows app'
              : ON_LINUX
                ? 'Get the Linux app'
                : 'On my Mac'}
        </b>
      </a>
      {fresh && (
        <div className="web-fresh" role="status">
          <span>Bento was updated.</span>
          <button type="button" onClick={() => location.reload()}>
            Refresh
          </button>
          <button
            type="button"
            className="web-fresh-x"
            aria-label="Not now"
            onClick={() => setFresh(false)}
          >
            ×
          </button>
        </div>
      )}
      {ask && (
        <div className="web-veil" onClick={close}>
          <div
            className="web-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="web-sheet-h"
            ref={sheet}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="web-sheet-h">
              {near.length || wikiNow
                ? 'Ready now, no AI needed.'
                : wantsAI
                  ? on
                    ? 'Your AI is connected.'
                    : AI[what] || AI.connect
                  : MAC[what]}
            </h2>
            {wantsAI && !on && !near.length && !wikiNow && (
              <p className="wst-adds">{ADDS[what] || ADDS.connect}</p>
            )}
            {(near.length > 0 || wikiNow) && (
              <>
                <p className="wst-q">“{asked.length > 90 ? `${asked.slice(0, 90)}…` : asked}”</p>
                {wikiNow && (
                  <a
                    className="wst-wiki"
                    href={wikiNow.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => used('wiki-open')}
                  >
                    <span className="wst-wiki-from">
                      <i aria-hidden="true">W</i> From Wikipedia
                    </span>
                    <b>{wikiNow.title}</b>
                    <span className="wst-wiki-text">{wikiNow.text}</span>
                    <em>Read more on Wikipedia ↗</em>
                  </a>
                )}
                {near.map((l) => (
                  <button
                    key={l.label}
                    className="wst-opt ready"
                    type="button"
                    onClick={() => {
                      used('near-open');
                      close();
                      l.run();
                    }}
                  >
                    <span className="wst-play" aria-hidden="true">
                      ▶
                    </span>
                    <b>{l.label}</b>
                    {l.hint && <span>{l.hint}</span>}
                  </button>
                ))}
                <p className="wst-or">For your exact question, bring an AI:</p>
              </>
            )}
            {wantsAI && !on && (
              <button
                className={`wst-opt ${near.length ? '' : 'main'}`}
                type="button"
                onClick={signIn}
                disabled={!!going}
              >
                <b>Use a free one here</b>
                <span>Free on OpenRouter: 50 a day, ready in a minute.</span>
                {/* what happens next, before you're sent away: most people who left did it on OpenRouter's page */}
                <span className="wst-steps">
                  <span>
                    <i>1</i>
                    Sign in
                    <em>press the Google or GitHub logo</em>
                  </span>
                  <span>
                    <i>2</i>
                    Authorize
                    <em>one press</em>
                  </span>
                  <span>
                    <i>3</i>
                    Back here
                    <em>
                      {ask.then?.q
                        ? 'your answer opens'
                        : ask.then?.file
                          ? 'your file opens'
                          : ask.then?.repo
                            ? 'your project opens'
                            : 'ready to ask'}
                    </em>
                  </span>
                </span>
              </button>
            )}
            {wantsAI && on && (
              <button
                className="wst-opt"
                type="button"
                onClick={() => {
                  disconnect();
                  location.reload();
                }}
              >
                <b>Disconnect</b>
                <span>Forget the sign-in on this device. Your lessons stay.</span>
              </button>
            )}
            {mac}
            {!on && ask.others?.length > 0 && (
              <>
                <p className="wst-or">Or open one that’s ready now, no AI needed:</p>
                {ask.others.map((l) => (
                  <button
                    key={l.label}
                    className="wst-opt ready"
                    type="button"
                    onClick={() => {
                      used('try-open');
                      close();
                      l.run();
                    }}
                  >
                    <span className="wst-play" aria-hidden="true">
                      ▶
                    </span>
                    <b>{l.label}</b>
                    {l.hint && <span>{l.hint}</span>}
                  </button>
                ))}
              </>
            )}
            {going && (
              <p className="wst-fine" role="status">
                {going}
              </p>
            )}
            {wantsAI && !on && (
              <p className="wst-fine">
                Sent straight to OpenRouter, never to Bento. Free models may keep it: no secrets.
              </p>
            )}
            <button className="wst-close" type="button" onClick={close}>
              Not now
            </button>
          </div>
        </div>
      )}
    </>
  );
}
