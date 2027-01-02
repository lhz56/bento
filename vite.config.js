import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { safeFetch } = createRequire(import.meta.url)('./electron/netfetch.cjs');

// In development the page comes from Vite, so lesson code's web requests (/__net) are answered here,
// the same way electron/main.cjs answers them in the app.
const devNet = {
  name: 'bento-dev-net',
  configureServer(server) {
    server.middlewares.use('/__net', async (req, res) => {
      const u = new URL(req.url, 'http://x');
      const target = u.searchParams.get('u') || '';
      const send = (status, body, type = 'text/plain') => {
        res.setHeader('x-status', String(status));
        res.setHeader('x-content-type', type);
        res.end(body);
      };
      const headers = { 'user-agent': 'Bento (learning app)' };
      for (const [k, v] of Object.entries(req.headers))
        if (k.startsWith('x-h-')) headers[k.slice(4)] = v;
      let body;
      if (!['GET', 'HEAD'].includes(req.method)) {
        body = '';
        for await (const c of req) body += c;
      }
      try {
        const r = await safeFetch(target, { method: req.method, headers, body });
        send(r.status, r.text, r.type);
      } catch (e) {
        send(0, e.message);
      }
    });
  },
};

// The page's Content-Security-Policy (index.html) is the release one. In development the page comes from Vite, which
// needs its inline React-refresh script and its live-reload socket: added here, and only here.
const devCsp = {
  name: 'bento-dev-csp',
  apply: 'serve',
  transformIndexHtml: (html) =>
    html
      .replace("script-src 'self'", "script-src 'self' 'unsafe-inline' 'unsafe-eval'")
      .replace("connect-src 'self'", "connect-src 'self' ws://localhost:5199")
      .replace("worker-src 'self'", "worker-src 'self' blob:"),
};

// The web version (src/web.js, takeitapart.app/try) reads a featured project's files and searches repos straight from
// GitHub, so its page may also connect there; and a lesson's web page runs in a sandboxed frame of its own (public/web-play.html). Only that build gets this.
const WEB = process.env.VITE_BENTO_WEB === '1';
const WEB_HEAD = `<title>Bento: take software apart</title>
    <meta name="description" content="Paste any GitHub link and see how the app works: one picture of the whole thing, its parts in plain words, its real code, and lessons that run. Free, nothing to install." />
    <meta property="og:title" content="Take any app apart" />
    <meta property="og:description" content="Paste a GitHub link and see how it works, right in your browser." />
    <meta property="og:image" content="https://takeitapart.app/media/social.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta property="og:url" content="https://takeitapart.app/try/" />
    <meta property="og:site_name" content="Bento" />
    <link rel="canonical" href="https://takeitapart.app/try/" />
    <script type="application/ld+json">{"@context": "https://schema.org", "@type": "WebApplication", "name": "Bento in your browser", "url": "https://takeitapart.app/try/", "isPartOf": {"@id": "https://takeitapart.app/#site"}, "applicationCategory": "EducationalApplication", "operatingSystem": "Any modern web browser", "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"}, "isAccessibleForFree": true, "description": "Paste any public GitHub link and see how the app works: one picture of the whole app, its parts and tools in plain words, its real code, and lessons that run in the page. Nothing to install."}</script>
    <meta name="referrer" content="strict-origin-when-cross-origin" />
    <meta name="theme-color" content="#fbf8f3" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="#18171b" media="(prefers-color-scheme: dark)" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="Bento" />
    <meta name="apple-mobile-web-app-status-bar-style" content="default" />
    <link rel="apple-touch-icon" href="./icons/apple-touch-icon.png" />
    <link rel="icon" type="image/png" href="./icons/apple-touch-icon.png" />
    <link rel="manifest" href="./web.webmanifest" />`;
const webCsp = {
  name: 'bento-web-csp',
  apply: 'build',
  transformIndexHtml: (html) =>
    WEB
      ? html
          .replace(
            "connect-src 'self'",
            "connect-src 'self' https://raw.githubusercontent.com https://api.github.com https://data.jsdelivr.com https://cdn.jsdelivr.net https://openrouter.ai https://qpuocdtzpmfomyjhvksl.supabase.co https://en.wikipedia.org",
          )
          .replace('frame-src play: city:', "frame-src 'self'")
          // it can sit on a phone's Home Screen like an app, and looks right when its link is shared
          .replace('<title>Bento</title>', WEB_HEAD)
      : html,
};

// Someone new on a phone sees the first screen while the app is still on its way: it's in the page (made by
// scripts/build-first-paint.mjs), above the app's own styles so it doesn't wait for them. public/first.js shows it.
const firstPaint = {
  name: 'bento-first-paint',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (html) => {
      const file = new URL('./src/web/first-paint.html', import.meta.url);
      if (!WEB || !fs.existsSync(file)) return html;
      const styles = html.match(/<link rel="stylesheet"[^>]*>/g) || [];
      const bare = styles.reduce((h, s) => h.replace(s, ''), html);
      return bare.replace(
        '<div id="root">',
        () =>
          `${fs.readFileSync(file, 'utf8')}    <script src="./first.js"></script>\n    ${styles.join('')}\n    <div id="root">`,
      );
    },
  },
};

// Your projects (electron/ipc/city.cjs): the engine and page the plugin has too, beside the app's own page
const city = {
  name: 'bento-city',
  apply: 'build',
  async closeBundle() {
    if (WEB) return;
    const { buildTo } = await import('./plugin/build.mjs');
    await buildTo(fileURLToPath(new URL('./dist/city', import.meta.url)));
  },
};

// A finger has no hover. On an iPhone or iPad a tapped button takes its :hover look and keeps it until you tap
// something else, so every :hover rule only counts where there's a pointer that hovers (a Mac's mouse or trackpad).
// (A rule that also names another state, like `.alt:hover, .alt.on`, keeps that state everywhere.)
const hoverWhereHover = {
  postcssPlugin: 'bento-hover-where-hover',
  Once(root, { AtRule }) {
    root.walkRules((rule) => {
      if (!rule.selector.includes(':hover')) return;
      for (let p = rule.parent; p; p = p.parent)
        if (p.type === 'atrule' && (/keyframes/.test(p.name) || /hover:\s*hover/.test(p.params)))
          return;
      const hov = rule.selectors.filter((s) => s.includes(':hover')),
        rest = rule.selectors.filter((s) => !s.includes(':hover'));
      const only = new AtRule({ name: 'media', params: '(hover: hover)' });
      only.append(rule.clone({ selectors: hov }));
      rule.after(only);
      if (rest.length) rule.selectors = rest;
      else rule.remove();
    });
  },
};

export default defineConfig({
  plugins: [react(), devNet, devCsp, webCsp, firstPaint, city],
  css: { postcss: { plugins: [hoverWhereHover] } },
  base: './',
  server: { port: 5199, strictPort: true },
  worker: { format: 'es' },
  build: {
    target: 'esnext',
    outDir: WEB ? 'dist-web' : 'dist',
    emptyOutDir: true,
    license: { fileName: 'THIRD-PARTY-LICENSES.md' },
  },
  optimizeDeps: { exclude: ['pyodide'] },
});
