// A scoped review of edge cases. The diagram shows observed import links;
// only changed lines have links into the local patch.
import { useMemo, useState } from 'react';
import { impactList, uncertainCase } from '../../atlas/reviewImpact.js';
import { isTest } from '../../atlas/reviewEvidence.js';
import { Citation } from './ReviewCitation.jsx';
import ChangePlay, { Trial } from './ChangePlay.jsx';
import { I } from './phone/kit.jsx';
import Icon from '../Icons.jsx';

const fileName = (p) => p.split('/').pop();

function Paths({ label, items, byPath, open, kind }) {
  const [long, setLong] = useState(false);
  if (!items.length) return null;
  return (
    <div className={'impact-group ' + kind}>
      <h4>
        <I n={kind === 'tests' ? 'check' : 'blocks'} s={15} />
        {label}
      </h4>
      {(long ? items : items.slice(0, 3)).map((item) => {
        const f = byPath.get(item.p);
        const text = (
          <>
            <bdi>{item.p}</bdi>
            {item.via && <small title={item.via}>via {fileName(item.via)}</small>}
          </>
        );
        return f ? (
          <button key={item.p} onClick={() => open({ at: f.start, p: f.p })}>
            {text}
            <Icon name="chevron" size={13} />
          </button>
        ) : (
          <span key={item.p}>{text}</span>
        );
      })}
      {items.length > 3 && (
        <button className="impact-more" aria-expanded={long} onClick={() => setLong(!long)}>
          {long ? 'Show fewer' : `Show ${items.length - 3} more`}
        </button>
      )}
    </div>
  );
}

function Links({ link, byPath, open }) {
  return (
    <div className="impact-flow">
      <div className="impact-link-origin">
        <I n={link.retired ? 'warn' : 'code'} s={17} />
        <span>{link.retired ? 'Check old path' : 'Changed file'}</span>
        <code dir="ltr">{link.target}</code>
      </div>
      <div className="impact-branches">
        <Paths
          label={link.retired ? 'May still use it' : 'Imports this file'}
          items={link.users.map((p) => ({ p }))}
          byPath={byPath}
          open={open}
          kind="users"
        />
        <Paths label="Related tests" items={link.tests} byPath={byPath} open={open} kind="tests" />
      </div>
    </div>
  );
}

function Risk({ item, open, scope, byPath, scan, retry }) {
  const { file, ref, links, label, title, check, play, trial, mismatch, related } = item;
  const uncertain = !mismatch && uncertainCase(item);
  const canTrace = !isTest(file) && !file.asset && !file.lock && file.area !== 'docs';
  const [all, setAll] = useState(false);
  const shown = mismatch || uncertain;
  const checks = related.filter((r) => r.p !== shown?.ref.p || r.line !== shown?.ref.line);
  return (
    <div className="risk-detail">
      <div className="risk-story">
        <div className="review-subject">
          <I n="search" s={16} />
          <bdi>{label}</bdi>
        </div>
        <h3>{title}</h3>
        <p>{check}</p>
        {ref ? (
          <Citation item={ref} open={open} />
        ) : (
          <button className="minor" onClick={() => open({ at: item.at, p: file.p })}>
            View file details →
          </button>
        )}
        {trial ? <Trial trial={trial} scope={scope} /> : <ChangePlay play={play} />}
      </div>
      <div className="risk-links">
        {mismatch && (
          <div className="risk-mismatch">
            <h4>
              <I n="warn" s={17} />
              Test and code may disagree
            </h4>
            <p>{mismatch.text}</p>
            <Citation item={mismatch.ref} open={open} label="Test" />
          </div>
        )}
        {uncertain && (
          <div className="risk-unverified">
            <h4>Check the test’s import</h4>
            <p>{uncertain.text}</p>
            {uncertain.importRef && (
              <Citation item={uncertain.importRef} open={open} label="Import" />
            )}
            <Citation item={uncertain.ref} open={open} label="Test" />
          </div>
        )}
        {canTrace && (
          <>
            {scan.error ? (
              <div className="review-notice" role="alert">
                {scan.error}{' '}
                <button className="link" onClick={retry}>
                  Try again
                </button>
              </div>
            ) : !scan.graph ? (
              <p className="risk-loading" role="status">
                <span className="lens-spin" />
                Looking for callers and tests…
              </p>
            ) : links.length ? (
              links.map((link) => (
                <Links key={link.target} link={link} byPath={byPath} open={open} />
              ))
            ) : (
              <div className="risk-empty">
                <I n="tangle" s={22} />
                <div>
                  <h4>No import links found</h4>
                  <p>
                    Dynamic calls and unsupported languages can hide uses. Check the entry point by
                    hand.
                  </p>
                </div>
              </div>
            )}
          </>
        )}
        {checks.length > 0 && (
          <div className="near-tests">
            <h4>Tests with matching names</h4>
            {(all ? checks : checks.slice(0, 2)).map((r) => (
              <Citation item={r} open={open} key={r.at} />
            ))}
            {checks.length > 2 && (
              <button className="minor" onClick={() => setAll(!all)}>
                {all ? 'Fewer tests' : `Show all ${checks.length} tests`}
              </button>
            )}
          </div>
        )}
        {!canTrace && (
          <div className="risk-empty">
            <I n="doc" s={22} />
            <div>
              <h4>{isTest(file) ? 'Check the expectation' : 'Review this file directly'}</h4>
              <p>
                {isTest(file)
                  ? 'Read the assertion beside the implementation, then run the test in your editor.'
                  : 'Choose a source file to explore its imports and tests.'}
              </p>
            </div>
          </div>
        )}
        {canTrace && scan.graph && (
          <p className="risk-disclaimer">
            Read {scan.graph.read} of {scan.graph.total} eligible files.{' '}
            {scan.graph.clipped ? 'Some links may be missing. ' : ''}Imports suggest what to check.
            No tests ran.
          </p>
        )}
      </div>
    </div>
  );
}

export default function ReviewImpact({
  steps,
  focus,
  files,
  scope,
  detail,
  open,
  scan,
  retry,
  selected,
  select,
}) {
  const list = useMemo(() => impactList(steps, focus, scan.graph), [steps, focus, scan.graph]);
  const byPath = useMemo(() => new Map(files.map((f) => [f.p, f])), [files]);
  const item = list.find((r) => r.file.p === selected) || list[0];
  const i = list.indexOf(item);
  return (
    <section
      className="review-sheet impact-sheet"
      tabIndex={-1}
      ref={detail}
      aria-label="What could break?"
    >
      <header className="review-heading">
        <div>
          <h2>What could break?</h2>
          <p>Try an edge case and follow the files it could affect.</p>
        </div>
        {list.length > 1 && (
          <div className="impact-select">
            <button
              aria-label="Previous file"
              disabled={i === 0}
              onClick={() => select(list[i - 1].file.p)}
            >
              <I n="from" s={15} />
            </button>
            <label>
              <span>
                {i + 1} / {list.length}
              </span>
              <bdi>{fileName(item.file.p)}</bdi>
              <Icon name="down" size={14} />
              <select
                value={item.file.p}
                aria-label="File to check"
                onChange={(e) => select(e.target.value)}
              >
                {list.map((r) => (
                  <option value={r.file.p} key={r.file.p}>
                    {r.mismatch ? 'Check test · ' : ''}
                    {r.file.p}
                  </option>
                ))}
              </select>
            </label>
            <button
              aria-label="Next file"
              disabled={i === list.length - 1}
              onClick={() => select(list[i + 1].file.p)}
            >
              <I n="to" s={15} />
            </button>
          </div>
        )}
      </header>
      <Risk
        key={item.file.p}
        item={item}
        byPath={byPath}
        open={open}
        scope={scope}
        scan={scan}
        retry={retry}
      />
    </section>
  );
}
