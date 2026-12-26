// The real lines behind one stop of a walkthrough, read from GitHub when they're asked for (atlas/toyCode.js says
// which, at one commit). When they can't be read, the link to them is still there.
import { useEffect, useState } from 'react';

const files = new Map();
/** @param {string} url @returns {Promise<string[]>} */
const linesOf = (url) => {
  if (!files.has(url)) {
    const got = fetch(url).then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      return (await r.text()).split(/\r?\n/);
    });
    got.catch(() => files.delete(url));
    files.set(url, got);
  }
  return files.get(url);
};
/** without the empty space they all start with @param {string[]} lines */
export const dedent = (lines) => {
  const flat = lines.map((x) => x.replace(/\t/g, '  ').trimEnd());
  const by = Math.min(...flat.filter(Boolean).map((x) => x.length - x.trimStart().length));
  return flat.map((x) => x.slice(Number.isFinite(by) ? by : 0));
};

/** @param {{ code: { full: string, sha: string, path: string, from: number, to: number } }} props */
export default function Lines({ code: { full, sha, path, from, to } }) {
  const [text, setText] = useState(/** @type {string | null} */ (null));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    linesOf(`https://raw.githubusercontent.com/${full}/${sha}/${path}`).then(
      (all) => live && setText(dedent(all.slice(from - 1, to)).join('\n')),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [full, sha, path, from, to]);
  if (failed) return null;
  return (
    // (it scrolls, so a keyboard needs to reach it)
    <pre
      className="e5-lines"
      tabIndex={0}
      role="region"
      aria-label="The real code"
      aria-busy={text == null}
    >
      {text ?? '\n'.repeat(Math.min(to - from, 4)) + ' '}
    </pre>
  );
}

/** the same lines, on GitHub @param {{ code: { full: string, sha: string, path: string, from: number, to: number } }} props */
export const LinesLink = ({ code: { full, sha, path, from, to } }) => (
  <a
    className="link e5-src"
    href={`https://github.com/${full}/blob/${sha}/${path}#L${from}-L${to}`}
    target="_blank"
    rel="noopener noreferrer"
  >
    {full.split('/')[1]}, line {from} ↗
  </a>
);
