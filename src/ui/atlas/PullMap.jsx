// The PR's project map and the connections for the selected file. Only observed imports draw arrows.
// Other changed files remain one press away even when a full tree isn't available.
import { useLayoutEffect, useRef, useState } from 'react';
import { area, AREAS, relationships, STATUS } from '../../atlas/pullWalk.js';
import { usedOnce } from '../../web.js';
import { I } from './phone/kit.jsx';

const name = (p) => p.split('/').pop();
const tint = (color) => ({ '--tone': `var(--${color}-ink)`, '--tone-line': `var(--${color})` });

export function ChangeMap({ groups, files, impact, active, go }) {
  const [query, setQuery] = useState('');
  const [more, setMore] = useState(false);
  const find = query.trim().toLowerCase();
  const tree = useRef(null);
  // Scroll only the file list. Opening a shared step shouldn't scroll the whole page past its title.
  useLayoutEffect(() => {
    const list = tree.current;
    if (!list?.clientHeight) return;
    const box = list.scrollHeight > list.clientHeight ? list : list.closest('.pull-map');
    const row = list.querySelector('[aria-current]');
    if (find || !row) {
      box.scrollTop = 0;
      return;
    }
    const top = row.getBoundingClientRect().top - box.getBoundingClientRect().top;
    const usable = Math.min(
      box.clientHeight,
      window.innerHeight - Math.max(0, box.getBoundingClientRect().top),
    );
    if (top < 60 || top + row.offsetHeight > usable)
      box.scrollTop += top - Math.max(68, usable * 0.42);
  }, [active, more, find]);
  const matches = (f) =>
    !find || f.p.toLowerCase().includes(find) || f.from?.toLowerCase().includes(find);
  const pick = (f) => {
    usedOnce('pull-map');
    setQuery('');
    setMore(false);
    go(f.start);
  };
  const affected = new Set(files.map((f) => f.area));
  const also = [...new Set((impact?.links || []).map(area))].filter(
    (layer) => AREAS[layer] && !affected.has(layer),
  );
  return (
    <aside className="pull-map" aria-label="Where it changed">
      <div className="pull-map-head">
        <h2>Where it changed</h2>
        <span>
          {files.length} {files.length === 1 ? 'file' : 'files'}
        </span>
      </div>
      <div className="pull-minimap" role="group" aria-label="Changed parts">
        {groups.map(([id, group]) => {
          const [label, icon, color] = AREAS[id];
          return (
            <button
              key={id}
              style={tint(color)}
              aria-pressed={active.area === id}
              onClick={() => pick(group[0])}
            >
              <I n={icon} s={16} />
              {label} <b>{group.length}</b>
            </button>
          );
        })}
      </div>
      <button className="pull-list-toggle" onClick={() => setMore(!more)} aria-expanded={more}>
        <I n="folder" s={16} />
        {more ? 'Hide files' : 'Browse changed files'}
        <I n={more ? 'up' : 'to'} s={16} />
      </button>
      <div ref={tree} className={`pull-tree ${more ? 'is-open' : ''}`}>
        {files.length > 6 && (
          <input
            type="search"
            placeholder="Find a file…"
            aria-label="Find a changed file"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
        {find && !files.some(matches) && <p role="status">No matching files.</p>}
        {groups.map(([id, group]) => {
          const [label, icon, color] = AREAS[id];
          const filtered = group.filter(matches);
          return filtered.length ? (
            <div className="pull-group" key={id} style={tint(color)}>
              <button className="pull-branch" onClick={() => pick(filtered[0])}>
                <I n={icon} s={17} />
                {label}
                <b>{filtered.length}</b>
              </button>
              <FileBatch
                key={`${find}:${active.p}`}
                active={active}
                filtered={filtered}
                pick={pick}
                label={label}
              />
            </div>
          ) : null;
        })}
        {!find && also.length > 0 && (
          <div className="pull-unchanged">
            <span>Also on the map</span>
            {also.map((id) => (
              <span key={id}>
                <I n={AREAS[id][1]} s={15} />
                {AREAS[id][0]}
              </span>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}

// A large PR can list thousands of paths. Make every range reachable and keep only one range per area in the DOM.
function FileBatch({ active, filtered, pick, label }) {
  const count = 40;
  const pages = Math.ceil(filtered.length / count);
  const [page, setPage] = useState(() => Math.max(0, Math.floor(filtered.indexOf(active) / count)));
  return (
    <>
      {pages > 1 && (
        <select
          className="pull-file-batch"
          value={page}
          aria-label={`Files in ${label}`}
          onChange={(e) => setPage(Number(e.target.value))}
        >
          {Array.from({ length: pages }, (_, i) => (
            <option key={i} value={i}>
              Files {1 + i * count}–{Math.min(filtered.length, (i + 1) * count)} of{' '}
              {filtered.length}
            </option>
          ))}
        </select>
      )}
      <div className="pull-paths">
        {filtered.slice(page * count, (page + 1) * count).map((f) => (
          <button
            key={f.p}
            aria-current={active === f ? 'step' : undefined}
            title={f.p}
            onClick={() => pick(f)}
          >
            <span className="sr-only">{STATUS[f.status]} </span>
            <span className="pull-filename">
              <b>{name(f.p)}</b>
              {f.p.includes('/') && <small>{f.p.slice(0, f.p.lastIndexOf('/'))}</small>}
            </span>
            <span className="pull-lines">
              {f.plus > 0 && <b>+{f.plus}</b>}
              {f.minus > 0 && <b className="pull-minus">−{f.minus}</b>}
            </span>
          </button>
        ))}
      </div>
    </>
  );
}

function Links({ paths, files, open, go, label }) {
  const [more, setMore] = useState(false);
  return (
    <div className="pull-nodes">
      <h4>{label}</h4>
      {(more ? paths : paths.slice(0, 3)).map((p) => {
        const f = files.find((item) => item.p === p);
        return (
          <button
            key={p}
            title={p}
            onClick={() => {
              usedOnce('pull-link');
              if (f) go(f.start);
              else open(p);
            }}
          >
            <span>{name(p)}</span>
            {f ? <i>changed</i> : ' ↗'}
            <span className="sr-only">{f ? `Open change in ${p}` : `Open ${p} on GitHub`}</span>
          </button>
        );
      })}
      {paths.length > 3 && (
        <button className="pull-more" onClick={() => setMore(!more)}>
          {more ? 'Show fewer' : `+${paths.length - 3} more`}
        </button>
      )}
    </div>
  );
}

export function Impact({ file, files, impact, go, open, retry }) {
  if (!file.lang || file.asset || file.status === 'removed') return null;
  const { callers, tests, imports, packages, loaded } = relationships(impact, file.p);
  const linked = callers.length + tests.length + imports.length > 0;
  const common = { files, open, go };
  return (
    <section className="pull-impact" key={file.p} aria-label="How this file connects">
      <h3>How this file connects</h3>
      {!impact ? (
        <div className="pull-tracing" role="status">
          <span className="lens-spin" /> Following imports…
        </div>
      ) : impact.failed ? (
        <p>
          Couldn’t read the project’s imports.{' '}
          <button className="link" onClick={retry}>
            Try again
          </button>
        </p>
      ) : (
        <>
          {linked && (
            <div className="pull-graph">
              {!!(callers.length || tests.length) && (
                <>
                  <div>
                    {callers.length > 0 && <Links paths={callers} label="Used by" {...common} />}
                    {tests.length > 0 && (
                      <Links paths={tests} label="Tests that import it" {...common} />
                    )}
                  </div>
                  <I n="to" s={20} />
                </>
              )}
              <div className="pull-center" title={file.p}>
                <I n="code" s={17} />
                <b>{name(file.p)}</b>
              </div>
              {imports.length > 0 && (
                <>
                  <I n="to" s={20} />
                  <Links paths={imports} label="Imports" {...common} />
                </>
              )}
            </div>
          )}
          {!linked && (
            <p>
              {loaded
                ? 'No direct file links found in the sample.'
                : impact.focus === file.p
                  ? 'Couldn’t trace imports for this file.'
                  : 'This file wasn’t read in the sample.'}
              {!loaded && impact.focus !== file.p && (
                <>
                  {' '}
                  <button className="link" onClick={retry}>
                    Trace this file
                  </button>
                </>
              )}
            </p>
          )}
          {packages.length > 0 && file.area !== 'tests' && (
            <p>
              Other imports · <code>{packages.slice(0, 6).join(', ')}</code>
              {packages.length > 6 ? ` +${packages.length - 6} more` : ''}
            </p>
          )}
          {impact.read > 0 && (
            <small>
              Based on imports in {impact.read} {impact.read === 1 ? 'file' : 'files'} at this
              revision.{' '}
              {impact.truncated || impact.read < impact.of
                ? 'Some connections may be missing.'
                : ''}
            </small>
          )}
        </>
      )}
    </section>
  );
}
