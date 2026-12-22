# WHERE THE FUCK WAS I? · Four-day build guide

Build the [Where The Fuck Was I? concept](Idea.md) around one interruption. Save a failing checkout test, leave a clue for your future self, then pick up the investigation locally or hand a playable copy to someone else.

**Desktop** — Electron, React, TypeScript and Node’s built-in SQLite on Linux. Start with one editor, a configurable niri shortcut and an in-app save button. Save locally before any integration runs. A missing account, CLI or network connection must never block quicksave or local resume.

**Browser** — Use Convex for live handoffs. Run AssemblyAI and Daytona requests through server-side actions so provider keys stay out of the desktop and browser bundles. Keep Entire session lookup on the developer’s machine.

## Day 1 · Capture a checkpoint and its agent history

- [ ] Prepare a small public demo repo with a checkout rounding bug. Pin the commit that fails the test and record the file, line, failing assertion and test command. Use the same commit for the desktop and browser demos.
- [ ] Read the active file and line through one editor integration. Save a unique ID, timestamp, project root, branch, HEAD, changed paths, file fingerprints and optional next move in SQLite. Handle untracked files and projects without Git.
- [ ] In a repo with [Entire](https://docs.entire.com/cli-reference/session) enabled, list sessions with `entire session list --json`. Match the worktree and let the user choose if several sessions fit. Read the selected session with `entire session info SESSION_ID --json`.
- [ ] Link the session ID, agent, touched files and available checkpoint reference to the local slot. Let the user select an exchange as a local clue. Show it under **Previously on…**. Never switch branches or restore an agent session automatically.
- [ ] Start `hackathon.md` with the demo commit and evidence of each integration as it lands. Use public examples and keep private transcripts out of the log.

**Pass when** two projects survive an app restart, the chosen Entire session belongs to the right worktree, and saving still works with Entire unavailable.

## Day 2 · Leave a voice clue and resume safely

- [ ] Put the next move first in the save menu. Add keyboard navigation, quicksave feedback, rename and delete. Ignore duplicate shortcut presses.
- [ ] Offer push-to-talk with local playback. Explain the upload before recording. Send only the selected clip to [AssemblyAI](https://www.assemblyai.com/docs/) when the user chooses **Transcribe**. Let them correct the text before applying it to the original slot.
- [ ] Keep typing available offline. If transcription fails or finishes after a manual edit, preserve the edit and offer the transcript separately. Never include raw audio in a handoff.
- [ ] Compare the saved branch, revision and file fingerprints with the current workspace. Flag uncommitted changes. Reopen selected files at saved lines. For moved files or stale lines, show the saved location and offer a file picker.
- [ ] Preserve current edits and unrelated windows. Never reset Git or execute a command from a note.

**Pass when** a spoken theory survives transcription, correction and restart. Edit the source after saving and verify that resume flags the change without overwriting it. Repeat offline with a typed note.

## Day 3 · Pass the controller with Convex and Daytona

- [ ] Preview exactly what the recipient will see. Allow a title, edited next move, selected relative paths and lines, a reviewed Entire excerpt and the public demo revision. Exclude absolute paths, credentials, screenshots, terminal history, raw sessions and local diffs.
- [ ] Publish approved fields through [Convex](https://docs.convex.dev/client/react/overview). Issue an expiring link. Make claim, update and return visible in two browser windows. Check access on every read, change and launch. Let the owner revoke the link.
- [ ] Add **Continue in Cloud** for the prepared demo only. A server action starts a [Daytona sandbox](https://www.daytona.io/docs/en/process-code-execution/) from the pinned repo revision, uses a fixed setup command and runs the known test. Reject arbitrary repositories and commands from shared fields.
- [ ] Show the revision, relevant source line, test output and a rerun button in the browser. Let the judge try the rounding fix in the sandbox. Label local-only edits so nobody expects them in the cloud copy.
- [ ] Stream launch status through Convex. On failure, keep the handoff readable and allow retry. Stop and remove the sandbox on revocation or expiry, including launches that finish after revocation.

**Pass when** a second window can claim the slot, reproduce the same failing assertion, fix it and return the slot. Check that the desktop checkout is unchanged and that revocation blocks further access and cleans up the sandbox.

## Day 4 · Rehearse and ship

- [ ] Run the whole demo on one laptop. Save the failing test with an Entire session, dictate the next move through AssemblyAI, close the editor, and reopen locally. Share through Convex and finish the fix in Daytona from a fresh browser window.
- [ ] Check missing editor, missing repo, changed branch, stale line, offline startup, failed transcription, revoked link and sandbox timeout. Verify that a private phrase deliberately left out of the share preview never reaches the recipient.
- [ ] Polish the save menu, timestamps, empty states and keyboard focus. Package the Linux app and publish a working browser handoff for judges. Make desktop-only actions clear.
- [ ] Record the save and resume sequence. Document setup, privacy, limitations, and reproducible evidence for all four partners in the build log. Verify the public repo and live demo before submission.

**Cut first if time runs short** — extra editors, automatic tab capture, window arrangement and support for arbitrary cloud repos. Protect offline recovery and the single working four-partner demo.
