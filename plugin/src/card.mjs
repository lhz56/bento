// The few lines that show in your session when your agent finishes, or opens a pull request. One place decides what
// they say; your terminal, Claude's desktop app and plain text each draw the same thing.
import { reading } from './store.mjs';
import { TOLD } from './story.mjs';

const plain = (s) => String(s || '').replace(/`/g, '');
const things = (n) => `${n} ${n === 1 ? 'thing' : 'things'} changed`;
const CUT = 96;
const cut = (s) => (s.length > CUT ? `${s.slice(0, CUT - 1).trimEnd()}…` : s);

/** @returns {null | { project: string, id: string, n: number, name: string, title: string, miss: string, rows: { text: string, at: string, unsaid: boolean, look: boolean }[], rest: number, files: number, plus: number, minus: number, pr: any, ask: string }} */
export function card(r) {
  if (!r?.turn) return null;
  const { turn: t, project } = r;
  const isPr = t.kind === 'branch';
  const real = t.cards.filter((c) => c.level !== 'small');
  if (!real.length && !isPr) return null;
  const miss = real.filter((c) => t.unsaid.includes(c.id));
  // what breaks a rule of yours comes first, then what nobody told you, then what's worth a look, then the rest
  const broke = real.filter((c) => c.rule);
  const order = [...new Set([...broke, ...miss, ...real])];
  const rows = order.slice(0, isPr ? 5 : 3).map((c) => ({
    text: cut(plain(c.title)),
    at: `${c.p}:${c.line}`,
    unsaid: miss.includes(c),
    look: c.level === 'look',
    rule: c.rule ? plain(c.rule.say) : '',
  }));
  // the first one says a little more, the way you like to read: what it means, or the line itself
  const how = reading();
  const top = order[0];
  if (top && how === 'plain') rows[0].means = cut(plain(top.plain || top.means || top.more));
  if (top && how === 'code') {
    const f = top.facts?.[0];
    const line = (x) => (x && !/\n/.test(x.trim()) ? cut(x.trim()) : '');
    Object.assign(rows[0], { was: line(f?.was), now: line(f?.now) });
  }
  return {
    project: project.name,
    id: project.id,
    n: t.n,
    name: isPr ? (t.pr?.number ? `Pull request #${t.pr.number}` : `Branch ${t.branch}`) : 'Bento',
    title: real.length ? things(real.length) : 'Nothing that changes how it works',
    miss: broke.length
      ? broke.length === 1
        ? 'breaks your rule'
        : `${broke.length} break your rules`
      : !miss.length
        ? ''
        : isPr
          ? `${miss.length} not in ${t.told === 'commits' ? 'its commit messages' : 'its description'}`
          : `${miss.length} your agent didn’t mention`,
    // (worth saying too: somebody who reads only the description has the whole story)
    all:
      isPr && t.told === 'branch' && t.heard && real.length && !miss.length && !broke.length
        ? 'all in its description'
        : '',
    rows,
    rest: real.length - rows.length,
    files: t.totals.files,
    plus: t.totals.plus,
    minus: t.totals.minus,
    pr: t.pr || null,
    // (offered only for what nobody mentioned: a question about everything would be noise)
    ask: broke[0]
      ? `That breaks a rule of mine. ${plain(broke[0].rule.say)} (${broke[0].p}:${broke[0].line}). Put it back, unless I asked for this.`
      : miss[0]
        ? `${isPr ? 'The pull request' : 'You'} didn’t mention this: ${cut(plain(miss[0].title))} (${miss[0].p}:${miss[0].line}). Why, and did you mean to?`
        : '',
    act: broke[0] ? 'Put it back' : 'Ask why',
  };
}

/** in plain text, where nothing can be drawn */
export function asText(c, url) {
  const head = [
    c.name === 'Bento' ? c.title : `${c.name}: ${c.title[0].toLowerCase()}${c.title.slice(1)}`,
    c.miss || c.all,
  ]
    .filter(Boolean)
    .join(' · ');
  return [
    `◧ ${c.name === 'Bento' ? 'Bento · ' : ''}${head}`,
    ...c.rows.flatMap((r) => [
      `  ${r.unsaid || r.look ? '●' : '·'} ${r.text}  ${r.at}${r.rule ? '  ← breaks your rule' : r.unsaid && c.rows.some((x) => !x.unsaid) ? '  ← not mentioned' : ''}`,
      ...(r.means ? [`    ${r.means}`] : []),
      ...(r.was ? [`    - ${r.was}`] : []),
      ...(r.now ? [`    + ${r.now}`] : []),
    ]),
    ...(c.rest > 0 ? [`    and ${c.rest} more`] : []),
    `  See it: ${url}`,
  ].join('\n');
}

/** for the agent, just after it opened a pull request: so it can tell you, and put its description right */
export function asNote(c, t, url, drawn) {
  const missing = c.rows.filter((r) => r.unsaid);
  const list = (rows) => rows.map((r) => `- ${r.text} (${r.at})`).join('\n');
  const told = TOLD[t.told] || TOLD.branch;
  const out = [
    `Bento compared this branch with ${t.base || 'its base'} by reading the code: ${c.files} files, +${c.plus} −${c.minus}.`,
  ];
  const broke = c.rows.filter((r) => r.rule);
  if (broke.length)
    out.push(
      `Against the user’s own rules:\n${broke.map((r) => `- ${r.text} (${r.at}). Their rule: ${r.rule}.`).join('\n')}\nSay so first, and offer to put it back.`,
    );
  if (missing.length) out.push(`Not in ${told}:\n${list(missing)}`);
  if (drawn) {
    if (!missing.length && !broke.length) return '';
    if (missing.length)
      out.push(
        'The user can see this list. In your reply, say in one plain sentence why each of these is there and whether you meant it, and offer to add it to the description. Don’t change the description unless they say so.',
      );
  } else {
    const others = c.rows.filter((r) => !r.unsaid);
    if (others.length)
      out.push(
        `${missing.length ? 'Also changed' : 'What changed'}:\n${list(others)}${c.rest > 0 ? `\n- and ${c.rest} more` : ''}`,
      );
    out.push(
      `End your reply with a short “What changed” list for the user, in plain words, at most five lines, with the file for each.${missing.length ? ' Start with what isn’t in the description, say why it’s there, and offer to add it. Don’t change the description unless they say so.' : ''} Finish with this link: ${url}`,
    );
  }
  return out.join('\n\n');
}
