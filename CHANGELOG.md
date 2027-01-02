# Changelog

Each version's section becomes its GitHub release notes, which is what "What's new" in the sidebar opens.
Write for learners, not for developers.

## Unreleased

- **My projects**: see the code you work on with Claude Code or Codex drawn as a small city: every file is a block, taller for more code. There’s a full 3D one too, with streets and trees, if you like that better. Turn it on with one press, and it keeps up by itself: each time your agent finishes, what it changed stands out, what its summary left out is orange, and a line runs to what that touches. It works by reading the logs those agents keep on your computer. No AI is used, and nothing is sent anywhere.
- **Follow a change through your app**: from the screen it starts on, through each step in the order the code runs, to what it saves or sends, with the step that changed in orange. Press *Step by step* on any change it can follow.
- **Python projects are joined up better**: `from app import crud` now leads to `crud.py`, not to its folder’s empty first file.
- **It remembers what matters to you**: press *Always keep it at 8* on a change, and if one ever breaks that, it’s the first thing you see. Open any file for its story: what you asked, what really changed, and what you weren’t told.
- **Refreshing keeps your project open** (in your browser), and its address can be copied and sent to someone.
- **“Where would I change…?” finds functions written onto something**, like Express’s `res.sendFile = function`, instead of a line that only uses them.
- **“Built with” skips made-up code**: an import inside a test’s example text no longer counts as a tool the project uses.
- **The button that walks you through a project says “Start here”**.
- **Not every Java project is a Spring project.** Bento said so for any project with a Java build file; now it looks for Spring’s own settings.
- **Where a project starts is found in more languages**: Java, Kotlin, Swift, Zig, Dart, PHP and Rails apps, and a small side program in another language is no longer taken for the start.
- **Letters no longer arrive broken**: in lessons with accents, emoji, or languages like Burmese, Chinese and Spanish, a letter could turn into “�”. Now every one arrives whole.
- **Your computer stays out of reach of lesson code**: one unusual way of writing a local address used to get past Bento’s check. It doesn’t any more.
- **Each walkthrough has its own link** (in your browser), like takeitapart.app/try/map/, and sending it shows a picture of what it takes apart.
- **“The fastest way” really finds one** (in your browser): drag two pins across the middle of Paris and watch it find the nearest roads, use its shortcuts and open them back up into streets. Turn the shortcuts off to see how much more it would have to check.
- **“Name that song” really names one** (in your browser): see the picture it makes of a tune, the dots it keeps and the pairs it ties, then turn up a real café until it can’t tell any more. **Hear it** plays what it’s listening to.
- **A new walkthrough each day until December 30**: how an app knows what you’ll like, how big files get small, how your phone knows where you are, how a chess computer picks its move, and how your inbox spots spam. The newest comes first on Learn.
- **On a phone, the first screen in your browser is there almost at once**, even on a slow connection, and a press made before Bento has finished loading still counts.
- **The first walkthrough sets off sooner** (in your browser), as soon as its block has opened.
- **Your own project’s first picture is more honest**: an editor or a C library with a handlers or lambda folder isn’t drawn as a server, a helper script’s tools stay out of it, and it never says a project uses no outside tools when Bento just doesn’t know them.
- **Go projects’ package lists are read**, so Bento sees what they’re built with.
- **A command-line tool isn’t drawn as a web server** just because it talks to one, as GitHub’s own `gh` and Hugo were.
- **“Built with” is more exact**: a tool only the tests use stays out of it, and Phoenix, Cobra and Bubble Tea are now known.
- **Import loops are real ones**: files that only share a Go package or a Rust module, or import nothing but types, aren’t called a loop any more.
- **A project’s story starts at a real button**, never a text field or something that deletes.
- **With no AI connected, nothing says “failed”**. The map works without one, and a button offers to connect it.
- **Ask how something works and its walkthrough opens** (in your browser): QR codes, autocorrect, maps, naming a song, recognising a face and more, with no AI and nothing to sign up for.
- **Your own projects open on Full details**: ELI5 opens by itself only for projects with a story written for them, and is one press away for the rest. Pick one and Bento remembers.
- **The walkthroughs show their real code**: “What programmers call it” now has the actual lines from the project under it, with a link to them on GitHub.
- **The missing layer is a different one each time**, and a walkthrough’s address stays in the address bar, so you can send it to someone.
- **Some explanations are more exact**: how a song finder picks its dots, when a map’s two searches stop, what autocorrect looks up, and what a QR code or a face finder can’t always do.

## 0.3.20

- **ELI5**: a project opens as a solid block that comes apart into its layers. Press something, follow it down through each one and back up to you, pull a layer out to see what stops working, then find the one that’s missing. 52 famous projects have a story written by hand; any other is told from its own code. **Full details** has everything as before, and Bento remembers which you like.
- **The first walkthrough plays by itself** in your browser, so you see how it works before pressing anything. Touch it and it’s yours; `/try/?play=map` opens one straight away.
- **Asking about wifi gets Wi-Fi**, not an app with it in its name.
- **Five new walkthroughs, of things you use every week**: how a phone names a song in a noisy café, how a map finds the fastest way, how a computer knows your face, how autocorrect knows what you meant, and how a QR code works with a piece missing. Each follows real open-source code, and they open at once in your browser.
- **A first visit to Bento in your browser starts with something to play with**: one is already there to take apart, with nothing to wait for, and the box for your own app is right under it. At the end it asks once whether that made sense.
- **2048, X’s For You feed, Stable Diffusion, Signal’s lock, the Apollo 11 landing code and Doom** have reading guides.
- **Getting something right never marks it as shaky again**: after a few weeks away, one right answer could bring old struggles back.
- **The big picture’s arrows go around its parts**: one that led back could cross out the part it came from.
- **On a phone, a file opened from an answer stays in place**: its top and close button could end up above the screen, and the first tap could miss.

## 0.3.19

- **Famous projects have a guide**: Linux, React, Django, Git, Postgres and 33 more open with what they are in plain words (shown while the code is still loading) and a picture of the parts that matter, each with a drawing. Press one to read its code, or walk through them in order and finish on a question about how it really works.
- **A link to a line deep in a long file** now opens at that line.
- **A project opens on its picture**: how it fits together and **Read it in a few steps** come first, on a computer and a phone. The quick question about one of its lines comes after.
- **The walk opens on code**: a file that only gathers others no longer opens on the comment at its top.
- **Huge projects say so**: GitHub lists only part of a project like Chromium. Bento now reads more of it, counts “at least”, and doesn’t guess what kind of project it is from a part.
- **GitHub’s hourly limit gets in the way less** (in your browser): 37 more big projects (Supabase, VS Code, Linux, Rust…) open without it, and a free GitHub token lifts it for the rest.
- **Paste someone’s GitHub page** to pick one of their projects. A GitLab, Bitbucket or Codeberg link now says Bento reads GitHub.
- **Windows: Explain my changes no longer shows big unchanged files as edited**, and still catches a quick edit that keeps a file’s size (checked by its contents, the way Git does).
- **Bento in ChatGPT and Claude**: one address (`https://mcp.takeitapart.app/mcp`) adds Bento to ChatGPT, Claude, Claude Code, Codex or Cursor. Ask about any public repo and Bento answers in the chat with a card you can use there: its parts, a walk through the files that matter (Next and Back inside the card), the exact lines behind a feature, a file with notes read from its code, and today’s puzzle with hints. Every answer comes in two voices, Simple (explain it like I’m 5, the default: a library is a toolbox, an app is a shop with a window, a front desk, a kitchen and a storeroom) and Real terms, with a map of the project’s layers whose files open in the card, a quick check on the project’s own code, and the next question one tap away. No AI of Bento’s own; public repos only. Setup: takeitapart.app/ai/, privacy: takeitapart.app/privacy/.
- **Better guides to famous projects in ChatGPT and Claude**: 37 of the projects people ask about most (React, Django, Redis, Git, curl, Postgres…) now open with what they are in plain words, a named path through the code (Express: makes your app, adds a helper to the line, what came in, what goes back out) and a question about how they really work. Moving through a project is instant.
- **Bento gets more projects right**: FastAPI, Redux, Preact and htmx are libraries (not apps), a neural network’s `model.py` is the brains (not storage), and a note no longer says a function “takes nothing” when what it takes is on the next line.
- **The walk starts where the work does**: when a project’s first file only hands on to another (Express’s is 12 lines), the walk opens on the file it hands on to, and says where it came from.

## 0.3.18

- **Every lesson and puzzle ends with tomorrow’s reason to come back** (in your browser): today’s puzzle, one press away, and a reminder in your own calendar.
- **Opens faster**: the first screen downloads a third less (685 KB → 438 KB compressed in the browser); the tool logos and the screens you haven’t opened yet come in just after, and a link to a project or a puzzle fetches its screen straight away.
- **The 5-step walk is easier to stay on**: step one says what it is in plain words (“the file that runs first”), Next is the one button that stands out, and closing a file halfway leaves a “Back to step 2 of 5” button on the map.
- **Big projects open even when GitHub’s hourly limit is used up** (in your browser): Node, Next.js, Django, TypeScript and the other projects the site links to keep a saved list of their files, for when jsDelivr won’t list a project that big.
- **Wikipedia answers find the computing meaning**: “what is a queue” opens the data structure, not queueing theory; “recursion” opens recursion in programming.

## 0.3.17

- **See what your AI did that you didn’t ask for.** In **Explain my changes → Check my prompt**, edits that match none of your requests now appear under **Not in your prompt**, each opening at its line: a tax rule changed while you asked about shipping, or a test’s expected value edited to match. They may be needed, so read them before you keep them. **Draft fix prompt** asks your agent to explain each one or undo it.
- **The 5-step walk says what each line is.** Each step shows what the line it opens at makes, in the author's own words when there's a comment above it, and **Next** names where it goes. On the web, the walk ends with today's puzzle and a reminder.
- **A mistyped project name finds the right one.** “Couldn't find sindresorhus/kyy” now asks “Did you mean sindresorhus/ky?”, and when GitHub's hourly limit is used up, Bento tries again by itself once it lifts.
- **A question with no AI connected still gets an answer** (in your browser). Ask “what is a hash map?” or “how does DNS work?” and Bento shows the puzzles, designs and lessons about it, and the opening of Wikipedia’s article with a link to read more. Only the topic goes to Wikipedia, and never a question about your own code.
- **“Explain it line by line” reads a whole block comment**, not only the lines that start with `*`.

## 0.3.16

- **Review what your AI built.** After Claude Code, Codex or any agent edits a project, choose **Explain my changes** (or press ⌘⇧E) and pick the Git folder. Bento shows what changed in 60 seconds, asks one question about it and opens the exact lines. **Check my prompt** compares what you asked for with what was done, **What could break?** points to the tests to run, and **Draft fix prompt** writes the next request for you to send. It all stays on your Mac and works without an AI. Your agent can open the review too: ask it to “review my changes in Bento”.
- **“Where would I change this?”** Ask where to change a button (“Where do I change the Save button?”, “what clicking Dark does”) and Bento follows it, with no AI, from the button to the code it runs: the form, the handler, the request, and the server code and database write behind it. One tile says where to edit its words, one where to change what it does; each step opens at its exact lines. When two buttons match, it asks which; when it can’t prove the next link, it stops and says why.

## 0.3.15

- **Can a failed test look like a pass?** Try ten short challenges from real changes to React, Next.js and Bento. Predict the result, get a hint if you need one, then jump to the line that explains the fix. Your progress stays on this device.
- **Send a challenge to a friend.** They can play in a browser without an account, an install or an AI. You can also share a question or a specific step from a public pull request.
- **Walk through a pull request.** Paste a GitHub link or `owner/project#42`. Pick a file on the map, compare the old and new code and see which tests and other files depend on it.
- **Follow up to six projects in Explore.** See what merged since you last checked and try an unsolved question from a project you follow. Following stays in Bento and leaves your GitHub notifications alone.
- **Get a guided tour of a repository.** “Read it in 5 steps” opens the important files at the lines that matter. Bento finds where a project starts, even in a workspace with several packages. When you come back, the map shows which parts changed.
- **Go projects have more accurate maps.** Bento connects each name to the file that defines it, even when a package spans many files. Thanks to Leon GyeongMan Baek.
- **Try your own project in the browser.** Paste a GitHub link on the homepage. The reader can point to files that answer your question and explain familiar patterns line by line without an AI. Private projects can use a read-only GitHub token. Thanks to the person who requested this in issue #1.
- **Browser sign-in works across tabs.** Finish connecting an AI in the tab your email opens, then return to your question. If you cancel, the page explains how to try again.
- **Anonymous browser counts help us improve the lessons.** Bento counts broad topics and whether readers return the next day or explore a different merge within a week. The counters receive no question text, code or personal identifiers.

## 0.3.14

- **Turn off an AI you don’t want used.** Settings → Connections → Manage now has a Turn off button beside each AI. One that’s off is never used, by any button: not the picker, not “ask another AI”, not Retry with another AI. Asked by jorge0136, for a work Mac where only one AI may be used.
- **In the browser, your projects are waiting for you.** Come back another day and the projects you took apart are at the top of Explore, each saying what has happened since: “3 changes since Tuesday”. Open one to see which files changed, read any of them as it is now, and press “Update the map” to take today’s code apart.
- **Connecting a free AI says what will happen.** Before you’re sent to OpenRouter, the button shows the three steps: sign in, press Authorize, and you’re back here with your answer.
- **In the browser, “how does Zustand work?” has an answer with no AI.** A question about one of the 30 projects explained on takeitapart.app offers that page, written by hand and checked against the real code.
- **Reading a project again never leaves an empty page.** “Read it again from scratch” could, now and then, show nothing at all.

## 0.3.13

- **A big project’s map counts every file.** A repo’s own shared packages (`@acme/ui` in a workspace) are followed into the repo and no longer listed as outside libraries. And in a project bigger than the map’s sample, every other code file’s imports are read too, so “used by” and “files could feel it” count the whole project. On one large open-source monorepo, the most-used file went from 83 known users to 544.
- **Each app in a repo is read by its own rules.** In a repo of several projects, an app’s own `tsconfig.json` or `jsconfig.json` says what `@/…` means for its files (including paths it gets from a file it extends), and every Go service’s `go.mod` is read, not only one at the top.
- **“Fairly safe to change” is said less easily.** A file that 40 or more files depend on is called wide, however big the project is.
- **In the browser, a question about a project gets an answer with no AI.** Ask where something is and Bento shows the files that say it, each with its line and how many other files use it. “How does this work?” shows the main parts and the file to start reading in each. An AI can still explain it, one press away.

## 0.3.12

- **On Linux.** An early Linux version: an AppImage for 64-bit Intel and AMD computers. Download it, mark it as runnable and open it.
- **In the browser, a question always leads somewhere.** With no AI connected, a question Bento already has a lesson for opens that lesson, and any other question offers a few lessons to open beside connecting an AI.
- **A daily reminder.** In the browser, once today’s puzzle is done, “Remind me” adds a repeating event to your own calendar that opens each day’s puzzle.
- **A project’s map follows more of its imports.** A TypeScript settings file with `"./src/*"` and `"**/*.ts"` in it was thrown away, so most Next.js projects lost their import shortcuts and files reached through them looked unused. And in a Python repo of several projects, each project’s own packages are followed. “What uses this file” counts far more of the real users now. Thanks to Leon GyeongMan Baek.
- **On Windows, an AI is found under any user name.** With a user folder named in Korean, Japanese, Chinese or another alphabet, an installed AI looked ready but couldn’t be started. Thanks to Leon GyeongMan Baek.
- **In the browser, Back from signing in works.** Going to OpenRouter to connect an AI and pressing Back could leave the connect button greyed out. It’s offered again, and you land back in the project you were on.
- **Long lines wrap in the browser.** A long line of code folds onto the next line, with no sideways scrolling. Thanks to samsepi0l.
- **Clearer words for an error.** A Python mistake gets Python’s explanation and a JavaScript one gets JavaScript’s, and a project whose imports fall through to a catch-all shortcut keeps its outside libraries. Thanks to samsepi0l.

## 0.3.11

- **Teach with a model on your own computer.** Running Ollama, LM Studio, oMLX or another local model server? Open Connections, choose **Local model**, give Bento its address and pick a model. No plan is used and nothing leaves your computer. How good the lessons are depends on the model you run.

## 0.3.10

- **A lesson opens after a puzzle.** Opening an interview round right after the daily bug showed "Something went wrong drawing this screen". Fixed. Thanks to Tu V. Tran.
- **Home fits a phone.** On an iPhone, Home was shifted sideways and the language and level menu ran off the right edge, so "engineer" couldn't be tapped. Both fit the screen now. Thanks to Tu V. Tran.
- **In Safari, the mode menu opens on top.** "Explain my code" and "Challenge me" were drawn underneath the idea cards. Thanks to Tu V. Tran.
- **The daily puzzle fits a phone.** On a small screen, "Start" sat on top of the streak count. They have a row each now.
- **Up to date underneath.** The engine Bento is built on is updated, with its latest security fixes.
- **On Windows.** An early Windows version, for 64-bit Windows 10 and 11. It isn't signed yet, so Windows asks before it runs.

## 0.3.9

- **Honest about what it can read.** Taking a project apart without an AI used to guess, and say the guess as fact. Now it knows about 40 more languages (Objective-C, Nim, Haskell, OCaml, Erlang and more), names the project's real main language, and when it can't follow a language's imports it says so and draws the project by folder.
- **No invented parts.** A command-line tool is no longer drawn with a screen and a server. A part only shows up when the project has real evidence of it.
- **Other people's code isn't yours.** Libraries copied into a project, and generated files, are left out of "Worth a look" and the list of tools.
- **Fewer words.** A file Bento knows nothing about now says nothing, where it used to say "Part of the inner workings". "Worth a look" states what was measured (the longest file, the one most others import) and stops there.
- **Continue without AI.** Setup on the Mac no longer has to use the AI it finds. Say no and Bento starts none; turn it back on in Settings or from "Connect an AI".
- **On the website.** On Windows and Linux the first button opens Bento in your browser, since the app is for Mac.

## 0.3.8

- **The whole interview loop.** Practice now covers the rounds where you talk. **Behavioral:** nine stories in four boxes (situation, task, action, result). Bento times each one and says what's missing: too long, all "we" and no "I", no number in the result. **Deep dive:** seven questions about something you built, in the order interviewers go deeper. Pick a project Bento has taken apart and the questions name its real files.
- **Say it out loud.** Every answer can be practised against a clock, with your notes hidden unless you peek. When you stop, you see what they'd ask next, and you say how it went. Nothing is recorded.
- **Mock loop.** All four rounds in a row (coding, system design, deep dive, behavioral), picked from what you've done least. It ends with a report: how each station went, and up to three things to work on next.
- **A plan from a job posting.** Paste one and Bento lines up the round, design, puzzles, ideas and stories that fit it, or runs a mock loop made for it. It matches words on your device; the posting isn't saved or sent anywhere, and no AI is used.
- **Back goes back.** On a phone, Back from a puzzle or a round returns to the tab you opened it from.
- **On the website: how things work.** New pages explain how 18 popular projects work inside (React, Express, Flask, Redis, SQLite, Git and more), 66 algorithms from the slow way to the fast way, and 3 system designs. Each has a button that opens the same thing in the browser version.

## 0.3.7

- **A puzzle a day.** Practice opens with today's puzzle: the same one for everyone, a new one each midnight, easy one day and harder the next. Solve it and the day lights up in your week, and your streak grows. Share sends your stars and a link that opens the same puzzle for a friend.
- **Your streak counts practice.** A day with the daily puzzle done counts, not only a day with a finished lesson.
- **Share a system design.** When you finish one, send a link that opens the same design.
- **System design, in Practice.** Three designs from the OpenAI loop (**Payments**, **Power grid control** and **ChatGPT**), each a live diagram that starts as the simplest thing that works. Break it on purpose (a lost reply, a dead server, 100× the traffic), see what goes wrong, pick the fix, and watch the design grow. It ends with the design in five lines, the way you'd say it in an interview. Six forces (more people, slow parts, things break, messages repeat, too much data, must agree) link each fix to the clever idea behind it.
- **In the browser, the tour starts on something to press.** It used to open with three cards to read; most people left at the first. Now you land inside a small app, press one part, and you're looking at its real code. Six steps, not ten.
- **The code city holds still.** Pointing at the edge of a building could make it flicker, because its caption grew and pushed the city down. The caption is now always the same height, and a lifted building keeps its place under your pointer.
- **Easier to read.** The big button in interview rounds is a deeper orange, so its white text is clearer.

## 0.3.6

- **Python, again.** A 30-minute warm-up before the interview rounds, for anyone new to Python or rusty: a little café built up through lists, a dictionary of prices, a line of customers, and your first test. Bento checks your test by trying it on a café that gets things wrong, so it only passes if it would catch the bug.
- **Two more interview rounds.** A **Memory Allocator** (hand out blocks, catch double frees, then make it work for a billion billion slots, then grow blocks in place) and a **Time-Travel Store** (a key-value store that remembers every change: deletes, values that expire, and messages that arrive late). That's all four coding rounds from the OpenAI loop.
- **Think it through, on every puzzle.** Two questions that lead you to the idea before you write any code, each explaining why, so a wrong pick still teaches.
- **Easier on an iPad.** The "Put Bento on your Home Screen" tip no longer sits on top of a lesson's ask box.
- **Ready for your AI agent on Windows too.** Claude Code, Codex and other agents can now reach Bento there (on a Mac they always could).

## 0.3.5

- **Interview rounds, in Practice.** Real interview loops (OpenAI's among them) now ask one problem in several parts, each adding a requirement to the code you already wrote, with tests that must pass and a clock. The first two rounds: **Cellular Infection Spreading** and a **Fault-Tolerant Work Queue**, four parts each.
- **Watch, Together or Solo.** Watch Bento write each piece and say what it does. Take turns in Together: Bento writes a piece, you write the next, and "Check my reserve()" checks only yours. Or go Solo: your code, the tests and a clock. One card, one button; the brief, planning questions, hints and the solution open only when you ask.
- **Suggestions as you type.** The editor finishes Python words and says what each one does ("popleft(): take from the front, the oldest"), plus the names in your own code. It never writes the answer. You can switch it off in Settings.
- **Bento learns what you find hard.** Where you needed help before, the nudge is already open next time; after a part, Bento suggests watching the next one first, or trying it on your own; Practice keeps a short "Worth another look".
- **Lessons remember you.** New lessons build on what you already know and slow down where you got stuck. It stays on your Mac and only goes to the AI you use; Settings can switch it off or forget it.

## 0.3.4

- **More room on an iPad.** Held upright, a lesson or a project's Atlas tucks the sidebar away so the page gets the whole width (a button brings it back), and the little town in a lesson fits on the screen instead of running off its edge. On a touch screen, the sidebar's highlight lines up with the row you're on.
- **A better first picture of a library or a tool.** Before the AI explains a project, its big picture used to be just "You → The brains". A project that's all one kind of code now shows its biggest folders or its main files, and pressing any part lists its files to open.
- A drawing that plays like a flipbook no longer stops the lesson when it has fewer frames than before; a lesson's story shows the picture as it ends.
- A very big project says how many of its files Bento read ("347 files read of 56k").
- **Bento in your browser** ([takeitapart.app/try](https://takeitapart.app/try)) now starts with a short tour of the real app, opens any public GitHub project, and can use a free AI.

## 0.3.3

- **Sharper answers about a project.** Ask how something in a project works and Bento now reads the right files: questions about "the AI" find the code that talks to it, filler words no longer crowd the search, and built or minified copies of the code no longer push the real source aside.
- **A truer Atlas.** A project's toolbelt lists only the tools it really uses. Sample code inside its tests no longer counts. Projects you took apart before are read again, once, to pick this up.
- Two quick questions in a lesson that are answered out of order both keep their answers.
- A trace, a speed measurement or a test run that finishes after you've moved to another lesson stays with the lesson it came from, and doesn't count toward the new one.
- Your edits to a lesson's code are saved once you pause, not on every key you press.
- The reading tour and the file drawer show code names as code, not with backticks around them.
- Bento's words follow the AI you use now, and `bento://` links open with your current settings.
- **Bento in your browser**: [takeitapart.app/try](https://takeitapart.app/try) runs the lessons that come with Bento, with nothing to install.

## 0.3.2

- **A friendlier first minute.** Bento looks for your AI and says what it found ("Found Claude. You're ready.") instead of showing a wall of install buttons; the others fold into "Add another AI". The last step suggests where to start for you, and Enter moves you along.
- **Use Bento from your own AI agent.** Add Bento to Claude Code, Codex, Gemini, Copilot or any agent that speaks MCP with one command (Settings → **Use Bento from your AI agent**). Then ask it to "show me in Bento": it writes the lesson and Bento puts it on your screen and runs the code. It can see the code you're editing and what it did, point at lines with a note, and try changes for you. Your agent's plan does the thinking; Bento uses none of yours.
- First-time tips step aside when you switch to a part of the screen they don't point at.
- **Find on the page** with ⌘F: every match is marked, with "3 of 8"; Enter for the next one.
- **Back and Forward**: ⌘[ and ⌘], your mouse's side buttons, or View → Back.
- **Right-click** works: Copy, Paste, Look Up a word, and Open or Copy a link.
- After an update, **What's new** opens right in Bento.
- **Retry with another AI** is respected everywhere: when it's off, no other AI's plan is ever used, and when it's on, Bento says which AI answered.
- GitHub Copilot gets its request privately (not on the command line, where other programs can read it).
- Your phone can no longer publish pages or fork projects on your GitHub account; do that on your Mac. Settings says plainly that the Wi-Fi option isn't encrypted.
- Windows: setup offers Windows commands in PowerShell (winget and npm), the window's top bar follows dark mode, and Bento says "PC" where it means your computer.
- Security: the newest Electron 45, with the latest Chromium fixes.

## 0.3.1

- Try a runnable spiral lesson directly from the welcome screen, even before connecting an AI.
- See the teaching provider and its sign-in method when asking a question. Automatic retries with another provider are an option in Settings.
- The Mac download requires macOS 13 or newer.
- Setting up your AI fits any window size: the steps no longer slide under the dots at the top, **Continue** stays on screen, and once one AI is ready the others shrink to a single **Install** button.
- ChatGPT (Codex) has its own mark instead of a plain letter, and Explore offers **Connect GitHub** instead of a Terminal command.
- A first lesson's tips start with **Run**, and a Mac with no AI says so plainly, with a **Connect an AI** button in Settings too.

## 0.3.0

Bento on your iPhone and iPad, and steadier on your Mac.

- Turn on **Settings → Your phone and iPad**, open the **Bento Code** app, and your Mac pops up on it the way people do in AirDrop. Tap it and click **Allow** on the Mac (both screens show the same number, and the phone shows you the box to look for), and you're in. Or scan the QR code with your phone, and Bento opens there. Your Mac still does the work with your own AI, and nothing is hosted: your phone talks straight to your Mac, over Tailscale from anywhere, or your Wi-Fi at home.
- Made for a phone: tabs at the bottom, Back at the top, your recent things a swipe away. Lessons are two pages, the story and the code (which runs right on the phone). A project's Atlas fits your thumb: tap a building in the code city to see what it is, tap again to open the file.
- **Keep this Mac awake** (on by default): while your phone can use it and it's plugged in, your Mac doesn't fall asleep, so Bento is there when you're out. The screen still turns off.
- Settings explains it all in one place: how to connect, where your phone can reach your Mac (anywhere with Tailscale, or at home on your Wi-Fi), and your devices.
- Your lessons and progress are the same on every device, and change everywhere at once.
- It looks like an iPhone app everywhere now, not only in the Atlas: one typeface (the iPhone's own) at the iPhone's own sizes, a short line under each title instead of a paragraph, and settings on cards as in the iPhone's Settings. Settings now scrolls all the way down on a phone; before, its bottom half was out of reach.
- The drawer shows the Mac you're using and whether it can be reached. In the Bento Code app, tap it to switch to another Mac, add one, or forget one. If a Mac forgets your phone (you removed it in that Mac's Settings), the app asks that Mac again straight away: click **Allow** and you're back, with no code to type.
- In the app, picking a tab, a segment or a switch gives a small tick under your finger, as iPhone apps do. A right answer in a quick check taps back with a little cheer and a wrong one buzzes; so do tests passing or failing, and code that stops on an error.
- Code on a phone is made for reading with your finger. Long lines wrap (no more scrolling sideways), and a tap never brings up the keyboard: tap a word to see what it means, tap a note like "base case" to open it right under its line, or drag any number sideways to change it and watch the result redraw as you go, with a tick at every step. Tap **Edit** when you want to type. A "try" idea in the lesson now takes you to the code, so you see it happen.
- Things move the way they do on an iPhone: a switch's highlight slides to what you picked, sheets rise from the bottom of the screen on a spring, and cards give under your finger and spring back. Press and hold something in Recent to open it or take it off the list. Tapping a button no longer leaves it looking pressed.
- On a phone, the bar between the code and what it does is big enough for your thumb: drag it to give either more room. A quick check's answers are big rows, and the right one turns green with a tick. In the app, tapping the very top of the screen scrolls back to the top.
- **Growth** now measures the right function in code that has a class (it used to try the class's own setup and stop with an error).
- Put it on your Home Screen and it opens like an app, already connected.
- It moves like an app, too: pages slide in, Back and the tabs return you to the exact spot you left, sheets drag down to close, the drawer drags shut, and in the Home Screen app a swipe from the left edge goes back. When you type, the keyboard takes the bottom of the screen and the top bar stays where it is.
- Every screen fits a phone. The Path is one column you scroll down, with the paths in a row you swipe. Projects in Explore and puzzles in Practice are full-width rows that light up under your finger, as in any iPhone list, and the rows of topics and filters scroll sideways instead of piling up. Small buttons and links are now big enough for a thumb, and no text is too small to read. In dark mode, the screen is never white while Bento loads.
- Taking apart an app is made for a phone, like an iPhone app's own pages. It opens like an App Store page: the project's icon, its numbers, what it is in one sentence and what you can do with it. Then how it works as one picture: who uses it at the top, the app's own parts, where it keeps things and the outside services it talks to, with lines (and little moving dots) showing who talks to whom. Tap any box for what it does, the real word for it and where it lives in the code, or follow one thing ("when you click upgrade to Pro") through it step by step. Below that, what it's made of (a bar like iPhone Storage) and the services it uses (tap Stripe, say, for what it does here and what else would have worked). Under the hood: the code city (full screen), where it could break, its language, and its code as a file browser you open folder by folder. Everything you tap opens as a sheet from the bottom, and asking about the project reads like a chat.

Steadier and safer, especially when something goes wrong:

- Bento opens even when your disk is full. If saving ever fails, a calm note says so, and Bento saves again by itself once there's space: nothing is lost while it stays open.
- Big projects (thousands of files) are taken apart without Bento stopping for a moment: menus, saving and a lesson that's streaming in all keep going.
- Answering a program's `input()` while it's still re-running no longer makes it ask you again.
- A featured project no longer flickers back to its loading screen once it's open.
- Offline, or a project that can't be downloaded? You get a plain sentence and a Try again button, not git's own output.
- Opens faster from the second launch on, and the first launch loads less.
- Tighter security: the window only ever runs Bento's own code, a file you drop is the only file Bento reads that way, website inspection can't be pointed at your own network, and links leave only for the web or email.

## 0.2.0

The first release for the Mac: signed, notarized, and it keeps itself up to date.

**Learn**
- Home is one calm ask box, with ideas drifting underneath as tiny moving pictures (a search tree growing, a traffic jam forming) that open instantly. *Today* sits beside it: your next path stop, a short plan, your map and your streak.
- Ask about a real project ("how does T3 Code work?") and Bento opens its actual code, from your Mac if you have it, and answers there, with a conversation that remembers what you asked.
- Short answers end with what to do next: simpler, an example, a follow-up, or a quick check.
- Lessons Bento already has open instantly, from ⌘K or the ask box, without using your AI.
- Seven paths to follow in order, four of them new: *Data and SQL*, *How teams build software*, *Apps for millions* and *Building with AI*. Each one ends in a playground, a clever idea or a real app, and every lesson on them opens instantly. Wherever a stop takes you (a lesson, a playground, a clever idea) the path comes along, with the next stop one click away, and your map points to the path lesson that teaches each skill.

**Lessons that hold up, whichever AI writes them**
- Every AI Bento offers was tested on the same six lessons and graded blind by two AIs from different companies. What the grading found is fixed for all of them:
  - Lessons draw their idea now, not just print it: a recursion lesson shows its calls as a tree, a promise lesson a table of what happened when.
  - JavaScript waits for timers and promises, so an async lesson shows its whole story instead of stopping after the first line. A timer that repeats forever is stopped after a few seconds, and says so.
  - Python's `asyncio` works, and a tree written as dictionaries is drawn as a tree.
  - The plain English beside each line stays on its own line: if an AI's list slips by a line, Bento writes it again, line by line.
  - Links and margin notes that an AI counted wrong (pointing at a blank line, or one line off) are moved back to the code they name, on web pages too.

**See what you know**
- Your map: every skill as a tile, filled in only by evidence (questions asked, code run, checks right, puzzles solved). Quizzes are optional.

**Feels like a Mac app**
- A proper menu bar, a sidebar you can hide (⌘\), a model picker that shows how fast and how deep each AI is, and step-through playback you can slow down.
- Works at every window size and in dark mode, with the keyboard and with screen readers.

**Safe by default**
- Your AI can only write text: no tools, no plugins, none of your Claude settings. Lesson code can't reach your Mac or home network.
- Teach with whichever AI you have: Claude, ChatGPT (through Codex), Gemini on a Google AI Pro plan (free for students, through Antigravity), GitHub Copilot (free with GitHub) or the Gemini API. One click installs or signs in to any of them, in Terminal, where you see what runs. When one runs out, Bento asks the next.
- See how much of each plan you've used, the way the plan counts it (“54% of this week”, “1 of 200 this month”), with when it resets and what Bento used of it today. Home warns you before a plan runs out.
- Bento finds each AI tool however you installed it, and tells you when one needs updating.
