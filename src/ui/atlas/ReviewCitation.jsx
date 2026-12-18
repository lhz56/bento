// Every reference opens one verified side, hunk and line in the private review.
// A line that may hold a password or key is cited without its text.
import { I } from './phone/kit.jsx';
import Icon from '../Icons.jsx';
import { PRIVATE_LINE } from '../../atlas/reviewPrivacy.js';

export function Citation({ item, open, label = '' }) {
  const side = item.old ? 'Before' : 'After';
  return (
    <button
      className="review-cite"
      data-point={item.at + ':' + item.line + ':' + item.old}
      type="button"
      onClick={(e) => open(item, e.currentTarget)}
      title={`Open ${item.p} · ${side} line ${item.line}`}
    >
      <span>
        <I n={label === 'Test' ? 'check' : 'code'} s={15} />
        {label && <b>{label}</b>}
        <bdi>{item.p}</bdi>
        <span>
          {side} · {item.line}
        </span>
        <Icon name="chevron" size={14} />
      </span>
      {item.withheld ? (
        <code className="quick-cover">{PRIVATE_LINE}</code>
      ) : (
        <code dir="ltr">
          {item.text.trim().slice(0, 210)}
          {item.text.trim().length > 210 ? '…' : ''}
        </code>
      )}
    </button>
  );
}
