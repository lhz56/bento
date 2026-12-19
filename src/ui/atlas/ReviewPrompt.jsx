// A pasted request belongs to this open review only. No clipboard reads,
// bridge calls, analytics, model requests, HTML or persistence.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { resultLabel, PROMPT_LIMIT, MAX_REQUESTS } from '../../atlas/reviewPrompt.js';
import { reviewAgain, snapshotOf } from '../../atlas/reviewFix.js';
import { reviewIndex, isTest } from '../../atlas/reviewEvidence.js';
import { I } from './phone/kit.jsx';
import Icon from '../Icons.jsx';
import { Citation } from './ReviewCitation.jsx';
import FixPrompt from './FixPrompt.jsx';
import { calm, enter } from '../motion.js';

// A recheck shows what moved once, then stays still on later visits.
const shown = new WeakSet();

// Only the built-in shop establishes dollar amounts. A real project shows
// the exact call and values without guessing at its units.
function TestCase({ item, sample, open }) {
  const { input, call, expected, predicted, source } = item.comparison;
  const unit = sample ? '$' : '';
  return (
    <div className="request-case">
      <span className="case-input">{sample ? '$' + input + ' order' : call}</span>
      <span>
        Test expects <b className="case-expected">{unit + expected}</b>
      </span>
      <strong className="case-relation" aria-hidden="true">
        {item.agreed ? '=' : '≠'}
      </strong>
      <button
        type="button"
        data-point={source.at + ':' + source.line + ':' + source.old}
        title={'Open ' + source.p + ' · After line ' + source.line}
        onClick={(e) => open(source, e.currentTarget)}
      >
        Code suggests <b>{unit + predicted}</b>
        <Icon name="chevron" size={13} />
      </button>
      {!sample && (
        <small>
          {item.agreed
            ? item.fact === 'condition'
              ? 'Run the test and check what happens when the condition is true.'
              : 'Run the test to confirm.'
            : 'Run the test and check which result you intended.'}
        </small>
      )}
    </div>
  );
}

function Request({ item, index, steps, open, simulate, before, sample }) {
  const icon = {
    conflict: 'warn',
    disagree: 'warn',
    match: item.fact === 'condition' ? 'code' : 'check',
    missing: 'search',
    related: 'code',
    tests: 'doc',
    check: 'search',
  };
  return (
    <li className={'review-need is-' + item.state + (before ? ' is-changed' : '')}>
      <div>
        <span className="need-number">{String(index + 1).padStart(2, '0')}</span>
        <h3 dir="auto">{item.request}</h3>
        <span className="need-change">
          {before && (
            <span className="need-before">
              <span className="sr-only">Previously </span>
              {before}
              <I n="to" s={15} />
              <span className="sr-only">Now </span>
            </span>
          )}
          <span className={'need-state' + (item.fact === 'condition' ? ' limited-fact' : '')}>
            <I n={icon[item.state]} s={15} />
            {resultLabel(item)}
          </span>
        </span>
      </div>
      {item.comparison && item.state !== 'conflict' ? (
        <TestCase item={item} sample={sample} open={open} />
      ) : (
        <p>{item.detail}</p>
      )}
      {item.refs.length > 0 && (
        <div className="review-sources">
          {item.refs.map((r) => (
            <Citation
              key={r.at + ':' + r.line + ':' + r.old}
              open={open}
              item={r}
              label={item.importRef === r ? 'Import' : isTest(steps[r.at].file) ? 'Test' : 'Edit'}
            />
          ))}
        </div>
      )}
      {item.tryFile && (
        <button className="link review-simulate" onClick={() => simulate(item.tryFile)}>
          Try the boundary <Icon name="chevron" size={14} />
        </button>
      )}
    </li>
  );
}

export default function ReviewPrompt({
  steps,
  limited,
  subject,
  form,
  update,
  detail,
  open,
  simulate,
  revision,
  currentCheck,
  previous,
  recheck,
  sample,
  corrected,
  reading = false,
}) {
  const { text, submitted } = form;
  const field = useRef(null);
  const list = useRef(null);
  const moveFocus = useRef(false);
  // Reopening reverses the sheet's fade, with a fresh draft each time.
  const [drafting, setDrafting] = useState(null);
  const openDraft = () => setDrafting((d) => ({ n: (d?.n || 0) + 1, open: true }));
  const closeDraft = () => setDrafting((d) => (d && !calm() ? { ...d, open: false } : null));
  const index = useMemo(
    () => (submitted ? reviewIndex(steps, limited) : null),
    [steps, limited, submitted],
  );
  const result = useMemo(
    () => index && reviewAgain(index, text, revision, previous),
    [index, text, revision, previous],
  );
  const items = result?.items || [];
  const show = items.length > 0;
  // Both Refresh and Recheck take the same route through the Git reader.
  // Keep status labels and the identity of disputed cases, never old lines.
  useEffect(() => {
    currentCheck.current = show ? snapshotOf(result, revision) : null;
  }, [currentCheck, result, revision, show]);
  // Keep the comparison readable from the first frame. Only the sample
  // establishes which amount changed. Real edits can change either side.
  useLayoutEffect(() => {
    if (!previous || shown.has(previous) || !list.current) return;
    shown.add(previous);
    list.current.querySelectorAll('.review-need.is-changed').forEach((need, i) => {
      const delay = Math.min(i, 4) * 25;
      enter(need.querySelector('.need-before'), { x: 8, y: 0, fromOpacity: 0.85, delay });
      enter(need.querySelector('.need-state'), { x: -6, y: 0, duration: 200, delay: delay + 35 });
      enter(need.querySelector('.case-relation'), { y: 0, scale: 0.78, fromOpacity: 0.85, delay });
      if (sample && corrected)
        enter(need.querySelector('.case-expected'), { y: 3, fromOpacity: 0.9, delay });
    });
  }, [previous, show, sample, corrected]);
  // Focus at the form transition. A later animation frame can steal focus
  // from a fix dialog opened immediately after Compare.
  useLayoutEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    if (!submitted) {
      field.current?.focus();
      return;
    }
    const target = field.current || detail.current;
    target?.focus({ preventScroll: true });
    const top = target?.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight * 0.6) target.scrollIntoView({ block: 'start' });
  }, [form, detail, submitted]);
  const edit = (next = text) => {
    moveFocus.current = true;
    update({ text: next, submitted: false });
  };
  const submit = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    moveFocus.current = true;
    update({ text, submitted: true });
  };
  return (
    <section
      ref={detail}
      className="review-sheet prompt-sheet"
      aria-label="Check my prompt"
      tabIndex={-1}
      translate="no"
    >
      {show ? (
        <>
          <header className="review-heading">
            <div>
              <h2>{items.length === 1 ? 'One request' : items.length + ' requests'}</h2>
              <p role="status" tabIndex={-1} className="check-summary">
                {result.summary && <b>{result.summary} </b>}
                {result.remaining
                  ? result.remaining + ' to check. '
                  : 'Check the behavior in your app. '}
                Bento didn’t run tests.
              </p>
            </div>
            <div className="request-actions">
              <button type="button" className="minor" onClick={() => edit('')}>
                Clear
              </button>
              <button type="button" className="minor primary" onClick={() => edit()}>
                Edit prompt
              </button>
            </div>
          </header>
          <div className="check-next">
            {result.remaining > 0 && (
              <button
                type="button"
                className="minor primary"
                aria-haspopup="dialog"
                onClick={openDraft}
              >
                <I n="chat" s={16} /> Draft fix prompt
              </button>
            )}
            <button
              className="minor check-again"
              type="button"
              onClick={recheck}
              aria-busy={reading || undefined}
            >
              <Icon name="refresh" size={15} />
              {sample
                ? corrected
                  ? 'Reset sample'
                  : 'Try sample fix'
                : revision.scope === 'last'
                  ? 'Recheck commit'
                  : 'Recheck edits'}
            </button>
            <p>
              {sample
                ? corrected
                  ? 'The sample test now expects $5 on a $75 order.'
                  : 'Try changing the $75 test to expect $5.'
                : revision.scope === 'last'
                  ? 'Checks the latest commit only.'
                  : 'Recheck after saving changes in your editor.'}
            </p>
          </div>
          {drafting && (
            <FixPrompt
              session={drafting.n}
              open={drafting.open}
              result={result}
              steps={steps}
              text={text}
              sample={sample}
              close={closeDraft}
              gone={() => setDrafting((d) => (d?.n === drafting.n && !d.open ? null : d))}
            />
          )}
          {result.overflow && (
            <p className="review-notice" role="status">
              Showing the first {MAX_REQUESTS} requests. Split the prompt to check the rest.
            </p>
          )}
          {result.partial && (
            <p className="review-notice">Some changes were skipped or too large to compare.</p>
          )}
          <ol className="review-results" ref={list}>
            {items.map((item, i) => (
              <Request
                key={i}
                item={item}
                sample={sample}
                before={result.changes[i]}
                index={i}
                steps={steps}
                open={open}
                simulate={simulate}
              />
            ))}
          </ol>
          {result.unasked?.edits.length > 0 && (
            <section className="review-unasked" aria-labelledby="unasked-title">
              <h3 id="unasked-title">
                <I n="warn" s={16} /> Not in your prompt
              </h3>
              <p>
                {result.unasked.edits.length + result.unasked.more === 1
                  ? 'This edit doesn’t match anything you asked for. It may be needed. Read it before you keep it.'
                  : 'These edits don’t match anything you asked for. They may be needed. Read them before you keep them.'}
              </p>
              <div className="review-sources">
                {result.unasked.edits.map(({ ref, test }) => (
                  <Citation
                    key={ref.at + ':' + ref.line + ':' + ref.old}
                    open={open}
                    item={ref}
                    label={test ? 'Test' : 'Edit'}
                  />
                ))}
              </div>
              {result.unasked.more > 0 && (
                <p className="unasked-more">
                  And {result.unasked.more} more in the full walkthrough.
                </p>
              )}
            </section>
          )}
        </>
      ) : (
        <form className="request-form" onSubmit={submit}>
          <div className="request-intro">
            <div className="review-stamp">
              <I n="chat" s={22} />
            </div>
            <h2>
              <label htmlFor="review-request">Did my AI do what I asked?</label>
            </h2>
            <p>Paste your original prompt. Bento looks for each request in the selected changes.</p>
            <span className="request-private">
              <I n="lock" s={15} /> On this device · Cleared when you leave
            </span>
          </div>
          <div className="request-entry">
            <textarea
              ref={field}
              id="review-request"
              value={text}
              maxLength={PROMPT_LIMIT}
              spellCheck={false}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              dir="auto"
              placeholder={
                'For example…\nMake shipping free on orders of $80 or more.\nAdd a test for the boundary.'
              }
              onChange={(e) => update({ text: e.target.value, submitted: false })}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  e.stopPropagation();
                  e.currentTarget.form.requestSubmit();
                }
              }}
              aria-describedby="request-help"
            />
            <div className="request-footer">
              <span id="request-help">
                {submitted
                  ? 'Use a short request in words.'
                  : text.length >= PROMPT_LIMIT
                    ? `Limit reached · ${PROMPT_LIMIT} characters`
                    : 'One request per line works best.'}
              </span>
              <div className="request-actions">
                {text ? (
                  <button type="button" className="minor" onClick={() => edit('')}>
                    Clear
                  </button>
                ) : subject ? (
                  <button type="button" className="minor" onClick={() => edit(subject)}>
                    Use commit title
                  </button>
                ) : null}
                <button className="btn" type="submit" disabled={!text.trim()}>
                  Compare <Icon name="chevron" size={15} />
                </button>
              </div>
            </div>
          </div>
        </form>
      )}
    </section>
  );
}
