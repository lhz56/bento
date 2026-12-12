# Open in Bento

This optional browser extension adds **Open in Bento** to GitHub projects and **Explain with Bento** to pull requests. The main button opens Bento in a new tab. The small monitor button opens the installed desktop app.

## Try it from source

1. Download this folder or unzip the extension archive. Keep the folder somewhere you can leave it.
2. Open `chrome://extensions` in Chrome or `edge://extensions` in Edge.
3. Turn on **Developer mode**, choose **Load unpacked**, and select the folder containing `manifest.json`.
4. Reload a [project](https://github.com/lhz56/bento) or [pull request](https://github.com/lhz56/bento/pull/3) on GitHub. Look for the Bento button near the top.

The web button points to `https://takeitapart.app/try/`. PR walkthroughs need the updated web version there or a desktop build with PR support. For a local test before deployment, use the check below. Remove the extension from the same extensions page when you’re done.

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
