// Follow in Bento only. A GitHub watch or subscription is never created.
import { MAX_PROJECTS, projectName } from '../atlas/following.js';
import { follow, unfollow, useFollowing } from '../hooks/useFollowing.js';
import Icon from './Icons.jsx';

export default function FollowProject({ full, number = 0, chip = false }) {
  const { list } = useFollowing();
  if (!projectName(full)) return null;
  const on = list.some((p) => p.full.toLowerCase() === full.toLowerCase());
  const max = !on && list.length >= MAX_PROJECTS;
  const label = max
    ? 'Manage your six followed projects in Explore'
    : on
      ? `Unfollow ${full} in Bento`
      : `Follow ${full} in Bento to see new merges in Explore`;
  // The phone project menu uses the accessible name as its visible, single-line caption.
  const action = max ? 'Following 6 of 6' : on ? 'Unfollow in Bento' : 'Follow in Bento';
  return (
    <button
      type="button"
      className={`follow-project${chip ? ' chip' : ''}`}
      aria-label={chip ? action : label}
      title={label}
      aria-pressed={on}
      disabled={max}
      onClick={() => (on ? unfollow(full) : follow(full, number))}
    >
      <Icon name={on ? 'tick' : 'plus'} size={16} />
      <span className={chip ? 'lbl' : ''}>{on ? 'Following' : 'Follow'}</span>
    </button>
  );
}
