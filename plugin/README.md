# Bento for Claude Code

**Your agent says what it did. Bento shows you what really changed.**

When Claude finishes, one line appears by itself:

```
◧ Bento · 2 changes. 1 your agent didn't mention: A check is gone from charge
  See it: http://127.0.0.1:4747/…
```

Open it, and your project is a city. Every building is a file. What changed is lit up, with lines running to everything that relies on it.

## Install

In Claude Code:

```
/plugin marketplace add lhz56/bento-plugin
/plugin install bento@bento
```

You need Node 18 or later and Git. There is no account, no key and no setup.

## What you get

- **By itself, after each request:** what changed, what matters most, and what your agent's summary left out.
- **`/bento:open`** Your project as a city, and a short walk through how it works.
- **`/bento:changes`** Claude goes through the changes with you, in plain words, checked against the code.
- **Plain words or code:** one switch, on every change.
- **Ask my agent:** press it on anything odd, and your question goes with your next message.

## What it notices

Numbers and limits that moved. Checks that were taken out. Callers left behind when a function starts to need more. Something deleted but still used. Errors that are now ignored. Tests switched off, or checking less. New addresses, settings, packages, and places your app talks to. Secrets written in the code. Work left unfinished.

It works these out by reading the code, with no AI. It says only what it can point to, with the file and line. **It won't catch everything, and it doesn't run your code:** if Bento says nothing, that isn't proof that all is well.

It follows who relies on what in JavaScript, TypeScript, Python and Go. In other languages it sees changes to functions and values, and says less about who uses them.

## Your code stays with you

- Everything runs on your computer. Bento sends nothing anywhere, and counts nothing.
- It never changes your project or its Git history. It keeps its own small memory of recent versions in `~/.bento`. Delete that folder and it's gone.
- It leaves out what your `.gitignore` does, plus `.env` files, keys and certificates.
- Its page is only on your computer, and only opens from the link it gives you.
- When you use `/bento:open` or `/bento:changes`, what Bento found goes to Claude, as anything Claude reads does.

## With other agents

Any agent that speaks MCP can use its four tools: `open_project`, `what_changed`, `explain_changes` and `who_uses`. Point it at `node <this folder>/dist/bento.mjs mcp`. The line that appears by itself needs Claude Code for now.

MIT licensed. Made by [Lin Zaw](https://github.com/lhz56), part of [Bento](https://takeitapart.app).
