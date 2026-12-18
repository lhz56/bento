// A local folder is an explicit choice. Opening the review never needs an AI.
import Icon from './Icons.jsx';
import { keys } from '../platform.js';
import '../styles/app/73-changes-button.css';

// Learn and the palette must route the same explicit review requests to the
// folder chooser, including the wording used in the agent setup instructions.
export function reviewCommand(text) {
  const command = text
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.?!]$/, '')
    .replace(/ in Bento$/i, '');
  if (/^(?:review|explain) my changes$/i.test(command)) return 'edits';
  if (/^(?:review|explain) (?:(?:my|the) )?last commit$/i.test(command)) return 'last_commit';
  return null;
}

export default function LocalChangesButton({ open, options = null }) {
  const choose = (
    <button type="button" className="changes-shortcut" onClick={() => open()}>
      <svg viewBox="0 0 36 32" width="36" height="32" aria-hidden="true">
        <g fill="none" strokeLinecap="round" strokeWidth="2.2">
          <path d="M5 6h4m6 0h12" stroke="var(--ink-3)" />
          <path d="M5 16h5m5 0h7" stroke="var(--accent-ink)" />
          <path d="M5 26h5m-2.5-2.5v5M15 26h16" stroke="var(--mint-ink)" />
        </g>
      </svg>
      <span>
        <b>Explain my changes</b>
        <small>Review edits or the last commit in a local Git folder.</small>
      </span>
      <Icon name="chevron" size={16} />
    </button>
  );
  if (!options) return choose;
  return (
    <div className="review-start">
      {choose}
      <div>
        {options.recent ? (
          <button
            type="button"
            className="review-again"
            onClick={options.again}
            title={`Review ${options.recent.name} again this session`}
          >
            <Icon name="refresh" size={14} /> <span>Review {options.recent.name} again</span>
            <kbd>{keys('⌘⇧E')}</kbd>
          </button>
        ) : (
          <button type="button" onClick={options.example}>
            Try an example
          </button>
        )}
        {options.agent && (
          <button type="button" onClick={options.agent}>
            Connect your coding agent
          </button>
        )}
      </div>
    </div>
  );
}
