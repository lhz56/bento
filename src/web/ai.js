// An AI for the web version, with no computer and no server of Bento's: you sign in to OpenRouter (which has free
// models), it hands this browser a key of your own, and every question goes from your browser straight to it. The key
// stays in this browser's storage: it's never in a backup or a link, lesson code (workers, a sandboxed frame) can't
// read it, and Bento never sees it. Sign-in is OAuth with PKCE, so the code in the address bar is useless by itself.
import { PROMPT_LANGUAGE } from './language.js';

const KEY = 'bento.web.ai';
const PENDING = 'bento.web.signin'; // sessionStorage: the sign-in under way, and what to do once it's done
// (a copy in localStorage, for a sign-in that ends in another tab: an email's link to finish signing up opens one)
const STRAY = 'bento.web.signin.any';
const STRAY_FOR = 30 * 60_000;
const forget = () => {
  try {
    sessionStorage.removeItem(PENDING);
    localStorage.removeItem(STRAY);
  } catch {}
};
const BASE = 'https://openrouter.ai';

// tried in order, so one busy model doesn't stop a lesson; the last picks any free model that's up
const FREE = [
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'google/gemma-4-31b-it:free',
  'openrouter/free',
];

const read = () => {
  try {
    return localStorage.getItem(KEY) || '';
  } catch {
    return '';
  }
};
export const ready = () => !!read();
export const disconnect = () => {
  try {
    localStorage.removeItem(KEY);
  } catch {}
};

const b64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const random = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

/** go and sign in; `then` is what to pick up again afterwards: { repo } or { q, o } */
export async function connect(then) {
  const verifier = random();
  const state = random();
  const challenge = b64url(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)),
  );
  const pending = { verifier, state, then: then || null };
  sessionStorage.setItem(PENDING, JSON.stringify(pending));
  try {
    localStorage.setItem(STRAY, JSON.stringify({ ...pending, at: Date.now() }));
  } catch {}
  const url = new URL('/auth', BASE);
  url.search = String(
    new URLSearchParams({
      callback_url: location.origin + location.pathname,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
      key_label: 'Bento',
      // a safety net if you later choose a paid model; you can change both on OpenRouter's page
      limit: '5',
      expiration: '90-days',
    }),
  );
  location.assign(url);
}

/**
 * Came back from OpenRouter without signing in (the Back button, or the page opened again)? Forgets the sign-in under
 * way and says what you were doing, so the page can pick up where you were.
 * @returns {null | { then: any }}
 */
export function cameBack() {
  try {
    const pending = JSON.parse(sessionStorage.getItem(PENDING) || 'null');
    if (!pending || new URLSearchParams(location.search).get('code')) return null;
    forget();
    return { then: pending.then };
  } catch {
    return null;
  }
}

/**
 * Back from signing in? Finishes it, and takes the one-time code out of the address bar. A sign-in that ends in
 * another tab of this browser (started less than half an hour ago) finishes there too. `why` is one word for the
 * counter when it didn't work: state, lost, key or net.
 * @returns {Promise<null | { ok: boolean, then: any, error?: string, why?: string }>}
 */
export async function finishSignIn() {
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  if (!code) return null;
  let pending = null;
  try {
    pending = JSON.parse(sessionStorage.getItem(PENDING) || 'null');
    const stray = JSON.parse(localStorage.getItem(STRAY) || 'null');
    if (!pending && stray && Date.now() - stray.at < STRAY_FOR) pending = stray;
  } catch {}
  history.replaceState(history.state, '', location.pathname);
  // (a code with no sign-in started in this browser: nothing to finish, but not left in the address bar either)
  if (!pending)
    return { ok: false, then: null, why: 'lost', error: 'That sign-in had expired. Try again.' };
  forget();
  const failed = (error, why) => ({ ok: false, then: pending.then, error, why });
  // not the answer to the sign-in this browser started
  if (params.get('state') !== pending.state)
    return failed('That sign-in didn’t match. Try again.', 'state');
  try {
    const res = await fetch(`${BASE}/api/v1/auth/keys`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        code,
        code_verifier: pending.verifier,
        code_challenge_method: 'S256',
      }),
    });
    const key = res.ok ? (await res.json())?.key : null;
    if (typeof key !== 'string' || !key)
      return failed('The sign-in didn’t finish. Try again.', 'key');
    localStorage.setItem(KEY, key);
    return { ok: true, then: pending.then };
  } catch {
    return failed('Couldn’t reach OpenRouter to finish signing in. Try again.', 'net');
  }
}

// what went wrong, as a sentence that says what to do
export function explain(status, said, free) {
  const text = String(said || '');
  if (status === 401 || status === 403)
    return 'Your AI sign-in has ended. Connect it again to keep asking.';
  if (status === 402)
    return free
      ? 'OpenRouter wants your account checked before it answers. Open openrouter.ai, then try again.'
      : 'That model needs credit on your OpenRouter account. Pick “Free models” to keep going for nothing.';
  if (status === 429)
    return free
      ? 'The free models are busy, or today’s free questions are used up. Wait a minute and try again; the ready lessons always work.'
      : 'That model is busy right now. Try again in a minute.';
  if (status === 404 && /data policy|privacy|guardrail/i.test(text))
    return 'Your OpenRouter privacy settings block the free models. Change them at openrouter.ai/settings/privacy, then try again.';
  if (status >= 500 || status === 408) return 'The AI didn’t answer. Try again in a moment.';
  return 'The AI couldn’t answer that one. Try again, or ask it another way.';
}

const modelOf = (model) => {
  const id = String(model || '').startsWith('openrouter:') ? String(model).slice(11) : 'free';
  return id === 'free' || !id.includes('/') ? null : id;
};

/**
 * One request, streamed. @param {{ model: string, system: string, prompt: string, signal?: AbortSignal,
 *   onText?: (t: string) => void, onThink?: (t: string) => void }} req @returns {Promise<string>}
 */
export async function run({ model, system, prompt, signal, onText, onThink }) {
  const paid = modelOf(model);
  const key = read();
  if (!key) throw new Error('Connect an AI first.');
  const quiet = new AbortController(); // gives up when nothing has come for a while
  let timer;
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(() => quiet.abort(), 120_000);
  };
  const stop = () => quiet.abort();
  signal?.addEventListener('abort', stop);
  alive();
  let full = '';
  try {
    const res = await fetch(`${BASE}/api/v1/chat/completions`, {
      method: 'POST',
      signal: quiet.signal,
      headers: {
        authorization: `Bearer ${key}`,
        'content-type': 'application/json',
        'x-title': 'Bento',
      },
      body: JSON.stringify({
        ...(paid ? { model: paid } : { models: FREE }),
        stream: true,
        messages: [
          { role: 'system', content: system + PROMPT_LANGUAGE() },
          { role: 'user', content: prompt },
        ],
      }),
    });
    if (!res.ok) {
      const said = await res.text().catch(() => '');
      if (res.status === 401) disconnect();
      throw Object.assign(new Error(explain(res.status, said, !paid)), {
        told: true,
        status: res.status,
      });
    }
    const reader = res.body.getReader();
    const decode = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      alive();
      buf += decode.decode(value, { stream: true });
      let end;
      while ((end = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, end).trim();
        buf = buf.slice(end + 1);
        if (!line.startsWith('data:')) continue; // (": OPENROUTER PROCESSING" keeps the connection open)
        const data = line.slice(5).trim();
        if (data === '[DONE]') continue;
        let event;
        try {
          event = JSON.parse(data);
        } catch {
          continue;
        }
        if (event.error)
          throw Object.assign(
            new Error(explain(+event.error.code || 500, event.error.message, !paid)),
            { told: true, status: +event.error.code || 500 },
          );
        const delta = event.choices?.[0]?.delta;
        if (delta?.reasoning) onThink?.(delta.reasoning);
        if (delta?.content) {
          full += delta.content;
          onText?.(delta.content);
        }
      }
    }
  } catch (err) {
    if (err.told) throw err;
    if (signal?.aborted) throw new Error('Stopped.');
    throw new Error(
      quiet.signal.aborted
        ? 'The AI went quiet, so Bento stopped waiting. Try again.'
        : 'Couldn’t reach the AI. Check your connection, then try again.',
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
  if (!full.trim()) throw new Error('The AI sent an empty answer. Try again.');
  return full;
}
