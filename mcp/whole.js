// The whole of a public project, for questions that need all of it ("who uses this?", "where is … handled?"): GitHub's
// own archive of it, read as it downloads and never written to disk. (A walk needs only the files that matter, so the
// overview reads a sample: engine.js readProject. A question about the code can be about any file, so it reads them all.)
import zlib from 'node:zlib';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const ARCHIVE = 'https://codeload.github.com';
const MAX_FILE = 2_000_000;
const MAX_TOTAL = 220_000_000; // text kept, in characters
const MAX_MS = 25_000;
const MAX_KEPT = 260_000_000; // … of all the projects held at once

// what counts as code (its uses are counted), and what is only read for its words
const CODE =
  /\.(pyi?|[mc]?jsx?|[mc]?tsx?|go|rs|c|h|cc|cpp|cxx|hh|hpp|cs|java|kts?|rb|php|swift|scala|exs?|lua|vue|svelte|sh|erb|dart)$/i;
const DOCS = /\.(md|mdx|rst|txt)$/i;
export const isCode = (p) => CODE.test(p);
// (nobody's own code: what a package manager put there)
const NOT_OURS =
  /(^|\/)(node_modules|\.git|\.yarn|\.pnp[^/]*|bower_components)(\/|$)|\.min\.(js|css)$/;

const str = (b, from, len) => {
  const end = b.indexOf(0, from);
  return b.toString('utf8', from, end < 0 || end > from + len ? from + len : end);
};

/** reads a tar as it arrives: each file wanted is handed over whole @param {(p: string, text: string) => void} give */
function tarReader(give, want) {
  let rest = Buffer.alloc(0);
  let file = null; // { p, left, pad, parts } while inside one
  let longName = null;
  return new Writable({
    write(chunk, _enc, done) {
      let b = rest.length ? Buffer.concat([rest, chunk]) : chunk;
      for (;;) {
        if (file) {
          if (file.left > 0) {
            const take = b.subarray(0, file.left);
            if (file.parts) file.parts.push(take);
            file.left -= take.length;
            b = b.subarray(take.length);
            if (file.left > 0) break;
          }
          if (b.length < file.pad) break;
          b = b.subarray(file.pad);
          const { kind, p, parts } = file;
          file = null;
          if (parts) {
            const body = Buffer.concat(parts);
            if (kind === 'x') longName = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(body.toString())?.[1];
            else if (kind === 'L') longName = str(body, 0, body.length);
            else if (!body.subarray(0, 4000).includes(0)) give(p, body.toString('utf8'));
          }
          continue;
        }
        if (b.length < 512) break;
        const h = b.subarray(0, 512);
        b = b.subarray(512);
        if (!h[0]) continue;
        const size = parseInt(str(h, 124, 12), 8) || 0;
        const kind = String.fromCharCode(h[156] || 48);
        const folder = str(h, 345, 155);
        const full = longName || (folder ? `${folder}/` : '') + str(h, 0, 100);
        const meta = kind === 'x' || kind === 'L';
        // (everything is inside one folder named after the project and its commit)
        const p = full.slice(full.indexOf('/') + 1);
        if (!meta && kind !== 'g') longName = null;
        const keep = meta || (kind === '0' && size <= MAX_FILE && want(p));
        file = { kind, p, left: size, pad: (512 - (size % 512)) % 512, parts: keep ? [] : null };
      }
      rest = Buffer.from(b); // (a copy, so the chunk it came in can go)
      done();
    },
  });
}

/**
 * Every text file of a project. `cut` says it was too big to read to the end.
 * @param {string} full
 * @returns {Promise<{ texts: Map<string, string>, cut: boolean, size: number } | null>} null when GitHub won't hand it over
 */
async function download(full) {
  const stop = AbortSignal.timeout(MAX_MS);
  const res = await fetch(`${ARCHIVE}/${full}/tar.gz/HEAD`, { signal: stop }).catch(() => null);
  if (!res?.ok || !res.body) return null;
  const texts = new Map();
  let total = 0;
  const full_ = new Error('enough');
  const out = tarReader(
    (p, text) => {
      total += text.length;
      if (total > MAX_TOTAL) throw full_;
      texts.set(p, text);
    },
    (p) => (CODE.test(p) || DOCS.test(p)) && !NOT_OURS.test(p),
  );
  let cut = false;
  try {
    await pipeline(res.body, zlib.createGunzip(), out, { signal: stop });
  } catch (e) {
    if (e !== full_ && !stop.aborted) return null;
    cut = true;
  }
  return texts.size ? { texts, cut, size: total } : null;
}

const HAD = new Map();
const TTL = 3600e3;
/** a project's whole text, kept for an hour (the last few) @param {string} full */
export function wholeOf(full) {
  const key = full.toLowerCase();
  const had = HAD.get(key);
  if (had && Date.now() - had.at < TTL) return had.ready;
  const ready = download(full);
  HAD.set(key, { at: Date.now(), ready });
  ready.then(
    (got) => {
      if (!got) return HAD.delete(key);
      // (a big project's text is a lot to hold: the newest ones that fit together, and always this one)
      const size = (h) => h.size || 0;
      const mine = HAD.get(key);
      if (mine) mine.size = got.size;
      let sum = [...HAD.values()].reduce((n, h) => n + size(h), 0);
      for (const [k, h] of HAD) {
        if (sum <= MAX_KEPT) break;
        if (k !== key && h.size) (HAD.delete(k), (sum -= h.size));
      }
    },
    () => HAD.delete(key),
  );
  return ready;
}
