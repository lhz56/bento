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
  facts.part = true;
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
 * @param {(sha: string, deep: boolean) => Promise<{ tree: any[], truncated?: boolean } | null>} ask one tree by its
 *   name (null if it fails)
 * @param {number} [max] how many folders to ask for
 * @returns {Promise<Map<string, number> & { cut?: boolean, part?: boolean }>} path → size. cut: some files are still
 *   missing, so the count is "at least". part: some of the project's own code is, not only its tests and docs.
 */
export async function fillTree(tree, ask, max = 12) {
  const sizes = new Map(tree.filter((x) => x.type === 'blob').map((x) => [x.path, x.size || 0]));
  /** folders that are still short of files @type {string[]} */
  const missing = [];
  let left = max;
  // one folder whose list came short ('' is the whole project): its own files, then the folders in it that didn't come.
  // One of those can be short too (a repo that keeps everything in packages/): then the same again, inside it.
  /** @param {string} at @param {string} name @param {{ path: string, type: string }[]} came @param {number} deep */
  const fill = async (at, name, came, deep) => {
    const own = await ask(name, false);
    if (!own) return void missing.push(at);
    for (const x of own.tree) if (x.type === 'blob') sizes.set(at + x.path, x.size || 0);
    // (the list goes in order: every folder up to the last one that came is whole, that one may be cut in the middle)
    const seen = new Set(
      came.filter((x) => x.path.includes('/')).map((x) => x.path.slice(0, x.path.indexOf('/'))),
    );
    const whole = new Set([...seen].slice(0, -1));
    const sha = new Map(
      own.tree.filter((x) => x.type === 'tree' && !whole.has(x.path)).map((x) => [x.path, x.sha]),
    );
    const now = worth([...sha.keys()], Math.max(0, left));
    left -= now.length;
    for (const dir of sha.keys()) if (!now.includes(dir)) missing.push(at + dir);
    /** @type {[string, any[]][]} */
    const short = [];
    await Promise.all(
      now.map(async (dir) => {
        const inside = await ask(/** @type {string} */ (sha.get(dir)), true);
        for (const x of inside?.tree || [])
          if (x.type === 'blob') sizes.set(`${at}${dir}/${x.path}`, x.size || 0);
        if (inside?.truncated) short.push([dir, inside.tree]);
        else if (!inside) missing.push(at + dir);
      }),
    );
    for (const [dir, inside] of short)
      if (deep > 0 && left > 1 && !ASIDE.test(dir)) {
        left--;
        await fill(`${at}${dir}/`, /** @type {string} */ (sha.get(dir)), inside, deep - 1);
      } else missing.push(at + dir);
  };
  await fill('', 'HEAD', tree, 1);
  return Object.assign(sizes, {
    cut: missing.length > 0,
    part: missing.some((p) => !p.split('/').some((dir) => ASIDE.test(dir))),
  });
}
