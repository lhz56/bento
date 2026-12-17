// The sample a behavior question asks about, drawn so the numbers read at a
// glance: a counter's filled places against its limit (and the jobs waiting in
// a queue), two values on either side of a comparison, or a value's type against
// the one the check needs. Before an answer only the inputs show; the outcome
// stays a question mark. These are pictures of made-up sample values, never of
// the project running.

// Everything the sample assumes, for a screen reader: every value, including a
// second check's, and the outcome only once it's been answered.
function describe(c, revealed) {
  const values = c.values.map(([k, v]) => `${k} ${v}`).join(', ');
  return `Made-up sample: ${values}. ${revealed ? `Outcome: ${c.outcome}` : 'Outcome hidden until you answer'}.`;
}

function Slots({ v, revealed, extra }) {
  const cells = Math.min(8, Math.max(v.room, v.used));
  const grows = revealed && v.pass;
  const q = v.queue;
  const waiting = q ? Math.min(4, q.count) : 0;
  return (
    <div className="pq-slots" aria-hidden="true">
      <div className="pq-slot-row">
        {Array.from({ length: cells }, (_, i) => (
          <span
            key={i}
            className={`pq-slot${i < v.used ? ' on' : ''}${i >= v.room ? ' over' : ''}${grows && i === v.used ? ' new' : ''}`}
          >
            {grows && i === v.used ? (q ? '▶' : '+1') : ''}
          </span>
        ))}
        {!q && !(grows && v.used < cells) && (
          <span className={`pq-slot ghost${revealed ? (v.pass ? ' new' : ' no') : ''}`}>
            {revealed ? (v.pass ? '+1' : '×') : '+1?'}
          </span>
        )}
        {q && (
          <span className="pq-queue">
            {Array.from({ length: waiting }, (_, i) => (
              <span
                key={i}
                className={`pq-job${grows && i === 0 ? ' gone' : ''}${revealed && !v.pass && i === 0 ? ' held' : ''}`}
              >
                {!revealed && i === 0 ? '?' : ''}
              </span>
            ))}
            <span className="pq-qlabel">{revealed ? (v.pass ? 'taken' : 'waits') : 'waiting'}</span>
          </span>
        )}
      </div>
      <div className="pq-key">
        <span>
          <i className="pq-sw on" />
          {v.name} <b>{v.used}</b>
        </span>
        <span>
          <i className="pq-sw" />
          {v.limit} <b>{v.room}</b>
        </span>
        {extra.map(([k, x]) => (
          <span key={k}>
            {q && k === q.name && <i className="pq-sw job" />}
            {k} <b>{x}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

function Compare({ v, revealed }) {
  const literal = v.right[0] === v.right[1];
  return (
    <div className="pq-cmp" aria-hidden="true">
      <span className="pq-tok">
        {v.left[0]} <b>{v.left[1]}</b>
      </span>
      <span className="pq-op">{v.op}</span>
      <span className="pq-tok">
        {!literal && `${v.right[0]} `}
        <b>{v.right[1]}</b>
      </span>
      <span className="pq-arrow">→</span>
      <span className={`pq-bool${revealed ? (v.pass ? ' yes' : ' no') : ''}`}>
        {revealed ? String(v.pass) : '?'}
      </span>
    </div>
  );
}

function TypeCheck({ v, revealed }) {
  return (
    <div className="pq-cmp" aria-hidden="true">
      <span className="pq-tok">
        {v.name} <b>{v.value}</b>
      </span>
      <span className="pq-arrow">→</span>
      <span className={`pq-bool${revealed ? (v.pass ? ' no' : ' yes') : ''}`}>
        {revealed ? v.got : '?'}
      </span>
      <span className="pq-op">{revealed ? (v.pass ? '≠' : '=') : 'vs'}</span>
      <span className="pq-tok">
        needs <b>{v.want}</b>
      </span>
    </div>
  );
}

export function SampleVisual({ c, revealed, caption = false }) {
  const v = c.visual;
  // Values the picture doesn't already show, such as a second check's sample.
  const extra = v.type === 'slots' ? c.values.filter(([k]) => k !== v.name && k !== v.limit) : [];
  return (
    <div className="pq-vis" role="img" aria-label={describe(c, revealed)}>
      {caption && (
        <span className="pq-cap" aria-hidden="true">
          Made-up sample
        </span>
      )}
      {v.type === 'slots' ? (
        <Slots v={v} revealed={revealed} extra={extra} />
      ) : v.type === 'type' ? (
        <TypeCheck v={v} revealed={revealed} />
      ) : (
        <Compare v={v} revealed={revealed} />
      )}
    </div>
  );
}

// The second run: the same statement with exactly one value changed. It sits
// apart from the answer above, with its own picture, its outcome once and the
// statements it runs, in order.
export function AltRun({ item, boxRef }) {
  const c = item.cases[1];
  const { name, from, to } = item.change;
  return (
    <section ref={boxRef} className="pq-alt" tabIndex={-1} aria-labelledby="pq-alt-title">
      <h3 id="pq-alt-title">
        What if <code>{name}</code> is <code>{to}</code>?
      </h3>
      <p className="pq-alt-change">
        <code>{name}</code> <span aria-hidden="true">{from} → </span>
        <span className="sr-only">changes from {from} to </span>
        <b>{to}</b>. Everything else stays the same.
      </p>
      <SampleVisual c={c} revealed />
      <p className="pq-alt-out">
        <span>Result</span> <strong>{c.outcome}</strong>
      </p>
      <ol className="pq-steps">
        {c.steps.map((s, i) => (
          <li key={i}>
            {s.code && (
              <>
                <code>{s.code}</code>
                <span aria-hidden="true"> → </span>
                <span className="sr-only">: </span>
              </>
            )}
            <span>{s.code ? s.text : s.text[0].toUpperCase() + s.text.slice(1)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
