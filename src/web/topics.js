// What a question in the web version is about, as one word from a fixed list, so the dashboard can show which
// ready-made lessons to write next. Only the word is counted (try:q-python), never the question: nothing a person
// typed ever leaves the browser. The first topic that matches wins, so the narrow ones come before the broad ones.
/** @type {[string, RegExp][]} */
export const TOPICS = [
  ['git', /\b(git|github|commit|branch(es)?|merge|rebase|pull request)\b/i],
  ['sql', /\b(sql|postgres(ql)?|mysql|sqlite|database|query|queries|index(es)?|join)\b/i],
  ['react', /\b(react|jsx|hooks?|use(state|effect)|next\.?js)\b/i],
  ['web-ui', /\b(html|css|dom|flexbox|grid|tailwind|vue|svelte|angular|frontend)\b/i],
  [
    'ai',
    /\b(ai|llm|gpt|chatgpt|neural|transformer|machine learning|ml|model|embedding|token(s|izer)?|attention)\b/i,
  ],
  [
    'data-structures',
    /\b(arrays?|linked list|stack|queue|heap|hash ?maps?|dictionar(y|ies)|trees?|graphs?)\b/i,
  ],
  [
    'security',
    /\b(passwords?|encrypt\w*|hash(ing)?|jwt|oauth|auth\w*|login|security|xss|csrf|https)\b/i,
  ],
  ['network', /\b(http|tcp|udp|dns|ip|api|rest|websocket|network\w*|request|server|client)\b/i],
  [
    'system-design',
    /\b(scal\w+|load balanc\w+|cache|caching|shard\w*|queue|microservices?|system design|distributed|replicat\w+)\b/i,
  ],
  ['devops', /\b(docker|kubernetes|k8s|deploy\w*|ci|cloud|aws|linux|terminal|shell|bash)\b/i],
  [
    'algorithms',
    /\b(sort\w*|search\w*|recursi\w+|dynamic programming|dp|big ?o|complexity|algorithm\w*|binary|bfs|dfs|dijkstra|greedy)\b/i,
  ],
  [
    'os',
    /\b(threads?|process(es)?|memory|cpu|operating system|os|kernel|concurren\w+|async|await|event loop)\b/i,
  ],
  ['python', /\b(python|pip|django|flask|pandas|numpy)\b/i],
  ['javascript', /\b(javascript|js|node(\.?js)?|npm|typescript|ts|promise)\b/i],
  ['other-languages', /\b(rust|golang|go|java|kotlin|swift|c\+\+|cpp|c#|ruby|php)\b/i],
  [
    'basics',
    /\b(variables?|loops?|functions?|class(es)?|objects?|strings?|lists?|what is (a )?program)\b/i,
  ],
  ['games', /\b(games?|snake|tetris|chess|physics)\b/i],
];
/** @param {string} question @returns {string} one word from TOPICS, or 'other' */
export function topicOf(question) {
  const q = String(question || '');
  for (const [id, rx] of TOPICS) if (rx.test(q)) return id;
  return 'other';
}
