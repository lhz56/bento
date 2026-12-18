# Does the first minute show what an edit does?

Tested on December 14, 2026, on Bento's own first-parent history, read from Git with `scripts/bench-last-commit.mjs`. The 19 commits after `28ab3b2` (`28ab3b2..e0b9400`) are reported separately. Two of them, `dad9d9b` and `e0b9400`, were named acceptance cases, and the rule for unrelated tests was adjusted after seeing `d81a384`. The made-up projects below are the out-of-sample check. Every citation the review shows (each storyboard step, each before and after value and every follow-up answer) was compared with the Git blob on its own side. No project code, test or AI ran. One project's history can expose wrong or weak explanations. It cannot show how quickly people understand a change. That needs the pilot sessions.

## What the fourth pass changed

In `27e05e2`, *What checks it?* said three test lines mentioned `readMerged`. All three were real lines in `test/pull.test.mjs`, but only line 115 named the function. Lines 113 and 114 matched on the file name alone.

Pilot 5 finds four changed lines that name the function and shows three of them (115, 128 and 137). If only the file names match, Bento labels the link **Similar file name** and explains that coverage is uncertain. For a new screen it counts one label at a time, so a heading, an unrelated button and a longer word cannot inflate one another’s counts. Two regression tests cover the distinction, including skipped checks.

The opening of each of the 133 reviews stayed the same. All 65 visual citations and 221 follow-up citations matched Git. By group (100, 14 and 19 commits), the follow-up totals are 160, 25 and 36. The earlier passes below retain their original results.

## What the third pass changed

After pilot 3, an independent run of the whole pipeline on made-up patches found that the test reader's filters weren't applied everywhere else (`0.4.0-pilot.4` fixes it):

1. **A password or token could reach the first minute.** `assert.equal(fee('Bearer …'), 2)` and `validatePass('…')` became a title and a graded question through the older single-check reader, even inside `test.skip`. A password typed into an aliased field (`const box = page.locator('#password')`) or an authorization header in a stated expectation was refused as a story but still shown in the proof lines and follow-up citations. One rule (`src/atlas/reviewPrivacy.js`) now marks, once per change, every line that holds such a value and every other line that repeats it, in JavaScript, TypeScript, Python and settings files. No title, question, step, pair, sketch, trial or answer is built from a marked line. Its citation keeps the side, file and line without the text, shown as a covered line that opens the full diff. A last check over every generated word falls back to a plain description. Lines that only name such a field (`getByLabel('Password')`, `password.length < 8`) and ordinary values (`fee('…')`) are unaffected.
2. **A check that may not run was graded.** `assert.equal(fee(49), 7)` replacing `3` inside `test.skip`, `test.fail` or an `if` was asked as “Which result does this test expect from fee(49)?”. The older reader now follows `testEvidence.js`: skipped, expected-to-fail, conditional and looping checks are never graded. The fallback says which (“Changes a skipped test in fees.test.js.”), and *What checks it?* doesn't offer such a line as verification.
3. **A comment claimed a screen change.** Changing `// <button>Delete</button>` to `// <button>Save</button>` read “Removes part of the interface in Dialog.jsx.”. An edit to comments, blank lines or the text inside a string now says only that, with the label *Changed line*. Markup returned on one line (`return <section><h1>…</h1><button …>…</button></section>;`) now reads as new words on screen like the same markup over several lines; markup in quotes, templates and comments doesn't, and neither do words inside a hidden or unrendered element (`hidden`, `aria-hidden`, `display: none`, `<template>`). Before, `aria-hidden` hid only an element's own words, not a heading or button inside it.

On the 133 commits (`node scripts/bench-last-commit.mjs`, `--review`, `--held-out`) every assertion passed and **every opening is the same as in pilot 3**. Every line Bento cites, a covered one included, was checked against Git on its side. Bento's own history holds no value the rule marks in an opening or a follow-up (0 covered citations). Further into the walk:

| Change | Parts |
| --- | ---: |
| Comment-only parts now say “Changes only comments in …”; 7 of them said “Removes part of the interface” | 18 |
| A patch that starts inside a template: a plain description instead of a claim read from lines Bento couldn't tell apart (`cd3bd58`, `334e3c3`) | 2 |
| A test part named as a check that runs only in some cases (`fea0bc6`) | 1 |
| A check inside a loop no longer graded (`png.readUInt32BE(16)` in `7ccc1e1`'s walk: 147 → 146 questions) | 1 |
| *What checks it?* swaps a line inside `if (phone)` for one that always runs (`1513a83`) | 1 |
| *New on screen* cites a one-line status message (`9d40cff`, held-out picture citations 20 → 21) | 1 |

`test/review-privacy.test.mjs` drives the real pipeline on the cases above and collects every word the 60-second view can show, before and after an answer. A Git fixture in `test/review-fixtures.test.mjs` adds a password in a test, the same value in code, a skipped check and a comment edit, and the hidden app check opens the same kinds of commits and reads the rendered review in light and dark.

## What the second pass changed

The first pass (private pilot `0.4.0-pilot.2`) made the opening lead with a test's expectation. A review of its screens found four faults, each reproduced with the helpers in `test/review-story.test.mjs` and fixed here (`0.4.0-pilot.3`):

1. **Code soup in a storyboard.** `dad9d9b` was titled “Typed text, then Escape and 3 more steps”, with three tiles of raw `wait()` and `focusAsk()` calls of equal weight, and the same calls in *How can I try it?*. It now asks the test's prediction, “What happens to typed text after Escape?”, and shows four tiles: type, Escape, ⌘L (read from the `focusAsk` helper defined in the same patch, citing that line), then the hidden check. The two `wait()` calls, which Bento can't read, are listed as written in a closed list under the steps, each opening its line. *How can I try it?* is four plain sentences. A blur, focus, hover, tick or double-click is never called a click: `fill('Tea')`, `blur()`, `focus()` then the same value reads “What happens to typed text when you leave the field?”, with Leave and Back to tiles.
2. **False pairs and leaked secrets.** `lookup('A  B')` → `5` and `lookup('A B')` → `6` was shown as one check with a new value. Calls are now compared exactly as written, string contents included, in JavaScript and Python, and a pair needs both lines in one run of edits in the same block. A pair inside `test.skip`, `describe.skip`, `xit`, `test.fail`, a skipped or expected-to-fail Python test or an `if` is never shown, and the older single-check readings follow the same rule. A password filled into another field between the typed text and the check showed in full on the storyboard and in *How can I try it?*. Any step that touches a credential (another field, an alias, a sign-in helper, a literal) now keeps the whole story and its lines off the screen. A stated expectation never echoes a secret-looking expected value.
3. **An unrelated test overshadowing new UI.** `d81a384` opened on a draft test unrelated to its new welcome screen. A new part of a screen now opens as **New on screen**, with each heading, button, link and field it adds and its exact line: “New on screen: “Understand what your AI changed.” and the “Review my changes” button”. It asks what a control should do, grades nothing and says nothing about what was there before. It leads when the commit is about those words, or when there is no commit subject.
4. **The iPhone check in `npm run smoke:web`.** See [the iPhone tap](#the-iphone-tap-in-the-web-smoke).

Early returns now name their effect (“Keeps going”, “Calls retry, then stops”) instead of “Skip this return”, and a one-line `if (x) save()` asks whether the call happens.

## A tighter relevance guarantee

The first pass asserted that a graded question leads whenever one exists. That rule made `d81a384` open on an unrelated test. It is replaced by two assertions in `scripts/bench-last-commit.mjs`, checked on all 133 commits:

- A graded question leads whenever one exists about the change, except that new words on a screen may lead instead. Graded questions about tests that aren't tied to the changed code don't count.
- A test leads only when it is tied to the changed program code: a changed line names the element it uses (`id="atlas-ask"` for `#atlas-ask`, a label or placeholder for a role name), the change edits the function or message it checks, or the test file is named like a changed file. A test tied only by a shared word waits behind new words on screen. A test with no tie never leads while program code changed.

## Held-out commits

| Measure | `e0b9400` reader | Pilot 2 | Pilot 3 |
| --- | ---: | ---: | ---: |
| Openings with a graded prediction | 11 of 19 | 12 | 8 |
| Openings that show new words on screen | 0 | 0 | 5 |
| Openings on a changed test | 0 (17 commits touched tests) | 3 | 2 |
| Openings on an early return | 7 | 5 | 3 |
| Open prompts and documentation | 7 | 7 | 6 |
| Openings that ask about a term identical on both sides | 1 (`dad9d9b`) | 0 | 0 |
| Picture citations (tiles, lines as written, helper lines, screen words, before and after) matched to Git | none shown | 12 of 12 | 20 of 20 |
| Follow-up citations matched to Git | none shown | 32 of 32 | 37 of 37 |

Fewer openings are graded because five now show new words on a screen, which grade nothing by design. In the same commits they replaced the unrelated draft test in `d81a384`, an early return, two limits and a conditional render. `7df47bf` moved the other way, from an open prompt to a graded guarded call.

| Commit | Opens on | Kind | First question → answer |
| --- | --- | --- | --- |
| `e0b9400` | `scripts/smoke-phone.mjs:377` | Stated expectation | “opening a file should share one download” · If requests were 2 here, would this check be met? → No |
| `dad9d9b` | `scripts/check-local-review.mjs:449` | Storyboard, lines 444 to 449 | What happens to typed text after Escape? · After these steps, is the typed text still there? → Yes |
| `5bef250` | `src/ui/BigPicture.jsx:216` | Open prompt | What happens if box.current is missing? |
| `fb864a7` | `scripts/smoke-app.mjs:163` | Open prompt | Which input takes a different path now? |
| `d875bea` | `src/App.jsx:599` | Open prompt | Which input takes a different path now? |
| `d81a384` | `src/ui/Onboarding.jsx:854` | New on screen | What do you expect “Review my changes” to do? |
| `bf262cf` | `src/ui/Atlas.jsx:307` | Open prompt | What happens if jump.current is missing? |
| `9d40cff` | `src/ui/Settings.jsx:752` | New on screen | Where would you expect to see “Connect your coding agent”? |
| `9fc7e26` | `src/ui/Side.jsx:5` | Open prompt | What happens if import.meta.env is missing? |
| `ceccb5d` | `scripts/verify-mac-release.mjs:141` | Guarded call | If pilot counts as false, what happens at this line? → Skips ok |
| `f26c106` | `src/ui/Onboarding.jsx:321` | New on screen | What do you expect “Review my changes” to do? |
| `6200350` | `src/ui/HomeIntents.jsx:175` | New on screen | What do you expect “Engineering journal” to do? |
| `ca3fc76` | `src/atlas/reviewPrompt.js:291` | Early return | If caution counts as false, what happens at this line? → Keeps going |
| `7df47bf` | `src/ui/Atlas.jsx:313` | Guarded call | If motion.transitionProperty is 'grid-template-rows', what happens at this line? → Calls motion.finish |
| `f35ed3c` | `docs/ARCHITECTURE.md:87` | Open prompt | Does the wording still match what the project does? |
| `334e3c3` | `src/atlas/reviewEvidence.js:161` | Early return | If hunk.plus is 1, what happens at this line? → Keeps going |
| `2032a2e` | `src/screens/LocalChangesScreen.jsx:411` | New on screen | What do you expect “Check my prompt” to do? |
| `3505635` | `src/atlas/reviewEvidence.js:68` | Guarded call | If term is 'test', what happens at this line? → Skips set.add |
| `3713847` | `src/atlas/testEvidence.js:58` | Early return | If body.length is 1, what happens at this line? → Keeps going |

## Earlier samples

| Measure | 100 commits to v0.3.15 | 14 commits to `28ab3b2` |
| --- | --- | --- |
| Openings unchanged since pilot 2 | 72 | 8 |
| Same line, new wording | 15 (early returns and “Adds” for a new line) | 3 |
| Opening moved | 13: seven to new words on screen, four to a guarded call, one from an unrelated image-size test to the commit's week window, one between two open prompts | 3, all to new words on screen |
| Picture citations matched to Git | 29 of 29 | 15 of 15 |
| Follow-up citations matched to Git | 160 of 160 | 28 of 28 |
| Earlier guarantees (HTML titles, event sequence, unread items, three test openings) | all hold, unread items as a follow-on question (below) | all hold |

`1513a83`, which adds the whole *What's changed* screen, now opens on its words and its **Follow** button. Its unread-items question, guarded since the first benchmark, is still asserted with its slider in the same review. `c6ccba3` still opens on its changed heading. Run `node scripts/bench-last-commit.mjs`, add `--review` or `--held-out`, and add `--print` to list every opening.

## Line-by-line review of the 33 recent openings

Each opening in the 14 and the 19 was read against its source lines again.

- **Accurate and about the change (27).** `e0b9400`, `dad9d9b`, `d81a384`, `9d40cff`, `ceccb5d`, `f26c106`, `6200350`, `ca3fc76`, `7df47bf`, `334e3c3`, `2032a2e`, `3505635`, `3713847`, `a9be59a`, `b0e3e9b`, `5068b90`, `8fb40c2`, `f5dd984`, `bc85b99`, `eee7786`, `bdb7689`, `26f3c75`, `0da452e`, `1f61efa`, and the three documentation openings `f35ed3c`, `28ab3b2` and `e3b7204`.
- **Accurate but weak (6).** `5bef250`, `fb864a7`, `d875bea`, `bf262cf`, `9fc7e26` and `0ddec0b` open on an open prompt about a condition or a missing value. The lines are right, but the prompt doesn't name the effect. `b0e3e9b` and `7df47bf` moved out of this group: each now asks whether a guarded call happens, and `b0e3e9b` no longer says “Changes a condition” for a new line.
- **Accurate but off-center (0, 1 before).** `d81a384` opens on its new welcome screen.
- **False or misleading (0).**

Across the 33, every follow-up answer cites only lines that exist on the stated side.

## Out-of-sample projects

`test/review-fixtures.test.mjs` builds disposable repositories for projects unrelated to Bento and reviews their last commit as the app does. Every citation, including each line listed as written, each helper's own line and each word on screen, is checked against Git.

- A TypeScript app whose browser test types a note, presses Escape, clicks **Notes** and expects the note: “What happens to typed text after Escape?”, with Type, Press, Click and Check tiles.
- A Python package whose test changes `assert with_tax(100) == 108` to `== 110`. The review opens on the pair, with both real values.
- A Go service with no tests whose fan starts at `temp >= 28` instead of `temp > 30`. The boundary leads.
- A JSX button that reads “Save draft” instead of “Save”. Both versions of the words are shown, the new one after a prediction.
- **A new project without tests.** Its first commit adds a garden planner screen. The review opens on “New on screen: “Plan your garden” and the “Add a bed” button”, shows each word with its line, says the file is new and lists what to try.
- **A new project with tests.** Its first commit adds a note form, a browser test that fills the form's labelled field, clicks **Save note**, reloads and expects the note, and an unrelated formatting test. The browser test leads because it names the new field.
- **Commits built to mislead:** an unrelated profile test, a skipped test, a deleted test, a failure message, a password field, a spaced-out input (`lookup('A  B')` → `lookup('A B')`), a pair inside `describe.skip` and a story with a password filled between its steps. None of them leads or becomes a storyboard, pair or stated expectation, and the password never appears.

`test/review-story.test.mjs` also covers verbs (leave, return, point at, tick, double-click, reload, keys), helpers with and without parameters, Playwright's own focus and visibility checks, every skipped and conditional form above in both languages, sign-in helpers and aliases, the relevance ties and the words a screen counts as new.

## The iPhone tap in the web smoke

`npm run smoke:web` failed one step on this Mac, on both `e0b9400` and `2b5250e`: “trace checkout to the saved row without AI”. Measured in the same iPhone 15 Pro emulation:

- At first load, the **Trace a feature** choice sits at y 566–635 of a 659-point screen. The sticky question bar covers 581–659, so a hit test at the choice's center lands on the bar's form. A person sees two icons above the bar and scrolls.
- Focus, the keyboard and VoiceOver move a control into view with the browser's own scrolling. On a computer the page reserves 84 points above the bar for that; on a phone it reserved none. Focusing the covered choice left it under the bar. It now stops 60 points higher, clear of the bar (`scroll-padding-bottom` on the phone's project page). The page's smooth scrolling now also respects reduced motion.
- A real touchscreen tap on the choice, once scrolled clear, delivers its touch, pointer and click events to the button, which opens. A mouse click at the same point arrives at (−1100, 1440) on `<html>`: this Mac's Playwright WebKit delivers mouse events in iPhone emulation at the wrong place. Every other phone step in the file already taps on touch devices.

The step now taps on touch devices and clicks on a computer, the gesture each person uses, with Playwright's usual scrolling, waiting and hit checks. Nothing is forced, skipped or dispatched from script, and it checks that the trace actually opened. The whole web smoke then passed in Chromium and iPhone WebKit.

## Sharing

`scripts/check-review-examples.mjs` opens all ten example files from disk in Chromium and WebKit, light and dark, with reduced motion, on a computer and a phone, and blocks every request. Each plays with only the keyboard. None asks the network for anything or overflows the width. The hidden app check saves an example from a review of a project with a distinctive name and compares the file byte for byte with the fixed content. It then opens it in a sandboxed window with no network. A *New on screen* opening offers no example, because none of the ten is about new controls.

## Limits

- Private values are recognized by their shape (an authorization header, known key formats, a long random run) and by what they are given to or compared with (a password, PIN, token or key field, a password check, a sign-in step, a setting with such a name). A secret with none of these marks, such as a plain word typed into an ordinary field, isn't recognized. A 40 or 64 digit hexadecimal string reads as a commit or checksum and is shown. A few ordinary values next to such names may be covered too.
- “Changes only text inside strings” relies on the patch showing where the string starts and ends. Where it starts inside a template, Bento counts lines instead.
- Storyboards read JavaScript and TypeScript tests. Python browser tests, page objects and helpers with parameters aren't followed. A helper is read only when the patch defines it as one action with no parameters.
- *New on screen* reads JSX, Vue, Svelte and HTML lines. Text built entirely in code, translations and components that take their words as props aren't read, and the sketch shows words and kinds of controls in source order, not the real layout.
- A stated expectation needs an English message with *should*, *must* or *needs to*.
- A test tied to the code by a shared word only can still be unrelated, and a related test can use different words.
- “Same words” follow-up answers are suggestions and are marked **Not certain**.
- Every expectation is static. Bento never runs the tests it quotes.
