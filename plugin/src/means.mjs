// What a number that moved means for the people using the app, in one plain sentence. Only for names that say what they
// are, and only which way it went: anything less certain is left as the bare fact. No AI, so the same change always reads
// the same.
const words = (name) =>
  String(name || '')
    .split(/[.:]/)
    .pop()
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .trim();
/** what it's called → what less of it, and more of it, means */
const SAYS = [
  [
    /\bpassword\b.*\b(min|length)\b|\bmin\b.*\bpassword\b/,
    'Shorter, weaker passwords are accepted now.',
    'People need a longer password now.',
    /\bmax/,
  ],
  [
    /\b(salt|bcrypt|hash)\b.*\brounds\b/,
    'Saved passwords are easier to crack now.',
    'Saved passwords are harder to crack now.',
  ],
  [
    /\b(max|limit)\b.*\b(login|sign ?in|password)\b.*\b(attempts|tries)\b|\b(login|sign ?in|password)\b.*\b(attempts|tries)\b/,
    'Fewer wrong guesses are allowed now.',
    'More wrong guesses are allowed now.',
  ],
  [
    /\b(max|num|number of)\b.*\b(retries|retry|attempts|tries)\b|^(retries|max retry|retry (count|limit|attempts))$/,
    'It gives up after fewer tries now.',
    'It tries more times before giving up now.',
    /\b(ms|delay|wait|seconds|after)\b/,
  ],
  [/\btimeout\b/, 'It gives up waiting sooner now.', 'It waits longer before giving up now.'],
  [
    /\b(max|limit)\b.*\b(upload|file|body|attachment|image)\b.*\b(size|bytes|mb|kb)\b|\b(upload|body|file size|upload size)\b.*\blimit\b/,
    'Big files are turned away sooner now.',
    'Bigger files are let in now.',
  ],
  [
    /\b(session|token|cookie|login)\b.*\b(ttl|max age|expiry|expires|expiration|lifetime|expires in)\b/,
    'People are signed out sooner now.',
    'People stay signed in longer now.',
    /\b(reset|verify|refresh|invite|csrf)\b/,
  ],
  [
    /\bcache\b.*\b(ttl|max age|seconds|duration)\b/,
    'Saved copies are refreshed more often now.',
    'People may see older information for longer now.',
  ],
  [
    /\b(page size|per page|items per page)\b/,
    'Each page shows fewer things now.',
    'Each page shows more things now.',
  ],
  [
    /\b(shipping|delivery|service|booking|processing)\b.*\b(fee|cost|price)\b/,
    'That costs people less now.',
    'That costs people more now.',
    /\b(free|min|max|threshold|over)\b/,
  ],
  [
    /\bdiscount\b.*\b(rate|percent|pct)\b|^discount$/,
    'People get a smaller discount now.',
    'People get a bigger discount now.',
    /\b(max|min|threshold)\b/,
  ],
  [/\b(tax|vat)\b.*\brate\b/, 'Less tax is added now.', 'More tax is added now.'],
];
const number = (s) => {
  const m =
    /^`?(-?[\d][\d,_]*(?:\.\d+)?)\s*(bytes|KB|MB|GB|ms|s|seconds?|minutes?|hours?|days?|%)?`?$/i.exec(
      String(s).trim(),
    );
  if (!m) return null;
  const size = { kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3 }[m[2]?.toLowerCase()];
  return {
    n: Number(m[1].replace(/[,_]/g, '')) * (size || 1),
    unit: size ? 'bytes' : (m[2] || '').toLowerCase(),
  };
};
/** @returns {string} '' when Bento can't be sure */
export function means(c) {
  const m = /^`([\w$.-]+)` went from (.+) to (.+?)(?: \(|$)/.exec(c?.title || '');
  if (!m || c.kind !== 'code') return '';
  const [a, b] = [number(m[2]), number(m[3])];
  // (two different units aren't compared, and nought is often "no limit")
  if (!a || !b || a.unit !== b.unit || a.n === b.n || a.n <= 0 || b.n <= 0) return '';
  const name = words(m[1]);
  const say = SAYS.find(([is, , , not]) => is.test(name) && !not?.test(name));
  return say ? say[b.n < a.n ? 1 : 2] : '';
}
