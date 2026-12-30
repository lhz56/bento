// bento:// links, from the "Open in Bento" bookmark or another app: a GitHub repo or file, any website, or a question.
// The link listener is set up once, but always calls the newest handlers (askLesson, for one, changes with settings).
import { useEffect, useRef } from 'react';
import { api } from '../bridge.js';
import { parseBlob, parseRepo, parseSite } from '../ui/Explore.jsx';

export default function useDeepLinks({ askLesson, openRepo, openRepoAt, openSite, openCity }) {
  const handlers = useRef({ askLesson, openRepo, openRepoAt, openSite, openCity });
  handlers.current = { askLesson, openRepo, openRepoAt, openSite, openCity };
  useEffect(() => {
    const go = (url) => {
      const latest = handlers.current;
      let linkUrl;
      try {
        linkUrl = new URL(url);
      } catch {
        return;
      }
      const what = linkUrl.searchParams.get('u') || linkUrl.searchParams.get('url') || '';
      // from Bento's plugin: one of your own projects, at one change
      if (linkUrl.hostname === 'project') {
        const at = /^\/([a-z0-9-]{6,60})(\/\d{1,6})?$/.exec(linkUrl.pathname);
        return latest.openCity?.(at ? `/p/${at[1]}${at[2] || ''}` : '/');
      }
      const question = linkUrl.searchParams.get('q');
      if (linkUrl.hostname === 'ask' && question)
        return latest.askLesson(question.slice(0, 500), {});
      const blob = parseBlob(what);
      if (blob) return latest.openRepoAt(blob.full, blob.path);
      const repo = parseRepo(what);
      if (repo) return latest.openRepo(repo);
      const site = parseSite(what);
      if (site) return latest.openSite(site);
    };
    api.pendingLink?.().then((u) => u && go(u));
    return api.onDeepLink?.(go);
  }, []);
}
