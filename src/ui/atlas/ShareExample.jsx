// Share the idea of a private change without sharing the change. The preview
// is the exact file Bento would save: fixed, illustrative content picked by id.
// Nothing is copied, uploaded or sent. The person chooses where to save it.
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDialog } from '../a11y.js';
import Icon from '../Icons.jsx';
import { cleanErr } from '../../bridgeError.js';

function Sheet({ api, id, close }) {
  const title = useId();
  const box = useDialog(close);
  const frame = useRef(null);
  const [preview, setPreview] = useState(
    /** @type {{title?:string,play?:string,error?:string}} */ ({}),
  );
  const [saved, setSaved] = useState(
    /** @type {{name?:string,error?:string,busy?:boolean}} */ ({}),
  );
  // Key events in the sandbox don't bubble to the sheet. Accept only a
  // dismissal from this preview, never a command or data from another page.
  useEffect(() => {
    const dismiss = (event) => {
      if (
        event.source &&
        event.source === frame.current?.contentWindow &&
        event.data === 'bento:example:escape'
      )
        close();
    };
    window.addEventListener('message', dismiss);
    return () => window.removeEventListener('message', dismiss);
  }, [close]);
  useEffect(() => {
    let live = true;
    api.reviewExample.preview(id).then(
      (p) => live && setPreview(p),
      (e) => live && setPreview({ error: cleanErr(e) }),
    );
    return () => {
      live = false;
    };
  }, [api, id]);
  const save = async () => {
    setSaved({ busy: true });
    try {
      const result = await api.reviewExample.save(id);
      setSaved(result ? { name: result.name } : {});
    } catch (e) {
      setSaved({ error: cleanErr(e) });
    }
  };
  return createPortal(
    <div className="pal-veil share-veil">
      <div
        className="share-sheet"
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title}
      >
        <header>
          {/* Keep the preview between the dialog's first and last tab stops. */}
          <div className="share-heading">
            <h2 id={title}>
              <Icon name="share" size={20} /> Share an example
            </h2>
            <button type="button" className="ib" aria-label="Close" onClick={close} data-autofocus>
              <Icon name="close" size={18} />
            </button>
          </div>
          <p>
            {preview.title ? `“${preview.title}”` : 'This'} is a built-in example. Nothing from your
            project is in it.
          </p>
        </header>
        <div className="share-frame">
          {preview.play ? (
            <iframe
              ref={frame}
              title={`Preview of the example${preview.title ? ': ' + preview.title : ''}`}
              src={`play://${preview.play}/`}
              sandbox="allow-scripts"
            />
          ) : (
            <p role={preview.error ? 'alert' : 'status'}>
              {preview.error || 'Preparing the preview…'}
            </p>
          )}
        </div>
        <div className="share-actions">
          <span role="status" aria-live="polite">
            {saved.name ? (
              <>
                <Icon name="tick" size={15} /> Saved “{saved.name}”.{' '}
                <button
                  type="button"
                  className="share-link"
                  onClick={() => api.reviewExample.show()}
                >
                  Show in Finder
                </button>
              </>
            ) : (
              <span className="share-note">
                {saved.error || 'One file that opens offline in a browser.'}
              </span>
            )}
          </span>
          <button
            type="button"
            className="btn"
            disabled={!preview.play || saved.busy}
            onClick={save}
          >
            Save as file…
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default function ShareExample({ api, id }) {
  const [open, setOpen] = useState(false);
  if (!api?.reviewExample || !id) return null;
  return (
    <>
      <button
        type="button"
        className="share-example"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      >
        <Icon name="share" size={15} /> Share an example
      </button>
      {open && <Sheet api={api} id={id} close={() => setOpen(false)} />}
    </>
  );
}
