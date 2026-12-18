// Patches live only while open. The commit and working files are independent:
// a direct request for the last commit never reads the working files.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { walkthrough } from '../atlas/pullWalk.js';
import { impactList } from '../atlas/reviewImpact.js';
import { quickReview } from '../atlas/quickReview.js';
import { correctedExample, reviewExample } from '../atlas/reviewExample.js';
import { cleanErr } from '../bridgeError.js';
import Icon from '../ui/Icons.jsx';
import ChangePager from '../ui/atlas/ChangePager.jsx';
import PullDiff from '../ui/atlas/PullDiff.jsx';
import QuickReview from '../ui/atlas/QuickReview.jsx';
import ReviewPrompt from '../ui/atlas/ReviewPrompt.jsx';
import ReviewImpact from '../ui/atlas/ReviewImpact.jsx';
import { PointButton, ReturnSummary } from '../ui/atlas/ReviewPoint.jsx';
import { I } from '../ui/atlas/phone/kit.jsx';
import { ChangeMap } from '../ui/atlas/PullMap.jsx';
import { enter, useReveal } from '../ui/motion.js';
import '../styles/app/70-pull-request.css';
import '../styles/app/72-pull-quiz.css';
import '../styles/app/74-local-changes.css';
import '../styles/app/80-review-tools.css';

const scopes = { all: 'All edits', staged: 'Staged', unstaged: 'Unstaged' };
const captions = {
  all: 'Your files now, compared with the last commit.',
  since: 'Changed files only. Lines compare the saved commit with your files now.',
  staged: 'What’s ready for the next commit.',
  unstaged: 'Edits outside the next commit, including new files.',
};
// What a click reveals eases in. A refreshed review swaps in place.
const stagger = (options) => (el, i) => enter(el, { ...options, delay: i * 30 });
const REVEAL = [
  { match: '.review-body, .local-empty', run: (el) => enter(el, { y: 0, duration: 160 }) },
  { match: '.review-heading, .check-next, .request-form, .review-notice', run: stagger({}) },
  {
    match: '.review-results',
    run: (el) =>
      // A long list settles together after the first few.
      [...el.children].forEach((item, i) =>
        enter(item, { y: 6, duration: 200, delay: 40 + Math.min(i, 6) * 35 }),
      ),
  },
  {
    match:
      '.quick-effect, .review-memory, .quick-trial, .change-sim, .quick-more, .followup-answer, .risk-detail, .risk-disclaimer, .pull-end',
    run: stagger({ duration: 200 }),
  },
  { match: '.pull-change', run: (el) => enter(el, { y: 3, duration: 160 }) },
  { match: '.quick-line > code', run: (el) => enter(el, { y: 0, duration: 160 }) },
  { match: '.pull-quiz [role=status]', changed: true, run: (el) => enter(el, { y: 0 }) },
];
// Each read is a new review, keyed so it replaces the last in one frame.
const reads = new WeakMap();
let readCount = 0;
const read = (data) => {
  if (!reads.has(data)) reads.set(data, ++readCount);
  return ':' + reads.get(data);
};
const clean = (data) => !!data && Object.keys(scopes).every((key) => !data[key].length);

function CommitLabel({ data }) {
  const { head, commit } = data;
  const label = commit?.merge
    ? `Merge · compared with first parent ${commit.parent.slice(0, 8)}`
    : commit && !commit.parent
      ? 'First commit'
      : '';
  return (
    <p className="local-commit" title={[label, head, commit?.subject].filter(Boolean).join(' · ')}>
      <code>{head.slice(0, 8)}</code>
      {label && <span>{label}</span>}
      {commit?.subject && <bdi>{commit.subject}</bdi>}
    </p>
  );
}

export default function LocalChangesScreen({ api, src, choose }) {
  const page = useRef(null);
  const [results, setResults] = useState(
    /** @type {Record<string,any>} */ (src.example ? { edits: { data: reviewExample } } : {}),
  );
  const [pointAction, mark] = useState(null);
  const [selection, select] = useState(src.scope === 'last_commit' ? 'last' : null);
  const [solved, setSolved] = useState(() => new Set());
  const [mode, setMode] = useState('brief');
  const [form, setForm] = useState({
    text: src.example ? reviewExample.request : '',
    submitted: false,
  });
  const last = useRef(null);
  const currentCheck = useRef(null);
  const [previous, setPrevious] = useState(null);
  // While a refresh reads the same view again, the last result stays in
  // place, dimmed and inert, instead of collapsing to a spinner. It is never
  // presented as current: every control inside is unavailable until the
  // fresh read replaces it, and an error or another view drops it.
  const [held, setHeld] = useState(null);
  const shownView = useRef(null);
  const place = useRef(null);
  const progress = useRef(null);
  useReveal(page, REVEAL);
  const edits = results.edits?.data;
  const cleanCheckout = !src.example && clean(edits);
  // A new point governs the next visit, never the in-progress prompt or answers.
  const updated = pointAction && pointAction.token === edits?.reviewPoint?.token;
  const returning = !updated && edits?.since?.length && (src.scope === 'auto' || cleanCheckout);
  const autoLast = src.scope === 'auto' && cleanCheckout && edits.head && !edits.sinceInfo;
  const defaultTab = edits && !edits.all.length && edits.staged.length ? 'staged' : 'all';
  const scope = selection || (returning ? 'since' : autoLast ? 'last' : defaultTab);
  const commit = scope === 'last';
  const kind = commit ? 'last' : 'edits';
  const current = results[kind];
  // Read each comparison once per refresh. A late answer belongs to the old
  // screen, even if the learner has already reopened the same folder.
  useEffect(() => {
    if (src.error || current) return;
    let live = true;
    const read = commit ? api.lastCommit(src.id, edits?.head) : api.localChanges(src.id);
    read.then(
      (data) => {
        if (!live) return;
        // Coming back from a direct commit review may reveal a newer HEAD.
        const keep = !commit && results.last?.data?.head !== data.head ? {} : results;
        setResults({ ...keep, [kind]: { data } });
        setHeld(null);
      },
      (e) => {
        if (!live) return;
        setResults({ ...results, [kind]: { error: cleanErr(e) } });
        setHeld(null);
      },
    );
    return () => {
      live = false;
    };
  }, [api, src, kind, commit, edits, current, results]);
  const reading = !current && !src.error;
  const holding = reading && held?.scope === scope ? held : null;
  const shownEdits = holding ? holding.results.edits?.data : edits;
  const shownClean = !src.example && clean(shownEdits);
  const point = shownEdits?.reviewPoint;
  const changed = pointAction && pointAction.token === point?.token;
  const info = changed ? (pointAction.at ? { at: pointAction.at } : null) : shownEdits?.sinceInfo;
  const newer = !changed && shownEdits?.since;
  // Settings can clear every point even when the original folders are gone.
  // Discard a stale return comparison without closing the current project.
  useEffect(() => {
    if (!point) return;
    function cleared() {
      mark({ token: point.token, at: null });
      if (scope === 'since') {
        currentCheck.current = null;
        setPrevious(null);
        select('all');
      }
    }
    window.addEventListener('bento:points-cleared', cleared);
    return () => window.removeEventListener('bento:points-cleared', cleared);
  }, [point, scope]);
  const inspectRisk = useRef(null);
  // Reuse the return walkthrough. A warning must be one the risk view
  // itself can explain, never an inference from a filename or author.
  const returningReview = useMemo(() => {
    if (!newer?.length) return null;
    const diff = walkthrough(newer, { local: true });
    const risks = impactList(diff.steps, null);
    const mismatch = risks.find((r) => r.mismatch);
    const uncertain = risks.find((r) => r.unverified.length);
    const warning = mismatch
      ? { p: mismatch.file.p, type: 'disagree' }
      : uncertain
        ? { p: uncertain.file.p, type: 'import' }
        : null;
    return { diff, warning };
  }, [newer]);
  const data = current?.data ?? holding?.results[kind]?.data;
  const error = src.error || current?.error;
  const busy = !data && !error;
  // A fresh result replaces the old one where the reader left it. Swapping
  // the whole review can reset the scroll for a frame, so put it back.
  useLayoutEffect(() => {
    const box = page.current;
    if (!place.current || !box) return;
    // The previous comparison becomes inert, including the button we used.
    // Keep keyboard focus in this review while Git reads the folder.
    if (!current) {
      progress.current?.focus({ preventScroll: true });
      return;
    }
    // Another view starts at the top, as a new page would.
    box.scrollTop = place.current.scope === scope ? place.current.top : 0;
    place.current = null;
    // A reset has no previous comparison, but it still has a new summary.
    // Leave focus alone if the reader moved elsewhere during a slow read.
    if (document.activeElement?.contains(box) && !document.querySelector('[aria-modal="true"]')) {
      const next =
        box.querySelector('.check-summary, .local-empty [role="alert"]') ||
        box.querySelector('#refresh-review');
      next?.focus({ preventScroll: true });
    }
    const active = document.activeElement;
    if (active instanceof HTMLElement && box.contains(active)) {
      const { top, bottom } = active.getBoundingClientRect();
      const view = box.getBoundingClientRect();
      const inset = parseFloat(getComputedStyle(box).scrollPaddingTop) || 0;
      if (!active.closest('.pull-top') && (top < view.top + inset || bottom > view.bottom))
        active.scrollIntoView({ block: 'nearest' });
    }
  }, [current, scope]);
  const refresh = () => {
    if (reading) return;
    place.current = { top: page.current?.scrollTop ?? 0, scope };
    if (currentCheck.current) {
      // A saved or reverted edit must not silently turn into a comparison
      // with the latest commit. Re-read only the selected scope.
      select(scope);
      setPrevious(currentCheck.current);
    }
    // Keep the reader's place. The result replaces itself where it is.
    if (src.example) {
      const sample = data === reviewExample ? correctedExample : reviewExample;
      if (sample === reviewExample) setPrevious(null);
      setResults({ edits: { data: sample } });
    } else {
      // The held result keeps its own comparison, never the new baseline.
      setHeld(data && !error ? { scope, results, previous } : null);
      setResults({});
    }
  };
  const changeScope = (key) => {
    setHeld(null);
    if (key !== scope) {
      currentCheck.current = null;
      setPrevious(null);
    }
    // A user returning from a committed review may have saved fresh edits
    // since the empty-folder screen. Check again instead of recycling it.
    if (commit && cleanCheckout && key !== 'last') setResults({ last: results.last });
    select(key);
  };
  return (
    <div className="pull-page local-review" ref={page}>
      <div className="pull-inner">
        <header className="pull-top">
          <div className="pull-id">
            <button
              className="local-back"
              aria-label="Back to previous screen"
              title="Back"
              onClick={() => history.back()}
            >
              <Icon name="chevron" size={17} />
            </button>
            <Icon name="folder" size={19} />
            <b title={src.name}>{src.name}</b>
            {data && !src.example && (
              <span title={data.head || 'No commits yet'}>
                <Icon name="merge" size={15} />
                <code>{data.branch || data.head.slice(0, 8)}</code>
              </span>
            )}
          </div>
          <div className="pull-actions">
            <button className={src.example ? 'example-choose' : ''} onClick={choose}>
              {src.example ? 'Choose my Git folder' : 'Change folder'}
            </button>
            {src.id && (
              <button
                id="refresh-review"
                onClick={refresh}
                disabled={reading}
                aria-busy={reading || undefined}
                aria-label="Refresh changes"
              >
                <Icon name="refresh" size={16} />
                Refresh
              </button>
            )}
          </div>
        </header>
        <div className="local-title">
          <h1>{src.example ? 'Try a review' : 'Explain my changes'}</h1>
          <div className="local-privacy">
            <span>
              {src.example
                ? 'Sample project · No folder opened'
                : 'Read-only · Stays on this device'}
            </span>
            {point && api.reviewPoint && !error && (
              <PointButton
                key={point.token}
                api={api}
                id={src.id}
                point={point}
                info={info}
                reading={reading}
                onChange={(at) => {
                  mark({ token: point.token, at });
                  if (scope === 'since') changeScope('all');
                }}
              />
            )}
            {data?.excluded > 0 && (
              <details>
                <summary>
                  {data.excluded} {data.excluded === 1 ? 'path' : 'paths'} skipped
                </summary>
                <p>
                  Bento skips links, common credential files, and some hidden or generated files.
                </p>
              </details>
            )}
          </div>
        </div>
        {point && !error && (
          <ReturnSummary
            info={info}
            files={newer || []}
            warning={returningReview?.warning}
            active={scope === 'since'}
            partial={shownEdits.excluded || shownEdits.limited}
            reading={reading}
            open={() => {
              setMode('brief');
              changeScope('since');
              requestAnimationFrame(() =>
                page.current
                  ?.querySelector('.local-tabs [aria-pressed=true]')
                  ?.focus({ preventScroll: true }),
              );
            }}
            risk={
              mode !== 'impact'
                ? () => inspectRisk.current?.(returningReview?.warning?.p || '')
                : null
            }
          />
        )}
        {error ? (
          <div className="local-empty">
            <Icon name="folder" size={34} />
            <h2>{commit ? 'Couldn’t read the last commit' : 'Couldn’t read changes'}</h2>
            <p role="alert" tabIndex={-1}>
              {error}
            </p>
            {commit && src.id ? (
              <button className="btn" onClick={() => changeScope('all')}>
                Review current edits
              </button>
            ) : (
              <button className="btn" onClick={choose}>
                Choose another folder
              </button>
            )}
          </div>
        ) : busy ? (
          <div className="pull-wait" role="status" ref={progress} tabIndex={-1}>
            <span className="lens-spin" />{' '}
            {commit ? 'Reading the last commit…' : 'Comparing your files…'}
          </div>
        ) : scope === 'since' && !newer?.length ? (
          <div className="local-empty" role="status">
            <Icon name="clock" size={34} />
            <h2>No new comparison to show</h2>
            {previous && <p>Bento can’t confirm a fix from this view.</p>}
            <button className="btn ghost" onClick={() => changeScope('all')}>
              Review current edits
            </button>
          </div>
        ) : !commit && scope !== 'since' && shownClean ? (
          <div className="local-empty">
            <Icon name="tick" size={36} />
            <h2>No edits to review</h2>
            {previous && (
              <p role="status">No edits remain in this view. Bento can’t confirm a fix.</p>
            )}
            {data.head ? (
              <>
                <CommitLabel data={data} />
                <button className="btn" onClick={() => changeScope('last')}>
                  <Icon name="merge" size={16} /> Review last commit
                </button>
              </>
            ) : (
              <>
                <p>No commits yet. Save a file in your editor, then refresh.</p>
                <button className="btn ghost" onClick={choose}>
                  Choose another folder
                </button>
              </>
            )}
          </div>
        ) : (
          <div
            className={'review-body' + (holding ? ' is-reading' : '')}
            aria-busy={!!holding || undefined}
            inert={!!holding}
          >
            {src.example ? (
              <p className="review-example">
                A shop changed its free shipping rule. Predict the fee, then try{' '}
                <b>Check my prompt</b> to see what the edit missed.
              </p>
            ) : (
              <div className="local-scopes">
                <div className="local-tabs" role="group" aria-label="Compare local changes">
                  {!!newer?.length && (
                    <button aria-pressed={scope === 'since'} onClick={() => changeScope('since')}>
                      Since review <span>{newer.length}</span>
                    </button>
                  )}
                  {shownEdits && !shownClean ? (
                    Object.entries(scopes).map(([key, label]) => (
                      <button
                        key={key}
                        aria-pressed={key === scope}
                        onClick={() => changeScope(key)}
                        aria-label={`${label}, ${shownEdits[key].length} ${shownEdits[key].length === 1 ? 'file' : 'files'}`}
                      >
                        {label} <span>{shownEdits[key].length}</span>
                      </button>
                    ))
                  ) : (
                    <button aria-pressed={false} onClick={() => changeScope('all')}>
                      Current edits
                    </button>
                  )}
                  {data.head && (
                    <button aria-pressed={commit} onClick={() => changeScope('last')}>
                      <Icon name="merge" size={15} /> Last commit
                    </button>
                  )}
                </div>
                {commit ? (
                  <CommitLabel data={data} />
                ) : (
                  <p aria-live="polite">
                    {scope === 'all' && !data.head
                      ? 'Your saved files before the first commit.'
                      : scope === 'since' && info?.noCommit
                        ? 'There was no commit at your review. These files are shown from their first line.'
                        : captions[scope]}
                  </p>
                )}
              </div>
            )}
            <Review
              key={(src.example && data === correctedExample ? 'corrected' : scope) + read(data)}
              data={data}
              shownView={shownView}
              returnDiff={scope === 'since' ? returningReview?.diff : null}
              inspectRisk={inspectRisk}
              reading={!!holding}
              scope={scope}
              changeScope={changeScope}
              page={page}
              last={last}
              solved={solved}
              setSolved={setSolved}
              mode={mode}
              setMode={setMode}
              form={form}
              update={(value) => {
                currentCheck.current = null;
                setPrevious(null);
                setForm(value);
              }}
              currentCheck={currentCheck}
              previous={holding ? holding.previous : previous}
              recheck={refresh}
              api={api}
              id={src.id}
              checkEdits={() => {
                changeScope('all');
                refresh();
              }}
            />
          </div>
        )}
        {holding && (
          <p className="sr-only" role="status" ref={progress} tabIndex={-1}>
            {commit ? 'Reading the last commit…' : 'Comparing your files…'}
          </p>
        )}
      </div>
    </div>
  );
}

function Review({
  data,
  shownView,
  returnDiff,
  inspectRisk,
  reading,
  scope,
  changeScope,
  page,
  last,
  solved,
  setSolved,
  mode,
  setMode,
  form,
  update,
  currentCheck,
  previous,
  recheck,
  api,
  id,
  checkEdits,
}) {
  const detail = useRef(null);
  const [initial] = useState(() => (last.current?.scope === scope ? last.current : null));
  const { files, groups, steps } = useMemo(
    () => returnDiff || walkthrough(scope === 'last' ? data.files : data[scope], { local: true }),
    [returnDiff, data, scope],
  );
  const subject = scope === 'last' ? data.commit?.subject : '';
  const limited = (data.limited || 0) + (scope === 'since' ? data.sinceInfo?.limited || 0 : 0);
  const focus = useMemo(() => quickReview(steps, subject), [steps, subject]);
  const view = mode === 'brief' && !focus ? 'walk' : mode;
  // Ease in a newly chosen tool or view of the changes. A fresh read of the
  // same one stays put, so a recheck never replays an entrance.
  useLayoutEffect(() => {
    const was = shownView.current;
    shownView.current = scope + ':' + view;
    if (!was || was === shownView.current) return;
    const box = detail.current;
    enter(view === 'walk' ? box?.closest('.pull-layout') : box, { y: 4, duration: 170 });
  }, [shownView, scope, view]);
  const [source, setSource] = useState(null);
  const [selected, selectFile] = useState('');
  const [scan, setScan] = useState(
    /** @type {{graph?:any,error?:string}} */ (data.links ? { graph: data.links } : {}),
  );
  const [retry, reload] = useState(0);
  const stamp = data.stamps?.[scope];
  const sample = data === reviewExample || data === correctedExample;
  const revision = useMemo(
    () => ({
      scope,
      stamp: sample ? (data === correctedExample ? 'corrected' : 'original') : stamp,
      head: data.head,
      branch: data.branch,
    }),
    [data, sample, scope, stamp],
  );
  const scanning = view === 'impact' && !!steps.length && !scan.graph && !scan.error;
  useEffect(() => {
    if (!scanning) return;
    let live = true;
    if (!api.reviewLinks || !stamp) {
      setScan({ error: 'Reopen the review to load the project’s import links.' });
      return;
    }
    api.reviewLinks(id, scope, stamp).then(
      (graph) => {
        if (live) setScan({ graph });
      },
      (e) => {
        if (live) setScan({ error: cleanErr(e) });
      },
    );
    return () => {
      live = false;
    };
  }, [api, id, scope, stamp, scanning, retry]);
  const [at, setAt] = useState(() => {
    const resume = steps.findIndex((s) => s.file.p === initial?.path && s.part === initial?.part);
    return resume >= 0 ? resume : view === 'brief' && focus ? focus.at : 0;
  });
  const [done, setDone] = useState(false);
  const [followUp, setFollowUp] = useState(null);
  const step = steps[at];
  const [variant, setVariant] = useState(() => initial?.variant || 0);
  // A refresh can reorder the files or move a line. Credit the same question
  // on the same edit across views without marking a replacement as solved.
  const questions = useMemo(() => {
    const keys = [];
    steps.forEach(({ file, note, hunk }, i) => {
      if (!note?.quiz) return;
      const side = note.side === 'before' ? 'old' : 'now';
      const line = hunk.rows.find((r) => r[side] === note.line);
      const { alternatives = [], ...first } = note.quiz;
      [first, ...alternatives].forEach(({ evidence, ...quiz }, v) => {
        const proof = evidence && hunk.rows.find((r) => r.now === evidence);
        keys.push({
          at: i,
          variant: v,
          key: JSON.stringify([file.p, line?.text, proof?.text, quiz]),
        });
      });
    });
    return keys;
  }, [steps]);
  const active = variant && step?.note?.quiz?.alternatives?.[variant - 1] ? variant : 0;
  const current = questions.find((q) => q.at === at && q.variant === active);
  const opening = questions.find((q) => q.at === focus?.at && q.variant === 0);
  const remaining = questions.filter((q) => !solved.has(q.key));
  const nextQuestion =
    remaining.find((q) => q.at > at || (q.at === at && q.variant > active)) ?? remaining[0];
  useEffect(() => {
    last.current = { scope, path: step?.file.p, part: step?.part, variant: active };
  }, [scope, step, last, active]);
  const go = (i, v = 0, inContext = false, from = null) => {
    if (i < 0 || i >= steps.length) return;
    setSource(from);
    setAt(i);
    setVariant(v);
    setDone(false);
    requestAnimationFrame(() => {
      const box = detail.current;
      if (!box || document.querySelector('[aria-modal="true"]')) return;
      const line = inContext && box.querySelector('.pull-row.is-line');
      if (line) {
        line.scrollIntoView({ block: 'center', inline: 'nearest' });
        line.focus({ preventScroll: true });
        return;
      }
      const top = box.getBoundingClientRect().top - page.current.getBoundingClientRect().top;
      if (top < 0 || top > page.current.clientHeight * 0.45) box.scrollIntoView({ block: 'start' });
      box.focus({ preventScroll: true });
    });
  };
  const show = (target) => {
    if (target === view && !source) return;
    setMode(target);
    if (target === 'walk') go(at, active);
    else {
      setSource(null);
      requestAnimationFrame(() => {
        const box = detail.current;
        if (!box || document.querySelector('[aria-modal="true"]')) return;
        // The same line can be a tile and a citation. Return to the one used,
        // opening a list of steps as written if it was inside one.
        const matches =
          source?.from === target
            ? Array.from(box.querySelectorAll('button[data-point]')).filter(
                (el) => el.getAttribute('data-point') === source.key,
              )
            : [];
        const link = matches[source?.nth] || matches[0];
        const fold = link?.closest('details');
        if (fold) fold.open = true;
        const control = link || box.querySelector('#review-request') || box;
        control.focus({ preventScroll: true });
        if (link || box.getBoundingClientRect().top < page.current.getBoundingClientRect().top)
          control.scrollIntoView({ block: 'nearest' });
      });
    }
  };
  useLayoutEffect(() => {
    inspectRisk.current = (path) => {
      selectFile(path);
      show('impact');
    };
    return () => {
      inspectRisk.current = null;
    };
  });
  const openPoint = (item, el = null) => {
    const key = item.at + ':' + item.line + ':' + item.old;
    const nth = el
      ? Array.from(detail.current?.querySelectorAll('button[data-point]') || [])
          .filter((b) => b.getAttribute('data-point') === key)
          .indexOf(el)
      : 0;
    setMode('walk');
    go(item.at, 0, !!item.line, {
      from: view,
      key,
      nth: Math.max(0, nth),
      item: item.line ? item : null,
    });
  };
  if (scope === 'last' && !step)
    return (
      <div className="local-empty" role="status">
        <Icon name="merge" size={36} />
        <h2>No files to review in this commit</h2>
        {previous && <p>Bento can’t confirm a fix from an empty review.</p>}
        <p>
          {data.excluded
            ? 'Bento skipped all changed paths.'
            : 'There are no file changes Bento can show.'}
        </p>
        <button className="btn ghost" onClick={() => changeScope('all')}>
          Review current edits
        </button>
      </div>
    );
  return (
    <>
      {(!!limited || files.some((f) => f.incomplete)) && (
        <p className="pull-warning">
          {limited ? `${limited} more paths exceed the reading limit. ` : ''}
          {files.some((f) => f.incomplete) && 'Some edits are too large to show in full.'}
        </p>
      )}
      {step && (
        <div className="review-rail">
          <div role="group" aria-label="Review tools">
            {focus && (
              <button aria-pressed={view === 'brief'} onClick={() => show('brief')}>
                <Icon name="clock" size={16} />
                60-second review
              </button>
            )}
            <button aria-pressed={view === 'prompt'} onClick={() => show('prompt')}>
              <I n="chat" s={16} />
              Check my prompt
            </button>
            <button aria-pressed={view === 'impact'} onClick={() => show('impact')}>
              <I n="tangle" s={16} />
              What could break?
            </button>
            <button aria-pressed={view === 'walk'} onClick={() => show('walk')}>
              <Icon name="path" size={16} />
              Full walkthrough
            </button>
          </div>
          <div className="review-meta">
            <small>
              {files.length} {files.length === 1 ? 'file' : 'files'} · {steps.length}{' '}
              {steps.length === 1 ? 'step' : 'steps'}
            </small>
          </div>
        </div>
      )}
      {!step ? (
        <div className="local-empty" role="status">
          <Icon name="tick" size={36} />
          <h2>
            {scope === 'all'
              ? 'Your files match the last commit'
              : scope === 'staged'
                ? 'Nothing staged yet'
                : 'No unstaged edits'}
          </h2>
          {previous && <p>No edits remain in this view. Bento can’t confirm a fix.</p>}
          <p>
            {scope === 'all'
              ? 'Your staged and unstaged edits cancel each other out. Review them separately.'
              : scope === 'staged'
                ? 'Edits you stage in your editor will appear here after a refresh.'
                : 'Everything Bento can show is already staged.'}
          </p>
          <button
            className="btn ghost"
            onClick={() => changeScope(data.staged.length ? 'staged' : 'unstaged')}
          >
            {data.staged.length ? 'Review staged changes' : 'Review unstaged changes'}
          </button>
        </div>
      ) : view === 'prompt' ? (
        <ReviewPrompt
          steps={steps}
          revision={revision}
          reading={reading}
          currentCheck={currentCheck}
          previous={previous}
          recheck={recheck}
          sample={sample}
          corrected={data === correctedExample}
          subject={subject}
          form={form}
          update={update}
          limited={!!limited || !!data.excluded || (scope === 'since' && !!data.sinceInfo?.unseen)}
          simulate={(p) => {
            selectFile(p);
            show('impact');
          }}
          open={openPoint}
          detail={detail}
        />
      ) : view === 'impact' ? (
        <ReviewImpact
          steps={steps}
          focus={focus}
          files={files}
          scope={scope}
          detail={detail}
          scan={scan}
          retry={() => {
            setScan({});
            reload((n) => n + 1);
          }}
          open={openPoint}
          selected={selected}
          select={selectFile}
        />
      ) : view === 'brief' ? (
        <QuickReview
          api={api}
          step={steps[focus.at]}
          steps={steps}
          inspect={openPoint}
          scope={scope}
          focus={focus}
          detail={detail}
          followUp={followUp}
          setFollowUp={setFollowUp}
          solved={solved.has(opening?.key)}
          onSolved={() => setSolved((s) => new Set(s).add(opening.key))}
          open={() => {
            setMode('walk');
            go(focus.at, 0, true);
          }}
        />
      ) : (
        <div className="pull-layout">
          <div className="local-index">
            <ChangeMap
              key={scope}
              groups={groups}
              files={files}
              active={step.file}
              impact={null}
              go={go}
            />
            {questions.length > 0 && (
              <div className="local-score">
                <span role="status">
                  <Icon name="tick" size={16} />
                  {questions.length - remaining.length} of {questions.length}{' '}
                  {questions.length === 1 ? 'question' : 'questions'} solved
                </span>
                {remaining.length > 0 && (done || nextQuestion !== current) && (
                  <button onClick={() => go(nextQuestion.at, nextQuestion.variant)}>
                    {step.note?.quiz ? 'Next question' : 'Try a question'}{' '}
                    <Icon name="chevron" size={14} />
                  </button>
                )}
              </div>
            )}
          </div>
          <section
            ref={detail}
            tabIndex={-1}
            className="pull-detail"
            aria-label="Change walkthrough"
          >
            {source && (
              <div className="review-return">
                <button className="minor primary" onClick={() => show(source.from)}>
                  <I n="from" s={15} />
                  {source.from === 'prompt'
                    ? 'Back to prompt'
                    : source.from === 'brief'
                      ? 'Back to review'
                      : 'Back to impact'}
                </button>
                {source.item && (
                  <button className="minor" onClick={() => go(at)}>
                    Study this step
                  </button>
                )}
              </div>
            )}
            <ChangePager at={at} done={done} steps={steps} go={go} finish={() => setDone(true)} />
            {done ? (
              <div className="pull-end" role="status">
                <Icon name="tick" size={32} />
                <h2>That’s the last change.</h2>
                <p>
                  {remaining.length
                    ? `${remaining.length} ${remaining.length === 1 ? 'question is' : 'questions are'} still open.`
                    : scope === 'last'
                      ? 'Check for edits you’ve made since the last commit.'
                      : 'Save your next edit and check for changes to review it here.'}
                </p>
                {remaining.length ? (
                  <button className="btn" onClick={() => go(remaining[0].at, remaining[0].variant)}>
                    Try a question
                  </button>
                ) : (
                  <button className="btn" onClick={sample ? () => show('prompt') : checkEdits}>
                    {sample
                      ? 'Compare the sample prompt'
                      : scope === 'last'
                        ? 'Review current edits'
                        : 'Check for changes'}
                  </button>
                )}
              </div>
            ) : (
              <PullDiff
                key={scope + at + (source?.key || '')}
                local
                citation={source?.item}
                step={step}
                disabledAI
                variant={active}
                onVariant={setVariant}
                solved={solved.has(current?.key)}
                onSolved={() => setSolved((s) => new Set(s).add(current.key))}
              />
            )}
          </section>
        </div>
      )}
    </>
  );
}
