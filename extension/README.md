# Open in Bento

This optional browser extension adds **Open in Bento** to GitHub projects and **Explain with Bento** to pull requests. The main button opens Bento in a new tab. The small monitor button opens the installed desktop app.

## Try it from source

1. Download this folder or unzip the extension archive. Keep the folder somewhere you can leave it.
2. Open `chrome://extensions` in Chrome or `edge://extensions` in Edge.
3. Turn on **Developer mode**, choose **Load unpacked**, and select the folder containing `manifest.json`.
4. Reload a [project](https://github.com/lhz56/bento) or [pull request](https://github.com/lhz56/bento/pull/3) on GitHub. Look for the Bento button near the top.

The web button opens [Bento in your browser](https://takeitapart.app/try/). Try it with [Bento’s crash fix](https://takeitapart.app/try/?repo=lhz56/bento/pull/3). Choose **Follow** in Bento to see this project’s recent merges in [What’s changed](https://takeitapart.app/try/?updates=1). The monitor button needs a desktop build with PR support. You can remove the extension from the same extensions page.

## What it reads

The extension runs on `https://github.com/*`. It checks the address and the repository name in the page header, then adds two links. It has no background worker, makes no network requests, and stores no credentials or browsing history. It leaves GitHub’s own controls in place.

When you follow a link, Bento receives the repository name and, for a PR, its number. The web link puts them after `#` so the web host doesn’t receive them in the request. Bento reads the change directly from GitHub. For private projects, use your signed-in GitHub CLI on desktop or a read-only token for **Pull requests** and **Contents** in Bento on the web. The extension never sees that token. Private PRs have no Share step button.

## Check the extension locally

From the Bento repository root, after `npm install`, run

```sh
npx playwright-core install chromium
npm run smoke:extension
```

The test loads this folder in an isolated Chromium profile and opens a local build of Bento against GitHub fixtures. It checks both links, GitHub’s in-page navigation, and that a private PR name stays out of web host requests and usage counters.
