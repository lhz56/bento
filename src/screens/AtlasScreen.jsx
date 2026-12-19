// A project taken apart (the Atlas), with everything it can do from there: ask, open files, make a path, go back.
import { lazy, Suspense } from 'react';
import { noAI } from '../ai.js';
import {
  answerAboutProject,
  answerFromCode,
  buildLanguage,
  compareWithOthers,
  lessonLanguage,
  planIssue,
} from '../atlas/questions.js';
import { TOUCH, keys } from '../platform.js';
import { detectStack } from '../atlas/analyze.js';
import { aiReady, needsMac, used, WEB } from '../web.js';
import Atlas from '../ui/Atlas.jsx';
import { modelLabel } from '../ui/Side.jsx';

const PullScreen = lazy(() => import('./PullScreen.jsx'));
const LocalChangesScreen = lazy(() => import('./LocalChangesScreen.jsx'));

export default function AtlasScreen({
  api,
  asProject,
  askLesson,
  askRepo,
  atlasKey,
  atlasQ,
  atlases,
  buildContext,
  makePath,
  narrate,
  news,
  onNewsDone,
  reopenAtlas,
  remember,
  openRepo,
  openRepoAt,
  onSetup,
  openCompare,
  openChanges,
  pendingFile,
  phone,
  providers,
  setAtlasQ,
  setPendingFile,
  setViewRaw,
  settings,
  stopReading,
}) {
  const atlas = atlases[atlasKey];
  if (atlas.src.kind === 'changes' && openChanges)
    return (
      <Suspense
        fallback={
          <div className="pull-wait" role="status">
            Reading changes…
          </div>
        }
      >
        <LocalChangesScreen
          key={atlas.src.serial}
          api={api}
          src={atlas.src}
          choose={() => openChanges(undefined, atlas.src.example ? 'auto' : 'edits')}
        />
      </Suspense>
    );
  if (atlas.src.kind === 'pull')
    return (
      <Suspense
        fallback={
          <div className="pull-wait" role="status">
            Opening pull request…
          </div>
        }
      >
        <PullScreen
          key={atlasKey}
          api={api}
          atlas={atlas}
          openRepo={openRepo}
          openRepoAt={openRepoAt}
          onUpdates={() => setViewRaw('explore')}
          initial={pendingFile?.key === atlasKey ? pendingFile : null}
          onReady={() => {
            remember(atlas);
            if (pendingFile?.key === atlasKey) setPendingFile(null);
          }}
          askLesson={askLesson}
          providers={providers}
          settings={settings}
          onSetup={onSetup}
        />
      </Suspense>
    );
  return (
    <Atlas
      key={atlasKey}
      atlas={atlas}
      onChanges={
        atlas.src.kind === 'local' && openChanges
          ? (resume) => openChanges(atlas.src.root, resume ? 'auto' : 'edits')
          : null
      }
      asked={atlasQ?.key === atlas.key ? atlasQ : null}
      onAskedDone={() => setAtlasQ(null)}
      onIdeaInstead={(q) => {
        setAtlasQ(null);
        askLesson(q, { noRoute: true });
      }}
      onMakePath={async (goal) => {
        const id = await makePath(goal);
        if (id) {
          localStorage.setItem('bento.track', id);
          setViewRaw('path');
        }
      }}
      onStopReading={() => stopReading(atlas.key)}
      onBig={() => reopenAtlas(atlas.key, atlas.src, { big: true })}
      initialFile={pendingFile?.key === atlas.key ? pendingFile.path : null}
      initialLine={pendingFile?.key === atlas.key ? pendingFile.line : null}
      initialStep={pendingFile?.key === atlas.key ? pendingFile.step : null}
      searchFiles={(words) =>
        atlas.src.root ? api.atlasSearch(atlas.src.root, words) : Promise.resolve([])
      }
      onInitialFileShown={() => setPendingFile(null)}
      modelLabel={modelLabel(settings.model)}
      readFile={(filePath) =>
        atlas.src.root
          ? api.readFile(atlas.src.root, filePath)
          : Promise.reject(
              new Error(
                atlas.fetchError
                  ? `Couldn’t download the code: ${atlas.fetchError}`
                  : 'Downloading the code… try again in a few seconds.',
              ),
            )
      }
      onAsk={(q, focus) => askRepo(atlas, q, focus)}
      onPlanIssue={
        noAI(providers)
          ? null
          : (issue) =>
              planIssue({
                quick: api.quick,
                model: settings.model,
                level: settings.level,
                atlas,
                issue,
              })
      }
      onOthers={
        providers?.gh
          ? async (filePath, text) => {
              const { question, options } = await compareWithOthers({
                atlas,
                filePath,
                text,
                searchCode: api.ghCode,
                readGitHubFile: api.ghFile,
              });
              askLesson(question, options);
            }
          : null
      }
      onQuick={async (question, history = [], intent) => {
        // the web version with no AI yet: answered from the project's structure (where it starts, what to read first,
        // who calls on whom, what it is) or, for anything else, by searching the code. Counted as which kind of
        // answer it was and how sure, never what was asked.
        if (WEB && !aiReady()) {
          const reply = await answerFromCode({
            atlas,
            question,
            intent,
            readFile: api.readFile,
            search: api.atlasSearch,
            tools: detectStack(atlas.facts)
              .filter((x) => !x.workshop)
              .map((x) => x.name),
          });
          if (reply.intent === 'search') {
            used(reply.found.length ? 'repo-ask' : 'repo-ask-none');
            used('answer-search');
          } else used(`answer-${reply.intent}-${reply.conf || 'likely'}`);
          return reply;
        }
        return answerAboutProject({
          quick: api.quick,
          model: settings.model,
          level: settings.level,
          atlas,
          question,
          history,
          readFile: api.readFile,
          search: api.atlasSearch,
          noAnswer:
            phone || TOUCH
              ? 'No answer this time. Turn it into a full lesson below.'
              : `No answer this time. Try a full lesson (${keys('⌘↵')}).`,
        });
      }}
      onNeedAI={
        WEB
          ? (file) =>
              // (from an open file: the sheet says what an AI adds there, and you come back to that file)
              typeof file === 'string'
                ? needsMac('file', { repo: atlas.src?.full || atlas.name, file })
                : needsMac('quick', { repo: atlas.src?.full || atlas.name })
          : null
      }
      onExplainFile={(p, text) =>
        askLesson(`Explain ${p}`, {
          mode: 'code',
          context: { code: text, path: p, repo: atlas.name, repoKey: atlas.key },
          lang: /\.py$/.test(p) ? 'python' : 'javascript',
        })
      }
      onFeature={async (question) =>
        askLesson(question, {
          mode: 'feature',
          context: await buildContext(asProject(atlas), question),
          lang: lessonLanguage(atlas.facts),
        })
      }
      news={news}
      onNewsDone={onNewsDone}
      onRefresh={async () => {
        onNewsDone?.();
        if (atlas.src.kind === 'github') await api.atlasRefresh(atlas.src.full);
        else await api.cachePut(atlas.key, null);
        reopenAtlas(
          atlas.key,
          atlas.src.kind === 'github' ? { kind: 'github', full: atlas.src.full } : atlas.src,
        );
      }}
      onBuild={(mini) =>
        askLesson(mini, {
          mode: 'build',
          lang: buildLanguage(atlas.facts),
          context: {
            inspired: atlas.name,
            gist: atlas.narr?.gist?.one,
            repoKey: atlas.key,
            repo: atlas.name,
          },
        })
      }
      onCompare={() => openCompare(atlas.key)}
      onFork={() => api.ghFork(atlas.src.full)}
      onOpenUrl={(u) => api.openExternal(u)}
      onRetry={() => (atlas.facts ? narrate(atlas.key) : reopenAtlas(atlas.key, atlas.src))}
      onOpenRepo={(full) => openRepo(full)}
    />
  );
}
