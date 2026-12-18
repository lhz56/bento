# Can Bento explain an edit a developer just made?

Tested on December 12, 2026 with the last 25 first-parent commits ending at Bento v0.3.15 (`ced3653`). The sample has 279 file changes, including 268 text patches. It skews toward JavaScript, JSX and CSS. One project's history can show regressions and gaps. It cannot establish how well someone learned or how often they will return.

## Questions on identical Git patches

| Measure | v0.3.15 reader | Updated reader |
| --- | ---: | ---: |
| Commits with a graded prediction | 5 of 25 (20%) | 16 of 25 (64%) |
| Graded predictions | 13 | 57 |
| Explanation anchors matched to an edited line and the original Git blob | 589 of 589 | 589 of 589 |

Run `node scripts/bench-changes.mjs` from a full checkout. Add `--questions` to inspect the edited lines, answers and reasoning. The script uses the reader in the current checkout and the same pinned sample every time. It checks the side, line number and text against the commit or its first parent. It also checks that choices are distinct and the answer exists. These checks cannot prove that an explanation is correct.

For instance, changing `total >= 50` to `total >= 60` leaves 60 on the same side of both checks. Asking what happens at 50 brings out the change. A compound check, a partial expression or an unsupported edit can get an open question instead. Nine sampled commits had no graded prediction.

## Local Git replay

For each commit, a disposable Git folder started with the affected files from its parent. After checking for a clean review, the test applied the new files, edits and deletions, read the working folder, staged the changes, then read it again. It checked each displayed diff row against the original before and after text. Staging happened only in the test fixture.

- The reader listed all 279 changed paths across the 25 fixtures. All 17,046 displayed rows and 588 explanation anchors matched their source files.
- The local view offered 54 questions across 16 commits after suppressing repeats. One generated JSON edit exceeded the 160,000-character patch limit. The file was listed with a reason in place of the patch.
- In the final Apple Silicon run, the median working-folder read took 80 ms and the slowest took 142 ms. These timings cover the affected files in small test folders. They exclude rendering and cannot predict times in a large checkout.

Run `node --test test/local-changes.test.mjs test/pull.test.mjs test/changes.test.mjs` for the repeatable edge cases. `npm run smoke` also exercises the desktop picker, Git worker, review, answers, refresh, privacy checks, folder errors and keyboard navigation with AI unavailable.

## Next test with volunteers

The behavioral test is still pending. Invite ten people who already use a coding agent on most workdays. Give them the desktop build and ask them to inspect one real change before accepting it. Let them choose their own repository. Keep code, project names, paths and answers on their devices.

1. On the first day, see whether they can find the review and predict a result in their own words. Ask them to check the prediction against their editor or tests. Count a correct explanation separately from clicking a choice.
2. Give no reminders for the next four working days. At the end ask which days they had an edit to review and which days they chose to reopen the review. Ask what stopped them the last time they skipped it.
3. Report how many of the ten explained an edit correctly and how many came back on at least two later workdays. Also report how many actually had edits on two later days. Keep the raw counts visible with a group this small.

If people cannot explain their first change, improve the examples and the link to the edited line. If they succeed and rarely return despite having edits, test a quicker way in from their editor before adding reminders.
