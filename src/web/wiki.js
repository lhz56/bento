// A question no lesson here is about, with no AI connected: the opening of Wikipedia's article on its topic, so
// asking never ends at a closed door. Only the topic goes ("hash map", not the whole question), straight from the
// visitor's browser to Wikipedia's free public API: no key, nothing through Bento, nothing that costs anything.
// Never for a question about your own code ("why is my app slow"): that needs an AI that can see it.

// "what is a hash map?" → "hash map"; "how does DNS work" → "DNS"; null when it isn't a "what is X" kind of question
export function topicOf(question) {
  let q = String(question || '')
    .trim()
    .replace(/[?!.\s]+$/, '');
  if (!q || q.length > 80) return null;
  if (/\b(my|mine|our|i|i'm|i've|me|we|us)\b/i.test(q)) return null;
  if (/[`{}();=<>]|:\/\/|@/.test(q)) return null; // code, a link or an address: not a topic
  q = q
    .replace(
      /^(please\s+)?(can you\s+)?(explain|describe|define|teach me|tell me about|show me|what(?:'s| is| are| was)|whats|how (?:does|do|did|is|are)|why (?:does|do|is|are)|eli5|intro to|introduction to)\s+/i,
      '',
    )
    .replace(/^(an?|the)\s+/i, '')
    .replace(
      /\s+(work|works|working|mean|means|do|does|actually work|work exactly|in simple terms|simply|for beginners)$/i,
      '',
    )
    .replace(/\s+(in|for|with)\s+(python|javascript|js|java|c\+\+|rust|go|typescript)$/i, '')
    .trim();
  const words = q.split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 5) return null;
  return q;
}

const stem = (w) =>
  w
    .toLowerCase()
    .replace(/ies$/, 'y')
    .replace(/(.{3,})(ing|es|s)$/, '$1');
// a summary only when it's about what was asked: one of the topic's words is in the article's name, and it isn't a
// list of meanings
const fits = (topic, page, named = false) => {
  if (!page?.extract || page.pageprops?.disambiguation !== undefined) return false;
  if (/may refer to|can refer to/i.test(page.extract)) return false;
  if (named) return true;
  if (/^(list|lists|comparison|outline|timeline|history|index|glossary) of /i.test(page.title))
    return false;
  // ("TCP" is the "Transmission Control Protocol (TCP)": named in its first lines)
  const start = page.extract.slice(0, 240).toLowerCase();
  if (
    new RegExp(
      `(^|[^\\p{L}\\p{N}])${topic.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`,
      'u',
    ).test(start)
  )
    return true;
  const name = new Set(
    page.title
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .map(stem),
  );
  return topic
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1)
    .some((w) => name.has(stem(w)));
};

const API = 'https://en.wikipedia.org/w/api.php';
const ask = async (get, extra, signal) => {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    origin: '*',
    redirects: '1',
    prop: 'extracts|pageprops|info',
    exintro: '1',
    explaintext: '1',
    exsentences: '2',
    inprop: 'url',
    ppprop: 'disambiguation',
    ...extra,
  });
  const res = await get(`${API}?${params}`, { signal });
  if (!res.ok) return Object.assign([], { of: () => undefined });
  const data = await res.json();
  /** @type {any[]} */
  const pages = [...(data?.query?.pages || [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  // the page a title asked for ended up at, through Wikipedia's spelling fixes and redirects
  const hop = (list, t) => list?.find((x) => x.from === t)?.to || t;
  const of = (t) => {
    const to = hop(data?.query?.redirects, hop(data?.query?.normalized, t));
    return pages.find((p) => p.title === to);
  };
  return Object.assign(pages, { of });
};
// the computing meanings of a name that means several things: "Queue" is a list of meanings, "Queue (abstract data
// type)" is the article
const SENSES = ['computing', 'computer science', 'abstract data type', 'programming', 'software'];
/** @returns {Promise<{ title: string, text: string, url: string } | null>} */
export async function wikiSummary(question, { fetch: get = globalThis.fetch, wait = 4000 } = {}) {
  const topic = topicOf(question);
  if (!topic || typeof get !== 'function') return null;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), wait);
  try {
    // the article named for it first ("hash map" is Wikipedia's "Hash table"), then a search, in computing, when
    // that name means several things ("cache") or none
    const title = topic.length <= 4 ? topic.toUpperCase() : topic[0].toUpperCase() + topic.slice(1);
    // (Wikipedia's own redirect is trusted: "DNS" is the "Domain Name System"). Asked in the same request: the
    // name in computing, for when the plain one is a list of meanings
    // (the computing one first even when the plain name is an article: "Recursion (computer science)" over
    // "Recursion", which is about the idea in maths and language)
    // ("wifi" in capitals is a list of meanings; as a word, it's Wi-Fi)
    const word = topic[0].toUpperCase() + topic.slice(1);
    const names = [...new Set([...SENSES.map((m) => `${title} (${m})`), title, word, topic])];
    const named = await ask(get, { titles: names.join('|') }, stop.signal);
    let page = names.map((n) => named.of?.(n)).find((p) => p && !p.missing && fits(topic, p, true));
    if (!page) {
      const found = await ask(
        get,
        { generator: 'search', gsrsearch: `${topic} computing`, gsrlimit: '5', gsrnamespace: '0' },
        stop.signal,
      );
      // (the computing meaning before others: "Queue (abstract data type)" before "Queueing theory")
      const computing = (p) =>
        /\((computing|computer science|programming|software|abstract data type)\)/i.test(p.title)
          ? 0
          : 1;
      // (one word asked about: never a longer name it happens to be in, like an app called “WiFi Master Key”)
      const longer = (p) =>
        !/\s/.test(topic) &&
        p.title.replace(/\s*\(.*\)$/, '').split(/\s+/).length > 2 &&
        !String(p.extract).slice(0, 240).toLowerCase().includes(`(${topic.toLowerCase()}`);
      page = found
        .sort((a, b) => computing(a) - computing(b))
        .find((p) => fits(topic, p) && !longer(p));
    }
    if (!page) return null;
    const text = String(page.extract).replace(/\s+/g, ' ').trim();
    const url = String(page.fullurl || '');
    if (!/^https:\/\/en\.wikipedia\.org\//.test(url)) return null;
    return {
      title: String(page.title),
      text: text.length > 360 ? `${text.slice(0, 357)}…` : text,
      url,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
