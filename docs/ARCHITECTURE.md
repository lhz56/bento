# How Bento works

Bento is an Electron app. The **main process** (`electron/`) owns everything outside the window: your AI CLIs, git and GitHub, files, and websites. The **renderer** (`src/`) is a React app that never touches the shell. They talk over a small IPC bridge (`electron/preload.cjs` → `window.bento`).

```
 You ──▶ React UI (src/) ──IPC──▶ main process (electron/) ──▶ claude / codex / gemini / copilot CLI (your plan)
                │                         ├──▶ git clone + static analysis (atlas.cjs)
                │                         ├──▶ gh (GitHub search, repos, forks)
                │                         └──▶ net.fetch (websites)
                └──▶ Web Workers: Python (Pyodide), JavaScript (instrumented), TypeScript checker
```

## 1. Talking to AI without API keys

`runModel()` in `electron/ipc/ask.cjs` spawns the CLI the user already signed into:

Each AI has one adapter in `electron/providers.cjs`; its name, models, plan and install, sign-in and update commands are in `electron/ai-catalog.json`, which the screens read too (`src/ai.js`). An adapter checks the CLI (`--help` must list every option Bento passes; the sign-in), builds its command, reads its stream and, where it can for free, reads the plan's limits. Instructions go in a private temporary file and the request on standard input, never on the command line (where other programs can read it, and Windows cuts it short). Every one runs as a writer only:

- **Claude Code**: `claude -p --output-format stream-json --include-partial-messages --tools "" --strict-mcp-config --setting-sources "" --no-session-persistence --system-prompt-file …`.
- **Codex**: `codex exec --json --ephemeral --ignore-user-config --ignore-rules -s read-only`, with `--disable` for each tool feature Codex reports having (shell, plugins, apps, browser and computer use…; `codex features list` says which exist, since an unknown name is an error).
- **Gemini CLI**: `gemini -o stream-json --admin-policy <deny every tool> --extensions none --allowed-mcp-server-names bento-none`, with Bento's instructions replacing Gemini's own (`GEMINI_SYSTEM_MD`). Denied tools are hidden from the model entirely.
- **Antigravity** (`agy`, for Google AI Pro and students): Google's agent can't have its tools switched off for one run, so it gets two locks. Its own rules deny every kind of tool it lets you name (`command`, `read_file`, `write_file`, `mcp`, `read_url`, `execute_url`, `download_url`; an unknown kind would make it drop the whole list, so only these are used), with no access outside an empty work folder. And Bento stops the run the moment the stream shows the model reaching for any tool (web search and sub-agents included): a lesson never needs one. The request goes in as a stream-json message on standard input. `flash`, `flash-low`, `flash-high` and `claude` stand for the newest matching model `agy models` lists. Its sign-in lives in your Antigravity folder, so its runs appear in your Antigravity history.
- **Copilot CLI**: `copilot -p … --output-format json --available-tools <none> --disable-builtin-mcps --no-custom-instructions --no-ask-user`, with `COPILOT_ALLOW_ALL` removed. When the GitHub CLI is signed in, Bento lends Copilot that sign-in (which Copilot accepts) and its own home folder, so lessons stay out of your Copilot history.

`test/fixtures/fake-ai.mjs` has a pretend twin of each that refuses to run unless those options are there, so `test/features.test.mjs` and `scripts/smoke-ais.mjs` fail the moment one goes missing.

Output streams back line by line (`ask:chunk`). Thinking progress arrives as `ask:think`. Errors are translated into plain advice by `humanize()` (usage limit, signed out, not installed). When the error is about the account (limit, signed out, missing), Bento retries with the next AI you have, in the catalog's order: lessons in `askLesson` (`src/hooks/useLessons.js`), Atlas readings in `narrate` (`src/hooks/useLibrary.js`) and quick calls in the `quick` handler. The learner's chosen language is appended to every system prompt by `withVoice()`.

## 2. Lessons are streamed blocks

The model writes **NDJSON**: one JSON object per line (`title`, `p`, `code`, `pseudo`, `notes`, `term`, `quiz`, `step`, …). The format lives in `electron/prompts.cjs`. `ndjsonParser()` in `src/lesson.js` parses each line as it arrives, and `applyBlock()` folds it into the lesson, so text, code and word cards appear while the model is still writing.

Modes change the prompt, not the format: `explain`, `code` (your code or a repo file), `feature` (recipe steps with diffs), `challenge`, `idea` (case study, facts from `src/ideas.js`), `compare`, `build`.

## 3. Running code

| Language | Where | How stepping works |
|---|---|---|
| Python | `src/runtime/pyWorker.js` (Pyodide; the core ships with the app, packages like numpy load from Pyodide's CDN on first import). Code is called with `callPromising` where the engine can switch stacks, so `asyncio.run()` really waits | `sys.settrace` records each line and its variables |
| JavaScript | `src/runtime/jsWorker.js`. The program gets its own `setTimeout`/`setInterval` and a counted `fetch`, and the run waits for them (20 s at most; a timer that only repeats is stopped after 3 s, and says so). An error inside a timer, or an unhandled rejection, is the run's error | acorn rewrites the code to call `__s(line, vars)` before each statement |
| TypeScript | stripped by Sucrase (line numbers kept), then run as JS | same as JS. `tsWorker.js` runs the real compiler for type errors |
| HTML | served from `play://<id>/`, a separate origin | no stepping. The page's console is relayed with `postMessage` |

The same instrumentation counts steps for the **Growth** chart (Big-O) and stops infinite loops. Puzzles add a `scale` mode to the Python worker: no tracing, just real time per call (so hidden costs inside built-ins like `list.insert(0, x)` or `x in a_list` count too) on inputs from 16 to 131,072 items, stopping early at a quarter second per call. `fitScale()` in `src/puzzles.js` turns those points into a Big-O class (log–log slope over the biggest sizes, or growth per step for exponential puzzles) and stretches it to a million and a billion. `show()`, `print()` and the canvas helpers exist in every language.

## 4. The Atlas (taking a repo apart)

1. `fetchRepo` makes a shallow clone into `~/Library/Application Support/bento/repos`.
2. `analyze()` in `electron/atlas.cjs` (the reading itself is `electron/atlas-core.cjs`, which `/try` also uses) does pure static analysis with no model: language and size per file, a **layer** (`ui`, `server`, `logic`, `data`, `support`), imports resolved to files (JS/TS aliases, Python packages, Go modules; a Go import names a folder, so the names a file uses, `gin.Context`, say which of its files, and a package's files are linked by the names they share), outside packages, manifests, env keys, docker images and entry points. The `ui` and `server` layers need evidence (a UI or server tool in a manifest or imported by the project's own files, UI-only file types, a server started with the language's own library, or enough real screen or route files; a tiny project needs less); code copied in from elsewhere (`third_party/`, `deps/`, a library's folder inside `wrappers/` or `contrib/`, minified or generated files) is marked `vendored` and left out of the languages, the stack and the hot spots, but only while it is under half of the project's own code, counted over every file before sampling.
3. `detectStack()` in `src/atlas/analyze.js` matches all of that against `src/atlas/catalog.js` (190+ tools with logos, plain-English roles and alternatives). Before an AI explains it, `src/atlas/flow.js` draws the picture from the facts alone: an app's layers, or anything else's biggest folders. In a language whose imports Bento can't follow, the page says the picture is only a map by folder.
4. `buildAtlasPrompt()` sends the facts to the model, which streams back `gist`, `flow` (the big picture), `term`, `layer`, `journey`, `stack`, `file` roles, `hot` spots, `tour` and `learn` blocks.
5. Everything is cached in `~/Library/Application Support/bento/atlas/`, so reopening is instant.

Websites (`site:inspect`) work the same way, using headers, scripts and markup as the clues (`src/atlas/site.js`).

### Local changes

**Explain my changes** is a desktop review. `electron/ipc/folders.cjs` accepts a folder chosen in the native picker, a project the app has already opened or a folder approved in a native agent prompt. It keeps the canonical path in the main process and issues a random session handle. Only the handle goes into navigation history. The paired-device bridge exposes none of the review operations.

`electron/local-git.cjs` reads the current commit, index and untracked file list with the installed Git executable. It reads blobs by object ID, disables optional locks and lazy fetches, and rechecks HEAD and the index. `electron/local-changes.cjs` compares regular files in the worker using `diff`. It skips links and common credential filenames. It never runs a project's code, filters or external diff tools. File, patch and time limits keep large reviews bounded. Some files get a reason in place of a patch.

| View | Before | After |
| --- | --- | --- |
| All edits | Last commit, or an empty tree before the first commit | Saved files |
| Staged | Last commit | Git index |
| Unstaged | Git index | Saved files, including eligible new files |
| Last commit | First parent, or an empty tree for an initial commit | Committed tree at HEAD |
| Since review | Commit at the saved review point, or an empty tree before the first commit | Files on disk whose version changed since that review |

`src/screens/LocalChangesScreen.jsx` shares one read across the three edit views. The first visit to **Last commit** reads both committed trees independently of the index and working files. A supplied hash only checks that HEAD still matches the screen. The worker reads parent IDs from the commit object so a missing parent in a shallow clone results in a message. It rechecks HEAD before returning. Refresh discards both snapshots. Correct answers follow the file, edited line, supporting evidence and question while the screen stays open. Leaving the review discards the patches and answers. Reviews have no sharing, AI request or persistent code cache.

**Since review** is opt-in. A read creates an in-memory candidate. The desktop host accepts a save only for the latest read token and an authorized folder. `electron/review-point.cjs` writes one local file per folder under `userData/review-points`, keyed by a digest of the canonical path. It contains a time, random salt and salted fingerprints of the branch, commit, and paths and versions of outstanding edits. Fingerprints support comparisons and are not encryption. It stores no literal path, branch name, code, prompt or answer. Only the main process and its local worker handle the stored metadata. Reopening after a restart still requires approval. Forget a point from the review or clear all points in Settings, including those for folders that have moved.

The worker checks the branch and looks up the saved commit within 200 first-parent steps of HEAD. Another branch, missing history or unreadable metadata leaves the ordinary edits view available. The comparison uses eligible working files, so staging or committing unchanged content does not count twice. A draft that changes again gets a warning because the earlier lines come from the saved commit. If a previously untracked file disappears, Bento can count it without recovering its name. Conflicts, incomplete reads and the file limit can prevent a new save. The return view and impact checks reuse the same diff limits, privacy rules, Git verification and evidence as the other local views.

`src/atlas/changeText.js` reads literal HTML labels and checks declaration syntax by language. `src/atlas/changeEvents.js` recognizes a short event sequence, an assignment and a return guard in the same patch. When those lines support multiple scenarios, the local review highlights both the assignment and the guard. Test predictions describe what a direct assertion requires. No code from the project runs.

Local reviews and pull requests share `src/atlas/pullWalk.js`, `src/atlas/changeQuestions.js`, `ChangePager` and `PullDiff`. Supported expressions get a prediction, choices, a hint and a reason. Other text edits get an open review prompt. Local reviews prioritize questions and suppress duplicates. GitHub keeps the order used by existing links. See the [change review benchmark](benchmarks/local-changes-2026-12-12.md).

`src/atlas/quickReview.js` selects one step for the **60-second review** without reordering the full walkthrough. It prefers a graded prediction and falls back to an open question. The preview shows up to three rows from the original hunk, including any supporting evidence. **See in context** focuses the same step in the full diff. Both views share the answer. For simple numeric comparisons, a slider models the old and new checks with the same input. It shows return values only when the change and surrounding lines establish both outcomes. Binary-only changes keep their usual file view.

For the local opening, `src/atlas/testEvidence.js` recognizes complete literal assertions in JavaScript, TypeScript and Python and a few short UI sequences. `src/atlas/testStory.js` adds three shapes, read as data from one side of the patch at a time. A **changed expectation** is the same check on a removed and an added line, with a different expected literal (`assert.equal(fee(49), 5)` → `0`, `expect(…).toBe`, `assert x == …` in Python, or a helper such as `must(count === 2, …)`). The checked call is compared from its syntax tree, so spacing between tokens doesn't matter and every character inside a string does (`lookup('A  B')` is not `lookup('A B')`). Both lines must replace each other in one run of edits, under the same enclosing line, and neither may sit in a skipped, conditional or expected-to-fail block at any depth (`test.skip`, `describe.skip`, `xit`, `test.fail`, `@pytest.mark.skip`/`xfail`, an `if`, or an earlier `return` or `test.skip(…)` in the same block). Exactly one pair qualifies per hunk, and both choices of the question are those two real values. Values that differ only in spacing aren't offered. A **storyboard** is a field that a test fills, then other steps, then an explicit read of the same field that expects the same text (`inputValue()`, `textContent()`, `toHaveValue`). Targets are compared as written: the same variable with no assignment in between, the same inline locator, or a `const` alias declared once in a visible hunk of the same file (`page.fill('#a', …)` equals `page.locator('#a').fill(…)`). Steps a person takes keep their own verb (`src/atlas/storySteps.js`): a key, a click, a double-click, a tap, pointing at, ticking, leaving (`blur`) or returning to (`focus`) a field, typing elsewhere, a reload or a new page. Playwright's own focus and visibility checks are shown as what the test sees. A `const` helper with no parameters whose body is one such action, defined in the patch (`const focusAsk = () => page.keyboard.press(…)`), counts as that action and cites its own line. Any other call, such as a helper Bento cannot read, is listed as written, in order and by line, and is never translated. The title asks the test's prediction from the first step a person takes. The story ends at another write to the field, keyboard typing, a reassignment, a multi-line statement it cannot close, a change of depth or a skipped or conditional block, and it isn't shown at all when any step's code, target, value or helper looks like a credential or signs in. A **stated expectation** is one new check with a simple comparison and a message that says what should happen (`should`, `must`, `needs to`). A message that describes a failure (“no loading state”) never becomes the headline. Comments, templates, docstrings and removed lines never qualify. `reviewSource.js` skips recognized multiline comments, template content and Python docstrings. The commit title can break ties between relevant steps. A related edit after a solve requires a single candidate with a matching name, message or field switch. It is a starting point for inspection. These are static expectations and the project never runs.

In a local review, a question about a term that appears unchanged on a removed line of the same hunk is dropped. `if (full || !onQuick) return onAsk(question)` → `if (!onQuick) …` asks nothing about `!onQuick`. The step states the edited part instead (“Removes “full ||” from this line.”). `changeQuestions.js` records the exact term each question is about. A copy change replaces exactly one visible text, labelling attribute or text property on an otherwise identical line (`changeText.js`).

`quickReview.js` orders the opening by the kind of evidence before anything else: a changed expectation, then a storyboard or stated expectation, then the words on a control, a tab title with its heading, or a new part of a screen, then a changed limit, storage key or number, then any other graded question, then an open prompt. **New on screen** (`screenOf` in `changeText.js`) reads added JSX, Vue, Svelte and HTML lines, a tag at a time across lines, for headings, buttons, links, labels, field placeholders and short text, each with its line; text a removed line of the file already shows isn't new, and an expression reads as “…”. Markup returned on one line counts like the same markup over several lines; markup in quotes, a template or a comment doesn't, and neither does anything inside a hidden or unrendered element (`hidden`, `aria-hidden="true"`, `display: none`, `<template>`, `<noscript>`). It leads when the commit subject shares a word with those words or there is no subject, and otherwise waits behind graded questions. A test's tie to the change (`testLinks`) decides where it can rank: an element a changed line defines (`id="…"`, a label or placeholder), a function or message the change edits, or a changed file named like the test keeps its rank; a shared ordinary word ranks it behind visible text; a common word only, behind every graded question; no tie at all, behind every part of the program code. Styles and markup alone don't count as that code. The bench asserts this in place of “a graded question always leads”. `reviewStory.js` turns the opening into a kind label (Test expectation · Not run, Changed code, Visible text, Changed line), the steps or the before and after values, and the plain effect once answered. Each tile cites its side, path, line and text. The step or value that answers the question and its source line stay covered until a prediction. A plus-only opening says only that the lines are added. It never says what happened before.

`reviewFollowups.js` answers four fixed questions from the patch. **Where does this happen?** names the element a story points at (an id attribute or lookup for `#id`, a class name for `.class`, literal text for a role name, label or placeholder), the changed definition a test calls, the function around a changed line and other changed calls to it, or changed lines that share a distinctive name with a stated expectation. **What checks it?** cites the check, or changed test lines that name the function or file and always run; when only skipped, expected-to-fail or conditional lines name it, it says they may not run. **What was it before?** cites the removed line or the earlier expectation. **How can I try it?** lists a story's steps as plain sentences, with the lines Bento can't read offered as written in a closed list, the words to find and the control to try for a new part of a screen, or the existing tip for that kind of change. A weaker match is marked **Not certain**, and an empty answer says what the patch cannot show. Answers are local and deterministic. No model is involved.

`reviewPrivacy.js` marks, once for the whole local change, the lines that hold a value the automatic review must not repeat: a value typed into a password, PIN, token or key field (named by its selector, label or a `const` alias of one), what a password check or sign-in step is given (`validatePass('…')`, `login(page, user, '…')`), a value compared with or assigned to such a name (`token === '…'`, `password: '…'`, `API_KEY=…`, a setting inside a string or comment), and anything shaped like a key on its own (an authorization header, `sk_live_…`, `ghp_…`, a JWT, a private key block or a long random run; a 40 or 64 digit commit or checksum is not one). A value found on one line is private on every line of the change that repeats it. A line that only names such a field (`getByLabel('Password')`, `password.length < 8`) is read as usual. No reader builds a title, question, story, pair, sketch, trial or answer from a marked line, and a last check over every generated word replaces a note that would still repeat one with a plain description. A citation of a marked line keeps its side, file and line and drops its text (`point()` in `reviewEvidence.js`), in every view; the 60-second view shows it as a covered line that opens the full diff, where the patch is exact. **Check my prompt** never quotes a marked line as a rule. The older reader in `changeQuestions.js` follows the same rules as `testEvidence.js`: a check in a skipped, expected-to-fail, conditional or looping block is never graded, and the fallback says which (“Changes a skipped test in fees.test.js.”). An edit to comments, blank lines or the text inside a string says only that (“Changes only comments in Dialog.jsx.”) and claims nothing about a screen; where a patch starts inside a template and Bento can't tell text from code, it counts lines. The marking reads text and runs nothing. It can't recognize every secret.

**Share an example** sends only an example id over IPC. `electron/review-examples.cjs` holds ten fixed, authored pages (a kept draft, a moved limit, a changed expectation, one shared download, an early return, `??` and `||`, separate storage keys, tab and heading text, optional chaining and a guarded list). `reviewShare.js` picks one from the kind of change, or none. The main process builds the file from that content only, so no path, name, code, answer or metadata from the review can reach it. The preview serves those exact bytes on `play://` with no bridge. Saving uses a native dialog. Nothing is copied, uploaded or sent, and paired devices can't call it. Each page states that it is illustrative. A Content-Security-Policy with hashes allows only its own style and script and blocks every request, frame, form and image. It works offline in Chromium and WebKit, in light and dark, by keyboard and on a phone. Public PR sharing is unchanged.

**Check my prompt** keeps the request in React state in the open review. The renderer builds `reviewEvidence.js`'s index on submission. `reviewPrompt.js` compares up to 16 requests from 5,000 characters against names, quoted labels and supported simple numeric changes. Its vocabulary is primarily English. It distinguishes before and after, tests and implementation, unsupported restrictions and missing evidence. A matching rule concerns only the indicated line. Names suggesting different units, compound conditions and restrictions need a manual check. A different spelling or code outside the patch may go unseen. `unasked()` lists each run of changed lines (in a test whose assertions changed, each added assertion) that no answer cites, that holds no quoted request text and that shares no word with any request, under **Not in your prompt**. It's a pointer to read, never a verdict, and a prompt cut at the request limit lists nothing. The fix draft counts them without naming a path or quoting code. The request never enters agent context, navigation, the worker or persistent storage. Changing scope and refreshing recompute the check. Clearing or leaving discards the request.

For free shipping, the cutoff alone is insufficient. Bento also looks for a literal return on the current side of the same hunk, including unchanged context lines. For a supported two-return rule, Bento can show the exact return that a numeric input would reach. Changed assertions are considered independently of the quiz.

`electron/review-bindings.cjs` checks the link between the assertion and the function. Acorn reads the saved version of each changed file already available to that Git view, including imports outside the patch. The check accepts direct relative named imports with explicit file extensions, including local renames, and matches the exact line of an exported function. It handles module-level assertions and plain test callbacks in JavaScript and the JavaScript-compatible subset of TypeScript. It reads no additional files and never loads project modules. Only line numbers and paths already in the review can accompany the patch. Parsing is limited to 200,000 characters per file and 4,194,304 per view.

When a same-name call leads elsewhere or cannot be traced, **Check manually** keeps the request in the draft. A visible import opens at its exact line. Missing imports, re-exports, extension searches, unsupported syntax and ambiguous scopes cannot establish agreement. A verified link describes the source. Runtime module resolution, external mocks and test execution remain outside the review.

**Draft fix prompt** uses `reviewFix.js` to combine unresolved requests, fixed guidance and boundary examples derived from the request. It never adds paths or code from the diff. The editor starts blank on a possible private value. The same heuristic checks the edited message before an explicit clipboard write. It cannot recognize every secret. Closing discards the draft. The system clipboard keeps any text the user copied.

**Recheck edits** uses the same local reader and selected comparison. Until the request, scope or project changes, the previous review retains labels, the Git revision and digest, and identifiers for disputed cases (file pair, function and input). An unverified case keeps only the edited file, function and input so a direct test in another file can answer the question. No old source lines are retained for the comparison. A changed branch or HEAD starts fresh. A missing, skipped or different assertion cannot confirm an earlier disagreement. The sample switches between two bundled patches in memory. No project code or tests run.

**What could break?** uses `reviewImpact.js` to propose one check per changed file. It uses the same import and return checks as the prompt review. A disagreement is a reason to inspect the intended behavior. `electron/review-links.cjs` separately finds direct importers and tests up to one additional import away. On demand, the worker verifies the review ID, comparison and digest of HEAD and the displayed changes before attaching links. It uses committed objects for Last commit, the index for Staged and eligible saved files for All edits or Unstaged. Up to 750 eligible files, 200,000 bytes each and 12 MiB total, are analyzed locally. Only file links and counts return from this scan. Large folders, dynamic references and unsupported languages can leave gaps.

Run `node scripts/bench-last-commit.mjs` from a full clone to replay 100 first-parent commits ending at v0.3.15. A temporary Git directory reads the original objects without changing your checkout. The benchmark compares paths and displayed lines with Git, checks explanation locations and verifies the six HTML titles and one event sequence that exposed earlier errors. Add `--review` for the following 14 first-parent commits ending at `28ab3b2`, or `--held-out` for the 19 after those, ending at `e0b9400`. Two of those 19 were named acceptance cases, so they are not a clean holdout. `--print` lists each opening and its question. Every storyboard tile, before and after value and follow-up citation is checked against the Git blob on its side. In the held-out 19, two reviews open on a test, the steps in `dad9d9b` (`scripts/check-local-review.mjs` lines 444 to 449) and the stated expectation in `e0b9400` (`must(requests === 1, 'opening a file should share one download')`), and five on new words on a screen, `d81a384`'s welcome screen among them. 20 picture citations and 37 follow-up citations matched Git. Across the 100 and the 14, 16 openings moved, ten of them to new words on a screen, and 18 kept their line with clearer wording. `test/review-fixtures.test.mjs` replays unrelated projects in disposable repositories (a TypeScript app with a browser test, a Python package, a Go service without tests, a label change, and commits built to mislead). The results and a line-by-line review of the 33 recent openings are in the [local review benchmark](benchmarks/local-reviews-2026-12-14.md). These checks cover source locations and wording on known history. They cannot establish how quickly people understand a change.

### Pull requests

`src/atlas/githubLinks.js` gives each PR a separate `owner/repo/pull/number` key. History keeps the address and reopens it with fresh data. The [extension](../extension/README.md) and homepage pass the address in a URL fragment to keep pasted names out of requests to the web host. The desktop link uses `bento://open?u=…`.

`electron/pull.cjs` reads GitHub’s PR and paginated files endpoints through `electron/ipc/atlas.cjs` on desktop and paired devices or `src/web/pull.js` in a browser. It rechecks the head, base and file count for unmerged PRs. It lists up to 3,000 files and marks incomplete patches. There is no checkout or execution of the branch. A separate read at the head commit traces imports using `atlas-core.cjs`. The sample is bounded to 3 MB and 100 files for confirmed public heads, or 32 files via the GitHub API when visibility is private or unknown. Missing links are inconclusive.

`src/atlas/pullWalk.js` parses the diff into steps, each with its own original line numbers and review question when a text patch exists. `src/screens/PullScreen.jsx` renders the comparisons and map. Public step links name the file, original hunk and head revision. The reader warns when the revision has changed. The short lesson runs locally. Only an explicit request for a full lesson sends the chosen excerpt, path and teaching focus to the selected AI.

### Playable changes

`src/atlas/changeChallenges.js` holds ten reviewed questions. Each names a public merge, commit, file, hunk and line. `withChallenge` adds a question to the walkthrough only if all of these and the excerpt match. An unrecognized revision keeps its ordinary walkthrough. The original README question uses the deleted lines from the saved Bento #3 diff in `src/web/pull-example.json`. Its tagged link still works. Explicit file links take precedence.

`ChangeChallenge` uses the bundled excerpts without a GitHub or AI request. A separate history entry lets Back return from the walkthrough to the answer. `ChallengePick` favors unsolved questions from followed projects and rotates its choice each day. Each solved question has its own `bento.changes.solved.<slug>` flag on this device so two open tabs can both save progress. Earlier lists under `bento.changes.solved` still count. If storage is disabled, progress lasts for the session.

Run `node scripts/check-challenges.mjs` to verify each question against the public GitHub diff with the GitHub CLI. The web build writes `/try/challenge/<slug>/index.html` for each question with its own preview. Regenerate the checked-in images with `node scripts/build-challenge-links.mjs --cards` after editing titles. Public questions outside the collection use a file, hunk, revision and `quiz=1`. The reader verifies the revision and available question before opening it. Private changes have no share controls.

`src/web/changeReturns.js` counts new browsers that return the next calendar day in New York. An attempt on a bundled question or a public merged PR that loaded with a readable change starts the seven-day window. A local digest of the project and PR number distinguishes a different merge on days 1–7. The browser sends only a fixed event name for the entry route and elapsed day. It replaces the digest with `done` on success or the first visit after day seven.

`src/atlas/pullOpening.js` chooses at most one question for the top of a confirmed public PR. It uses a verified bundled question first. For other changes it ranks the actual questions in the walkthrough by the strength of their evidence and the words they share with the PR title. A test also needs a connection to the change when implementation files are present. Its title is quoted and the card says the test hasn't run. Incomplete patches, setup and cleanup assertions, skipped checks and potentially sensitive lines are excluded from automatic previews. This is a heuristic and a review may have no opening question.

The prediction points to an existing file, part and line. Choosing **See change in context** opens that line in Changes and gives it keyboard focus. The walkthrough keeps its own starting point. A shared step, a refresh and a return from a challenge go straight to the requested part. The original two-file crash challenge has its own launch button. The web counters `try:pull-prediction`, `try:pull-predicted` and `try:pull-prediction-source` record a card shown, a correct answer and a jump to its source, once per PR per page load.

`ChangePlay` displays the fixed cases or bounded input model attached to a supported question by `src/atlas/changeQuestions.js`, `src/atlas/changeEvents.js` or a bundled challenge. The model becomes available after a correct prediction. A model of one expression only describes that version. A paired numerical comparison requires evidence from both sides of the change. Source text is displayed as text. The simulation runs no project code and sends no requests.

The checkout example in `site/check/` also accepts a public PR after the result. The site validates it with the homepage parser and passes its canonical key in a URL fragment. Only `from=checkout` appears in the request to the web host. The reader removes the fragment before loading the PR from GitHub. The Mac guide uses the public app's folder command. The React example still opens a bundled challenge.

`checkout-pull` counts a valid submission and `try:checkout-ready` counts a public PR with at least one readable change. `checkout-mac` counts opening the folder guide, without claiming the app opened. A successful PR handoff starts a separate window with `try:checkout-first`. The first different public PR read on a later New York day in the next week emits one `try:checkout-another-N`, where N is 1 through 7. Open, closed and merged PRs qualify. A saved fallback, bundled quiz attempt, failed read or private PR cannot start or complete this window. These events measure reviews in a browser. They cannot establish authorship or whether a reader understood the change.

An IndexedDB transaction in `bento-returns` saves window changes before sending a count. This keeps simultaneous tabs from counting the same return twice. The first transaction imports any earlier windows from localStorage. Storage failures leave the reader usable. The counters exclude desktop sessions. Reports should include only cohorts whose entire return window has elapsed.

On the web, `try:from-readme` counts arrivals from either README link. `try:readme-start`, `-check`, `-hint` and `-solved` measure the challenge. `try:readme-next` counts a successful follow or repository map from the challenge answer, once even if both happen. `try:readme-walk`, `-walk-check` and `-walk-solved` measure a loaded PR and its quiz. Across both quizzes, `-own-ok` means a repository map was prepared. `-follow` counts a successful follow from the answer and `-followed` includes any successful follow. These actions count once per page load. Repeating an answer or going back in the app doesn’t add a second count.

`bento.web.readme` stores a local calendar day and a returned flag. `try:readme-first` counts the start of a window when storage works. The first visit to `/try` on days 1 through 7 counts as `try:readme-return`, with `try:readme-day1` as the next-day subset. Neither the local date nor an identifier is sent. Events are totals, so they can’t be joined into individual histories.

### What’s changed

`src/ui/Updates.jsx` opens the same walkthrough from Explore or Learn. `readMerged` in `electron/pull.cjs` requests the 30 most recently updated closed PRs per project, drops unmerged entries and sorts by merge time. An older discussion can reappear in GitHub’s results, so this is a recent sample. The feed returns only the title, number and merge time per row. On a 404, it also checks the repository’s `has_pull_requests` setting so a project that turned off pull requests doesn’t prompt for a token.

`src/atlas/following.js` limits the local list to six project names and up to 240 read numbers per project. `src/hooks/useFollowing.js` stores this list in `bento.following` on each device. If storage is unavailable, changes last for that session. Titles stay in memory. Returning to the feed or bringing it back into focus reuses successful results for 15 minutes. Refresh discards them immediately, as does changing GitHub access in the browser or unpairing a device. At most two projects load together. Following creates no GitHub subscription and requires no AI.

## Shipped content

The idea lessons (`src/ideas-prebuilt.json`), the path lessons (`src/path-prebuilt.json`) and three featured Atlases (`src/atlas-featured.json`), plus 12 daily bugs (`src/bugs-prebuilt.json`) are generated with the real app by `scripts/pregen-ideas.mjs`, `scripts/pregen-path.mjs` and `scripts/featured-atlas.mjs`, and checked to run without errors. The featured Atlases' facts (not their narrations) are read again with no AI by `scripts/featured-facts.mjs` whenever the engine changes (`test/atlas.test.mjs` fails until they are). They let new users learn before connecting an AI. The pre-written lessons are used only when the explanation language is English; otherwise Bento writes them fresh.

## Paths

The built-in paths live in `src/paths.js`: each path is a list of stops, and each stop is one thing. Most are lessons (`q`, the question that writes it), and some open another part of Bento: `explore` (take apart a real app), `site` (a website), `play: 'sql' | 'git' | 'design'` (a playground) or `idea: '<id>'` (a clever idea). A stop that opens something counts as done once it's opened, and the page it opens shows the path strip (`src/ui/PathBar.jsx`) with the next stop. A stop's `words` are the terms it teaches and fill in the map; `sk` names map skills (`src/skills.js`) when the words alone don't match one, and the map offers each skill's path lesson. `test/features.test.mjs` checks that ids are unique, that idea and playground stops point at real ones, and that every lesson stop ships pre-written.

To add a path: add its stops and a `TRACKS` entry, run `npx vite build`, then `node scripts/pregen-path.mjs <worker> <total>` (for example three workers: `0 3`, `1 3`, `2 3`) and `node scripts/merge-path.mjs`. The script writes only the stops that don't have a lesson yet, in a hidden window with a throwaway profile, using your own Claude plan (Sonnet). The merge keeps the lessons already there.

## Programs that talk back

- **`input()` / `prompt()`**: the workers read answers from `extra.answers`. With none left they stop with a "need input" result, the output panel shows an answer box where the program asked, and the run starts again with one more answer. While you're answering, the random seed stays the same (`extra.seed`), so games replay identically.
- **Live output**: the Python worker calls `self.bentoLive` for each printed line; after 250 ms, batches go to the page as `{ live }` messages, so slow programs print as they go.
- **The internet**: `urllib.request.urlopen`, a small `requests` stand-in, and `fetch` in JavaScript all go to `/__net` on the app's own origin. `electron/main.cjs` (or the Vite dev server) fetches the page like a script would (http(s) only, 15 s, 5 MB), so browser cross-site rules don't block lessons.
- **Projects**: a lesson with `files: [{ name, code }]` shows tabs. Python writes the extra files to `/home/pyodide/project` and puts it on `sys.path`; web pages get their linked CSS/JS stitched in, after the HTML, so line numbers still match.

## Playgrounds, the map and packs

- `src/sql.js`: the café database, the challenges, and `pipeline()`, which splits a simple SELECT into clauses and counts the rows left at each step. It runs in SQLite inside Python.
- `src/gitsim.js`: a pure-JavaScript pretend filesystem and Git (index, commits, branches, fast-forward and three-way merges with conflict markers). `src/ui/Sandbox.jsx`: a small queueing model (utilisation → waiting time → errors) for "Design for a billion".
- `src/skills.js`: about 45 skills in six regions; `skillsFor()` maps any free-form concept to skills. `masteryOf()` counts **evidence** per skill: *seen* (lessons, ideas and stops opened), *asked* (questions in a lesson's conversation), *practised* (code run, stepped through, playgrounds) and *proven* (checks and quizzes right, puzzles solved). Level 1 is seen, level 2 needs three or more questions or real practice, level 3 needs proof. Only levels 2 and 3 fill in on the map (`src/ui/SkillMap.jsx`, a treemap whose area sizes follow the number of skills), and freshness comes from the latest activity.
- `src/packs.js`: validates content packs; their puzzles join the built-in ones through `setPackPuzzles()`. `scripts/check-puzzles.mjs --pack file.json` checks a pack's puzzles in real Python.
- `src/i18n.js`: `t('Run')` returns the interface's words in the chosen language. Missing ones are translated in batches by the learner's own AI and cached in `localStorage`.
- Watch it grow: `history()` in `electron/atlas.cjs` makes a bare, blob-less clone (commits and trees only), reads `git log --first-parent --name-status`, and returns about 90 folder snapshots plus the biggest moments.

## Puzzles

`src/puzzles.js` lists 34 hand-written LeetCode-style puzzles grouped into 13 patterns (`STATIONS`, easiest first); the puzzles themselves are one pattern to a file in `src/puzzles/`. Each puzzle has a starter (`start`, usually the obvious working solution), the clever solution (`fast`), optional `helpers` and a `demo`. Every code line carries its plain-English reading after `#>`, so *Plain words* works offline. Visible tests and hidden "gremlins" are `[args, expected]` pairs; `setup` defines `make_input(n)`, the worst-case input used for timing. `scripts/check-puzzles.mjs` (part of `npm test`) runs everything in real Python: both solutions against every test and gremlin, the blank LeetCode-mode page, and the timing claims (the clever way meets its target, and the obvious way really is slower or crashes).

## Interview rounds

`src/rounds.js` lists multi-part coding rounds (each written in its own file, `src/rounds/<id>.js`) in the format real interview loops use: one prompt, several parts, each adding a requirement to the code you already wrote, with given unit tests and a clock. A round opens as a lesson (`roundLesson`, `lesson.round`); `src/ui/Rounds.jsx` draws the shelf on Practice (`RoundsShelf`) and the panel above the editor (`RoundPanel`). Each part has a brief, `api` chips, **Think it through** (multiple-choice questions whose answers explain the reasoning from the basics), progressive hints, a reference solution shown only after asking twice, and `checks`: small Python scripts that use your class and `assert`. The Python worker's `checks` mode runs each one against a fresh run of your code (a failed bare `assert` names its line); a part's tests include every earlier part's. The panel is calm by default: one card for where you are and one big button; the full brief, the planning questions (**Plan it first**), what the round rests on, hints and the solution open only when asked. It has three modes. **Watch**: Bento writes each piece and says what it does. **Together**: you take turns, as the part's `turns` say (`who`, the method, a plain `note`, and a `nudge` for your turns); "Check my reserve()" checks only your method, by dropping it into Bento's working version of the part (`yourPieceIn`), and the editor tints Bento's methods and yours (Desk's `setWho`, the `who` marks). **Solo**: your code, the tests and a clock. Watch and Together start each part from Bento's version of the part before, so the pieces fit. Defaults follow the level in Settings (new to code: Watch, learning: Together, an engineer: Solo). Progress (`progress.rounds[id]`: part, mode, turn per part, parts done per mode, splits, clock) lives with the rest of your progress. The round's buttons never ask the AI, so presses there never open the "connect an AI" sheet.

The OpenAI shelf has four rounds: Infection Spreading, the Work Queue, a Memory Allocator (first fit, then free gaps as `[start, length]` that join up, so `Allocator(10**18)` works; its check of the old one-slot-per-value version fails at once with `MemoryError`, never by filling the machine) and a Time-Travel Store (history per key, tombstones, expiry, late writes found by binary search). **Think it through** for the 34 puzzles lives in `src/think.js` (two questions each), shown under the puzzle's buttons by the same `Think` as the rounds; `scripts/check-puzzles.mjs` checks every puzzle has them.

**Python, again** (`loop: 'warmup'`, first on the shelf as *Start here*) is a 30-minute warm-up in the same format for anyone new or rusty: a café class built up through a list and a loop, a dictionary of prices, a first-come-first-served line, and a last part where you write a test function yourself. Its checks run your test on your café and on deliberately broken ones (one that serves the newest order first, one that never serves), so a test only passes if it would catch the bug. Turns can be top-level functions as well as methods (`methodsOf` reads both).

**Autocomplete** (`src/ui/complete.js`) is on in every editor unless Settings turns it off: for Python it suggests built-ins, keywords and the methods you can call, each with what it does in plain words, plus the names on `self` from your own code; other languages use their editor's own suggestions. `scripts/check-rounds.mjs` (part of `npm test`) proves every round in real Python: each part's solution passes its tests and all earlier ones, the previous part's solution fails something new, the starter and every blank-file drill aren't already solved, Bento writing every turn gives a passing part, and each of your turns fails until you write it.

## System design

`src/designs.js` holds designs you break on purpose: `FORCES` (the six things every design answers, each with the moves that answer it and the clever idea that shows one), and `DESIGNS`, each a diagram (`nodes` on a 100 × 56 board, `edges`) plus `breaks`. A break hurts some parts (`hurt`), says what went wrong (`bad`), asks a question with one right move among a few (every option has a `why`), and the right move adds parts (`add`), drops links (`drop`) or renames parts (`relabel`); `diagramAt(design, k)` is the diagram after k fixes. `src/ui/Designs.jsx` draws the shelf on Practice and the studio, a full-screen portal: the live diagram (dots flow along links; hurt parts pulse red and their links stop; new parts pop in) and one card with one button. Options are shown turned round by the break number, so the right move isn't always first. A wrong pick twice notes the design's first skill as shaky (`src/learner.js`); finishing marks `progress.designs[id]`. `scripts/check-designs.mjs` (in `npm test`) checks every break has exactly one right move, real forces, ideas and skills, and that parts exist where they're used and never overlap on the board.

## The daily puzzle

`src/daily.js` is the daily puzzle: one built-in puzzle a day, the same for everyone, numbered from 4 Dec 2026 (easy, middling, hard, and round again; every puzzle has its day before any repeats). Checking today's puzzle so that it works records the day in `progress.dailies` (`noteDaily`, called from `onPuzzleResult`), and `streakOf` counts days in a row with a finished lesson or a daily. `ui/Daily.jsx` draws it: a card at the top of Practice and of the web's Explore (the week as seven dots, the streak, Start), and a line under a puzzle's stars once it's done, with Share (three lines and a link). On the web, `?daily=12` opens that puzzle and `?design=payments` that system design (`hooks/useWebStart.js`); the first-visit tour stays out of the way of both. Nothing is asked of an AI and nothing is sent anywhere.

## The rest of the interview loop

`src/loop.js` is the rounds where you talk instead of type, and none of it uses an AI. `STORIES` are the behavioral questions: each is a story in four boxes (`BOXES`), and `storyChecks` finds what's missing by counting (how long it takes to say at 140 words a minute, whether the action is the biggest box, "I" against "we", a number in the result). `DIVE` is the deep dive on your own project; `diveAbout(atlas)` adds a line per question that names the project's real parts, from what the Atlas already found (its biggest file, the file most others depend on, its tools). `newMock` picks a mock loop (the round and design you've done least, three questions for each talking round), `mockAt` says which station it's on and `mockReport` writes the report and what to work on next. `planFor(text)` turns a pasted job posting into a plan by matching whole words (`SIGNS`) to rounds, designs, puzzles, ideas and stories; the posting itself is never saved. What you write lives in `progress.stories`, `progress.dive` and `progress.mock`. `src/ui/Loop.jsx` draws it: the shelf on Practice, and full screens that borrow the design studio's frame. Saying an answer out loud is a clock and a self-rating; the microphone is never used. Checked by `test/features.test.mjs`.

## The site's explainer pages

The homepage (`site/index.html`) leads with the centered "Take software apart.": the Hacker News and Product Hunt badges, the box for a project or pull request, three example projects, the React challenge, PR #3 and the product recording, styled by `site/style.css`. The header's GitHub star count is read from GitHub by `site/main.js` and is never written into the page; if GitHub doesn't answer, the link reads GitHub. `test/site-home.test.mjs` checks the page as files (including each `?v=` hash), and `scripts/web-home.mjs` (run by `npm run smoke:web`) checks it in Chromium and iPhone WebKit with GitHub's reply played by the test.

`scripts/build-pages.mjs` writes static pages into `site/` from what Bento already has: `/algorithms/<slug>/` for every puzzle (with its Think it through questions) and every clever idea (its ready-made lesson from `src/ideas-prebuilt.json`), `/system-design/<id>/` for every design, and `/how/<slug>/` for popular open-source projects, plus an index for each and `site/sitemap.xml`. The drawings are Bento's own components (`IdeaArt`, `PatternArt`) rendered to SVG. The project pages are written by hand in `scripts/pages/repos.mjs`; `--verify` checks every path they name against the real repo on GitHub and pins the links to that commit (`scripts/pages/repos.lock.json`). `npm test` runs `--check`, which fails if `site/` is out of date, so change the source and run `npm run pages`. Each page's button opens the same thing in the browser version: `/try/?puzzle=<id>`, `?idea=<id>`, `?design=<id>` or `?repo=owner/name` (`src/hooks/useWebStart.js`), with `&from=page` counted as one fixed word.

## Learning about the learner

`src/learner.js` keeps what Bento learns about how you learn, in `progress.learner` on your device. Interview rounds note it: a turn that took a nudge, two or more failed checks, or "Bento, write this one", a wrong "Plan it first" answer, or a Solo part done after opening "I'm stuck" marks that step's skill (an id from `src/skills.js`; each part has `skills`, each of your turns a `skill`) as shaky, with a few words on what it was and where; a quick, unaided pass marks it solid. Struggles outweigh successes and both fade over about forty days; it takes two struggles to call a skill shaky (`isShaky`, `shakyOf`). Rounds use it: your turn opens with its nudge where that skill was shaky, or after two misses; the end of a part suggests Watch (it took help) or Solo (it didn't) for the next; Practice lists the shakiest spots under "Worth another look", each opening its part in Watch. Lessons use it too: `learnerText` writes a few lines (what you're comfortable with, from the skill map's mastery; what's shaky; what you asked lately) that `buildPrompt` adds after the level, telling the model to build on the first and slow down on the second, never quoting them. Settings → *Lessons remember you* turns that off, and *Forget it* clears `progress.learner`. Changing what goes into lesson prompts means running the quality benchmark (`scripts/bench-ai.mjs --compare`).

## Checking lessons and counting AI use

- **`src/verify.js`** tidies a lesson the moment it finishes writing (`tidyLesson`, called from `askLesson`): plain English that has slipped off its lines (`pseudoFits`: lengths, and blank code lines against blank English) is cleared so Desk writes it again by line number, line links and margin notes an AI counted wrong (`fixLinks`, `fixNotes`: pointing at blank lines, or a code-shaped label like `btn.textContent` that's on the next line) are moved back, and the free checks below run at once, web pages included (Bento never runs those). It also checks a fresh lesson once its code has run cleanly. `localChecks` fixes what can be proven for free (line links and notes past the end of the code, quizzes without a valid answer, plain-words lines that don't match the code). `checkPrompt` sends the numbered code, the real output, the paragraphs and the quizzes to the fast model; `applyCheck` applies only answers the model is sure of and only text fixes whose exact quote is in the lesson. Desk stores the result on the lesson as `check`, and Story shows it as the *✓ Checked* badge.
- **Usage**: `runModel` in `electron/ipc/ask.cjs` records every request that got an answer (what it was for, the AI and model, time, and token counts where the CLI reports them) in `usage.json`. Quick answers are saved in `quick-cache.json` for 14 days, keyed by model, voice and prompt. `usage:get` gives the week, and today per AI.
- **Plan limits**: how full each plan is, as the plan counts it, kept in `plan-limits.json` and pushed to the screens (`limits`). Claude sends a `rate_limit_event` with each answer (5-hour and weekly windows); Codex answers `account/rateLimits/read` from its app server and Copilot's allowance comes from GitHub, both without asking a model, so they're read when you open the panel and after each answer. Gemini doesn't share its numbers. `src/ui/Plans.jsx` turns a reading into the sidebar ring, the "Your plans" rows and Home's warning, translating only fixed words (never the numbers).

## Questions about real projects

- **`src/findProject.js`** (no AI): `projectNames(q)` pulls the project name out of a question, `mentionedProject` matches projects you've opened, `pointsBack` spots "it"/"this" questions, and `decide` picks: go straight there, ask which one, or write a lesson. On the web with no AI, `nearestBuiltins` offers the ready-made lessons, puzzles, designs and project pages a question is about; when none is named for it, `looseBuiltins` looks again by word stems and a few everyday names ("hash map" → hashing).
- **`electron/findproject.cjs`**: looks in `/Applications` (an app's `app-update.yml` or `package.json` names its GitHub repo; its icon comes from `sips`), in common code folders (never Documents, Desktop or Downloads, which would trigger a macOS permission prompt), and on GitHub by name. `BENTO_CODE_ROOTS` overrides the folders.
- **The conversation** lives in the Atlas's `AskBar`, saved per project (`bento.atlasThreads`, mirrored to disk). `atlas:search` finds the files whose contents mention the question's words (every code file, up to 2 MB each), and answers read the part of each file where the words are.
- **Big projects**: the analyser walks every file name, then reads up to 3,000 files taking a fair share from every app and package (`pickFiles`), source before tests and docs.

## Where would I change this?

“Where would I change…?” on the project map follows a control to the code behind it, from evidence only. No AI, no running, no edits, no storage.

- **`src/atlas/featureIndex.js`** reads each file with the editor's own parsers (Lezer: JavaScript, JSX, TypeScript, Python) and a small scanner for HTML. It keeps *points*, each with its exact start and end line: functions, JSX handlers (`onClick`, `onSubmit={handleSubmit(onSubmit)}`), submit buttons with no handler (linked to the nearest `<form onSubmit>` around them), `addEventListener` and `.onclick` on an element found by `getElementById`/`querySelector('#id')`/`$('#id')`, literal routes (`app.post('/x', …)`, Flask decorators, Next.js `app/**/route.ts` exports and `pages/api`), requests (`fetch`, `axios.*`), storage calls, socket `emit`/`on`, and imports (relative, `@/`/`~/` only when exactly one file matches, Python relative imports, destructured `require`). A control keeps its own captions and where each is written; a form never takes its buttons' words. Comments, strings and JSX text are never calls.
- **`src/atlas/featureTrace.js`** reads a bounded set of files (the word search's hits, files named after the subject, up to three small HTML pages, then a few imports, ids and addresses further: about 25 reads at most, three at a time, abortable between batches) and links points only by a call to a resolved definition, an import, the form around a button, an exact element id, a prop passed by exactly one parent, or (marked as a weaker *name* match) the same literal address or socket message name on the other side. Starting points are tiered: something you can see and use first, and only candidates with equally strong evidence compete, so exact visible words beat a handler's name and two buttons that both say “Save” are both offered. A walk crosses the wire by name at most once. Unresolved links become **stops** with a reason: a package outside the project, a file that couldn't be read, a function of the same name that nothing imports, several parents passing different callbacks, an address built at run time, no server code for an address, no listener for a message, a page or script that wasn't read.
- **`src/atlas/whereToChange.js`** turns a walk into what the panel shows: steps with a role (control, the way in, handler, step, effect, server) and one plain sentence each, the *words* line (the caption that best matches the question) and the *behavior* step, at most two stops, **proven** connections (other callers found in the files read, files that import the handler's file, test files that import it, which Bento never runs) and **suggested** checks a person can try. Code and labels it shows go through `maskSecrets` (key-shaped values and values assigned to credential names, from `reviewPrivacy.js`). `changeSuggestions` offers up to three real captions from a few screen files. `src/atlas/whereAsk.js` decides which ask-box questions go here (“where/which file … change|edit|rename …”, or “how do I change …” naming a part of the screen or quoted words); every other question still goes to Ask.
- **`src/ui/atlas/WhereToChange.jsx`** is the row on the map (desktop overview and the phone page) and its panel. Each step opens in the file drawer with its exact span as the drawer's *proof*: the drawer re-reads the file and lights the lines only if they still match (`sameLines`), shows the whole span (or its first line when taller than the view) once the late-loading editor is ready, and says the lines changed when they don't. Next and Back move between steps; Escape returns to the step. A newer question aborts an older one, so a late answer never replaces the view; a slow read can be stopped; a built-in example waits for its code to download.
- **Limits.** It follows syntax, not a running program: it never claims a branch runs, a test proves anything or that a change breaks something. Languages other than JavaScript, TypeScript, Python and HTML get mentions only. Dynamic addresses, routes with `[segments]` or `:params`, framework magic (decorated controllers, dependency injection, string-dispatched events, CSS-selected elements other than by id), callbacks passed through more than one component and handlers defined in packages end the path with a stop. Very large files are read up to 140,000 characters.

## Accessibility

`src/ui/a11y.js` holds the shared pieces: `useDialog` (focus moves in, Tab stays inside, Escape closes, focus returns), `pressable` (SVG parts that act like buttons) and `announce` (a polite live region). Colours come in two sets: the bright ones (`--accent`, `--mint`, `--violet`…) are for pictures and lines; words in colour use the `-ink` shades, which reach 4.5:1 on every background in both themes. To check, run axe-core against each screen (the project's audit visits 15 screens in light and dark mode and expects zero violations).

## Windows and Linux

Shortcuts go through `src/platform.js`: `mod(e)` is ⌘ on a Mac and Ctrl elsewhere, and `keys('⌘↵')` writes "Ctrl+Enter" on Windows and Linux. Test tools run the app off-screen: `BENTO_HIDDEN=1`, or automatically whenever a test tool drives it (it adds a debugging port); `BENTO_SHOW=1` shows the window. CI (`.github/workflows/ci.yml`, on every push to `main`) runs the tests on macOS, Windows and Ubuntu, packages the app with `electron-builder --dir`, then opens it and uses it with `scripts/smoke-app.mjs`; a release won't publish unless it passed on that commit. On Windows, `Bento --mcp` reads its input straight from the handle: Electron's `process.stdin` never delivers anything there.

## Finding your CLIs, and updates

- Apps opened from the Dock get a tiny `PATH`. `electron/shellenv.cjs` does what T3 Code does: it asks your login shell once (`$SHELL -ilc`, four-second limit, no stdin) for the `PATH` a new Terminal would have, falls back to `launchctl getenv PATH`, and keeps the usual install folders (Homebrew, npm, bun, pnpm, volta, asdf, `~/.local/bin`, `~/.claude/local`) as a last resort. Everything that starts a CLI waits for it (only in the first moments after launch).
- The welcome's scan also reads each CLI's `--help` and compares it with the options its adapter passes (`compat.flags` in `electron/providers.cjs`). A missing option marks the CLI outdated: the welcome shows its update command, and requests route to the next AI. One click on Install, Sign in or Update runs that AI's command from `ai-catalog.json` in Terminal (`ai:terminal`; no other command can be run this way).
- `electron/updater.cjs`: `electron-updater` against GitHub Releases. It runs only in a packaged, Developer ID–signed copy that has a release feed. It checks 15 s after launch and every 4 h, downloads quietly, and shows **Update ready · Restart** in the sidebar. See [RELEASING.md](RELEASING.md).

- The menu bar is `electron/menu.cjs`. Bento's own commands are sent to the page (`menu` events), which already owns their shortcuts; a menu event that arrives right after the same shortcut was pressed is ignored, so nothing runs twice. Errors go to `electron/log.cjs`, and window size and place to `electron/winstate.cjs`.

- `src/still.js` puts `html.still` on the page while Bento isn't focused or after 45 s without input; the stylesheet pauses only decorative animations under it (and IdeaFlow pauses its SVG motion), so an idle Home costs under 1% CPU instead of about 12%.

## Bento in ChatGPT and Claude (the hosted MCP server)

`mcp/` is Bento as a remote MCP server at `https://mcp.takeitapart.app/mcp`, for ChatGPT (an app), Claude (a custom
connector) and any MCP client. It reads public repos only, by name, with the same engine as `/try`, and no AI:

```
 ChatGPT / Claude ──Streamable HTTP (JSON-RPC, no sessions)──▶ mcp/server.js ──▶ mcp/engine.js
                                                                                   ├─ electron/atlas-core.cjs (gather + analyze files)
                                                                                   └─ src/atlas/* (overview, walk, where to change, walk notes), src/daily.js
```

- **Tools** (`server.js` `TOOLS`): `take_apart`, `walk_step`, `where_to_change`, `explain_file`, `daily_puzzle`. Each
  is read-only and answers twice: Markdown for the AI (`textOf`) and `structuredContent` for the card. A repo that can't
  be read is an answer (`isError` with a sentence), not a protocol error.
- **Two voices** (`mcp/eli5.js`): every answer is also told simply, from what the code shows, never made up: what
  the project is (a toolbox, a shop, a helper you type to), its layers (an app's shop window, front desk, kitchen and
  storeroom; Bento's own names otherwise), what each step is on the walk (the front door, the meeting point, the engine
  room…), and what a line makes (“a recipe called …”, with common names like `req` said plainly). Tools take `eli5`
  (default true); the AI's text leads with the plain picture and says how to teach with it.
- **The card** (`mcp/card/`, MCP Apps): one self-contained page at `ui://bento/card.html`
  (`text/html;profile=mcp-app`), linked from every tool by `_meta.ui.resourceUri` (and `openai/outputTemplate` for
  ChatGPT). It uses `@modelcontextprotocol/ext-apps` `App`: `ontoolresult` draws (Simple ⇄ Real terms switch),
  `callServerTool` moves the walk and opens a file from the layer map, a quick check asks about the project's own code
  (`projectQuestion.js`), `sendMessage` asks the suggested next question, `updateModelContext` tells the AI where the
  person is, `openLink` opens the same place in `/try`. Repo text only ever goes in as text nodes.
- **Reading a repo** (`engine.js readProject`): GitHub's tree (with `GITHUB_TOKEN` if set), else jsDelivr, else the
  lists saved with the site; files from raw.githubusercontent, else jsDelivr; at most 400 files, as `/try` does.
- **Reading guides** (`guides.js`): for the ~40 projects people try first, what it is, three or four named steps and
  one question are written down, because curl's or Postgres' real start can't be told from file names. Only the pointing
  is saved: each step is a file and text to find in it, looked up in the project as it is now, and with fewer than three
  still there Bento's own reading is used. `node mcp/check-guides.mjs` checks them all.
- **Packs** (`engine.js packOf`): a project's overview, every step and the files its layers open are worked out once.
  A request looks in this copy's memory, then the packs saved with the site (`packs.mjs`, made by `pages.yml` on each
  deploy and weekly, `/try/packs/`), then the CDN (`GET /pack/owner/name`: a day fresh, six more while a new one is
  made), and only then reads the code. The whole pack rides to the card in `_meta['bento/carry']`, which hosts don't
  show the AI, so Next, Back and opening a file ask the server nothing. Raise `PACK` when a pack's contents change.
  `where_to_change` and `explain_file` read the project itself; questions are never kept.
- **Build and deploy**: `cd mcp && npm run build` bundles the server, the engine and the card into `deploy/api/mcp.js`
  (Vercel project `bento-mcp`); `npm test [url]` checks a server with the official MCP client; `node dev.mjs` serves it
  on this computer with a stand-in chat host at `/harness/index.html`.
- **What it sees**: a public repo's name, a path or line, and the question asked about it. See
  [the privacy page](https://takeitapart.app/privacy/).

## My projects, and the plugin

`plugin/` is one engine with two homes: Bento's plugin for Claude Code, and **My projects** in the app.

```
your agent ──hooks──▶ plugin/dist/bento.mjs ─┐
                                             ├─▶ ~/.bento (a small Git store of its own, one per project) ─▶ the city page
Claude Code and Codex logs ──▶ watch.mjs ────┘        127.0.0.1 with a key (plugin) · city://bento in a frame (app)
```

- `snap.mjs` keeps the files as they were when you asked, `change.mjs` and `story.mjs` say what differs and what the agent's own words left out, `work.mjs` puts them together, `card.mjs` writes the few lines shown in a session. There is no AI anywhere in it.
- In a session, `hooks/register.tsx` draws the card where Claude Code can draw; the `Stop` hook says it in words elsewhere. After a pull request is opened, `work.branch()` compares the whole branch with its description.
- `plugin/src/journey.mjs` finds the way a change sits on (JavaScript, TypeScript, Python): back through the functions that call it to a screen, a request or where the program starts, and on to what it calls, in order. A screen counts only when it asks the same address with the same method. Nothing is guessed: with no call to follow there is no way. The page opens on the city; *Step by step* shows the way.
- In the app, `electron/ipc/city.cjs` runs the engine in a utility process. It's off until you turn it on. `watch.mjs` reads new lines of the session logs and never changes them. The page is served on `city://bento` in a frame with no bridge to the app; every request goes through the main process, which adds a key made for that run.
- Two agents in one project at once: what changed is shown, and neither is said to have left it out.
- `vite build` puts the engine and its page in `dist/city` (`plugin/build.mjs`). Tests: `npm run test:plugin`, `scripts/smoke-city.mjs`, and `claude plugin test plugin`.

## Your own agent uses Bento (MCP)

Lessons usually go one way: Bento asks your AI and draws what comes back. `electron/agent.cjs` adds the other way: your
own agent (Claude Code, Codex, Gemini, Copilot, Cursor…) does the thinking and uses Bento as its classroom, so Bento
spends nothing of your plan.

```
 agent ──stdio, MCP──▶ Bento --mcp (no window, no Dock icon) ──socket──▶ the open Bento (ipc/agent.cjs) ──IPC──▶ useAgentBridge
```

- **`Bento --mcp`** is the app itself, started by the agent with one switch. `main.cjs` sees it before anything else
  starts (no window, no one-copy lock, a scratch folder of its own) and runs `bridge()`: MCP over standard input and
  output (`initialize`, `tools/list`, `tools/call`), nothing else ever written to standard output. A shipped copy opens
  Bento in the background if it isn't running; test and demo profiles never do.
- **The socket** is `agent.sock` in Bento's data folder (a named pipe on Windows), made by `serve()` once the app is
  ready, readable only by your user (0600). Arguments are checked in `checkArgs()` before the window sees them, and the
  agent gets a sentence it can act on when something is wrong.
- **The local review** uses `review_changes` with an absolute Git `folder` and optional `scope`. The default `auto` prefers current edits and falls back to the latest commit. Use `edits` to stay on the working view or `last_commit` to read the commit directly. The main process asks for approval before looking up the folder. The window receives a session handle, display name and scope. The agent receives only an acknowledgement or a generic error. During the review, `get_learner_view` reports a private review and the lesson tools cannot run or highlight local code.
- **The window** (`src/hooks/useAgentBridge.js`, with the pure parts in `src/agent.js`) does each tool: `show_lesson` turns the agent's
  fields into Bento blocks and opens a finished lesson signed "from Claude Code" (it waits for the first run and reports
  it), `get_learner_view` describes the page and the editor's code with line numbers, `highlight_code` sets the same
  line highlight a `[[4-6|link]]` does and pins the note open, `run_code` runs through the desk and reports logs,
  pictures and the error line (`describeRun()`).
- **No quiet spending:** a lesson from an agent never triggers Bento's own AI (no plain-English fill-in, no repair, no
  double-check); the agent is told about errors and fixes its own.

`scripts/smoke-agent.mjs` drives all of it as an agent would, against a hidden Bento with no AI; `smoke-app.mjs`
checks `--mcp` on the signed release too.

## 5. Storage

Everything is local. The renderer saves to `localStorage` and mirrors to `bento-store.json` on disk (`store:set`). On launch, whichever copy is newer wins. Lessons are the exception to "same data in both": browser storage holds the newest 60 for a fast start, and the disk copy holds all of them (up to 2,000), merged back in at launch (`saveLessons` in `src/store.js`). Atlases and site results live in their own cache files.

Every day (at launch and every 4 hours), `electron/snapshots.cjs` writes `Backups/Bento backup YYYY-MM-DD.json` in the backup format `backup:load` reads, and keeps the newest seven.

## Code layout

```
electron/                 the main process (Node)
  main.cjs                app lifecycle, the window, the IPC guard, process helpers, and the shared context
  ipc/<area>.cjs          one module per group of IPC handlers; each exports register(ctx)
    connections           finding each AI's CLI, its sign-in, Terminal for install and login
    plan-limits           how full each plan is
    ask                   runModel(), lessons streaming in (ask:*), quick answers, what used your AI
    folders, files        local folders; lesson web pages, exports, saving
    github, atlas, search gh, bringing a repo in and taking it apart, search and websites
    store                 the disk mirror of what the page saves, backups
    devices, agent        your phone and iPad; your own AI agent (MCP)
  providers.cjs           one adapter per AI CLI;  prompts.cjs  the system prompts
  atlas.cjs, worker.cjs   static analysis of a repo, on a thread of its own
src/                      the renderer (React)
  App.jsx                 wires the hooks together and lays out the screens
  screens/                the larger screens App.jsx shows (a lesson, a project's Atlas)
  ui/                     components; the big ones keep their parts in a folder of the same name:
    Story.jsx  story/     a lesson's story: checks, what's next, its own buttons, the AI thinking
    Desk.jsx   desk/      the code panel: running it, its files, plain English, the twin, repairs and fact checks
    Stage.jsx  stage/     what the code does: output, stepping through, growth, tests
    Atlas.jsx  atlas/     a project taken apart (and atlas/phone/ for the phone's version)
  hooks/                  the app's state and behaviour, one hook per job: useLessons (opening and asking),
                          usePersistence (saving), useQuestionRouting, useNavigation, useLibrary (repos,
                          folders, sites)... index.js lists them all
  runtime/                running code: Python, JavaScript, TypeScript workers
  atlas/                  what a repo is made of (stack detection, the catalog, prompts)
  styles/app, styles/touch  the styles, one file per screen, imported in cascade order by index.css
```

`main.cjs` builds one `ctx` object of getters, so a module always sees the current window and settings, and each
module's exports join it for the modules after it. Nothing else is shared between modules.

Checks: `npm run lint` (ESLint, no warnings allowed), `npm run format:check` (Prettier), `npm run typecheck`
(TypeScript over all the JavaScript and every component, with `checkJs`), `npm test`, `npm run smoke` (the app),
`npm run smoke:phone` and `npm run smoke:web` (the site and /try).

## Where to add things

- A clever idea: `src/ideas.js` plus a small SVG in `src/ui/IdeaArt.jsx`.
- A tool: `src/atlas/catalog.js`, then run `node scripts/gen-icons.mjs`.
- A website signature: `SITE_SIGNS` in `src/atlas/site.js`.
- A path stop: `src/paths.js` (see Paths above).
- A puzzle: add it to its pattern's file in `src/puzzles/` (statement in your own words, starter, clever solution, tests, gremlins, a worst-case `make_input`), then run `node scripts/check-puzzles.mjs`.
- A "how it works" page for a project: add an entry to `scripts/pages/repos.mjs` (read the code first; every path must be real), then `node scripts/build-pages.mjs --verify` and `npm run pages`.
- A behavioral or deep-dive question: `STORIES` or `DIVE` in `src/loop.js`.
- An algorithm race: add it to `scripts/gen-races.py` and run it. Code and pseudocode are paired line by line, and the script checks they match.

## Safety

- **Your AI can only write text.** Every AI runs with its tools, plugins and tool servers off and none of your personal settings (see the adapters above). None can run commands, read files or edit anything through Bento.
- **Repos are read, never run.** Cloned code is only parsed (regexes and file reads). Bento never installs dependencies or executes anything from a repo.
- **Lesson code runs sandboxed.** Python and JavaScript run in Web Workers with step and time limits. Lesson web pages are served from `play://`, a separate origin in a sandboxed iframe, so they can't reach the app or its bridge.
- **Websites are fetched like a browser would, without your cookies.** Private and local addresses (`localhost`, `10.*`, `192.168.*`, `*.local`) are refused.
- **Lesson code reaches the public internet only.** `urllib`, `requests` and `fetch` in lesson code go through `/__net`, answered by `electron/netfetch.cjs` (and by the same file in `vite.config.js` during development). It allows http(s) only, refuses local names and private, loopback and link-local addresses, and checks the address again at the moment of connecting (Node's `lookup` hook), so a name can't switch to a local address after it was checked (DNS rebinding). Every redirect goes through the same check. Answers are capped at 15 seconds and 5 MB, and no cookies are sent.
- **The window only shows Bento.** `will-navigate` blocks every page that isn't Bento's own. Links open in your browser, and only `https:`, `http:` and `mailto:` ever leave the app. Webviews and new windows are refused.
- **Only Bento's page can use the bridge.** Every IPC call is checked against the sender's address (`app://bento`, or the Vite server in development). Permission requests (camera, microphone, location…) are denied, except notifications, copying and fullscreen for Bento's own page.
- **Only real project folders open by themselves.** A folder dropped in or reopened after a restart can't be the whole disk, your home folder, a system folder or a place secrets live (`~/.ssh`, `~/.aws`, `~/Library`…); see `electron/roots.cjs`. Choosing a folder in the Open dialog is up to you.
- **Files stay inside what you opened.** `folder:read` resolves real paths, so `../` and symlinks in a downloaded project ("notes → ~/.ssh") can't reach outside it. Repo names must be `owner/name`.
- **Saves never leave half a file.** Bento's own files (`bento-store.json`, usage, the quick-answer and Atlas caches) are written as a new copy and then swapped in (`electron/safewrite.cjs`), so a full disk or a crash mid-save keeps the last good copy.
- **Tests can use pretend AIs.** `BENTO_FAKE_AI=test/fixtures/fake-ai.mjs` with `BENTO_FAKE_AS=claude,codex,gemini,copilot` (honoured only in hidden test mode) stands in for each CLI: answering `--version`, `--help`, sign-in and limits like the real one, and streaming a short lesson in its own format. `scripts/smoke-stream.mjs` and `scripts/smoke-ais.mjs` use them to check asking, streaming, each AI in turn, the plan meters and falling back to the next AI, on every CI run, for free.
- **A hidden CLI is never started.** `BENTO_PRETEND_MISSING=claude,codex,gemini,copilot,gh` (used by tests) refuses to run those tools at all, so a test can never quietly spend your plan.
- **The shipped app is locked.** Signed with the hardened runtime, code in an integrity-checked asar, and Electron's `RunAsNode`, `NODE_OPTIONS` and `--inspect` switches off. See [RELEASING.md](RELEASING.md).
- **The renderer has no Node access.** `contextIsolation` and `sandbox` are on, and everything privileged goes through a small, explicit IPC list in `electron/preload.cjs`.
- **No telemetry.** Bento has no server for your code (the hosted MCP server reads public repos only, by name: `mcp/`). The only network traffic is your CLI talking to its provider, `gh` or `git` talking to GitHub, websites you ask it to read, and Pyodide's CDN when lesson code imports a package like numpy. (The web version at `/try` reads public repos from GitHub, or jsDelivr when GitHub's hourly limit is reached (a project too big for jsDelivr that the site links to has its file list saved with the site: `scripts/repo-lists.mjs`), and, if you connect an AI there, talks to OpenRouter straight from your browser with a key only that browser keeps: `src/web/`. A question there that no lesson is named for, with no AI connected, sends only its topic ("hash map", never the question around it, and never one about your own code) to Wikipedia's public API for the opening of its article: `src/web/wiki.js`. `/try` and the website count visits anonymously, one row per event with no cookies, IP or ID: `count` in `src/web.js` and `site/main.js`. The Mac app never counts.)
