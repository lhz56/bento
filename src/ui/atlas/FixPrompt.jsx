// Plain text, in the renderer only. Copy exactly the reviewed text on a
// deliberate click. No model call, clipboard read or project write.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { fixDraft, privateDraft } from '../../atlas/reviewFix.js';
import { useDialog } from '../a11y.js';
import Icon from '../Icons.jsx';
import { I } from './phone/kit.jsx';

export default function FixPrompt({
  result,
  text,
  steps,
  close,
  sample,
  session,
  open = true,
  gone,
}) {
  const dialog = useDialog(close, { open });
  // A closing sheet is inert and lets clicks through while it fades. It
  // leaves after its animation, or shortly after if none runs.
  const leave = useRef(gone);
  leave.current = gone;
  useEffect(() => {
    if (open) return undefined;
    const t = setTimeout(() => leave.current?.(), 240);
    return () => clearTimeout(t);
  }, [open]);
  return createPortal(
    <div
      className={'pal-veil fix-veil' + (open ? '' : ' is-closing')}
      inert={!open}
      onTransitionEnd={(e) => {
        if (!open && e.target === e.currentTarget && e.propertyName === 'opacity') gone?.();
      }}
    >
      <div
        ref={dialog}
        className="fix-sheet"
        role="dialog"
        aria-labelledby="fix-title"
        aria-modal={open || undefined}
      >
        <Draft
          key={session}
          result={result}
          text={text}
          steps={steps}
          close={close}
          sample={sample}
        />
      </div>
    </div>,
    document.body,
  );
}

// Keep the moving shell mounted during a reversal. An earlier draft or
// pending copy can never affect the contents of a new session.
function Draft({ result, text, steps, close, sample }) {
  const field = useRef(null);
  const [initial] = useState(() => fixDraft(result, text, steps));
  const [draft, setDraft] = useState(initial);
  const [state, setState] = useState('ready');
  const copying = state === 'busy';
  const sensitive = privateDraft(draft, steps);
  const copy = async () => {
    if (!draft.trim() || sensitive || copying) return;
    setState('busy');
    try {
      await navigator.clipboard.writeText(draft);
      setState('copied');
    } catch {
      setState('manual');
      field.current?.focus();
      field.current?.select();
    }
  };
  return (
    <>
      <header>
        <div className="fix-title">
          <I n="chat" s={22} />
          <h2 id="fix-title">Review your fix prompt</h2>
          <button type="button" className="ib" aria-label="Close" onClick={close}>
            <Icon name="close" size={18} />
          </button>
        </div>
        <p id="fix-help">
          {sample
            ? 'This draft covers the open requests in the sample checkout. You can edit it here.'
            : result.scope === 'last' || result.scope === 'staged'
              ? 'Edit the text, then copy it to Claude Code or Codex. Switch to your current edits to review new work before staging or committing.'
              : 'Edit the text, then copy it to Claude Code or Codex. Recheck in Bento after saving the changes.'}
        </p>
      </header>
      <textarea
        ref={field}
        aria-label="Fix prompt"
        aria-describedby="fix-help fix-status"
        data-autofocus
        maxLength={12000}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        dir="auto"
        value={draft}
        readOnly={copying}
        placeholder="Describe the correction without private details."
        onChange={(e) => {
          setDraft(e.target.value);
          setState('ready');
        }}
      />
      <footer>
        <p
          id="fix-status"
          role="status"
          className={sensitive || (!initial && !draft) ? 'fix-private' : ''}
        >
          {sensitive
            ? 'Remove possible private details before copying.'
            : !initial && !draft
              ? 'The request may contain private details. Its wording was left out.'
              : state === 'copied'
                ? 'Copied to your clipboard. Nothing was sent.'
                : state === 'manual'
                  ? 'Copy the selected text with your keyboard.'
                  : 'Only this text goes to your clipboard. Nothing is sent.'}
        </p>
        <button type="button" className="btn ghost" onClick={close}>
          {state === 'copied' ? 'Done' : copying ? 'Close' : 'Cancel'}
        </button>
        <button
          type="button"
          className="btn"
          disabled={!draft.trim() || sensitive}
          aria-disabled={copying || undefined}
          aria-busy={copying || undefined}
          onClick={copy}
        >
          {state === 'copied' && <Icon name="tick" size={16} />}
          {state === 'copied' ? 'Copied' : copying ? 'Copying…' : 'Copy prompt'}
        </button>
      </footer>
    </>
  );
}
