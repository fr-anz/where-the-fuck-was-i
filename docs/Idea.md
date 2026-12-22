# WHERE THE FUCK WAS I?

*Where The Fuck Was I? · Save your place before an interruption. Load it when you get back.*

You’re debugging something, you’ve finally narrowed it down, and someone says “got a minute?” Thirty minutes later you remember which file was open. You’ve forgotten what you were about to try.

Give that moment a quicksave button.

## The first ten seconds back

Open the save menu. The most recent slot tells you what you were doing, what changed while you were away, and where to pick up.

```text
SLOT 03                                      37 minutes ago
The checkout total jumps by one cent

NEXT MOVE
Try rounding after summing the line items.

LAST OPEN
src/cart.ts:84                 test/cart.test.ts:31
Branch  fix/rounding           3 modified files

Since you left, src/cart.ts changed on disk.

[ Resume in editor ]   [ Open test ]   [ Inspect changes ]
```

## The loop

1. **Quicksave.** Hit a shortcut. Capture the current project, branch, changed paths and active editor location. Add one optional sentence about your next move. Save immediately, even offline. You can fill in the sentence later.
2. **Walk away.** Everything stays on this laptop by default. There’s no account prompt or background screen recording.
3. **Load.** Pick a slot and preview what will reopen. Jump to a file and line, reopen selected references, or copy a command for review. Preserve current edits.
4. **Continue.** Save again after the next discovery. Keep the older slot so you can trace your reasoning.

## The judge demo

1. **Catch the thought.** Run the failing checkout test in the public demo repo. Quicksave at `src/cart.ts:84`. Opt in to send a short recording to AssemblyAI. Say “Try rounding after summing the line items.” Edit the transcript in **Next Move** and save it.
2. **Leave a clue.** Pick a local Entire agent session and attach the exchange where you ruled out tax calculation. It stays on the laptop. Switch projects, change the original file and close the editor.
3. **Come back.** Relaunch the app. Spot the change warning, read the clue and reopen the line with your edits intact. Time how long it takes to find the next experiment.
4. **Hand it off.** Review the title, next move, file and line, and public demo commit. Publish only those approved fields through Convex. Open the link in a second browser window and show a live update after approving a revised next move.
5. **Continue in Cloud.** From the handoff, launch a Daytona sandbox at the pinned commit of the public demo repo. It runs the checkout test automatically. Local changes stay on the laptop. Watch the test fail by one cent, move the rounding step in the sandbox and rerun the test. Once it passes, revoke the link and show the handoff disappearing in the second window.

## Scope

The first release targets one Linux laptop and one editor. Restore the context needed to continue working. Leave live processes, unsaved buffer contents, browser sessions and arbitrary window placement outside the first release.

See the [four-day build guide](BuildGuide.md).
