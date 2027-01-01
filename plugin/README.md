# Bento for Claude Code

**Your agent says what it did. Bento shows you what really changed.**

When Claude finishes, or opens a pull request, a small card appears in your session, by itself:

![Claude’s reply, which only mentions the email, and Bento’s card under it: 2 things changed, 1 your agent didn’t mention. MIN_PASSWORD_LENGTH went from 8 to 6. The question to ask is waiting in the prompt.](media/session.png)

Type `/bento` to see where it happened. Your project is drawn as a few islands, one for each part of it (screens, server, logic, data). Every block is a file, taller for more code. What needs a look is orange, with lines running to what relies on it, and the rest stays pale. Prefer streets and trees? Pick *3D city*. Press *Step by step* to follow the change through your app in the order the code runs (JavaScript, TypeScript and Python).

![The project as five coloured islands of pale blocks, with one orange block labelled 8 to 6, and a panel saying Claude left one thing out: the minimum password length went from 8 to 6](media/city.jpg)

## Install

In Claude Code:

```
/plugin marketplace add lhz56/bento-plugin
/plugin install bento@bento
```

You need Node 18 or later and Git. There is no account, no key and no setup.

The first time you open it, Bento shows your own last change two ways, in plain words and as code. Press the one you’d rather read: the page, the card and Claude all follow it, and you can switch whenever you like.

## What you get

- **After each request:** what changed, what matters most, and what your agent's summary left out. When it left something out, the question to ask is waiting in your prompt: press Tab.
- **When it opens a pull request:** the whole branch, held against its description. Your agent is told what the description leaves out, says why it's there, and offers to add it. Bento never writes to the pull request itself.
- **It remembers.** Press *Always keep it at 8* on a change, and Claude is told before it starts work. If a later change breaks that, it's the first thing you see. You can keep a value that has a name, or a check.
- **Every file has its story:** what you asked, what really changed, and what you weren't told.
- **`/bento`** Your project as a model of itself, and a short walk through how it works. It uses no turn.
- **`/bento:changes`** Claude goes through the changes with you, in plain words, checked against the code.

The card is drawn in your terminal, in Claude Code 2.1.314 or later. In the desktop app and VS Code it's made to sit above the prompt, though it's been tried far less there: [say so](https://github.com/lhz56/bento-plugin/issues) if it looks wrong. Anywhere else, the same thing is said in a few lines of text. It's checked on Mac, Windows and Linux.

## With the Bento app

[Bento for Mac, Windows and Linux](https://takeitapart.app) has the same city built in from its next version, under **My projects**. It follows every Claude Code and Codex session on your computer by itself, even without this plugin. With both, `/bento` opens the app.

## What it notices

Numbers and limits that moved. Checks that were taken out, or that still ask but no longer stop anything. Callers left behind when a function starts to need more. Something deleted but still used. Errors that are now ignored. Tests switched off, or checking less. New addresses, settings, packages, and places your app talks to. Secrets written in the code. Work left unfinished.

It works these out by reading the code, with no AI. It says only what it can point to, with the file and line. **It won't catch everything, and it doesn't run your code:** if Bento says nothing, that isn't proof that all is well.

It follows who relies on what in JavaScript, TypeScript, Python and Go. In other languages it sees changes to functions and values, and says less about who uses them.

## Your code stays with you

- Everything runs on your computer. Bento sends nothing anywhere, and counts nothing.
- It never changes your project or its Git history. It keeps its own small memory of recent versions in `~/.bento`. Delete that folder and it's gone.
- It leaves out what your `.gitignore` does, plus `.env` files, keys and certificates.
- Its page is only on your computer, and only opens from the link it gives you.
- When you use `/bento:open` or `/bento:changes`, or when Claude opens a pull request, what Bento found goes to Claude, as anything Claude reads does.
- Your rules, and a few lines on what happened before in the files you're asking about, go to Claude along with your message. That's how it knows them.
- To read a pull request's description, it asks `gh`, the GitHub command your agent has just used.

## With other agents

Any agent that speaks MCP can use its five tools: `open_project`, `what_changed`, `explain_changes`, `who_uses` and `project_memory`. Point it at `node <this folder>/dist/bento.mjs mcp`. For a whole branch, `what_changed` takes `since: "branch"`. The card that appears by itself needs Claude Code; the Bento app follows Codex too.

MIT licensed. Made by [Lin Zaw](https://github.com/lhz56), part of [Bento](https://takeitapart.app).
