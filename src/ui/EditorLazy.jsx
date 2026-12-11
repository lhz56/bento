// The code editor (Editor.jsx and CodeMirror, over a third of the app's script) loads after the first screen is up,
// so the web version shows something to press sooner on a phone. It starts loading as soon as the page is idle, so
// it's almost always there before anyone opens code; until then the code shows as plain text in its place.
import { forwardRef, lazy, Suspense } from 'react';

const load = () => import('./Editor.jsx');
const Real = lazy(load);
if (typeof window !== 'undefined')
  (window.requestIdleCallback || ((fn) => setTimeout(fn, 1200)))(() => {
    load().catch(() => {});
  });

/** @type {typeof import('./Editor.jsx').default} */
const Editor = /** @type {any} */ (
  forwardRef(function EditorLazy(/** @type {any} */ props, ref) {
    return (
      <Suspense
        fallback={
          <pre className="ed-wait" aria-busy="true">
            {props.value}
          </pre>
        }
      >
        <Real {...props} ref={ref} />
      </Suspense>
    );
  })
);
export default Editor;
