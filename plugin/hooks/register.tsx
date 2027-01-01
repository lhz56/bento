// What Bento draws inside Claude Code: one small card when your agent finishes or opens a pull request, and /bento.
// It only draws. What the card says is worked out by dist/bento.mjs, the same as everywhere else; where nothing can be
// drawn (an older Claude Code, a script), this steps aside and the plugin's Stop hook says it in words.
import type { EngineInterface, Register } from 'claude-code';

type Row = {
  text: string;
  at: string;
  unsaid: boolean;
  look: boolean;
  means?: string;
  was?: string;
  now?: string;
};
type Card = {
  project: string;
  id: string;
  n: number;
  name: string;
  title: string;
  miss: string;
  all: string;
  rows: Row[];
  rest: number;
  files: number;
  plus: number;
  minus: number;
  pr: { url: string; number: number } | null;
  ask: string;
  act?: string;
};

const WARM = '#ff8a5b';
const GOOD = '#4cc9a0';
const GREY = '#8a8a8a';
const DIM = '#626262';
const cards = new Map<string, Card>();
let band: Card | null = null;
let isPlaced = false;
let cwd = '';

/** works out the card, and shows it. */
async function show($: EngineInterface, input: object) {
  const ran = await $.process.run(['node', `${$.plugin.root}/dist/bento.mjs`, 'hook', 'card'], {
    stdin: JSON.stringify(input),
    timeoutMs: 30_000,
  });
  if (ran.exitCode !== 0 || !ran.stdout.trim()) return;
  const card = JSON.parse(ran.stdout) as Card;
  // (a name of its own: a row keeps the one it was given, even after the plugin is reloaded)
  const id = `card-${Date.now().toString(36)}`;
  cards.set(id, card);
  band = card;
  const placed = await $.ui.place({ id }).catch(() => null);
  isPlaced = placed?.isPlaced === true;
  $.ui.invalidate('ui.render');
}
/** the question worth asking waits in your prompt: Tab takes it, typing anything else replaces it */
function offer($: EngineInterface) {
  if (band?.ask) void $.prompt.suggest({ text: band.ask });
}

function draw($: EngineInterface, e: any, card: Card, close?: () => void) {
  const { Box, Button, Text } = $.ui.resolve(e);
  const isTerminal = e.surface === 'terminal';
  // (a terminal gives presses to what's in the conversation only when it draws the whole screen itself)
  const isPressable = !isTerminal || e.viewport?.isFullscreen === true;
  const columns = e.viewport?.columns ?? 100;
  const more = card.rest > 0 ? `See all ${card.rows.length + card.rest}` : 'See it';
  const short = (at: string) => (columns < 110 ? at.split('/').pop() : at);
  return (
    <Box flexDirection="row" columnGap={3} paddingLeft={2} marginTop={isTerminal ? 1 : 0}>
      <Box flexDirection="column" flexGrow={1} flexShrink={1}>
        <Text wrap="truncate-end">
          <Text bold>
            {card.name === 'Bento'
              ? card.title
              : `${card.name}: ${card.title.charAt(0).toLowerCase()}${card.title.slice(1)}`}
          </Text>
          {card.miss ? (
            <Text color={WARM}>{`  ${card.miss}`}</Text>
          ) : card.all ? (
            <Text color={GOOD}>{`  ✓ ${card.all}`}</Text>
          ) : (
            <Text dimColor>{`  in ${card.files} ${card.files === 1 ? 'file' : 'files'}`}</Text>
          )}
        </Text>
        {card.rows.map((r) => (
          <Box flexDirection="column">
            <Text wrap="truncate-end">
              <Text color={r.unsaid || r.look ? WARM : GREY}>
                {r.unsaid ? '● ' : r.look ? '○ ' : '· '}
              </Text>
              <Text>{r.text}</Text>
              <Text dimColor>{`  ${short(r.at)}`}</Text>
            </Text>
            {r.means && <Text dimColor wrap="truncate-end">{`  ${r.means}`}</Text>}
            {r.was && <Text color={WARM} wrap="truncate-end">{`  - ${r.was}`}</Text>}
            {r.now && <Text color={GOOD} wrap="truncate-end">{`  + ${r.now}`}</Text>}
          </Box>
        ))}
        {isPressable ? (
          <Box flexDirection="row" columnGap={2}>
            <Button
              key="see"
              label={more}
              onPress={async () => {
                await $.process.run(
                  ['node', `${$.plugin.root}/dist/bento.mjs`, 'see', card.id, String(card.n)],
                  { timeoutMs: 60_000 },
                );
              }}
            />
            {card.ask && (
              <Button
                key="ask"
                label={card.act ?? 'Ask why'}
                onPress={() => $.prompt.fill({ text: card.ask })}
              />
            )}
            {close && <Button key="hide" label="Hide" onPress={close} />}
          </Box>
        ) : (
          <Text dimColor>{`/bento to ${more.charAt(0).toLowerCase()}${more.slice(1)}`}</Text>
        )}
      </Box>
    </Box>
  );
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    cwd = e.cwd;
    await $.command.register({
      name: 'bento',
      description: 'See this project, and what changed in it, in Bento',
      immediate: true,
    });
    if ((await $.session.surfaces()).length > 0) {
      // (tells the plugin's other hooks that people see its cards, so nothing is said twice)
      await $.env.set('BENTO_DRAWS', '1');
      if (!(await $.store.get('met'))) {
        await $.store.set('met', true);
        $.ui.toast('Bento is on. Type /bento to see this project.', { timeoutMs: 9000 });
      }
    }
    return next(e);
  });

  on('command.run', { command: 'bento' }, async ($) => {
    const ran = await $.process.run(
      ['node', `${$.plugin.root}/dist/bento.mjs`, 'open', ...(cwd ? [cwd] : [])],
      { timeoutMs: 60_000 },
    );
    return ran.exitCode === 0
      ? { text: 'Opened in Bento.' }
      : { text: (ran.stderr || 'Bento couldn’t open this folder.').trim().split('\n')[0] };
  });

  on('classic.Stop', async ($, e, next) => {
    // (with nowhere to draw, the plugin's own Stop hook, which runs beneath this, says it in words)
    if ((await $.session.surfaces()).length > 0) await show($, e);
    return next(e);
  });
  // stopped halfway: what it had already changed is worth knowing too
  on('turn.complete', async ($, e, next) => {
    const done = await next(e);
    if (e.isAborted && !e.agentId && (await $.session.surfaces()).length > 0) {
      await show($, { session_id: await $.session.id(), cwd, last_assistant_message: '' });
    }
    // (a moment later: nothing can be offered while the turn is still ending)
    if (!e.agentId && band?.ask) $.clock.after(600, () => offer($));
    return done;
  });
  // Claude Code has a guess of its own at what you'll ask next: this comes first
  on('prompt.suggest', ($, e, next) =>
    next(e.origin.kind === 'suggestion' && band?.ask ? { ...e, text: band.ask } : e),
  );
  on('prompt.submit', ($, e, next) => {
    if (band) {
      band = null;
      $.ui.invalidate('ui.render');
    }
    return next(e);
  });

  on('ui.render', { component: 'Placed' }, ($, e, next) => {
    const card = e.props.plugin === $.plugin.name ? cards.get(e.props.id) : undefined;
    return card ? draw($, e, card) : next(e);
  });
  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => {
    // (your terminal has it in the conversation already)
    if (!band || e.props.hasSurvey || (e.surface === 'terminal' && isPlaced)) return next(e);
    return draw($, e, band, () => {
      band = null;
      $.ui.invalidate('ui.render');
    });
  });
};
