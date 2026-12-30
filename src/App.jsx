// Bento's app: the state every screen shares (from the hooks in src/hooks/) and which screen is showing. The work
// happens in the hooks and the screens; this file wires them together.
import { noteLearning } from './learner.js';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';

import { noAI } from './ai.js';
import { api } from './bridge.js';
import { useT, t } from './i18n.js';
import { SAMPLES, parseJSONLoose } from './lesson.js';
import { loadPacks, savePacks, validatePack, applyPacks } from './packs.js';
import { keys, TOUCH } from './platform.js';
import { addWord } from './progress.js';
import { PRE, loadPrebuilt } from './prebuilt.js'; // lessons that ship already written, loaded just after the first screen
import { SKILLS } from './skills.js';
import { load, readPreference, save } from './store.js';
import { WEB, needsMac, setLessonFinder, used } from './web.js';
import HOW from './how-index.json';
import { looseBuiltins, nearestBuiltins } from './findProject.js';
import { DESIGNS } from './designs.js';
import { IDEA_NAMES, PUZZLE_NAMES } from '../scripts/pages/names.mjs';

// lessons to offer when a question matches none (the web version with no AI): a clever idea, a simulation, a classic
const TRY_THESE = [
  'Why Spotify made shuffle less random',
  'Phantom traffic jams',
  'Binary search trees',
];

import {
  useAgentBridge,
  useAtlasQuestions,
  useConnections,
  useDeepLinks,
  useExplanations,
  useFallbackNotice,
  useFileDrop,
  useLearningPath,
  useLessons,
  useLibrary,
  useNavigation,
  usePersistence,
  useProgressSummary,
  useQuestionRouting,
  useScriptHooks,
  useSettings,
  useShortcuts,
  useStarters,
  useYourProjects,
  RACE_LESSONS,
  settle,
} from './hooks/index.js';

import LessonScreen from './screens/LessonScreen.jsx';

import Coach from './ui/Coach.jsx';
import Explore from './ui/Explore.jsx';
import FindBar from './ui/FindBar.jsx';
import Home from './ui/Home.jsx';
import WebStart from './ui/WebStart.jsx';
import { toyAsked, toyNamed } from './atlas/toys.js';
import Showcase, { firstVisit } from './ui/Showcase.jsx';
import { dailyAt, dailyNo, streakOf } from './daily.js';
import { allPuzzles, puzzleById } from './puzzles.js';
import { IDEAS, ideaById } from './ideas.js';
import { DailyCard } from './ui/Daily.jsx';
import useWebStart from './hooks/useWebStart.js';
import Icon from './ui/Icons.jsx';
import Ideas from './ui/Ideas.jsx';
import KeySheet from './ui/KeySheet.jsx';
// (the Mac's welcome: never shown on the web, so it loads only when it's needed)
const Onboarding = lazy(() => import('./ui/Onboarding.jsx'));
// The screens nobody sees first come in when they're opened, so the first one shows sooner (and, once it has, in the
// background: by the time one is opened it's usually here)
const SCREENS = {
  AtlasScreen: () => import('./screens/AtlasScreen.jsx'),
  CityScreen: () => import('./screens/CityScreen.jsx'),
  Compare: () => import('./ui/Compare.jsx'),
  Path: () => import('./ui/Path.jsx'),
  Playgrounds: () => import('./ui/Playgrounds.jsx'),
  Puzzles: () => import('./ui/Puzzles.jsx'),
  Settings: () => import('./ui/Settings.jsx'),
  Site: () => import('./ui/Site.jsx'),
  SkillMap: () => import('./ui/SkillMap.jsx'),
  Words: () => import('./ui/Words.jsx'),
};
// (a link straight to a project, or to a puzzle: its screen is fetched now, alongside everything else, never after)
if (typeof location !== 'undefined') {
  const link = location.search + location.hash;
  if (/[?#&]repo=/.test(link)) SCREENS.AtlasScreen().catch(() => {});
  if (/[?&](daily|puzzle|design)=/.test(link)) SCREENS.Puzzles().catch(() => {});
}
const AtlasScreen = lazy(SCREENS.AtlasScreen);
const CityScreen = lazy(SCREENS.CityScreen);
const Compare = lazy(SCREENS.Compare);
const Path = lazy(SCREENS.Path);
const Playgrounds = lazy(SCREENS.Playgrounds);
const Puzzles = lazy(SCREENS.Puzzles);
const Settings = lazy(SCREENS.Settings);
const AgentSetup = lazy(() => SCREENS.Settings().then((m) => ({ default: m.AgentSetup })));
const Site = lazy(SCREENS.Site);
const SkillMap = lazy(SCREENS.SkillMap);
const Words = lazy(SCREENS.Words);
if (typeof window !== 'undefined')
  setTimeout(() => {
    const later = window.requestIdleCallback || ((f) => setTimeout(f, 200));
    later(() => Object.values(SCREENS).forEach((get) => get().catch(() => {})));
  }, 1500);
import Palette from './ui/Palette.jsx';
import { useNarrow, TopBar, TabBar, isRoot, noteScroll } from './ui/Phone.jsx';
import { Sidebar, groupOf, rememberTab } from './ui/Side.jsx';

// how much you learned each day (lessons + new words), for the activity grid on Home
const activityByDay = (ls, words = {}) => {
  const byDay = {};
  const add = (t) => {
    if (!t) return;
    const k = new Date(t).toDateString();
    byDay[k] = (byDay[k] || 0) + 1;
  };
  ls.forEach((l) => !l.builtin && l.status === 'done' && add(l.createdAt));
  Object.values(words).forEach((w) => add(w.at));
  return byDay;
};
// (a design a sent link asked for: Practice opens it once)
const webOpen = { design: null };

export default function App() {
  const [lessons, setLessons] = useState(
    () => /** @type {import('./types/lesson').Lesson[]} */ (settle(load('bento.lessons', []))),
  );
  // (the web version starts on apps to take apart; the very first visit, on the box to paste your own into, with a
  // few to open in one press and the demo beside them: Showcase.firstVisit)
  const [first] = useState(() => WEB && firstVisit());
  // (a walkthrough to open at once: from a link, /try/?play=song, or from Explore)
  const [play, setPlay] = useState(() =>
    WEB ? toyNamed(new URLSearchParams(location.search).get('play')) : null,
  );
  const [view, setViewRaw] = useState(WEB && !first && !play ? 'explore' : 'home');
  const { setSettings, setSettingsRaw, settings } = useSettings();
  const [progress, setProgress] = useState(() =>
    load('bento.progress', { concepts: {}, coins: 5 }),
  );
  const { providers, providersRef, pyReady, setProviders, user } = useConnections();
  // AI turned off or on again in Settings: the Mac now counts its AIs differently, so look again (useSettings has
  // already told it, a step earlier in this same update)
  const offKey = `${!!settings.noAI} ${(settings.aiOffIds || []).join()}`; // (all AI off, or one of them)
  const noAIWas = useRef(offKey);
  useEffect(() => {
    if (noAIWas.current === offKey) return;
    noAIWas.current = offKey;
    api
      .providers()
      .then(setProviders)
      .catch(() => setProviders({ scanFailed: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- looks again only when AI is turned off or on
  }, [offKey]);
  const [repos, setRepos] = useState(null);
  const [repoNews, setRepoNews] = useState({}); // the web version: what changed in a project since you last took it apart
  const [project, setProjectRaw] = useState(null);
  useT(); // re-render when the interface's own words arrive in your language
  const [playTab, setPlayTab] = useState('sql');
  // content packs other people wrote: their puzzles, ideas and paths join the built-in ones
  const [packs, setPacksRaw] = useState(loadPacks);
  const setPacks = (fn) =>
    setPacksRaw((p) => {
      const n = typeof fn === 'function' ? fn(p) : fn;
      savePacks(n);
      return n;
    });
  const packStuff = useMemo(() => applyPacks(packs), [packs]);
  const [pal, setPal] = useState(false);
  // a phone: tabs at the bottom, Back at the top, and the sidebar slides over from the left (Phone.jsx)
  const phone = useNarrow();
  const [drawer, setDrawer] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [pane, setPane] = useState('story'); // a lesson on a phone: its story, or its code and what it does
  const [showSettings, setShowSettings] = useState(/** @type {boolean | 'agent'} */ (false));
  const [showKeys, setShowKeys] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const { fellBack, setFellBack } = useFallbackNotice();
  const [pair, setPair] = useState([null, null]);
  // a phone or iPad uses the Mac's AIs, which the Mac already set up: no welcome there
  // and on the web there's no AI to set up: straight in
  const [onb, setOnb] = useState(() =>
    WEB || api.remote || load('bento.settings', {}).onboarded ? null : 0,
  );
  const [pop, setPop] = useState(null);
  // the sidebar can close (⌘\ or its button) to give the page the whole window
  const [sideOpen, setSideOpen] = useState(() => load('bento.side', true));
  useEffect(() => save('bento.side', sideOpen), [sideOpen]);
  // an iPad held upright (or any window under 1000px wide): a lesson or a project gets the whole width, and the sidebar
  // comes back with its button, until you go somewhere else
  const [wide, setWide] = useState(() => innerWidth >= 1000);
  useEffect(() => {
    const fit = () => setWide(innerWidth >= 1000);
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, []);
  const [peek, setPeek] = useState(false);
  useEffect(() => setPeek(false), [view]);
  const cramped = !wide && (view === 'lesson' || view === 'atlas');
  const sideShown = sideOpen && (!cramped || peek);
  const [show, setShow] = useState(false); // the web version's demo
  const desk = useRef(null);
  // the latest progress, for things that read it at the moment they run (what a new lesson knows about you)
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const cancels = useRef(new Map());

  const lib = useLibrary({
    api,
    settings,
    setProgress,
    setProjectRaw,
    setViewRaw,
    getProviders: () => providersRef.current,
  });
  const {
    atlases,
    atlasKey,
    setAtlasKey,
    projects,
    setProjects,
    sites,
    setSites,
    siteKey,
    setSiteKey,
    stopReading,
    asProject,
    narrate,
    openAtlas,
    reopenAtlas,
    openRepo,
    openRepoAt,
    openSite,
    openFolderAtlas,
    openChanges,
    openProject,
    showAtlas,
    setProject,
    ensureProject,
    pendingFile,
    setPendingFile,
    findWild,
  } = lib;
  const [preReady, setPreReady] = useState(PRE.ready);
  useEffect(() => {
    loadPrebuilt().then(
      () => setPreReady(true),
      () => {},
    );
  }, []);
  // Startup timing: the first screen is drawn and what was saved on disk has been read, so it's ready for input.
  // scripts/measure-startup.mjs reads "bento:interactive" (on the frame after both).
  useEffect(() => {
    performance.mark('bento:rendered');
    const disk = api.storeGet ? api.storeGet().catch(() => null) : Promise.resolve(null);
    disk.then(() =>
      requestAnimationFrame(() => setTimeout(() => performance.mark('bento:interactive'), 0)),
    );
  }, []);
  const { lessonsRef, restoreBackup, saveTrouble, setSaveTrouble } = usePersistence({
    cancels,
    lessons,
    progress,
    setLessons,
    setOnb,
    setProgress,
    setProjects,
    setSettingsRaw,
  });
  const knownWordSet = useMemo(() => new Set(Object.keys(progress.words || {})), [progress.words]);

  const {
    askLesson,
    award,
    current,
    currentId,
    linkRange,
    onPuzzleResult,
    openLesson,
    openPuzzle,
    openRound,
    openSim,
    patch,
    reopened,
    standIn,
    setStandIn,
    setCurrentId,
    setLinkRange,
    setPuzzleCode,
    setReopened,
    setStepSel,
    stepSel,
  } = useLessons({
    cancels,
    desk,
    lessons,
    lessonsRef,
    preReady,
    progressRef,
    providersRef,
    setLessons,
    setPop,
    setProgress,
    setViewRaw,
    settings,
  });

  const yours = useYourProjects({ view, setViewRaw });
  useDeepLinks({ askLesson, openRepo, openRepoAt, openSite, openCity: yours.open });
  const { altFor, altModel, newScratch, openDaily, readIdea } = useStarters({
    askLesson,
    cancels,
    lessons,
    openLesson,
    progress,
    providers,
    setCurrentId,
    setLessons,
    setProgress,
    setStepSel,
    setViewRaw,
    settings,
  });
  const { goStop, makePath, pathOf, readyFor, startStop, trailBar } = useLearningPath({
    askLesson,
    lessons,
    openLesson,
    openSite,
    packStuff,
    progress,
    providers,
    readIdea,
    setPlayTab,
    setProgress,
    setViewRaw,
    settings,
    view,
  });
  useEffect(() => {
    rememberTab(view);
  }, [view]);
  const { builtins, mastery, readIds, skyDots, today } = useProgressSummary({
    goStop,
    lessons,
    openDaily,
    openLesson,
    openPuzzle,
    openSim,
    packStuff,
    progress,
    readIdea,
    setViewRaw,
    startStop,
  });
  // the web version with no AI: a question is answered with the nearest lessons that ship with Bento (the ones above,
  // plus the clever ideas already written), so asking never ends at a closed door
  if (WEB) {
    const ready = [
      ...builtins,
      ...(!settings.voice || settings.voice === 'English'
        ? IDEAS.filter((i) => PRE.ideas[i.id]).map((i) => ({
            label: i.title,
            // (and the name its page on the site has: "Bloom filter" is how people ask for it)
            alt: IDEA_NAMES[i.id]?.[1],
            find: `${i.title} ${i.hook || ''} ${(i.concepts || []).join(' ')} ${i.company || ''} ${IDEA_NAMES[i.id]?.[1] || ''}`,
            hint: 'clever idea',
            run: () => readIdea(i),
          }))
        : []),
      // the puzzles (each one an algorithm with its own page: "Binary search") and the system designs
      ...allPuzzles().map((pz) => ({
        label: pz.title,
        alt: PUZZLE_NAMES[pz.id]?.[1],
        find: `${pz.title} ${PUZZLE_NAMES[pz.id]?.[1] || ''} ${pz.hook || ''}`,
        hint: 'puzzle',
        run: () => openPuzzle(pz),
      })),
      ...DESIGNS.map((d) => ({
        label: `Design ${d.title}`,
        alt: d.like,
        find: `${d.title} ${d.like} ${d.hook} ${d.prompt} system design`,
        hint: 'system design',
        run: () => {
          webOpen.design = d.id;
          setViewRaw('puzzles');
        },
      })),
      // how a well-known project works, written by hand on the site: offered, never opened for you (a new tab)
      ...(!settings.voice || settings.voice === 'English'
        ? HOW.map((h) => ({
            label: `How ${h.name} works`,
            alt: h.repo,
            find: `${h.name} ${h.repo} ${h.kind} ${h.find}`,
            hint: 'explained, no AI',
            away: true,
            run: () => {
              used('how-open');
              const url = `/how/${h.slug}/`;
              if (!window.open(url, '_blank', 'noopener')) location.href = url;
            },
          }))
        : []),
    ];
    setLessonFinder(
      (q) => {
        // (a lesson that opens right here before a page on the site)
        // (nothing near by the strict rule: the lessons about its topic, marked loose so Wikipedia is asked too)
        const strict = nearestBuiltins(q, ready);
        const near = strict.length
          ? strict
          : looseBuiltins(q, ready).map((x) => ({ ...x, loose: true }));
        const away = (x) => /** @type {{ away?: boolean }} */ (x).away;
        // (a walkthrough of just that comes first, and opens by itself)
        const toy = toyAsked(q);
        const run = () => {
          setPlay(toy.full);
          setViewRaw('home');
        };
        return [
          ...(toy ? [{ label: toy.head, hint: 'walkthrough', exact: true, play: true, run }] : []),
          ...near.filter((x) => !away(x)),
          ...near.filter(away),
        ];
      },
      // (and for a question none of them is about: three that show what a lesson is, one of each kind)
      () => TRY_THESE.map((label) => ready.find((b) => b.label === label)).filter(Boolean),
    );
  }
  const {
    atlasQ,
    buildContext,
    cancelFinding,
    choice,
    finding,
    goToProject,
    onAsk,
    recentProject,
    setAtlasQ,
    setChoice,
    setRecent,
  } = useQuestionRouting({
    askLesson,
    atlasKey,
    builtins,
    openAtlas,
    openProject,
    project,
    projects,
    view,
  });
  // change what's saved about one interview round (`change` gets the record as it is, and returns the fields to set)
  const patchRound = (round, change) =>
    setProgress((p) => {
      const r = p.rounds?.[round.id] || {};
      return { ...p, rounds: { ...(p.rounds || {}), [round.id]: { ...r, ...change(r) } } };
    });
  // takeitapart.app/try: back from connecting an AI, or opened from a shared link
  // (the web version) a project you came back to opens with what has changed in it since
  const openYours = (full, n) => {
    setRepoNews((m) => ({ ...m, [full]: n }));
    openRepo(full);
  };
  const { notice: webNotice, opening } = useWebStart({
    askLesson,
    openRepo,
    openRepoAt,
    openDaily: (n) => {
      // (a reminder's link says "today": whichever puzzle that is on the day it's pressed)
      const sent = n === 'today' ? dailyAt() : dailyNo(n);
      if (sent) openPuzzle(sent.puzzle);
    },
    openDesign: (id) => {
      webOpen.design = id;
      setViewRaw('puzzles');
    },
    openPuzzleId: (id) => {
      const puzzle = puzzleById(id);
      if (puzzle) openPuzzle(puzzle);
    },
    openIdeaId: (id) => {
      if (ideaById[id]) readIdea(ideaById[id]);
    },
    refreshProviders: () => api.providers().then(setProviders),
  });
  const setView = (v) => {
    if (v === 'bug') {
      openDaily();
      return;
    }
    setViewRaw(v);
  };

  const { explainSelection, onTerm, onTry, sel } = useExplanations({
    atlasKey,
    atlases,
    current,
    desk,
    phone,
    setPane,
    setPop,
    settings,
    view,
  });

  const { dropping } = useFileDrop({
    askLesson,
    openAtlas,
    setCurrentId,
    setLessons,
    setStepSel,
    setViewRaw,
  });

  useShortcuts({
    desk,
    openFolderAtlas,
    reviewChanges: openChanges
      ? () => {
          if (document.querySelector('[aria-modal="true"]')) return;
          const refresh = document.getElementById('refresh-review');
          if (refresh) refresh.click();
          else lib.reviewAgain();
        }
      : null,
    setFindOpen,
    setLinkRange,
    setOnb,
    setPal,
    setPop,
    setShowKeys,
    setShowSettings,
    setSideOpen,
    setViewRaw,
    view,
  });

  const loadRepos = () => {
    if (repos === null && providers?.gh)
      api
        .ghRepos()
        .then(setRepos)
        .catch(() => setRepos([]));
    else if (!providers?.gh) setRepos([]);
  };

  const { goBack, page, phoneTitle } = useNavigation({
    atlasKey,
    atlases,
    current,
    currentId,
    drawer,
    phone,
    setAtlasKey,
    setCurrentId,
    setDrawer,
    setPane,
    setScrolled,
    setSiteKey,
    setView,
    setViewRaw,
    siteKey,
    view,
  });
  const [article, setArticle] = useState(() => !!readPreference('bento.article'));
  const [runs, setRuns] = useState({});
  const { noteFlash, runWaits } = useAgentBridge({
    atlasKey,
    current,
    desk,
    showChanges: lib.showChanges,
    setOnb,
    openLesson,
    patch,
    runs,
    setLinkRange,
    setPal,
    setShowSettings,
    view,
  });
  useScriptHooks({ askLesson, openLesson, readIdea });

  const { askRepo, compareAsk, openCompare } = useAtlasQuestions({
    askLesson,
    projects,
    setPair,
    setViewRaw,
  });

  const streaming = current?.status === 'streaming';
  return (
    <div
      className={`app ${isRoot(view) ? 'at-root' : 'at-detail'} ${phone ? `phone ${drawer ? 'drawer-open' : ''}` : sideShown ? '' : 'side-closed'}`}
    >
      {phone && (
        <TopBar
          view={view}
          title={phoneTitle}
          onBack={goBack}
          onMenu={() => setDrawer(true)}
          onSearch={() => setPal(true)}
          setView={setView}
          scrolled={scrolled}
          seg={
            view === 'lesson' &&
            current &&
            !(article && current.code && current.lang !== 'html' && !current.steps?.length)
              ? {
                  value: pane,
                  options: [
                    ['story', t('Lesson')],
                    ['code', current.lang === 'html' ? t('Page') : t('Code')],
                  ],
                  onChange: setPane,
                }
              : null
          }
        />
      )}
      {phone && (
        <div
          className={`pveil ${drawer ? 'on' : ''}`}
          onClick={() => setDrawer(false)}
          aria-hidden="true"
        />
      )}
      {saveTrouble && (
        <div className="save-trouble" role="alert">
          <b>
            {saveTrouble === 'ENOSPC'
              ? 'Your disk is full, so Bento can’t save.'
              : 'Bento can’t save your work right now.'}
          </b>
          <span>
            {saveTrouble === 'ENOSPC'
              ? 'Free up some space. Nothing is lost while Bento stays open, and it saves again by itself.'
              : 'Nothing is lost while Bento stays open. It keeps trying, and Settings → Back up… saves a copy anywhere you like.'}
          </span>
          <button className="ib" aria-label="Dismiss" onClick={() => setSaveTrouble(null)}>
            ✕
          </button>
        </div>
      )}
      <a
        className="skip"
        href="#content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('content')?.focus();
        }}
      >
        Skip to the main area
      </a>
      <Sidebar
        onClose={() => (phone ? setDrawer(false) : cramped ? setPeek(false) : setSideOpen(false))}
        closed={phone ? !drawer : !sideShown}
        view={view}
        setView={setView}
        lessons={lessons}
        current={currentId}
        onOpen={openLesson}
        onNew={() => setViewRaw('home')}
        projects={projects}
        atlasKey={view === 'atlas' ? atlasKey : null}
        atlases={atlases}
        onOpenProject={(p) => showAtlas(p.key)}
        onForgetProject={(k) => setProjects((ps) => ps.filter((p) => p.key !== k))}
        onDelete={(id) => {
          cancels.current.get(id)?.();
          setLessons((ls) => ls.filter((l) => l.id !== id));
          if (id === currentId) setViewRaw('home');
        }}
        settings={settings}
        setSettings={setSettings}
        providers={providers}
        user={user}
        progress={progress}
        onSetup={() => (WEB ? needsMac('connect') : setOnb(1))}
        onSettings={() => {
          setShowSettings(true);
          setDrawer(false);
        }}
        siteKey={siteKey}
        yours={yours.dot}
      />
      {/* (the tips point at a Mac's controls, often on the other side of a phone's Lesson | Code switch) */}
      {onb == null && !phone && view === 'lesson' && current && (
        <Coach
          key="lesson"
          screen="lesson"
          ready={!streaming && !!current.code && current.lang !== 'html'}
        />
      )}
      {onb == null && !phone && view === 'atlas' && (
        <Coach key="atlas" screen="atlas" ready={!!atlases[atlasKey]?.facts} />
      )}
      {dropping && (
        <div className="drop-veil">
          <div className="drop-card">
            <span>⤓</span>
            <b>Drop to take it apart</b>
            <i>
              A folder becomes a picture of the project. A code file gets explained line by line.
            </i>
          </div>
        </div>
      )}
      {showKeys && <KeySheet onClose={() => setShowKeys(false)} />}
      {fellBack && (
        <div className="fellback" role="status">
          {fellBack.from} couldn’t answer, so {fellBack.to} did (its plan pays).{' '}
          <button className="link small" onClick={() => setFellBack(null)}>
            OK
          </button>
        </div>
      )}
      {findOpen && <FindBar onClose={() => setFindOpen(false)} />}
      <Suspense fallback={null}>
        {showSettings === 'agent' && (
          <AgentSetup
            model={settings.model}
            providers={providers}
            onClose={() => setShowSettings(false)}
          />
        )}
        {showSettings === true && (
          <Settings
            onForget={() => setProgress((p) => ({ ...p, learner: {} }))}
            settings={settings}
            setSettings={setSettings}
            providers={providers}
            onClose={() => setShowSettings(false)}
            onSetup={() => {
              setShowSettings(false);
              if (WEB) needsMac('connect');
              else setOnb(1);
            }}
            onOpenData={() => api.openData?.()}
            packs={packs}
            onRemovePack={(id) => setPacks((ps) => ps.filter((p) => p.id !== id))}
            onAddPack={(json) => {
              const { errors, pack } = validatePack(json);
              if (errors.length) return { errors };
              setPacks((ps) => [...ps.filter((p) => p.id !== pack.id), pack]);
              return { pack };
            }}
            onBackup={() => api.backupSave?.()}
            onRestore={async () => {
              const d = await api.backupLoad?.();
              return d ? restoreBackup(d) : null;
            }}
            onReplayOnboarding={() => {
              setShowSettings(false);
              setOnb(0);
            }}
            wordsCount={Object.keys(progress.words || {}).length}
            lessonsCount={lessons.filter((l) => !l.builtin).length}
          />
        )}
      </Suspense>
      {pal && (
        <Palette
          onOpenAt={openRepoAt}
          onOpenSite={openSite}
          onClose={() => setPal(false)}
          lessons={lessons}
          projects={projects}
          words={progress.words || {}}
          actions={[
            ['home', 'Learn: ask anything', <Icon key="home" name="learn" size={15} />],
            ['path', 'Paths: learn it in order', <Icon key="path" name="path" size={15} />],
            ['explore', 'Explore code', <Icon key="explore" name="explore" size={15} />],
            ['ideas', 'Clever ideas', '⬡'],
            [
              'puzzles',
              'Puzzles: LeetCode, from the top down',
              <Icon key="puzzles" name="practice" size={15} />,
            ],
            ['play', 'Playgrounds: SQL, Git and the terminal, designing for a billion', '▦'],
            ['map', 'Your map: everything you know', '✺'],
            ['words', 'Your words', 'Aa'],
            ['bug', 'Daily bug', '⚑'],
          ]
            .map(([v, label, icon]) => ({ label, icon, run: () => setView(v) }))
            .concat([
              {
                label: 'Settings',
                icon: <Icon name="gear" size={15} />,
                run: () => setShowSettings(true),
              },
              { label: 'Keyboard shortcuts', icon: '?', run: () => setShowKeys(true) },
              {
                label: 'Connections & setup',
                icon: <Icon name="plus" size={15} />,
                run: () => (WEB ? needsMac('connect') : setOnb(1)),
              },
              {
                label: 'Open a folder on this Mac',
                icon: <Icon name="folder" size={15} />,
                run: openFolderAtlas,
              },
              ...(openChanges
                ? [
                    {
                      label: 'Explain my changes',
                      icon: <Icon name="pull" size={15} />,
                      run: () => openChanges(),
                    },
                    {
                      label: 'Review last commit',
                      icon: <Icon name="merge" size={15} />,
                      run: () => openChanges(undefined, 'last_commit'),
                    },
                    ...(lib.recentReview
                      ? [
                          {
                            label: `Review again · ${lib.recentReview.name}`,
                            icon: <Icon name="refresh" size={15} />,
                            run: () => {
                              lib.reviewAgain();
                            },
                          },
                        ]
                      : []),
                    {
                      label: 'Try a sample review',
                      icon: <Icon name="pull" size={15} />,
                      run: lib.reviewExample,
                    },
                    {
                      label: 'Connect your coding agent',
                      icon: <Icon name="gear" size={15} />,
                      run: () => setShowSettings('agent'),
                    },
                  ]
                : []),
              { label: 'Compare two apps', icon: '⇄', run: () => openCompare() },
              { label: 'Scratchpad: write your own code', icon: '✎', run: () => newScratch() },
            ])
            .filter(
              (a) =>
                !(TOUCH && a.label === 'Keyboard shortcuts') &&
                !(api.remote && /^(Connections|Open a folder)/.test(String(a.label))),
            )}
          onAsk={(q) => onAsk(q, {})}
          onOpenRepo={openRepo}
          onLesson={openLesson}
          onProject={(p) => showAtlas(p.key)}
          onIdea={readIdea}
          onWord={() => setViewRaw('words')}
          builtins={builtins}
        />
      )}
      {onb != null && (
        <Suspense fallback={null}>
          <Onboarding
            api={api}
            settings={settings}
            setSettings={setSettings}
            startAt={onb}
            onReview={
              openChanges
                ? async (example) => {
                    if (example) lib.reviewExample();
                    else if (!(await openChanges(undefined, 'auto'))) return;
                    setSettings({ onboarded: true });
                    setOnb(null);
                  }
                : null
            }
            onDone={(go) => {
              setOnb(null);
              if (go === 'sample')
                openLesson(SAMPLES.find((lesson) => lesson.id === 'sample-spiral'));
              else if (['explore', 'ideas', 'path', 'puzzles'].includes(go)) setViewRaw(go);
              else setViewRaw('home');
              api
                .providers()
                .then(setProviders)
                .catch(() => setProviders({ scanFailed: true }));
            }}
          />
        </Suspense>
      )}
      <main
        className={`sheet ${groupOf(view)?.views.length > 1 && groupOf(view).views.some(([v]) => v === view) ? 'has-tabs' : ''}`}
        id="content"
        tabIndex={-1}
        onScrollCapture={
          phone
            ? (e) => {
                const y = /** @type {HTMLElement} */ (e.target)?.scrollTop || 0;
                if (y > 8 !== scrolled) setScrolled(y > 8);
                noteScroll(page, e.currentTarget, e.target);
              }
            : undefined
        }
      >
        <div className="titlebar-drag" />
        <Suspense fallback={null}>
          {!sideShown && (
            <button
              className="side-open"
              onClick={() => {
                setSideOpen(true);
                setPeek(true);
              }}
              aria-label={`${t('Show the sidebar')} (${keys('⌘\\')})`}
              title={`${t('Show the sidebar')}  ${keys('⌘\\')}`}
            >
              <Icon name="sidebar" size={17} />
            </button>
          )}
          {(() => {
            const group = groupOf(view);
            if (!group || group.views.length < 2 || !group.views.some(([v]) => v === view))
              return null;
            return (
              <div className="gtabs">
                <div className="gt-list" role="tablist" aria-label={t(group.label)}>
                  {group.views.map(([id, label]) => (
                    <button
                      key={id}
                      role="tab"
                      aria-selected={view === id}
                      className={view === id ? 'on' : ''}
                      onClick={() => setView(id)}
                    >
                      {t(label)}
                    </button>
                  ))}
                </div>
                {group.extra && (
                  <>
                    <span className="gt-sep" aria-hidden="true" />
                    <button className="gt-extra" onClick={() => setView(group.extra[0])}>
                      ⚑ {t(group.extra[1])}
                      <span className="coins">
                        <i className="coin" />
                        {progress.coins ?? 5}
                      </span>
                    </button>
                  </>
                )}
              </div>
            );
          })()}
          {show && (
            <Showcase
              onDone={() => setShow(false)}
              desk={desk}
              openLesson={openLesson}
              setLessons={setLessons}
              openAtlas={openAtlas}
              openRepo={openRepo}
              setPane={setPane}
              goHome={() => setViewRaw(WEB ? 'explore' : 'home')}
              phone={phone}
            />
          )}
          {webNotice && (
            <div className="web-note" role="status">
              {webNotice}
            </div>
          )}
          {view === 'home' && WEB && (
            <WebStart
              builtins={builtins}
              daily={<DailyCard slim progress={progress} lessons={lessons} onOpen={openPuzzle} />}
              onAsk={onAsk}
              onOpenAt={openRepoAt}
              onOpenRepo={openRepo}
              onOpenSite={openSite}
              onOpenYours={openYours}
              onShow={() => setShow(true)}
              projects={projects}
              first={first}
              play={play}
              onPlayed={() => setPlay(null)}
            />
          )}
          {view === 'home' && !WEB && (
            <Home
              reviewOptions={{
                recent: lib.recentReview,
                again: lib.reviewAgain,
                example: lib.reviewExample,
                agent: api.agent ? () => setShowSettings('agent') : null,
              }}
              builtins={builtins}
              skyDots={skyDots}
              about={recentProject}
              onDropAbout={() => setRecent(null)}
              finding={finding}
              choice={choice}
              onChoose={(g) => {
                const c = choice;
                setChoice(null);
                if (!c) return;
                if (g) goToProject(c.q, { ...c.d, kind: 'go', why: 'chosen', pick: g });
                else askLesson(c.q, { ...c.o, noRoute: true });
              }}
              onCancelFinding={() => {
                const f = finding;
                cancelFinding();
                if (f) askLesson(f.q, {});
              }}
              today={today}
              onMap={() => setViewRaw('map')}
              lit={SKILLS.filter(([id]) => (mastery[id]?.level || 0) >= 2).length}
              onAsk={onAsk}
              settings={settings}
              setSettings={setSettings}
              project={project}
              setProject={setProject}
              onPickFolder={() => setProject('folder')}
              onChanges={openChanges}
              onPickRepo={(r) => setProject({ repo: r })}
              repos={repos}
              loadRepos={loadRepos}
              samples={SAMPLES}
              onOpen={openLesson}
              user={user}
              providers={providers}
              onOpenRepo={openRepo}
              onScratch={() => newScratch()}
              onSim={openSim}
              onSetup={() => (WEB ? needsMac('connect') : setOnb(1))}
              onSuggest={async (rs) => {
                const list = rs
                  .slice(0, 25)
                  .map(
                    (r) =>
                      `${r.name} (${r.primaryLanguage?.name || '?'})${r.description ? `: ${r.description.slice(0, 80)}` : ''}`,
                  )
                  .join('\n');
                const j = parseJSONLoose(
                  await api.quick(
                    settings.model,
                    `A learner (${settings.level}) has these GitHub repos:\n${list}\n\nSuggest 3 short lessons that would most help THEM next, based on what they actually build (a gap, a next step, or a deeper look at a tool they use). Each lesson must be teachable with a small runnable example.\nReply JSON: {"items":[{"title":"≤ 6 words","why":"≤ 12 words, mention their project or tool","q":"the question to ask, ≤ 18 words","lang":"python|javascript|typescript"}]}`,
                  ),
                );
                return (j?.items || []).slice(0, 3);
              }}
              stats={{
                days: activityByDay(lessons, progress.words),
                streak: streakOf(lessons, progress),
                lessons: lessons.filter((l) => !l.builtin && l.status === 'done').length,
                ideas: Object.keys(readIds).length,
                words: Object.keys(progress.words || {}).length,
                apps: projects.length,
              }}
            />
          )}
          {view === 'compare' && (
            <Compare
              projects={projects.filter((x) => x.kind === 'github' || x.kind === 'local')}
              atlases={atlases}
              ensure={ensureProject}
              pair={pair}
              setPair={setPair}
              onCompareAsk={compareAsk}
              onOpenProject={showAtlas}
            />
          )}
          {view === 'path' && (
            <Path
              custom={[...(progress.tracks || []), ...packStuff.paths]}
              onDropPath={(id) =>
                setProgress((p) => ({ ...p, tracks: (p.tracks || []).filter((t) => t.id !== id) }))
              }
              onMakePath={makePath}
              done={Object.fromEntries(
                Object.entries(progress.path || {})
                  .filter(
                    ([, id]) =>
                      id === 'x' || lessons.some((l) => l.id === id && l.status === 'done'),
                  )
                  .map(([k]) => [k, true]),
              )}
              onGo={goStop}
              onIdeas={() => setViewRaw('ideas')}
            />
          )}
          {view === 'site' && sites[siteKey] && (
            <Site
              key={siteKey}
              site={sites[siteKey]}
              onOpenRepo={openRepo}
              onOpenUrl={(u) => api.openExternal(u)}
              onRetry={() => {
                const x = sites[siteKey];
                setSites((m) => {
                  const n = { ...m };
                  delete n[siteKey];
                  return n;
                });
                setTimeout(() => openSite(x.url), 0);
              }}
              onAsk={(q) =>
                askLesson(
                  `${q} (I'm studying the website ${siteKey}${sites[siteKey]?.narr?.gist?.one ? `: ${sites[siteKey].narr.gist.one}` : ''})`,
                  {},
                )
              }
            />
          )}
          {view === 'ideas' && (
            <Ideas
              instant={!settings.voice || settings.voice === 'English' ? PRE.ideas : {}}
              races={[]}
              onRace={openLesson}
              extra={packStuff.ideas}
              onRead={readIdea}
              readIds={readIds}
            />
          )}
          {view === 'play' && (
            <Playgrounds
              top={trailBar()}
              tab={playTab}
              setTab={setPlayTab}
              progress={progress}
              onProgress={(kind, id) =>
                setProgress((p) =>
                  p[kind]?.[id] ? p : { ...p, [kind]: { ...(p[kind] || {}), [id]: Date.now() } },
                )
              }
              quick={noAI(providers) ? null : (m, q) => api.quick(m, q)}
              model={settings.model}
              pyReady={pyReady}
              onAsk={(q) => askLesson(q, {})}
            />
          )}
          {view === 'map' && (
            <SkillMap
              readyFor={readyFor}
              mastery={mastery}
              lessons={lessons}
              onAsk={(q) => askLesson(q, {})}
              onPuzzle={openPuzzle}
              onOpenLesson={(id) => {
                const l = lessons.find((x) => x.id === id);
                if (l) openLesson(l);
              }}
              quick={noAI(providers) ? null : (m, q) => api.quick(m, q)}
              model={settings.model}
              onReviewed={(ids, score = 0, total = 0) =>
                setProgress((prev) => ({
                  ...prev,
                  reviewed: {
                    ...(prev.reviewed || {}),
                    ...Object.fromEntries(ids.map((id) => [id, Date.now()])),
                  },
                  reviewScores: {
                    ...(prev.reviewScores || {}),
                    ...Object.fromEntries(
                      ids.map((id) => {
                        const old = prev.reviewScores?.[id] || { right: 0, total: 0 };
                        return [
                          id,
                          {
                            right: old.right + (ids.length === 1 ? score : Math.min(score, 1)),
                            total: old.total + total,
                            at: Date.now(),
                          },
                        ];
                      }),
                    ),
                  },
                }))
              }
            />
          )}
          {view === 'puzzles' && (
            <Puzzles
              races={RACE_LESSONS}
              onRace={openLesson}
              progress={progress}
              lessons={lessons}
              openDesign={webOpen.design}
              onDesignOpened={() => (webOpen.design = null)}
              onOpen={openPuzzle}
              onRound={openRound}
              onRoundAt={(round, k) => {
                // go back over a part you found hard: it opens there, in Watch
                patchRound(round, (r) => ({
                  k,
                  mode: 'watch',
                  turn: { ...(r.turn || {}), [k]: -1 },
                }));
                openRound(round);
              }}
              setProgress={setProgress}
              projects={projects}
              atlases={atlases}
              onMockRound={(round) => {
                // a mock loop's coding round: on your own, from the top, with a fresh clock
                patchRound(round, (r) => ({
                  mode: 'solo',
                  k: 0,
                  turn: {},
                  splits: {},
                  clock: { at: null, banked: 0 },
                  by: { ...(r.by || {}), solo: {} },
                }));
                openRound(round);
              }}
              onIdeas={() => setViewRaw('ideas')}
              onIdea={readIdea}
              onDesignDone={(id) =>
                setProgress((p) => ({
                  ...p,
                  designs: { ...(p.designs || {}), [id]: { done: true, at: Date.now() } },
                }))
              }
              onLearn={(skill, kind, what) =>
                setProgress((p) => noteLearning(p, skill, kind, what))
              }
            />
          )}
          {view === 'words' && (
            <Words
              onAdd={(w) => setProgress((prev) => addWord(prev, w))}
              onGrade={(term, g) =>
                setProgress((p) => {
                  const k = String(term).toLowerCase();
                  return { ...p, words: { ...p.words, [k]: { ...p.words[k], ...g } } };
                })
              }
              words={progress.words || {}}
              onOpen={(id) => {
                const l = lessons.find((x) => x.id === id);
                if (l) openLesson(l);
              }}
              onAsk={(t) => askLesson(`Explain "${t}" with a tiny example`, {})}
            />
          )}
          {view === 'explore' && !opening && (
            <Explore
              top={trailBar()}
              daily={
                WEB ? (
                  <DailyCard slim progress={progress} lessons={lessons} onOpen={openPuzzle} />
                ) : null
              }
              api={api}
              onOpenAt={openRepoAt}
              onOpenSite={openSite}
              onCompare={() => openCompare()}
              onOpenRepo={openRepo}
              onPlay={(full) => {
                setPlay(full);
                setViewRaw('home');
              }}
              onOpenYours={openYours}
              onOpenFolder={openFolderAtlas}
              onChanges={openChanges}
              projects={projects}
              onOpenProject={openProject}
              repos={repos}
              loadRepos={loadRepos}
              user={user}
              onConnectGitHub={api.remote || WEB ? null : () => setOnb(1)}
            />
          )}
          {view === 'atlas' && atlases[atlasKey] && (
            <AtlasScreen
              {...{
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
                reopenAtlas,
                openChanges,
                openRepo,
                openRepoAt,
                remember: lib.remember,
                onSetup: () => setOnb(1),
                openCompare,
                news: repoNews[atlasKey] || null,
                onNewsDone: () => setRepoNews((m) => ({ ...m, [atlasKey]: null })),
                pendingFile,
                phone,
                providers,
                setAtlasQ,
                setPendingFile,
                setViewRaw,
                settings,
                stopReading,
              }}
            />
          )}
          {view === 'yours' && (
            <CityScreen city={yours.city} setCity={yours.setCity} go={yours.go} />
          )}
          {view === 'lesson' && current && (
            <LessonScreen
              {...{
                altFor,
                altModel,
                api,
                article,
                askLesson,
                award,
                cancels,
                current,
                desk,
                findWild,
                goStop,
                knownWordSet,
                lessons,
                linkRange,
                newScratch,
                noteFlash,
                onPuzzleResult,
                onTerm,
                onTry,
                openRepo,
                openRepoAt,
                pane,
                patch,
                pathOf,
                phone,
                progress,
                providers,
                pyReady,
                readIdea,
                reopened,
                standIn,
                setStandIn,
                runWaits,
                runs,
                setArticle,
                setLessons,
                setLinkRange,
                setPane,
                setProgress,
                setPuzzleCode,
                setReopened,
                setRuns,
                setSettings,
                setStepSel,
                setViewRaw,
                settings,
                showAtlas,
                stepSel,
                streaming,
              }}
            />
          )}
          {sel && !pop && (
            <button
              className="sel-pill"
              style={{ left: sel.x, top: Math.max(8, sel.y - 40) }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={explainSelection}
            >
              <span>✦</span>Explain
            </button>
          )}
          {pop && (
            <div
              className="pop tok-card big"
              style={{
                left: Math.min(pop.x, innerWidth - 340),
                top: Math.min(pop.y, innerHeight - 220),
              }}
            >
              {pop.loading ? (
                <>
                  <div className="tok-head">
                    <span className="tok-word">{pop.kind === 'try' ? 'Trying it…' : pop.word}</span>
                    <span className="tok-kind">{pop.kind === 'try' ? pop.word : 'asking…'}</span>
                  </div>
                  <div className="shimmer" />
                  <div className="shimmer short" />
                </>
              ) : (
                pop.info && (
                  <>
                    <div className="tok-head">
                      <span className={`tok-word ${pop.info.t === 'explained' ? 'phrase' : ''}`}>
                        {pop.info.title}
                      </span>
                      <span className="tok-kind">{pop.info.t}</span>
                    </div>
                    {pop.info.w && <div className="tok-what">{pop.info.w}</div>}
                    {pop.info.p && (
                      <div className="tok-plain">
                        <span className="tok-plain-k">here</span>
                        <span>{pop.info.p}</span>
                      </div>
                    )}
                    {pop.info.ex && <pre className="tok-ex">{pop.info.ex}</pre>}
                  </>
                )
              )}
            </div>
          )}
        </Suspense>
      </main>
      {phone && (
        <TabBar
          away={!isRoot(view)}
          view={view}
          setView={setView}
          onTop={() =>
            document.querySelectorAll('#content *').forEach((el) => {
              if (el.scrollTop > 0) el.scrollTo({ top: 0, behavior: 'smooth' });
            })
          }
        />
      )}
    </div>
  );
}
