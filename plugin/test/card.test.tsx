// The card Bento draws inside Claude Code, on every surface that draws. claude plugin test plugin
import { expect, mock, test } from 'claude-code/testing';

const CARD = {
  project: 'shop',
  id: 'shop-1234abcd',
  n: 3,
  name: 'Bento',
  title: '2 things changed',
  miss: '1 your agent didn’t mention',
  rows: [
    { text: 'A check is gone from charge', at: 'src/lib/payments.js:13', unsaid: true, look: true },
    {
      text: 'MAX_RETRIES went from 3 to 10',
      at: 'src/lib/payments.js:2',
      unsaid: false,
      look: false,
    },
  ],
  rest: 0,
  files: 1,
  plus: 1,
  minus: 2,
  sky: [
    ['logic', 30, 1],
    ['ui', 13, 0],
    ['server', 9, 0],
  ],
  pr: null,
  ask: 'You didn’t mention this. Why?',
};
const DONE = { answer: 'I raised the limit to 10.', reason: 'answer', isAborted: false } as any;
const STOP = { stop_hook_active: false, last_assistant_message: 'I raised the limit to 10.' };

for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
  test(`the card shows what changed, and what wasn't mentioned: ${surface}`, async ($, on) => {
    mock.store(on);
    mock.env(on, {});
    const clock = mock.clock(on);
    const ran: string[][] = [];
    let hint = '';
    on('command.register', () => ({ value: { command: 'bento' } }));
    on('session.surfaces', () => ({ value: [surface] }));
    on('session.start', (_, e) => ({ cwd: e.cwd }));
    on('ui.toast', () => ({ value: undefined }));
    on('ui.place', () => ({ value: { isPlaced: false, reason: 'not here' } }));
    on('prompt.suggest', (_, e) => {
      hint = e.text;
      return { isShown: true };
    });
    on('process.run', (_, e) => {
      ran.push([...e.argv]);
      return {
        value: {
          exitCode: 0,
          stdout: e.argv.includes('card') ? JSON.stringify(CARD) : '',
          stderr: '',
        },
      };
    });
    on('classic.Stop', () => ({}));
    on('turn.complete', () => ({ text: '' }));
    await $.session.start({ cwd: '/shop', surface, isInteractive: true });
    await $.classic.Stop(STOP);
    const ui = await $.ui.mount({
      plugin: 'bento',
      surface,
      component: 'AbovePrompt',
      props: { hasSurvey: false },
    } as any);
    expect((await ui.find({ type: 'Text', text: /2 things changed/ }))?.text).toMatch(
      /1 your agent didn’t mention/,
    );
    expect((await ui.find({ type: 'Text', text: /A check is gone/ }))?.text).toMatch(
      /payments\.js:13/,
    );
    // (offered once the turn is over: any sooner, Claude Code drops it. And its own guess gives way to it)
    expect(hint).toBe('');
    await $.turn.complete(DONE);
    await clock.advance(1000);
    expect(hint).toBe(CARD.ask);
    hint = '';
    await $.prompt.suggest({ text: 'show me the diff', origin: { kind: 'suggestion' } } as any);
    expect(hint).toBe(CARD.ask);
    if (surface !== 'terminal') {
      await ui.press({ key: 'see' });
      expect(ran.at(-1)?.slice(-3)).toEqual(['see', CARD.id, '3']);
    }
    await ui.unmount();
  });
}
test('with nowhere to draw, it leaves the words to the Stop hook', async ($, on) => {
  let runs = 0;
  on('session.surfaces', () => ({ value: [] }));
  on('process.run', () => {
    runs++;
    return { value: { exitCode: 0, stdout: '', stderr: '' } };
  });
  on('classic.Stop', () => ({}));
  await $.classic.Stop(STOP);
  expect(runs).toBe(0);
});
