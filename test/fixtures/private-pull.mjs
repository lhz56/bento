// A private GitHub response for desktop and device tests. Use only inside a hidden test app.
export function fakePrivatePull({ net }, refuseFirst = false) {
  const sha = 'b'.repeat(40);
  const repo = { private: true };
  const base = 'https://api.github.com/repos/bento-test/shop/';
  const source = 'export const cost = 30;';
  const fetch = net.fetch.bind(net);
  net.fetch = async (url, opts) => {
    if (!/^https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//.test(String(url)))
      return fetch(url, opts);
    if (url === base + 'pulls/4' && refuseFirst) {
      refuseFirst = false;
      return Response.json({}, { status: 404 });
    }
    if (url === base + 'pulls?state=closed&sort=updated&direction=desc&per_page=30')
      return Response.json([
        { number: 5, title: 'Closed with no merge', state: 'closed', merged_at: null },
        {
          number: 4,
          title: 'New delivery cost',
          state: 'closed',
          merged_at: '2026-10-14T16:00:00Z',
        },
        {
          number: 3,
          title: 'A delivery estimate',
          state: 'closed',
          merged_at: '2026-10-12T13:30:00Z',
        },
      ]);
    if (url === base + 'pulls/4')
      return Response.json({
        number: 4,
        merged: true,
        title: 'New delivery cost',
        changed_files: 1,
        additions: 1,
        deletions: 1,
        base: { sha: 'a'.repeat(40), repo },
        head: { sha, repo },
      });
    if (url === base + 'pulls/4/files?per_page=100&page=1')
      return Response.json([
        {
          filename: 'src/cost.js',
          status: 'modified',
          additions: 1,
          deletions: 1,
          patch: '@@ -1 +1 @@\n-export const cost = 20;\n+' + source,
        },
      ]);
    if (url === base + 'git/trees/' + sha + '?recursive=1')
      return Response.json({
        tree: [{ type: 'blob', path: 'src/cost.js', size: source.length, sha: 'c'.repeat(40) }],
      });
    if (url === base + 'git/blobs/' + 'c'.repeat(40))
      return Response.json({ encoding: 'base64', content: btoa(source) });
    throw new Error('Unexpected request');
  };
}
