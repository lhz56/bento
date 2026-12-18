// Which questions in the ask box mean “where would I change this?”. Only clear phrasings
// count, so every other question keeps going to Ask. Small on purpose: the ask box loads it.
const NOUN =
  /\b(buttons?|links?|forms?|fields?|inputs?|menus?|tabs?|icons?|toggles?|switch(?:es)?|checkbox(?:es)?|dropdowns?|labels?|titles?|headings?|messages?|pages?|screens?|text|wording|words|copy)\b/i;
const VERB =
  /\b(?:change|edit|modify|tweak|update|fix|rename|reword|customi[sz]e|adjust|alter)\b/gi;

/**
 * A where-to-change question and what it names, or null for any other question.
 * Only clear phrasings count, so ordinary questions keep going to Ask.
 * @param {string} question
 */
export function asksWhereToChange(question) {
  const q = String(question || '')
    .trim()
    .slice(0, 240);
  const where =
    /^(?:so\s+)?(?:where|which (?:file|function|part|line)s?|what (?:file|function|code|part))\b/i.test(
      q,
    );
  const how = /^(?:so\s+)?how (?:do|would|can|could|should) (?:i|we|you|someone)\b/i.test(q);
  if (!where && !how) return null;
  let last = null;
  for (const m of q.matchAll(VERB)) last = m;
  if (!last) return null;
  const quoted = /["“”‘’`]([^"“”‘’`]{2,80})["“”‘’`]/.exec(q)?.[1];
  const rest = q.slice(last.index + last[0].length);
  // How do I change X? only when X is a part of the screen or quoted words.
  if (how && !quoted && !NOUN.test(rest)) return null;
  return describe(rest, quoted);
}

// What the words after “change” name: the thing, and whether its words or its behavior.
function describe(rest, quoted) {
  const wording = /\b(?:text|wording|words|label|title|copy|say|says|caption|heading)\b/i.test(
    rest,
  );
  const behavior = /\b(?:does|do|behaviou?r|works?|happens|logic|action)\b/i.test(rest);
  const noun = NOUN.exec(rest)?.[1]?.toLowerCase().replace(/e?s$/, '') || '';
  const subject = (
    quoted ||
    rest
      .replace(/[?!.]+\s*$/, '')
      .replace(/^\s*(?:the|a|an|this|that|my|our|their|its)\s+/i, '')
      .replace(/^\s*(?:what|how|where|when)\s+(?:the\s+)?/i, '')
      .replace(
        /\b(?:text|wording|words|label|title|copy|caption)\s+(?:of|on|for|in)\s+(?:the\s+)?/i,
        '',
      )
      .replace(/\s+(?:does|do|works?|happens|says?)\b.*$/i, '')
      .replace(NOUN, ' ')
      .replace(/\b(?:the|a|an|of|on|for|in|to|when|clicked|pressed|tapped)\b/gi, ' ')
      .replace(/\s+/g, ' ')
  ).trim();
  if (!subject || subject.length < 2) return null;
  return { subject, quoted: !!quoted, wording, behavior, noun };
}

/** What a typed request names, whether or not it is phrased as a question. */
export function subjectOf(text) {
  const q = String(text || '')
    .trim()
    .slice(0, 240);
  const quoted = /["“”‘’`]([^"“”‘’`]{2,80})["“”‘’`]/.exec(q)?.[1];
  return (
    asksWhereToChange(q) ||
    describe(' ' + q, quoted) ||
    (q ? { subject: q, quoted: false, wording: false, behavior: false, noun: '' } : null)
  );
}
