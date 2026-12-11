// Coming back to a project on the web version: what has happened to it since you took it apart. The boxes of its
// picture that moved (lit on the map below too, each with how many files), then the files of the one you pick (all
// of them when only one box moved), each opening at its first changed line, and a button that makes the map again
// from today's code.
import { useState } from 'react';
import { LAYER } from '../../atlas/analyze.js';
import { used } from '../../web.js';
import { dayWord } from '../../web/changes.js';

const WORD = { new: 'New', changed: 'Changed', moved: 'Moved', gone: 'Gone' };
const FEW = 6;

/** one changed file, opening at the first line that changed */
export function ChangedFile({ f, onOpen }) {
  return (
    <button
      className="chg-f"
      disabled={f.kind === 'gone'}
      onClick={() => {
        used('changes-file');
        onOpen(f.p, f.line || undefined);
      }}
    >
      <i className={`chg-k is-${f.kind}`}>{WORD[f.kind]}</i>
      <span title={f.p}>{f.p}</span>
    </button>
  );
}

/**
 * @param {{ news: any, files: any[] | null, groups: { id: string | null, label: string, layer: string | null,
 *   files: any[] }[], onOpen: (p: string, line?: number) => void, onUpdate: () => void, onClose: () => void }} props
 */
export default function Changed({ news, files, groups, onOpen, onUpdate, onClose }) {
  const [pick, setPick] = useState(/** @type {string | null | undefined} */ (undefined));
  const [all, setAll] = useState(false);
  const group = pick === undefined ? null : groups.find((g) => g.id === pick);
  // (with more than one box moved, the boxes are the answer; a box's files show once it's picked)
  const list = group ? group.files : groups.length > 1 ? [] : files || [];
  const shown = all || group ? list : list.slice(0, FEW);
  return (
    <section className="chg" aria-label="What changed">
      <div className="chg-top">
        <span className="chg-h">
          <b>
            {news.more ? `${news.n}+` : news.n} {news.n === 1 ? 'change' : 'changes'} since{' '}
            {dayWord(news.at)}
          </b>
          {news.says && <em>Latest: {news.says}</em>}
        </span>
        <button
          className="btn"
          onClick={() => {
            used('yours-update');
            onUpdate();
          }}
        >
          Update the map
        </button>
        <button className="chg-x" onClick={onClose} aria-label="Hide what changed">
          ×
        </button>
      </div>
      {files === null ? (
        <div className="shimmer" style={{ width: '48%', height: 14, marginTop: 12 }} />
      ) : (
        files.length > 0 && (
          <>
            {groups.length > 1 && (
              <div className="chg-boxes" role="group" aria-label="Where it changed">
                {groups.map((g) => (
                  <button
                    key={g.id || 'other'}
                    className={`chg-box ${pick === g.id ? 'on' : ''}`}
                    style={{ '--c': g.layer ? LAYER[g.layer]?.[3] : 'var(--violet)' }}
                    aria-pressed={pick === g.id}
                    onClick={() => {
                      if (pick !== g.id) used('changes-box');
                      setPick(pick === g.id ? undefined : g.id);
                    }}
                  >
                    <i />
                    <span>{g.label}</span>
                    <b>{g.files.length}</b>
                  </button>
                ))}
              </div>
            )}
            {shown.length > 0 && (
              <ul className="chg-files">
                {shown.map((f) => (
                  <li key={f.p}>
                    <ChangedFile f={f} onOpen={onOpen} />
                  </li>
                ))}
                {!all && !group && list.length > FEW && (
                  <li>
                    <button className="chg-more" onClick={() => setAll(true)}>
                      Show all {list.length}
                    </button>
                  </li>
                )}
              </ul>
            )}
          </>
        )
      )}
    </section>
  );
}
