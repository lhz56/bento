// Sharing a public change or a challenge, with a selectable link when copying is unavailable.
import { useRef, useState } from 'react';
import { used } from '../../web.js';
import Icon from '../Icons.jsx';

// Only a public URL reaches this component. A cancelled native share stays cancelled.
export default function Share({ link, title, challenge = false }) {
  const prefix = challenge ? 'challenge' : 'pull';

  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);
  const input = useRef(null);
  const toggle = useRef(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      used(`${prefix}-copy`);
    } catch {
      input.current?.focus();
      input.current?.select();
    }
  };
  const share = async () => {
    if (show) return setShow(false);
    if (navigator.share) {
      try {
        await navigator.share({ title, url: link });
        used(`${prefix}-share`);
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    setCopied(false);
    setShow(true);
  };
  return (
    <div
      className={challenge ? 'pull-share change-share' : 'pull-share'}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setShow(false);
      }}
      onKeyDown={(e) => {
        if (show && e.key === 'Escape') {
          e.stopPropagation();
          toggle.current?.focus();
          setShow(false);
        }
      }}
    >
      <button ref={toggle} onClick={share} aria-expanded={show}>
        {challenge && <Icon name="share" size={15} />}
        {challenge ? 'Share challenge' : 'Share step'}
      </button>
      {show && (
        <div className="pull-copy">
          <input
            ref={input}
            readOnly
            value={link}
            aria-label={challenge ? 'Link to this challenge' : 'Link to this change'}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
          />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={copy}
            aria-live="polite"
          >
            {copied ? 'Copied' : 'Copy link'}
          </button>
        </div>
      )}
    </div>
  );
}
