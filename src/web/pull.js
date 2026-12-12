// Browser transport for the shared pull request reader. Credentials go through gh() to GitHub's API only.
// A public tree can use the raw host for source files. Private files stay on GitHub's authenticated API.
import { readImpact, readPull, readMerged, problem } from '../../electron/pull.cjs';
import { API, gh } from './github.js';
// Both patches from the merged Bento #3 and the direct imports of its three related files
// at 0ec6d54. Keep them with the reader so the public example survives a GitHub outage.
export { default as example } from './pull-example.json';

function github(signal) {
  return async (path) => {
    const res = await gh(`${API}/${path}`, {
      cache: 'no-store',
      signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
    }).catch(() => {
      throw problem(0);
    });
    if (!res.ok) throw problem(res.status, res.headers.get('x-ratelimit-remaining') === '0');
    return res.json();
  };
}

export const pull = (full, number, signal) => readPull(full, number, github(signal));
export const merged = (full, signal) => readMerged(full, github(signal));
export const impact = (full, head, paths, publicHead, signal) =>
  readImpact(
    full,
    head,
    paths,
    github(signal),
    publicHead
      ? async (url) => {
          const res = await fetch(url, {
            signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
          });
          return res.ok ? res.text() : null;
        }
      : null,
  );
