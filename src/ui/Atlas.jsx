// A project taken apart, on a computer: one long page in sections (Overview, Anatomy, Growth, Toolbelt, Language,
// Hot spots, Files, Study it, Help out) with the ask box at the bottom and the file drawer on the right. Each section
// lives in src/ui/atlas/; this file lays them out and keeps the state they share. AtlasPhone.jsx is the phone version.
import { useRef, useState, useMemo, useEffect, useLayoutEffect } from 'react';
import {
  fmtN,
  setDupes,
  detectStack,
  measuredHotspots,
  guessRole,
  mainLanguage,
  mapNote,
} from '../atlas/analyze.js';
import { LANGS, BY_ID, CATS } from '../atlas/catalog.js';
import { withEntries } from '../atlas/questions.js';
import { describe } from '../atlas/describe.js';
import { guidedTour } from '../atlas/structure.js';
import { t } from '../i18n.js';
import { toyOf } from '../atlas/toys.js';
import { aiReady, fileOpened, used, WEB } from '../web.js';
import { changedFiles, dayWord, groupChanges } from '../web/changes.js';
import PhoneAtlas, { PHONE_SECTIONS } from './AtlasPhone.jsx';
import Changed from './atlas/Changed.jsx';
import { onTop } from './atlas/phone/kit.jsx';
import BigPicture, { fallbackFlow, nodeOf } from './BigPicture.jsx';
import Brand from './Brand.jsx';
import Icon from './Icons.jsx';
import City from './City.jsx';
import Contribute from './Contribute.jsx';
import Grow from './Grow.jsx';
import { useNarrow } from './Phone.jsx';
import { AskedBanner, AskBar } from './atlas/AskBar.jsx';
import { AtlasLoading } from './atlas/AtlasLoading.jsx';
import { Detective } from './atlas/Detective.jsx';
import { Drawer } from './atlas/FileDrawer.jsx';
import { useProjectQuestion } from './atlas/ProjectQuestion.jsx';
import { useGuide } from './atlas/useGuide.js';
import { useSnakeChallenge } from './atlas/SnakeChallenge.jsx';
import WhereToChange from './atlas/WhereToChange.jsx';
import Eli5, { ModeSwitch } from './atlas/eli5/Eli5.jsx';
import { useEli5 } from './atlas/eli5/useEli5.js';
import { FileList } from './atlas/FileExplorer.jsx';
import { Donut, Language, Hotspots } from './atlas/Overview.jsx';
import { Study } from './atlas/Study.jsx';
import { Toolbelt } from './atlas/Toolbelt.jsx';
import { FiveButton, GuideMap } from './atlas/Tour5.jsx';
import { PlainCard, ShareButton } from './atlas/PlainCard.jsx';
import FollowProject from './FollowProject.jsx';
import { mergeTools, findTool } from './atlas/toolModel.js';

const SECTIONS = [
  ['overview', 'Overview'],
  ['anatomy', 'Anatomy'],
  ['grow', 'Growth'],
  ['stack', 'Toolbelt'],
  ['language', 'Language'],
  ['hot', 'Hot spots'],
  ['files', 'Files'],
  ['study', 'Study it'],
  ['help', 'Help out'],
];

const ago = (date) => {
  if (!date) return '';
  const seconds = (Date.now() - new Date(date).getTime()) / 1000;
  /** @type {Array<[number, string]>} */
  const units = [
    [31536000, 'year'],
    [2592000, 'month'],
    [86400, 'day'],
    [3600, 'hour'],
    [60, 'minute'],
  ];
  const unit = units.find((x) => seconds >= x[0]);
  if (!unit) return 'just now';
  const count = Math.floor(seconds / unit[0]);
  return `${count} ${unit[1]}${count > 1 ? 's' : ''} ago`;
};

// Show only when the user has opened this local folder in the current
// session. The comparison itself is requested only when they choose it.
function ChangesButton({ root, open }) {
  const [at, setAt] = useState(null);
  useEffect(() => {
    if (!window.bento?.reviewedAt) return;
    let live = true;
    const clear = () => {
      live = false;
      setAt(null);
    };
    window.addEventListener('bento:points-cleared', clear);
    window.bento.reviewedAt(root).then(
      (saved) => {
        if (live) setAt(saved);
      },
      () => {},
    );
    return () => {
      live = false;
      window.removeEventListener('bento:points-cleared', clear);
    };
  }, [root]);
  const relative = at ? dayWord(at) : '';
  const day =
    relative === 'earlier today'
      ? new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
      : relative;
  const action = day ? 'Explain my changes since ' + day : 'Explain my changes';
  return (
    <button
      className={at ? 'chip has-point' : 'chip'}
      onClick={() => open(!!at)}
      title={action}
      aria-label={action}
    >
      <Icon name={at ? 'clock' : 'pull'} size={15} />
      <span className="lbl">{at ? ' Since ' + day : ' Changes'}</span>
    </button>
  );
}

export default function Atlas({
  onChanges,
  asked,
  onAskedDone,
  onIdeaInstead,
  onPlanIssue,
  onMakePath,
  atlas: given,
  onStopReading,
  onBig,
  onOthers,
  onQuick,
  onNeedAI,
  initialFile,
  initialLine,
  initialStep,
  searchFiles,
  onInitialFileShown,
  onBuild,
  onCompare,
  onAsk,
  onExplainFile,
  onFeature,
  readFile,
  onRefresh,
  onFork,
  onOpenUrl,
  onRetry,
  onOpenRepo,
  modelLabel,
  news,
  onNewsDone,
}) {
  // (a famous project has a reading guide: its own picture, walk and question)
  const guide = useGuide(given, readFile);
  const atlas = guide.atlas;
  const facts = atlas.facts;
  const narration = atlas.narr;
  const meta = atlas.meta || {};
  const scroller = useRef(null);
  const [drawer, setDrawer] = useState(null);
  // “Where would I change…?”: open or not, a question routed from the ask box, and the step
  // of its path open in the drawer. Kept here only: never in a link, storage or a count.
  const [whereOpen, setWhereOpen] = useState(false);
  const [whereAsked, setWhereAsked] = useState(
    /** @type {{ q: string, at: number } | null} */ (null),
  );
  const [walk, setWalk] = useState(/** @type {{ steps: any[], i: number } | null} */ (null));
  // The web version with no AI connected: a question about this project (a suggested one, or asked about a file) is
  // answered by searching the code, in the ask box, instead of a sheet asking for an AI first. The answer offers one.
  const [found, setFound] = useState(
    /** @type {{ q: string, at: number, intent?: string } | null} */ (null),
  );
  /** @param {string} q @param {string} [focus] @param {string} [intent] what a suggested question asks */
  const ask = (q, focus, intent) => {
    if (!onNeedAI || aiReady()) return onAsk(q, focus);
    used('repo-ask-find');
    setDrawer(null);
    setFound({ q, at: Date.now(), intent });
  };
  const [tourAt, setTourAt] = useState(null);
  const [section, setSection] = useState('overview');
  const [forkState, setForkState] = useState(null);
  const [copied, setCopied] = useState(false);
  const [acts, setActs] = useState(/** @type {false | true | DOMRect} */ (false)); // on a phone, the project's actions open from ⋯ (where that ⋯ is, to open beside it)
  const openActs = (e) => {
    const anchor = e?.currentTarget?.getBoundingClientRect?.();
    setActs((o) => (o ? false : anchor || true));
  };
  const phone = useNarrow(); // a phone (or a narrow window): the Atlas as a phone page (AtlasPhone.jsx)

  const stack = useMemo(() => {
    if (facts) setDupes(facts.files);
    return facts ? detectStack(facts) : [];
  }, [facts]);
  const tools = useMemo(() => mergeTools(stack, narration?.stack), [stack, narration?.stack]);
  const pathIdx = useMemo(() => new Map((facts?.files || []).map((f, i) => [f.p, i])), [facts]);
  const hot = useMemo(
    () =>
      facts
        ? [
            ...(narration?.hot || []),
            ...measuredHotspots(facts).filter(
              (m) => !(narration?.hot || []).some((h) => h.p && h.p === m.p),
            ),
          ]
        : [],
    [facts, narration?.hot],
  );
  const role = (p) =>
    narration?.roles?.[p] ||
    (facts && pathIdx.has(p) ? guessRole(facts.files[pathIdx.get(p)]) : '');
  // any file in the project can open, even ones the big-project sampling didn't analyse (answers can point at them)
  // (at a line, when an answer names one: the drawer opens there with it lit)
  const [drawerProof, setDrawerProof] = useState(null);
  const [drawerLine, setDrawerLine] = useState(/** @type {number | null} */ (null));
  const [drawerFind, setDrawerFind] = useState(/** @type {string | null} */ (null));
  /** @param {string} p @param {number} [line] @param {string} [find] what line to look for, once it's read */
  const openFile = (p, line, find) => {
    if (
      pathIdx.has(p) ||
      (atlas.src?.root && typeof p === 'string' && /^[\w@.\-+/ ]+$/.test(p) && !p.includes('..'))
    ) {
      setDrawer(p);
      setDrawerProof(null);
      setWalk(null);
      setDrawerLine(typeof line === 'number' && line > 0 ? line : null);
      setDrawerFind(find || null);
      // (any other file opened ends the 5-step walk)
      if (!find) setFiveAt(null);
    }
  };
  // A path found by “Where would I change…?” names files the search found, which may be
  // outside the map's sample (and named like app/(auth)/page.tsx). Open only a project path.
  const projectPath = (p) =>
    typeof p === 'string' &&
    p.length < 1024 &&
    !!atlas.src?.root &&
    !/^(?:[/\\]|[A-Za-z]:)|(?:^|[/\\])\.\.(?:[/\\]|$)|[\0\r\n]/.test(p);
  // One step of the path, at its exact lines. Its lines are checked again when the file is read.
  /** @param {any[]} steps @param {number} i */
  const showStep = (steps, i) => {
    const step = steps[i];
    if (!step || !projectPath(step.proof?.p)) {
      setWalk(null);
      setDrawer(null);
      return;
    }
    setFiveAt(null);
    setTourAt(null);
    setWalk({ steps, i });
    setDrawer(step.proof.p);
    setDrawerLine(step.proof.line);
    setDrawerFind(null);
    setDrawerProof(step.proof);
  };
  /** @param {any} proof */
  const showProof = (proof) => {
    if (!projectPath(proof?.p)) return;
    setFiveAt(null);
    setTourAt(null);
    setWalk(null);
    setDrawer(proof.p);
    setDrawerLine(proof.line);
    setDrawerFind(null);
    setDrawerProof(proof);
  };
  /** @param {string} p @param {number} [line] */
  const showLine = (p, line) => {
    if (pathIdx.has(p)) return openFile(p, line);
    if (!projectPath(p)) return;
    setFiveAt(null);
    setTourAt(null);
    setWalk(null);
    setDrawer(p);
    setDrawerProof(null);
    setDrawerLine(typeof line === 'number' && line > 0 ? line : null);
    setDrawerFind(null);
  };
  const { question: imported, pending: choosingQuestion } = useProjectQuestion(
    atlas,
    (item) => {
      openFile(item.p, item.line);
      setDrawerProof(item);
    },
    guide.question,
  );
  // (the built-in Snake map has its own first question, about its real server)
  const snake = useSnakeChallenge(atlas, (source) => {
    openFile(source.p, source.line);
    setDrawerProof(source);
  });
  const question = imported || snake;
  // the project's picture: the AI's, else one drawn from its structure (the phone draws the same one)
  const flow = useMemo(
    () => (facts ? narration?.flow || fallbackFlow(facts, tools) : null),
    [facts, narration?.flow, tools],
  );
  // coming back to it: which files changed since (GitHub's one comparison, asked only now that it's on screen),
  // sorted into the picture's boxes so the map can light the ones that moved
  const [chgFiles, setChgFiles] = useState(/** @type {any[] | null} */ (null));
  const chgFull = news?.n > 0 ? atlas.src?.full : null;
  useEffect(() => {
    setChgFiles(null);
    if (!chgFull) return undefined;
    let live = true;
    changedFiles(chgFull, news.base).then((list) => live && setChgFiles(list || []));
    return () => {
      live = false;
    };
  }, [chgFull, news?.base]);
  const changed = useMemo(() => {
    if (!chgFiles?.length || !flow) return null;
    const dir = (p) => p.slice(0, p.lastIndexOf('/') + 1);
    // (a new file sits in the box of the files next to it)
    const boxOf = (p) =>
      nodeOf(flow, p, facts) ||
      nodeOf(flow, (facts?.files || []).find((f) => f.p !== p && dir(f.p) === dir(p))?.p, facts);
    const groups = groupChanges(chgFiles, boxOf).map((g) => {
      const node = g.id ? flow.nodes.find((n) => n.id === g.id) : null;
      return { ...g, label: node?.label || 'Other files', layer: node?.layer || null };
    });
    return {
      groups,
      byBox: Object.fromEntries(groups.filter((g) => g.id).map((g) => [g.id, g.files])),
    };
  }, [chgFiles, flow, facts]);
  const since = news?.at ? dayWord(news.at) : '';
  // "Read it in 5 steps": with no AI's reading order, a walk through it from its structure (Tour5.jsx)
  const five = useMemo(
    () => guide.steps || (facts ? guidedTour(/** @type {any} */ (withEntries(facts))) : []),
    [facts, guide.steps],
  );
  // ELI5: the project as a story to play with, before the page with everything
  const eli5 = useEli5({
    atlas,
    facts,
    guide: guide.steps,
    five,
    readFile,
    direct: !!(initialFile || initialStep || asked),
  });
  const aiTour = (narration?.tour || []).filter((t) => pathIdx.has(t.p));
  const offerFive = five.length >= 3 && !aiTour.length;
  const [fiveAt, setFiveAt] = useState(/** @type {number | null} */ (null));
  // the step the walk was left on, when the file was closed in the middle of it: a way back to it, on the map
  const [fiveLeft, setFiveLeft] = useState(/** @type {number | null} */ (null));
  /** @param {number} i */
  const goFive = (i) => {
    if (i < 0) return;
    setFiveLeft(null);
    if (i >= five.length) {
      // (counted where Done is pressed: Tour5.jsx)
      setFiveAt(null);
      setDrawer(null);
      return;
    }
    used(`tour5-step-${i + 1}`);
    const step = five[i];
    setFiveAt(i);
    setTourAt(null);
    openFile(step.p, step.line, step.find || 'main');
  };
  // a guide's own question, at the end of its walk: back to the page, at the question
  const toQuestion =
    guide.steps && guide.question
      ? () => {
          goFive(five.length);
          setTimeout(() => {
            const el = scroller.current?.querySelector('.project-question');
            el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
            el?.querySelector('button')?.focus({ preventScroll: true });
          }, 60);
        }
      : null;
  const startFive = () => {
    used('tour5-start');
    goFive(0);
  };
  // (counted on the web: the 1st and 3rd different file opened in a project, never which)
  useEffect(() => {
    if (drawer) fileOpened(atlas.key, drawer);
  }, [drawer, atlas.key]);
  useEffect(() => {
    if (!facts || guide.pending) return;
    // a link to a step of the walk (?step=3) or to a file at a line (?file=…&line=…)
    if (initialStep && five.length) {
      goFive(Math.min(five.length, initialStep) - 1);
      onInitialFileShown?.();
    } else if (initialFile && (pathIdx.has(initialFile) || atlas.src?.root)) {
      openFile(initialFile, initialLine || undefined);
      onInitialFileShown?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- opens the asked-for file once, when it and the project's facts are in; pathIdx comes from facts
  }, [initialFile, initialStep, facts, guide.pending, atlas.src?.root]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (es) => {
        if (Date.now() < goingTo.current) return;
        const v = es
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (v) setSection(v.target.id.replace('sec-', ''));
      },
      { root: el, rootMargin: '-80px 0px -60% 0px' },
    );
    el.querySelectorAll('.asec').forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [facts, phone, eli5.on]);
  // (on a phone: a tool's alternatives)
  const altsOf = (tool) => {
    const said =
      narration?.stack?.[tool.id] ||
      Object.values(narration?.stack || {}).find(
        (x) => x.name?.toLowerCase() === tool.name.toLowerCase(),
      );
    return (
      said?.alts?.length
        ? said.alts.map((a) => ({ name: a.name, when: a.when, tool: findTool(a.name) }))
        : (tool.alt || [])
            .map((id) => BY_ID[id])
            .filter(Boolean)
            .map((t) => ({ name: t.name, when: t.when, tool: t }))
    ).slice(0, 4);
  };
  // a section picked from the bar: it stays the one lit while the page glides there (not each one it passes)
  const goingTo = useRef(0);
  const go = (id) => {
    const el = scroller.current?.querySelector(`#sec-${id}`);
    if (!el) return;
    goingTo.current = Date.now() + 900;
    setSection(id);
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  useEffect(() => {
    const h = () => setTimeout(() => go('files'), 30);
    addEventListener('atlas-layer', h);
    return () => removeEventListener('atlas-layer', h);
  }, []);

  const narrating = atlas.status === 'narrating';
  const gist = narration?.gist;
  // what it is and what it's like: the AI's words, else its guide's (its first sentence, then the rest), else GitHub's
  const [, guideIs, guideLike] = /^(.+?[.?!]) (.+)$/s.exec(guide.simple || '') || [];
  const headline = gist?.one || guideIs || describe(meta.description) || facts?.sig?.pkgDesc;
  const like = gist ? gist.analogy : guideLike;
  const langs = facts
    ? Object.entries(facts.langs)
        .filter(([, n]) => n > 0)
        .sort((a, b) => b[1] - a[1])
    : [];
  const totalL = langs.reduce((s, [, n]) => s + n, 0) || 1;
  const mainLang =
    narration?.lang?.name && LANGS[narration.lang.name]
      ? narration.lang.name
      : facts
        ? mainLanguage(facts, meta.language)
        : '';
  // when the picture is Bento's own and it can't follow this language's imports, it says it's only a map by folder
  const note = facts && !narration?.flow ? mapNote(facts, meta.language) : '';

  // a fresh download keeps the three steps on screen long enough to read; reopening a saved project stays instant
  const shownAt = useRef(Date.now());
  const worked = useRef(false);
  if (atlas.status === 'reading' || (atlas.progress && atlas.progress.phase !== 'cached'))
    worked.current = true;
  const [hold, setHold] = useState(!facts);
  // once the project is on screen it stays there: a featured one shows at once and its code downloads afterwards,
  // and that download's progress used to bring the steps back over it for a second
  const shown = useRef(false);
  // (no facts is always the loading screen: reading a project again can take them away from a page already shown)
  const holding = !facts || (!shown.current && ((hold && worked.current) || guide.pending));
  if (facts && !holding) shown.current = true;
  useEffect(() => {
    if (!facts || !holding) return;
    const timer = setTimeout(
      () => setHold(false),
      Math.max(1100, 1800 - (Date.now() - shownAt.current)),
    );
    return () => clearTimeout(timer);
  }, [facts, holding]);

  // more sections than fit? fade the edge you can scroll towards, and keep the one you picked in view
  const navRef = useRef(null);
  const [navMore, setNavMore] = useState('');
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return undefined;
    const upd = () => {
      const over = nav.scrollWidth - nav.clientWidth > 4;
      setNavMore(
        !over
          ? ''
          : [
              nav.scrollLeft > 4 && 'more-l',
              nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 4 && 'more-r',
            ]
              .filter(Boolean)
              .join(' '),
      );
    };
    upd();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(upd) : null;
    ro?.observe(nav);
    nav.addEventListener('scroll', upd, { passive: true });
    return () => {
      ro?.disconnect();
      nav.removeEventListener('scroll', upd);
    };
  }, [holding]); // the bar only exists once the project has loaded
  // keep the lit section in view in the bar, by moving the bar only (scrolling anything else would stop the page's glide)
  useEffect(() => {
    const nav = navRef.current;
    const button = nav?.querySelector('button.on');
    if (!button || nav.scrollWidth <= nav.clientWidth) return;
    const rect = button.getBoundingClientRect();
    const left =
      nav.scrollLeft +
      rect.left -
      nav.getBoundingClientRect().left -
      (nav.clientWidth - rect.width) / 2;
    nav.scrollTo({
      left: Math.max(0, Math.min(left, nav.scrollWidth - nav.clientWidth)),
      behavior: 'smooth',
    });
  }, [section, holding]);

  // a phone: while the project's own name and icon are on screen, the bar above doesn't repeat them, and the row of
  // sections stays out of the way until you've scrolled past the top (as a large title folds into an iPhone's bar)
  const [top, setTop] = useState({ named: true, tucked: true });
  useEffect(() => {
    const el = scroller.current;
    if (!phone || !el) return undefined;
    const upd = () => {
      const hero = el.querySelector('#sec-overview');
      const y = el.scrollTop;
      const named = y < 64;
      const tucked = y < (hero ? hero.offsetHeight - 90 : 400);
      setTop((t) => (t.named === named && t.tucked === tucked ? t : { named, tucked }));
    };
    upd();
    el.addEventListener('scroll', upd, { passive: true });
    return () => el.removeEventListener('scroll', upd);
  }, [phone, holding]);
  useEffect(() => {
    if (!phone || holding) return undefined;
    document.body.classList.toggle('atlas-named', top.named);
    return () => document.body.classList.remove('atlas-named');
  }, [phone, holding, top.named]);

  const plainCard = <PlainCard atlas={atlas} onExplain={onRetry} guided={!!guide.steps} />;
  // offered on any map with code in it; a featured map waits for its code to download
  const whereReady = !!facts && facts.files.some((f) => f.lang && !f.vendored);
  const where = whereReady ? (
    <WhereToChange
      atlas={atlas}
      readFile={readFile}
      search={searchFiles}
      open={whereOpen}
      setOpen={setWhereOpen}
      asked={whereAsked}
      onStep={showStep}
      onProof={showProof}
      onLine={showLine}
      onAsk={(q) => ask(q)}
    />
  ) : null;
  // a file, opened from anywhere in the Atlas (on a phone, a sheet over the whole app)
  const fileSheet = drawer && (
    <Drawer
      phone={phone}
      onOthers={onOthers}
      tour={
        walk
          ? { trace: true, i: walk.i, steps: walk.steps, go: (i) => showStep(walk.steps, i) }
          : fiveAt != null
            ? { five: true, i: fiveAt, steps: five, go: goFive, onQuestion: toQuestion }
            : tourAt != null
              ? {
                  i: tourAt,
                  steps: (narration?.tour || []).filter((t) => pathIdx.has(t.p)),
                  go: (i) => {
                    const st = (narration?.tour || []).filter((t) => pathIdx.has(t.p));
                    if (i < 0 || i >= st.length) {
                      setTourAt(null);
                      setDrawer(null);
                      return;
                    }
                    setTourAt(i);
                    openFile(st[i].p);
                  },
                }
              : null
      }
      p={drawer}
      line={drawerLine}
      proof={drawerProof}
      find={drawerFind}
      full={atlas.src?.kind === 'github' ? atlas.src.full || meta.full : undefined}
      facts={facts}
      pathIdx={pathIdx}
      role={role}
      stack={stack}
      onClose={() => {
        // (counted on the web: which step of the walk it was left on)
        if (fiveAt != null) {
          used(`tour5-quit-${fiveAt + 1}`);
          setFiveLeft(fiveAt);
        }
        setDrawer(null);
        setWalk(null);
        setTourAt(null);
        setFiveAt(null);
      }}
      onOpen={openFile}
      readFile={readFile}
      onExplain={onExplainFile}
      onAsk={ask}
      canWalk={onNeedAI ? () => !aiReady() : null}
      onNeedAI={onNeedAI ? () => onNeedAI(drawer) : null}
    />
  );

  // a famous project's picture is its guide: the parts that matter, in order (until an AI has drawn its own)
  const moved = chgFiles?.length ? new Set(chgFiles.map((f) => f.p)) : null;
  const guideMap = guide.steps && offerFive && !narration?.flow && (
    <GuideMap
      steps={guide.steps}
      phone={phone}
      moved={moved}
      onGo={(i) => {
        used('tour5-map');
        goFive(i);
      }}
    />
  );

  // (the walk, left in the middle: back to the step it was left on)
  const resume = (
    <div className="t5-resume" role="status">
      <button
        className="t5-resume-go"
        onClick={() => {
          used('tour5-resume');
          if (fiveLeft != null) goFive(fiveLeft);
        }}
      >
        ▶ Back to step {(fiveLeft ?? 0) + 1} of {five.length}
      </button>
      <button
        className="ib t5-resume-x"
        aria-label="Stop the walk"
        onClick={() => setFiveLeft(null)}
      >
        ✕
      </button>
    </div>
  );

  if (holding)
    return (
      <AtlasLoading
        block={eli5.want}
        atlas={atlas}
        facts={facts}
        onRetry={onRetry}
        onBig={onBig}
        asked={asked}
        onIdeaInstead={onIdeaInstead}
        onOpenRepo={onOpenRepo}
        simple={guide.simple}
      />
    );

  const askBar = (
    <AskBar
      name={(meta.full || atlas.name).split('/').pop()}
      threadKey={atlas.key}
      onAsk={ask}
      onQuick={onQuick}
      onNeedAI={onNeedAI}
      onOpen={openFile}
      initial={asked && atlas.src?.root ? asked : found}
      onFeature={onFeature}
      onWhere={where ? (q) => setWhereAsked({ q, at: Date.now() }) : null}
    />
  );
  if (eli5.on)
    return (
      <div className="atlas is-e5" ref={scroller}>
        <Eli5
          story={eli5.story}
          name={(meta.full || atlas.name).split('/').pop()}
          full={atlas.src?.full || meta.full}
          avatar={meta.avatar}
          headline={
            toyOf(atlas.src?.full)?.head ||
            (eli5.story.about && !gist
              ? eli5.story.about
              : headline || `What is ${atlas.name.split('/').pop()}?`)
          }
          like={
            toyOf(atlas.src?.full)?.more ||
            (eli5.story.about && !gist && headline
              ? `Its makers say: “${headline.replace(/[.\s—–-]+$/, '')}.”`
              : like)
          }
          onMode={eli5.set}
          onCode={(part) => openFile(part.p, part.line, part.find)}
          onOpenRepo={onOpenRepo}
          countKey={atlas.key}
          extra={onChanges && <ChangesButton root={atlas.src.root} open={onChanges} />}
        />
        {/* (with an AI to answer: the box to ask it anything; a phone keeps its screen for the block) */}
        {!phone && (!WEB || aiReady()) && askBar}
        {fileSheet && (phone ? onTop(fileSheet) : fileSheet)}
      </div>
    );
  const modeSwitch = eli5.story && <ModeSwitch on={false} set={eli5.set} />;

  return (
    <div className="atlas" ref={scroller}>
      <div className={`atlas-bar ${phone && top.tucked ? 'tucked' : ''}`}>
        <div className="ab-id">
          {meta.avatar ? <img src={meta.avatar} alt="" /> : <span className="ab-folder">▢</span>}
          <span className="ab-name">
            <span className="muted">
              {(meta.full || atlas.name).includes('/')
                ? (meta.full || atlas.name).split('/')[0] + ' / '
                : ''}
            </span>
            {(meta.full || atlas.name).split('/').pop()}
          </span>
        </div>
        {!phone && modeSwitch}
        <nav className={`ab-nav ${navMore}`} ref={navRef} aria-label="Sections">
          {(phone ? PHONE_SECTIONS : SECTIONS)
            .filter(([id]) => !['grow', 'help'].includes(id) || atlas.src?.kind === 'github')
            .map(([id, l]) => (
              <button key={id} className={section === id ? 'on' : ''} onClick={() => go(id)}>
                {l}
              </button>
            ))}
        </nav>
        <button
          className="ab-more"
          aria-label={t('More actions')}
          aria-expanded={!!acts}
          onClick={(e) => openActs(e)}
        >
          ⋯
        </button>
        {(() => {
          const menu = (
            <>
              {acts && (
                <div className="ab-veil" onClick={() => setActs(false)} aria-hidden="true" />
              )}
              <div
                className={`ab-act ${acts ? 'open' : ''}`}
                style={
                  phone && typeof acts === 'object'
                    ? {
                        '--at': `${Math.round(acts.bottom + 8)}px`,
                        '--ar': `${Math.round(innerWidth - acts.right)}px`,
                      }
                    : undefined
                }
                onClick={() => setActs(false)}
              >
                {narrating && (
                  <button
                    className="ab-live"
                    title={`${modelLabel} is reading the code. Click to stop.`}
                    onClick={onStopReading}
                  >
                    <span className="dots">
                      <i />
                      <i />
                      <i />
                    </span>
                    reading
                  </button>
                )}
                {atlas.status === 'narr-error' &&
                  (/^You stopped/.test(atlas.error || '') ? (
                    <button className="chip" onClick={onRetry} title={atlas.error}>
                      ❚❚ Reading paused · continue
                    </button>
                  ) : (
                    <button className="chip warnchip" onClick={onRetry} title={atlas.error}>
                      Explanations failed · retry
                    </button>
                  ))}
                <ShareButton full={atlas.src?.full} />
                {atlas.src?.kind === 'github' && (
                  <>
                    <FollowProject full={atlas.src.full || meta.full} chip />
                    <button
                      className="chip"
                      aria-label="Fork into your GitHub"
                      title="Fork: copy this project into your own GitHub account, so you can change it without touching the original"
                      disabled={forkState === 'busy'}
                      onClick={async () => {
                        setForkState('busy');
                        try {
                          const r = await onFork();
                          setForkState(r);
                        } catch (e) {
                          setForkState({
                            err: String(e.message).replace(
                              /^Error invoking remote method '[^']+': (Error: )?/,
                              '',
                            ),
                          });
                        }
                      }}
                    >
                      <span className="ic">⑂</span>
                      <span className="lbl">
                        {forkState === 'busy' ? 'Forking…' : forkState?.url ? 'Forked ✓' : 'Fork'}
                      </span>
                    </button>
                    <button
                      className="chip"
                      title="Open on GitHub"
                      aria-label="Open on GitHub"
                      onClick={() => onOpenUrl(meta.url || `https://github.com/${atlas.src.full}`)}
                    >
                      <span className="lbl">GitHub </span>↗
                    </button>
                  </>
                )}
                {onChanges && <ChangesButton root={atlas.src.root} open={onChanges} />}
                <button
                  className="chip"
                  onClick={onCompare}
                  title="Compare: put it next to another app"
                  aria-label="Compare with another app"
                >
                  ⇄<span className="lbl"> Compare</span>
                </button>
                <button
                  className="chip icon"
                  title="Copy as study notes (Markdown)"
                  aria-label="Copy as study notes"
                  onClick={() => {
                    navigator.clipboard?.writeText(notesMd(atlas, tools, hot));
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                >
                  {copied ? '✓' : '⧉'}
                </button>
                <button
                  className="chip icon"
                  title="Read it again from scratch"
                  aria-label="Read it again from scratch"
                  onClick={onRefresh}
                >
                  ↻
                </button>
              </div>
            </>
          );
          // (a phone: a menu over the whole app, next to the ⋯ you tapped, as an iPhone's menus open)
          return phone ? onTop(menu) : menu;
        })()}
        {forkState?.url && (
          <div className="fork-note">
            Forked to{' '}
            <button className="link" onClick={() => onOpenUrl(forkState.url)}>
              {forkState.url.replace('https://github.com/', '')}
            </button>
            . It’s now in your GitHub, ready to change.
          </div>
        )}
        {forkState?.err && <div className="fork-note err">{forkState.err}</div>}
      </div>
      {asked && (
        <AskedBanner
          asked={asked}
          atlas={atlas}
          onIdeaInstead={onIdeaInstead}
          onClose={onAskedDone}
        />
      )}

      {/* (a guide says what it is itself: the offer of an AI comes after it) */}
      {(phone ? !question : !guideMap) && plainCard}
      {news?.n > 0 && atlas.src?.full && (
        <Changed
          news={news}
          files={chgFiles}
          groups={changed?.groups || []}
          onOpen={openFile}
          onUpdate={onRefresh}
          onClose={onNewsDone}
        />
      )}

      {phone ? (
        // a phone: the app for anyone first, then the technical side, then the code (AtlasPhone.jsx)
        <PhoneAtlas
          atlas={atlas}
          facts={facts}
          narration={narration}
          meta={meta}
          tools={tools}
          hot={hot}
          langs={langs}
          totalL={totalL}
          mainLang={mainLang}
          mapNote={note}
          narrating={narrating}
          headline={headline}
          like={like}
          role={role}
          pathIdx={pathIdx}
          onOpen={openFile}
          onAsk={ask}
          onFeature={onFeature}
          onMakePath={onMakePath}
          onBuild={onBuild}
          ago={ago}
          altsOf={altsOf}
          onMore={openActs}
          mode={modeSwitch}
          tour={aiTour}
          onTour={(i) => {
            setTourAt(i);
            openFile(aiTour[i].p);
            setFiveAt(null);
          }}
          five={offerFive ? five : null}
          onFive={startFive}
          guideMap={guideMap}
          changed={changed?.byBox || null}
          since={since}
          slots={{
            first: !imported && snake,
            question: imported,
            where,
            afterHero: question ? plainCard : null,
            grow: atlas.src?.kind === 'github' ? <Grow full={atlas.src.full || meta.full} /> : null,
            detective:
              !narrating && readFile ? (
                <Detective
                  facts={facts}
                  narration={narration}
                  readFile={readFile}
                  onOpen={openFile}
                />
              ) : null,
            contribute:
              atlas.src?.kind === 'github' ? (
                <Contribute
                  full={atlas.src.full || meta.full}
                  onPlan={onPlanIssue}
                  onOpen={openFile}
                  onOpenUrl={onOpenUrl}
                  pathIdx={pathIdx}
                />
              ) : null,
          }}
        />
      ) : (
        <>
          {/* ------------------------------------------------ overview: a headline, vitals, and the whole system as one picture */}
          <section className="asec a-over" id="sec-overview">
            {guideMap ? (
              // a famous project: what it is, the way in and its numbers in one line; then its parts, as drawings
              <header className="over-text gh">
                <div className="kicker">
                  A short guide · no AI
                  <span data-map-invite="" />
                </div>
                <h1>{headline}</h1>
                {like && <p className="analogy">{like}</p>}
                <div className="gh-go">
                  <FiveButton n={five.length} onStart={startFive} />
                  <span className="gh-facts">
                    {[
                      meta.stars > 0 && `★ ${fmtN(meta.stars)}`,
                      mainLang,
                      `${fmtN(facts.readOf || facts.totals.code)}${facts.readOfMore ? '+' : ''} files`,
                      meta.pushed && `updated ${ago(meta.pushed)}`,
                    ]
                      .filter(Boolean)
                      .map((x) => (
                        <span key={x}>{x}</span>
                      ))}
                  </span>
                </div>
              </header>
            ) : (
              <div className="over-top">
                <div className="over-text">
                  <div className="kicker">
                    {gist?.kind || (atlas.src?.kind === 'local' ? 'your project' : 'open source')}
                    {/* Keep the tour from briefly obscuring a slower first question. */}
                    {(question || choosingQuestion) && <span data-map-invite="" />}
                  </div>
                  <h1 className={gist || guideIs ? '' : 'pending'}>
                    {headline || `What is ${atlas.name.split('/').pop()}?`}
                  </h1>
                  {like ? (
                    <p className="analogy">{like}</p>
                  ) : narrating ? (
                    <div className="shimmer" style={{ width: '62%', height: 16 }} />
                  ) : null}
                </div>
                <div className="vitals">
                  <Donut langs={langs} total={totalL} />
                  <div className="vt-rows">
                    <div>
                      <b>{facts.totals.code}</b>
                      <span
                        title={
                          facts.followed
                            ? `The map shows a sample. Imports were followed in ${fmtN(facts.followed)} more files, so “used by” counts the whole project.`
                            : undefined
                        }
                      >
                        {facts.readOf > facts.totals.files
                          ? `files read of ${fmtN(facts.readOf)}${facts.readOfMore ? '+' : ''}`
                          : 'code files'}
                      </span>
                    </div>
                    <div>
                      <b>{fmtN(facts.totals.lines)}</b>
                      <span>lines</span>
                    </div>
                    <div>
                      <b>{tools.length}</b>
                      <span>outside tools</span>
                    </div>
                    {meta.stars > 0 && (
                      <div>
                        <b>★ {fmtN(meta.stars)}</b>
                        <span>{meta.pushed ? `updated ${ago(meta.pushed)}` : 'stars'}</span>
                      </div>
                    )}
                  </div>
                  {gist?.users && (
                    <div className="vt-who">
                      <span className="k">for</span>
                      {gist.users}
                    </div>
                  )}
                </div>
              </div>
            )}
            {/* (Snake's page is its question; anywhere else the picture comes first) */}
            {!imported && snake}
            {guideMap || (
              <BigPicture
                appName={(meta.full || atlas.name).split('/').pop()}
                onMakePath={onMakePath}
                build={narration?.build}
                onBuild={onBuild}
                flow={flow}
                changed={changed?.byBox || null}
                since={since}
                terms={narration?.terms || []}
                tools={tools}
                pathIdx={pathIdx}
                onOpen={openFile}
                onAsk={ask}
                narrating={narrating}
                role={role}
                five={offerFive ? five.length : 0}
                onFive={startFive}
                lit={five[0]?.p || null}
                facts={facts}
              />
            )}
            {note && !guideMap && !narrating && <p className="map-note">{note}</p>}
            {imported}
            {where}
            {guideMap && plainCard}
            {tools.length > 0 && (
              <div className="stack-strip">
                <span className="mini-h">built with</span>
                <div className="ss-row">
                  {tools.slice(0, 14).map((tool) => (
                    <button
                      key={tool.id}
                      className="ss-t"
                      onClick={() => {
                        window.dispatchEvent(new CustomEvent('atlas-tool', { detail: tool.id }));
                        go('stack');
                      }}
                      title={`${tool.name}: ${narration?.stack?.[tool.id]?.role || tool.what}`}
                    >
                      <Brand slug={tool.slug} name={tool.name} color={tool.color} size={34} />
                      <span>{tool.name}</span>
                      <i>{CATS[tool.cat]?.[0]}</i>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          <City
            facts={facts}
            narration={narration}
            tools={tools}
            pathIdx={pathIdx}
            role={role}
            onOpen={openFile}
            narrating={narrating}
            hot={hot}
          />
          {atlas.src?.kind === 'github' && <Grow full={atlas.src.full || meta.full} />}
          <Toolbelt
            tools={tools}
            stack={stack}
            narration={narration}
            narrating={narrating}
            onShowFiles={(ids) => {
              window.dispatchEvent(new CustomEvent('atlas-focus', { detail: ids }));
              go('anatomy');
            }}
          />
          <Language
            langs={langs}
            totalL={totalL}
            main={mainLang}
            narration={narration}
            narrating={narrating}
          />
          <Hotspots
            hot={hot}
            role={role}
            onOpen={openFile}
            narrating={narrating}
            facts={facts}
            pathIdx={pathIdx}
          />
          <FileList facts={facts} role={role} onOpen={openFile} />
          <Study
            facts={facts}
            readFile={readFile}
            onOpen={openFile}
            atlas={atlas}
            narration={narration}
            onAsk={ask}
            onFeature={onFeature}
            narrating={narrating}
            tour={aiTour}
            onTour={(i) => {
              setTourAt(i);
              openFile(aiTour[i].p);
              setFiveAt(null);
            }}
            five={offerFive ? five : null}
            onFive={startFive}
          />
          {atlas.src?.kind === 'github' && (
            <Contribute
              full={atlas.src.full || meta.full}
              onPlan={onPlanIssue}
              onOpen={openFile}
              onOpenUrl={onOpenUrl}
              pathIdx={pathIdx}
            />
          )}
        </>
      )}
      <div style={{ height: 110 }} />
      {askBar}
      {fileSheet && (phone ? onTop(fileSheet) : fileSheet)}
      {!drawer && fiveLeft != null && five[fiveLeft] && (phone ? onTop(resume) : resume)}
    </div>
  );
}

// Everything Bento learned about a repo, as Markdown notes you can paste anywhere.
function notesMd(atlas, tools, hot) {
  const narration = atlas.narr || {};
  const gist = narration.gist || {};
  const lines = [
    `# ${atlas.name}`,
    '',
    gist.one ? `**${gist.one}**` : atlas.meta?.description || '',
    gist.analogy ? `\n> ${gist.analogy}` : '',
    '',
  ];
  if (narration.flow?.nodes?.length) {
    lines.push('## The big picture');
    narration.flow.nodes.forEach((n) =>
      lines.push(`- **${n.label}** (${n.term || n.kind}): ${n.does || ''}`),
    );
    lines.push('');
  }
  if (narration.terms?.length) {
    lines.push('## Words');
    narration.terms.forEach((t) => lines.push(`- **${t.term}**: ${t.plain}`));
    lines.push('');
  }
  if (tools.length) {
    lines.push('## Toolbelt');
    tools.forEach((t) => {
      const n = narration.stack?.[t.id];
      lines.push(`- **${t.name}**: ${n?.role || t.what}${n?.why ? ` _Why:_ ${n.why}` : ''}`);
    });
    lines.push('');
  }
  if (narration.tour?.length) {
    lines.push('## Read it in this order');
    narration.tour.forEach((t, i) => lines.push(`${i + 1}. \`${t.p}\`: ${t.why}`));
    lines.push('');
  }
  if (hot.length) {
    lines.push('## Hot spots');
    hot.forEach((h) => lines.push(`- **${h.title}**${h.p ? ` (\`${h.p}\`)` : ''}: ${h.md}`));
    lines.push('');
  }
  lines.push(
    `_Made with Bento${atlas.src?.kind === 'github' ? ` · https://github.com/${atlas.src.full}` : ''}_`,
  );
  return lines.join('\n');
}
