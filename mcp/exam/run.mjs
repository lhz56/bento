// asks a Bento connector every question: node run.mjs <url> <out.json>
import fs from 'node:fs';
const [url, out] = process.argv.slice(2);
const repos = fs.readFileSync('repos.txt', 'utf8').trim().split('\n');
const L = (f) =>
  fs
    .readFileSync(f, 'utf8')
    .trim()
    .split('\n')
    .map((l) => l.split('|'));
const Q = [
  ...L('where.txt').map(([repo, question]) => ({
    k: 'where',
    repo,
    name: 'where_to_change',
    args: { repo, question, eli5: false },
  })),
  ...L('uses.txt').map(([repo, x]) => ({
    k: 'uses',
    repo,
    x,
    name: 'where_to_change',
    args: { repo, question: `who uses ${x}`, eli5: false },
  })),
  ...repos.map((repo) => ({ k: 'apart', repo, name: 'take_apart', args: { repo, eli5: true } })),
];
const ans = new Array(Q.length);
let n = 0;
await Promise.all(
  Array.from({ length: 5 }, async () => {
    while (n < Q.length) {
      const i = n++;
      const q = Q[i];
      const t = Date.now();
      const r = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: q.name, arguments: q.args },
        }),
      })
        .then((r) => r.json())
        .catch((e) => ({ error: { message: String(e) } }));
      ans[i] = {
        ...q,
        ms: Date.now() - t,
        text: r.result?.content?.[0]?.text || r.error?.message,
        data: r.result?.structuredContent,
        err: !!r.result?.isError || !!r.error,
      };
    }
  }),
);
fs.writeFileSync(out, JSON.stringify(ans));
console.log(ans.length, 'asked;', ans.filter((a) => a.err).length, 'errors');
