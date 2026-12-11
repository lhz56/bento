// Asking about a project you've taken apart (the Atlas): a quick question answered from the files that matter, a
// plan for fixing one of its open issues, and finding how another public project writes the same thing. Each
// function gets the bridge calls it needs as arguments, so it can be tested without the app.
import { parseJSONLoose } from '../lesson.js';
import {
  fileLine as pathLine,
  filesForQuestion,
  guessRole,
  isOverviewQuestion,
  projectParts,
  searchWords,
} from './analyze.js';
import { firstAnswer, flowAnswer, intentOf, overviewAnswer, startAnswer } from './structure.js';

/**
 * @typedef {(model: string, prompt: string) => Promise<string>} Quick
 * @typedef {{ p: string, lang?: string, sub?: string, layer?: string }} FileFact
 * @typedef {{ files: FileFact[], readme?: string, langs: Record<string, number> }} Facts
 * @typedef {{ key: string, name: string, src: { root?: string, full?: string, kind?: string },
 *   facts: Facts, narr?: { gist?: { one?: string }, roles?: Record<string, string> } }} Atlas
 * @typedef {{ p: string, at?: number, score: number, words?: string[] }} SearchHit
 * @typedef {{ q: string, a?: string }} Turn
 */

const folderOf = (filePath) => filePath.split('/').slice(0, -1).join('/');
const gistOf = (atlas) => (atlas.narr?.gist?.one ? ` (${atlas.narr.gist.one})` : '');
/** @param {Atlas} atlas @param {FileFact} file */
const fileLine = (atlas, file) => pathLine(file.p, atlas.narr?.roles?.[file.p] || guessRole(file));

/**
 * Up to `max` search hits that together cover every word of the question ("Claude or Codex" needs a file for
 * each), with at most 2 from one folder. Each pick favours hits that bring words not covered yet.
 * @param {SearchHit[]} hits
 * @returns {SearchHit[]}
 */
export function pickFiles(hits, max = 3) {
  const chosen = [];
  const covered = new Set();
  const perFolder = {};
  while (chosen.length < max) {
    let best = null;
    let bestScore = -Infinity;
    for (const hit of hits) {
      if (chosen.includes(hit) || (perFolder[folderOf(hit.p)] || 0) >= 2) continue;
      const score = hit.score * (1 + 1.5 * (hit.words || []).filter((w) => !covered.has(w)).length);
      if (score > bestScore) [best, bestScore] = [hit, score];
    }
    if (!best) break;
    chosen.push(best);
    (best.words || []).forEach((w) => covered.add(w));
    perFolder[folderOf(best.p)] = (perFolder[folderOf(best.p)] || 0) + 1;
  }
  return chosen;
}

// the part of a file where the words were found (not just its first lines), at most 5,000 characters
export function excerpt(filePath, text, hitAt = 0) {
  const from = hitAt > 3500 ? Math.max(0, text.lastIndexOf('\n', hitAt - 1500)) : 0;
  return `--- ${filePath}${from ? ` (from character ${from})` : ''} ---\n${text.slice(from, from + 5000)}`;
}

// the map of the project a tutor reads: every file with its role, or for a big project its main parts and the
// files next to the ones being read
/** @param {Atlas} atlas @param {string[]} reading */
function projectMap(atlas, reading) {
  const files = atlas.facts.files.filter((f) => f.lang);
  if (files.length <= 150) return files.map((f) => fileLine(atlas, f)).join('\n');
  const near = new Set(reading.map(folderOf));
  return `${projectParts(atlas.facts, 14)
    .map((part) => `${part.area}/ — ${part.files} code files`)
    .join('\n')}\n…\n${files
    .filter((f) => near.has(folderOf(f.p)))
    .slice(0, 60)
    .map((f) => fileLine(atlas, f))
    .join('\n')}`;
}

/**
 * A question about the project, answered in a few sentences from its real files. An overview question ("what is
 * this?") reads the README and the top file of each main part; others read the files that match best.
 * @param {{ quick: Quick, model: string, level: string, atlas: Atlas, question: string, history?: Turn[],
 *   readFile: (root: string, path: string) => Promise<string>,
 *   search?: (root: string, words: string[], files: string[]) => Promise<SearchHit[]>, noAnswer: string }} args
 * @returns {Promise<{ a: string, files: string[] }>}
 */
export async function answerAboutProject({
  quick,
  model,
  level,
  atlas,
  question,
  history = [],
  readFile,
  search,
  noAnswer,
}) {
  const overview = !history.length && isOverviewQuestion(question);
  const mainParts = overview ? projectParts(atlas.facts, 8) : [];
  // specific questions: files whose names match, plus files whose contents mention the words (searched on this Mac)
  const asked = [question, ...history.slice(-2).map((turn) => turn.q)].join(' ');
  const byName = overview ? [] : filesForQuestion(atlas.facts, atlas.narr, asked);
  const code = atlas.facts.files
    .filter((f) => f.lang && f.sub !== 'tests' && f.sub !== 'docs')
    .map((f) => f.p);
  const hits =
    overview || !search
      ? []
      : await search(atlas.src.root, searchWords(asked), code).catch(() => []);
  const hitAt = new Map(hits.map((hit) => [hit.p, hit.at]));
  const paths = overview
    ? mainParts.slice(0, 4).map((part) => part.top.p)
    : [...new Set([...pickFiles(hits).map((hit) => hit.p), ...byName.slice(0, 2)])].slice(0, 4);
  const excerpts = [];
  for (const path of paths) {
    try {
      excerpts.push(excerpt(path, await readFile(atlas.src.root, path), hitAt.get(path) ?? 0));
    } catch {}
  }
  const overviewText = overview
    ? `\nREADME (start):\n${String(atlas.facts.readme || '').slice(0, 2500)}\n\nMAIN PARTS (folder — code files, lines, its most-used file):\n${mainParts.map((part) => `${part.area} — ${part.files} files, ${part.lines} lines, ${part.top.p}`).join('\n')}\n`
    : '';
  const earlier = history.length
    ? `\nEARLIER IN THIS CONVERSATION (answer the new question in that light):\n${history
        .slice(-3)
        .map((turn) => `Q: ${turn.q}\nA: ${String(turn.a || '').slice(0, 600)}`)
        .join('\n')}\n`
    : '';
  const reply = parseJSONLoose(
    await quick(
      model,
      `A ${level} learner is studying the repository ${atlas.name}${gistOf(atlas)} and asks: ${question}${overviewText}\n${earlier}\nFILES (path — role):\n${projectMap(atlas, paths)}\n\nMOST RELEVANT FILES:\n${excerpts.join('\n\n')}\n\nAnswer in at most ${overview ? 150 : 110} words, plainly, naming real files in backticks. Only say what the code supports.${overview ? ' This is a general question: start with one sentence on what the project is, then how its main parts fit together.' : ' Answer just this question; do not introduce the project again.'}\nReply JSON: {"answer":"...","files":["exact paths you referred to, max 4"]}`,
    ),
  );
  return { a: reply?.answer || noAnswer, files: reply?.files || paths };
}

// folders of tests under other names (test-d, test_utils), which a search for where something lives should pass over
const TEST_FOLDER = /(^|\/)(test|tests|spec|e2e)[-_][\w-]+\//i;
// words that ask, and name nothing in the code (nor do start, read and first: those questions are answered from
// the project's structure, never by searching for the word)
const ASKING = new Set(
  'where what which who when why how does did are was were the this that these those and for with from into about file files code function defined used use find show can you tell there here has have its it is start starts started starting read reading first begin begins'.split(
    ' ',
  ),
);
// a line that says what something is (a function, a class, a route), which is the line worth showing first
const DEFINES =
  /^\s*(export\s+)?(default\s+)?(async\s+)?(function|class|def|func|fn|const|let|var|type|interface|struct|enum|impl|module|public|private|protected|static)\b|^\s*@?(app|router|server)\.\w+\(/;

/**
 * The line of a file to show for these words: one that defines something named after a word if there is one,
 * otherwise the first line that mentions a word.
 * @param {string} text @param {string[]} words @returns {{ line: number, text: string } | null}
 */
export function lineFor(text, words) {
  const lines = String(text).split('\n');
  // best: a line that names its thing after a word (function retry, const retryOptions =); then any line that
  // defines something and mentions a word; then the first mention
  const naming = new RegExp(
    `\\b(function|class|def|func|fn|type|interface|struct|enum|const|let|var)\\s+\\w*(${words
      .map((w) => w.replace(/[^a-z0-9_]/gi, ''))
      .filter(Boolean)
      .join('|')})`,
    'i',
  );
  let best = -1;
  let rank = -1;
  for (let i = 0; i < lines.length && i < 20000 && rank < 2; i++) {
    const low = lines[i].toLowerCase();
    if (!words.some((w) => low.includes(w))) continue;
    const r = naming.test(lines[i]) ? 2 : DEFINES.test(lines[i]) ? 1 : 0;
    if (r > rank) [best, rank] = [i, r];
  }
  if (best < 0) return null;
  const shown = lines[best].trim();
  return { line: best + 1, text: shown.length > 140 ? `${shown.slice(0, 139)}…` : shown };
}

// the project's own description of where it starts, for facts read before Bento ranked entries (a featured
// project's ready-made facts): the files it marked as entry points, never said for sure
/** @param {any} facts */
export const withEntries = (facts) =>
  facts.entries
    ? facts
    : {
        ...facts,
        entries: facts.files
          .filter((f) => f.entry && f.lang && f.sub !== 'tests' && f.sub !== 'docs')
          .sort((a, b) => (b.used || 0) - (a.used || 0))
          .slice(0, 3)
          .map((f) => ({ p: f.p, score: 10, tier: 'D', why: 'named like a start' })),
        entryConf: 'unsure',
      };

/**
 * A question about the project answered with no AI. Where it starts, what to read first, who calls on whom and what
 * it is are answered from its structure (structure.js); any other question gets the files that mention its words,
 * each with the line.
 * @param {{ atlas: Atlas, question: string, intent?: import('./structure.js').Intent,
 *   readFile: (root: string, path: string) => Promise<string>,
 *   search?: (root: string, words: string[], files: string[]) => Promise<SearchHit[]>, tools?: string[] }} args
 * @returns {Promise<{ a: string, files: string[], plain: true, intent: string, conf?: string, chain?: string[],
 *   found: { p: string, line?: number, text?: string, note?: string, why?: string, then?: string, step?: number }[] }>}
 */
export async function answerFromCode({ atlas, question, intent, readFile, search, tools = [] }) {
  const usedBy = new Map(atlas.facts.files.map((f) => [f.p, /** @type {any} */ (f).used || 0]));
  const uses = (p) => {
    const n = usedBy.get(p) || 0;
    return n > 1 ? `${n} files use it` : '';
  };
  const asking = intentOf(question, intent);
  if (asking !== 'search') {
    const facts = withEntries(/** @type {any} */ (atlas.facts));
    const reply =
      asking === 'start'
        ? startAnswer(facts)
        : asking === 'first'
          ? firstAnswer(facts)
          : asking === 'flow'
            ? flowAnswer(facts)
            : overviewAnswer(facts, /** @type {any} */ (atlas).meta, tools);
    // each file's line, as the code says it
    const found = await Promise.all(
      reply.found.map(async (f) => {
        if (!f.line) return f;
        try {
          const lines = String(await readFile(atlas.src.root, f.p)).split('\n');
          const text = lines[f.line - 1]?.trim();
          return text ? { ...f, text: text.length > 140 ? `${text.slice(0, 139)}…` : text } : f;
        } catch {
          return f;
        }
      }),
    );
    return {
      plain: true,
      intent: asking,
      conf: reply.conf,
      a: reply.a,
      files: [],
      found,
      ...('chain' in reply ? { chain: reply.chain } : {}),
    };
  }
  // (a tutor's search skips everyday words like "add" and "list"; here they may be the very name being asked about)
  const named = searchWords(question);
  const words = named.length
    ? named
    : (
        String(question)
          .toLowerCase()
          .match(/[a-z_][a-z0-9_]{2,}/g) || []
      )
        .filter((w) => !ASKING.has(w))
        .slice(0, 4);
  const code = atlas.facts.files
    .filter((f) => f.lang && f.sub !== 'tests' && f.sub !== 'docs')
    .map((f) => f.p);
  const hits =
    words.length && search ? await search(atlas.src.root, words, code).catch(() => []) : [];
  const found = [];
  for (const hit of pickFiles(hits.filter((h) => !TEST_FOLDER.test(h.p)))) {
    try {
      const at = lineFor(
        await readFile(atlas.src.root, hit.p),
        hit.words?.length ? hit.words : words,
      );
      found.push({ p: hit.p, ...(at || {}), note: uses(hit.p) });
    } catch {}
  }
  // name the words that were found, not every word that was asked
  const matched = [...new Set(hits.flatMap((hit) => hit.words || []))].filter((w) =>
    found.some((f) => (f.text || f.p).toLowerCase().includes(w)),
  );
  const said = (matched.length ? matched : words).slice(0, 2).map((w) => `**${w}**`);
  const list = said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : said[0];
  return {
    plain: true,
    intent: 'search',
    a: found.length
      ? `The code mentions ${list} here.`
      : words.length
        ? `Nothing in the code mentions ${list}. Try the word the code itself would use.`
        : 'Ask about something in the code: a feature, a file, a word you saw.',
    files: [],
    found,
  };
}

/**
 * A first open-source contribution: what an open issue asks for, the files likely to change, and the steps.
 * @param {{ quick: Quick, model: string, level: string, atlas: Atlas,
 *   issue: { n: number, title: string, body: string } }} args
 */
export async function planIssue({ quick, model, level, atlas, issue }) {
  const files = (atlas.facts?.files || [])
    .filter((f) => f.lang)
    .slice(0, 160)
    .map((f) => fileLine(atlas, f))
    .join('\n');
  const reply = parseJSONLoose(
    await quick(
      model,
      `A ${level} learner wants to make their first open-source contribution by fixing this open issue in ${atlas.name}${gistOf(atlas)}.\nISSUE #${issue.n}: ${issue.title}\n${issue.body}\n\nFILES (path — role):\n${files}\n\nBe encouraging and concrete. Only name files that appear in the list.\nReply JSON: {"plain":"what the issue asks for, in plain words, at most 60 words","files":["2-4 exact paths from the list most likely to change"],"steps":["4-6 short, concrete steps to fix it"],"skills":["2-3 skills they will practise"]}`,
    ),
  );
  return reply?.plain
    ? reply
    : { err: 'No plan this time. Read the issue on GitHub, then ask about it in the box below.' };
}

// the most telling names a file defines (functions and classes), leaving out ones every project has
export function definedNames(filePath, text) {
  const py = /\.py$/.test(filePath);
  return [
    ...text.matchAll(
      py
        ? /^(?:async\s+)?def\s+([A-Za-z_]\w{3,})|^class\s+([A-Z]\w{2,})/gm
        : /export\s+(?:default\s+)?(?:async\s+)?(?:function|class|const)\s+([A-Za-z_$][\w$]{3,})/g,
    ),
  ]
    .map((m) => m[1] || m[2])
    .filter((name) => !/^(main|App|Page|Home|Layout|default|handler|GET|POST)$/.test(name));
}

/**
 * How another public project writes the same thing: search GitHub for the file's most telling name, read the
 * first match, and return a Compare lesson's question and context for the two real files.
 * @param {{ atlas: Atlas, filePath: string, text: string,
 *   searchCode: (query: string, language: string) => Promise<Array<{ repo: string, path: string }>>,
 *   readGitHubFile: (repo: string, path: string) => Promise<string> }} args
 */
export async function compareWithOthers({ atlas, filePath, text, searchCode, readGitHubFile }) {
  const py = /\.py$/.test(filePath);
  const names = definedNames(filePath, text);
  const base = filePath
    .split('/')
    .pop()
    .replace(/\.[^.]+$/, '');
  const query = names[0] ? `${py ? 'def' : 'function'} ${names[0]}` : base;
  const rows = (
    await searchCode(query, py ? 'python' : /\.tsx?$/.test(filePath) ? 'typescript' : 'javascript')
  ).filter((row) => row.repo.toLowerCase() !== (atlas.src.full || '').toLowerCase());
  if (!rows.length) throw new Error(`No other public project found using “${names[0] || base}”.`);
  const other = rows[0];
  const otherText = await readGitHubFile(other.repo, other.path);
  return {
    question: `How do ${atlas.name.split('/').pop()} and ${other.repo.split('/').pop()} each write ${names[0] ? `\`${names[0]}\`` : `their ${base}`}?`,
    options: {
      mode: 'compare',
      lang: py ? 'python' : 'javascript',
      context: {
        a: {
          repo: atlas.name,
          repoKey: atlas.key,
          gist: atlas.narr?.gist?.one,
          key: [{ path: filePath, text: text.slice(0, 8000) }],
          files: [],
        },
        b: {
          repo: other.repo,
          key: [{ path: other.path, text: String(otherText).slice(0, 8000) }],
          files: [],
        },
      },
    },
  };
}

// the language a lesson about this project is written in: Python for a Python-only project, else JavaScript
/** @param {Facts} facts */
export const lessonLanguage = (facts) =>
  Object.keys(facts.langs).includes('Python') &&
  !Object.keys(facts.langs).some((lang) => /Script/.test(lang))
    ? 'python'
    : 'javascript';

// the language for building a mini version of it: its main language, or a web page for a mostly-UI web project
/** @param {Facts} facts */
export function buildLanguage(facts) {
  const top = Object.entries(facts.langs).sort((a, b) => b[1] - a[1])[0]?.[0];
  const ui = facts.files.filter((f) => f.layer === 'ui' && f.lang).length;
  const code = facts.files.filter((f) => f.lang && f.layer !== 'support').length || 1;
  if (top === 'Python') return 'python';
  if (/Script|HTML|CSS|Vue|Svelte|Astro/.test(top || '') && ui / code > 0.3) return 'html';
  return top === 'TypeScript' ? 'typescript' : 'javascript';
}
