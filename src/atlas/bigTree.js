// GitHub cuts a project's file list short past about 100,000 entries (Chromium, LLVM…), and says so with
// `truncated`. What it leaves out is whole folders, in the order of their names, so a map of the rest would be a map of
// whatever comes first in the alphabet. This asks for the project's own top folders that are missing, one request each.
// Used by the browser version (src/web/repo.js), the MCP server (mcp/engine.js) and the saved lists (scripts).

/**
 * A project read from a list that came short: its count is "at least", and what kind of project it is and where it
 * starts can't be told from a part of it, so nothing says so.
 * @param {any} facts
 */
export function partOnly(facts) {
  facts.readOfMore = true;
  facts.kind = null;
  facts.entries = [];
  facts.entryConf = 'unsure';
  // (so its picture is one of folders, which are certain, not of screens and servers, which would be a guess)
  for (const f of facts.files) if (f.layer === 'ui' || f.layer === 'server') f.layer = 'logic';
  return facts;
}

const ASIDE =
  /^(\.|_)|^(third_?party|3rdparty|vendor|external|deps|node_modules|docs?|tests?|testing|testdata|examples?|samples?|tools?|build|buildtools|infra|infrastructure|scripts?|ci|contrib|licenses|styleguide|agents)$/i;
const MAIN =
  /^(src|source|lib|app|apps|core|kernel|server|client|content|browser|chrome|packages|crates|cmd|pkg|internal|runtime|compiler|base|ui|net|engine|frontend|backend|api)$/i;

/**
 * The folders worth a request each, most telling first: the project's main ones, then the rest, then what's beside it.
 * @param {string[]} dirs @param {number} max
 */
const worth = (dirs, max) => {
  const rank = (d) => (MAIN.test(d) ? 0 : ASIDE.test(d) ? 2 : 1);
  return dirs
    .map((d, i) => ({ d, i, r: rank(d) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .slice(0, max)
    .map((x) => x.d);
};

/**
 * The files of a list GitHub cut short, with the missing folders asked for.
 * @param {{ path: string, type: string, size?: number }[]} tree the entries that came
 * @param {(sha: string, deep: boolean) => Promise<any[] | null>} ask one tree's entries by its name (null if it fails)
 * @param {number} [max] how many folders to ask for
 * @returns {Promise<Map<string, number>>} path → size
 */
export async function fillTree(tree, ask, max = 8) {
  const sizes = new Map(tree.filter((x) => x.type === 'blob').map((x) => [x.path, x.size || 0]));
  const top = await ask('HEAD', false);
  if (!top) return sizes;
  for (const x of top) if (x.type === 'blob') sizes.set(x.path, x.size || 0);
  // (the list goes in order: every folder up to the last one that came is whole, that one may be cut in the middle)
  const seen = [
    ...new Set(tree.filter((x) => x.path.includes('/')).map((x) => x.path.split('/')[0])),
  ];
  const whole = new Set(seen.slice(0, -1));
  const missing = top.filter((x) => x.type === 'tree' && !whole.has(x.path));
  const sha = new Map(missing.map((x) => [x.path, x.sha]));
  await Promise.all(
    worth([...sha.keys()], max).map(async (dir) => {
      const inside = await ask(/** @type {string} */ (sha.get(dir)), true);
      for (const x of inside || [])
        if (x.type === 'blob') sizes.set(`${dir}/${x.path}`, x.size || 0);
    }),
  );
  return sizes;
}
