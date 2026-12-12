// A GitHub token for private repos in the web version. Pasted by the person, kept in this browser only (never sent to
// Bento: there's no server), and sent only to api.github.com, with each request that reads a repo. A fine-grained,
// read-only token for the repos you choose is all it needs.
const KEY = 'bento.web.gh';
export const API = 'https://api.github.com';
export const NEW_TOKEN = 'https://github.com/settings/personal-access-tokens/new';

export function getToken() {
  try {
    return localStorage.getItem(KEY) || '';
  } catch {
    return '';
  }
}
/** @param {string} token an empty one forgets it */
export function setToken(token) {
  try {
    const t = String(token || '').trim();
    if (t) localStorage.setItem(KEY, t);
    else localStorage.removeItem(KEY);
    window.dispatchEvent(new Event('bento:github-access'));
  } catch {}
}
/** what a token looks like: GitHub's own prefixes, so a pasted sentence isn't kept by mistake @param {string} t */
export const looksLikeToken = (t) =>
  /^(github_pat_|ghp_|gho_|ghu_|ghs_)[A-Za-z0-9_]{20,}$/.test(String(t).trim());

/** fetch from GitHub's API, with the token if there is one (and only to GitHub's API)
 * @param {string} url @param {RequestInit} [opts] */
export function gh(url, opts = {}) {
  const token = getToken();
  const toGitHub = String(url).startsWith(`${API}/`);
  return fetch(url, {
    ...opts,
    headers: {
      ...(opts.headers || {}),
      ...(token && toGitHub ? { authorization: `Bearer ${token}` } : {}),
    },
  });
}
