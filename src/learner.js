// What Bento learns about how you learn, so it can meet you where you are. It lives with your progress
// (progress.learner) on this device, and only ever travels inside a prompt you trigger, to the AI you already use.
// Settings can switch it off or forget it.
//
// Signals come from what you do: needing a nudge, letting Bento write a piece, failing a check a few times or picking
// a wrong answer marks a skill (src/skills.js) as shaky; getting one quickly and on your own marks it solid. Rounds use
// it to give more help where you struggled before, and to suggest Watch or Solo; lessons use learnerText() to pitch
// themselves (what you're comfortable with, what's shaky, what you asked lately).
import { SKILLS, masteryOf } from './skills.js';

const NAME = Object.fromEntries(SKILLS.map((s) => [s[0], s[2]]));
const DAY = 864e5;

/**
 * @param {Record<string, any>} progress
 * @param {string} skill an id from src/skills.js
 * @param {'shaky' | 'solid'} kind
 * @param {string} [what] in a few words, what it was ("writing _expire() in Work Queue")
 * @param {{ round: string, k: number }} [at] where to go back to it
 */
export function noteLearning(progress, skill, kind, what, at) {
  if (!skill || !NAME[skill]) return progress;
  const all = progress.learner?.skills || {};
  const old = all[skill] || { shaky: 0, solid: 0 };
  const next = {
    ...old,
    [kind]: (old[kind] || 0) + 1,
    // (when it was last hard: getting it right must not make old struggles count as new ones)
    ...(kind === 'shaky' ? { last: Date.now() } : {}),
    ...(kind === 'shaky' && what ? { what, at: at || old.at } : {}),
  };
  return {
    ...progress,
    learner: { ...(progress.learner || {}), skills: { ...all, [skill]: next } },
  };
}

// how shaky a skill is now: struggles count more than successes, and both fade over a few weeks
// from the last struggle. One bad moment isn't a pattern: it takes two struggles (with nothing since) to call a skill
// shaky
const score = (x) => {
  if (!x) return 0;
  const fade = Math.max(0.3, 1 - (Date.now() - (x.last || 0)) / (40 * DAY));
  return ((x.shaky || 0) - 0.7 * (x.solid || 0)) * fade;
};
export const isShaky = (progress, skill) => score(progress.learner?.skills?.[skill]) >= 1.5;

/** the shakiest skills first: [{ skill, name, what, at }] */
export const shakyOf = (progress, n = 3) =>
  Object.entries(progress.learner?.skills || {})
    .map(([skill, x]) => ({ skill, name: NAME[skill], what: x.what, at: x.at, s: score(x) }))
    .filter((x) => x.name && x.s >= 1.5)
    .sort((a, b) => b.s - a.s)
    .slice(0, n);

/**
 * A few lines for a lesson prompt, or '' when there's nothing to say yet (or you switched it off).
 * @param {{ progress: Record<string, any>, lessons?: any[], question?: string, on?: boolean }} o
 */
export function learnerText({ progress = {}, lessons = [], question = '', on = true }) {
  if (!on) return '';
  const shaky = shakyOf(progress, 3);
  const weak = new Set(shaky.map((x) => x.skill));
  let comfy = [];
  try {
    comfy = Object.entries(masteryOf({ progress, lessons }))
      .filter(([id, x]) => x.level >= 2 && !weak.has(id) && NAME[id])
      .sort((a, b) => b[1].level - a[1].level || b[1].last - a[1].last)
      .slice(0, 6)
      .map(([id]) => NAME[id].toLowerCase());
  } catch {}
  const asked = [...lessons]
    .filter(
      (l) =>
        !l.builtin &&
        !l.context?.pull &&
        l.q &&
        l.q !== question &&
        ['explain', 'code', 'build'].includes(l.mode),
    )
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 4)
    .map((l) => `"${String(l.q).replace(/\s+/g, ' ').slice(0, 70)}"`);
  if (!comfy.length && !shaky.length && !asked.length) return '';
  const lines = [];
  if (comfy.length) lines.push(`- Comfortable with: ${comfy.join(', ')}.`);
  if (shaky.length)
    lines.push(
      `- Still shaky on: ${shaky.map((x) => `${x.name.toLowerCase()}${x.what ? ` (needed help ${x.what})` : ''}`).join('; ')}.`,
    );
  if (asked.length) lines.push(`- Recently asked: ${asked.join(', ')}.`);
  return (
    `\nTHE LEARNER (use this to pitch the lesson; never mention or quote it):\n${lines.join('\n')}\n` +
    `Build on what they're comfortable with instead of re-explaining it. When the lesson touches something shaky, ` +
    `slow down there: start from its basics, give it an everyday analogy, and make one quiz question about it.\n`
  );
}
