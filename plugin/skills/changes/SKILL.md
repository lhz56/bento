---
description: Shows what changed in the code and what mattered, checked against the code itself. Use when the user asks what you changed, what happened, to review the work, or whether it's safe to commit.
---

1. Call Bento's `what_changed` tool. Pass as `summary` what you last told the user about this work, word for word, or leave it out if you haven't.
2. Tell them what mattered, in the way Bento says this user reads (plain words when it doesn't say), most important first, at most five things. Give the file and line for each.
3. If anything is marked "not in the summary", say so plainly first: what it is, why it's there, and whether you meant it. If you didn't mean it, offer to undo it. Don't defend it.
4. Then call `explain_changes` with one plain sentence for each change you talked about, so it's beside the code on the page. Say what it means for the people using the app.

Give them the link. Never say something is safe because Bento didn't mention it.
