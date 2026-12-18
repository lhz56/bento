// A return visit is anchored by an explicit save. Only a session handle,
// a per-read token and the chosen action go back to the host.
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { announce, useDialog } from '../a11y.js';
import Icon from '../Icons.jsx';
import { isTest } from '../../atlas/reviewEvidence.js';

const problems = {
  branch:
    'Your review point is on another branch. Switch back to compare, or save a new point here.',
  history:
    'Bento couldn’t find the saved commit in this branch’s last 200 steps. Its history may have changed.',
  unreadable: 'Bento couldn’t read the saved review point. You can replace it or forget it.',
  unavailable: 'The earlier files couldn’t be compared. You can still review your current edits.',
};

function since(when) {
  const date = new Date(when);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (date.toDateString() === today.toDateString()) return 'Since ' + time;
  if (date.toDateString() === yesterday.toDateString()) return 'Since yesterday at ' + time;
  return (
    'Since ' +
    date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
  );
}

function PointDialog({ point, info, apply, close }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const box = useDialog(() => {
    if (!busy) close();
  });
  async function update(action) {
    if (busy) return;
    setBusy(true);
    try {
      await apply(action);
      announce(
        action === 'save' ? 'Review point saved on this device.' : 'Review point forgotten.',
      );
      close();
    } catch {
      setBusy(false);
      setError(true);
    }
  }
  return createPortal(
    <div className="pal-veil fix-veil">
      <div
        ref={box}
        className="fix-sheet point-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="point-title"
        aria-describedby="point-description"
      >
        <header>
          <div className="fix-title">
            <Icon name="calendar" size={23} />
            <h2 id="point-title">{info ? 'Your review point' : 'Pick up where you left off'}</h2>
            <button className="ib" onClick={close} aria-label="Close" disabled={busy}>
              <Icon name="close" size={18} />
            </button>
          </div>
          <p id="point-description">
            When you choose this folder again, see which files changed on this branch, even across
            commits.
          </p>
        </header>
        <div className="point-info">
          {info?.at && <b>Saved {new Date(info.at).toLocaleString()}</b>}
          <p>
            Bento keeps a time and digital fingerprints on this device. It saves no names, code or
            prompts. Forget this point here or clear all points in Settings.
          </p>
          <p>
            The point covers files on disk when Bento last read the folder, whichever tab you’re on.
            Earlier lines come from Git. Staging alone doesn’t count as a change.
          </p>
          {info && point.canSave && (
            <p>Saving again replaces the previous point for this folder.</p>
          )}
          {!point.canSave && (
            <p>
              Some files couldn’t be read or have conflicts. Resolve them and refresh before saving
              a new point.
            </p>
          )}
          {error && <p role="alert">Couldn’t update the review point. Refresh and try again.</p>}
        </div>
        <footer>
          {info && (
            <button className="point-forget" disabled={busy} onClick={() => update('forget')}>
              Forget point
            </button>
          )}
          <button className="btn ghost" onClick={close} disabled={busy}>
            Cancel
          </button>
          {point.canSave && (
            <button className="btn" disabled={busy} onClick={() => update('save')}>
              {info ? 'Replace point' : 'Save review point'}
            </button>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  );
}

export function PointButton({ api, id, point, info, onChange, reading }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="point-open"
        onClick={() => setOpen(true)}
        disabled={reading}
        aria-haspopup="dialog"
      >
        <Icon name="clock" size={15} />
        {info ? 'Review point' : 'Remember for next time'}
      </button>
      {open && (
        <PointDialog
          point={point}
          info={info}
          close={() => setOpen(false)}
          apply={async (action) => {
            const at = await api.reviewPoint(id, point.token, action);
            onChange(at);
          }}
        />
      )}
    </>
  );
}

function advice(files, warning) {
  if (warning?.type === 'disagree')
    return 'A test may disagree with the new rule. Check which result you intended.';
  if (warning?.type === 'import')
    return 'Check which file the test uses before trusting its result.';
  if (files.some((f) => f.status === 'conflict'))
    return 'Resolve the merge conflict before checking the result.';
  if (files.some((f) => isTest(f) && f.status === 'removed'))
    return 'A test file was removed. Check what still covers that behavior.';
  if (files.some((f) => f.status === 'renamed'))
    return 'Check for imports that still use the old file name.';
  if (files.some((f) => f.status === 'removed'))
    return 'A file was removed. Check for imports that still need it.';
  if (files.some(isTest)) return 'Compare the changed tests with the behavior you asked for.';
  if (files.some((f) => f.layer === 'logic'))
    return 'Check the new behavior at its limits and run the relevant tests.';
  return 'Check what uses the changed files before relying on them.';
}

export function ReturnSummary({ info, files, warning, active, partial, open, risk, reading }) {
  if (!info) return null;
  const n = files.length;
  const incomplete = partial || info.limited || info.unseen;
  const heading = info.issue ? 'Comparison unavailable' : since(info.at);
  const count = n + (n === 1 ? ' file changed' : ' files changed');
  const explanation = info.issue
    ? problems[info.issue]
    : n
      ? advice(files, warning)
      : incomplete
        ? 'Files outside this review are skipped. Refresh after saving new edits.'
        : 'Reopen this folder or refresh to see new edits and commits.';
  return (
    <div
      className={'point-summary' + (!n ? ' is-quiet' : '')}
      role="region"
      aria-label="Since your last review"
    >
      <div className="point-icon">
        <Icon name="calendar" size={20} />
      </div>
      <div>
        <h2>
          {heading}
          {!info.issue && <> · {n ? count : 'No changes in reviewed files'}</>}
        </h2>
        <p>{explanation}</p>
        {!!info.unseen && (
          <p>
            {info.unseen} earlier {info.unseen === 1 ? 'file is' : 'files are'} no longer visible.
          </p>
        )}
        {!!info.earlierEdits && (
          <p>
            {info.noCommit
              ? 'Some files already had edits. Bento kept no copy of those drafts.'
              : 'Some files already had edits. Their comparisons start at the saved commit.'}
          </p>
        )}
        {!!info.limited && !active && <p>{info.limited} more paths exceed the reading limit.</p>}
      </div>
      {n > 0 && !active && (
        <button onClick={open} disabled={reading}>
          Review changes <Icon name="chevron" size={15} />
        </button>
      )}
      {n > 0 && active && risk && (
        <button onClick={risk} disabled={reading}>
          {warning ? 'Inspect test' : 'Check risks'} <Icon name="chevron" size={15} />
        </button>
      )}
    </div>
  );
}
