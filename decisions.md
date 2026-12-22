# Project decisions

## 2026-12-22 · Keep quicksave local and make one checkpoint playable online

An interruption can happen before a network request finishes. Save to SQLite immediately. Attach the selected Entire session locally and offer AssemblyAI transcription for a voice note on request. The user can always type or resume offline.

Use Convex to share only fields the user approves and to coordinate a live handoff. Limit Daytona to a pinned public demo commit for the four-day build. This lets a judge reproduce the failing test without uploading a private workspace or executing instructions from a shared note. Local uncommitted changes stay on the original machine.

See the [idea](docs/Idea.md) and [four-day build guide](docs/BuildGuide.md).

## 2026-12-22 · Separate the two entry points

Use a pnpm workspace with two Vite apps. Electron IPC belongs in `apps/desktop`. The read-only recipient in `apps/web` subscribes to root Convex functions and never imports desktop code. Both consume `packages/shared` directly as TypeScript. Convex uses generic registrations so a clean checkout can typecheck offline without a deployment or generated bindings.

## 2026-12-22 · Persist a local snapshot before looking up clues

The desktop worker owns the local database through Node’s built-in `node:sqlite`. Version migrations with SQLite user_version and keep each snapshot as JSON alongside its ID and ordering timestamp. This keeps the initial migration small while allowing optional clue fields. Fingerprint active, changed and untracked regular files inside the project. Editors with line navigation receive an explicit file and line. Entire runs only through a separate local command.

## 2026-12-22 · Review before publishing

Keep local slots and reviewed handoffs separate. Strict Zod objects reject extra fields at every level. Validate again on the server and require the configured demo revision. Paste checks catch common secrets and diffs, but people still need to review free text. Use one-hour bearer links for reads and verified identities for ownership and claims. Provider actions remain internal and fail closed until integration.

## 2026-12-22 · Run the same gate locally and in CI

Run `pnpm verify` before opening a PR. Biome, TypeScript, Vitest, both Vite builds and the Electron bundles run without provider accounts. Temporary repositories and reopened SQLite connections exercise the actual persistence and capture paths.

## 2026-12-22 · Detect editor state and keep Entire clues local

Read saved editor state in the background when available. The optional Zed provider opens its SQLite database read-only. Resolve saved byte offsets against disk and fall back to the scroll row. Use the Git root for relative paths so quicksave and resume agree. Unsaved buffer edits can shift the reported line.

Run Entire list and info separately from quicksave. Match canonical worktree paths and persist only the selected exchange excerpt and session metadata in the local slot. This keeps unrelated history out of the picker and leaves saving available offline.

Keep the checkout example outside the workspace with zero dependencies. Node 26 runs its intentionally failing TypeScript test directly. Vitest verifies the one-cent discrepancy and source location before the demo is published independently.

## 2026-12-22 · Review voice clues before changing a slot

Keep one clip in desktop memory for playback. Only Transcribe sends bytes to the public Convex action, which checks the size and uses the server’s AssemblyAI key. Keep audio out of slots and handoffs. Bind transcript review to the original slot ID and starting note. Only explicit application writes corrected text, so offline typing, late replies and slot changes leave drafts intact. The public action needs abuse controls before wider distribution.

## 2026-12-22 · Inspect before resuming

Read Git status with optional locks disabled and compare saved SHA-256 fingerprints against disk. Keep saved locations visible when a file moves or shrinks. Offer in-project paths and validate the canonical file again before launching the editor. Never restore file contents, change branches or interpret note text as a command.

## 2026-12-22 · Pass a reviewed slot between windows

Replace sign-in with separate one-hour link, owner and claimant capabilities. Convex retains SHA-256 hashes of the write tokens. The owner token stays in desktop local storage and the claimant token in browser session storage. Only the approved payload crosses the desktop boundary. Expiry and revocation invalidate reads and schedule sandbox removal.

Use one private Daytona sandbox per active demo. Reserve launches atomically, pin the public repository and revision on the server, and recheck access after creation and execution. Send editable cart code as data to a fixed write command. Running the test executes recipient code inside the sandbox, so keep secrets outside it and restrict demo link distribution. Retry removal on provider errors.

Both Vite apps read public settings from the workspace root. The environment template separates these from AssemblyAI and Daytona credentials configured on the Convex deployment.

## 2026-12-22 · Put the next move first

Use the [native utility layout](docs/BrandKit.md) across desktop and web. Keep the note and Resume visible while secondary tools open on demand. Put upload consent beside Transcribe and keep the pinned demo boundary beside the cloud editor. Bundle both fonts locally for offline use.

## 2026-12-22 · Run the desktop on Electron

Use Electron’s Chromium runtime for consistent local fonts, CSS and MediaRecorder. Build the TypeScript main process, preload and worker with esbuild so CI can verify both apps without compiling a native shell. Keep Node integration disabled in the sandboxed renderer. Expose only the registered desktop operations through the isolated preload and restrict microphone requests to audio from the app’s main frame.

Run synchronous Git, editor, Entire and SQLite operations in a worker to keep the window responsive. Keep the Linux XDG data path and use Application Support on macOS and LocalAppData on Windows for the same node:sqlite store. Schema version 2 renames `saved` to `timestamp` in one transaction and the shared slot schema supplies a null title for older records.

## 2026-12-22 · Rehearse failures

Limit each Daytona HTTP request to 60 seconds so stalled responses reach cleanup and retry. Exercise the desktop preview through Convex to catch private field leaks. Stop microphone capture when Voice closes and retain the clip locally for review.

## 2026-12-22 · Capture windows across desktops

Query niri, Hyprland or X11 on Linux, System Events on macOS and PowerShell on Windows. Treat window access as optional so a missing utility or denied permission still allows a note-only save. Capture available windows and keep titles, app IDs and workspace IDs in local slot JSON only. Older slots default to an empty list. Try optional editor state, then on Linux look for a Git root in window processes’ working directories under `/proc`. Allow a desktop-only save when neither is available. Resume focuses live windows and launches missing apps by validated app name or desktop ID. Titles never become launch arguments.

## 2026-12-22 · Respect the desktop editor preference

Keep capture independent of the launcher so users can resume in a different editor. Store project-relative paths with forward slashes so Git, editor state and fingerprint keys agree. Resolve canonical paths with native filesystem rules. Try `VISUAL` then `EDITOR` without a shell. The Node worker falls back to the native opener on each platform. Show the canonical file and line for manual opening if launch fails.

## 2026-12-22 · Compact slot navigation

Use a fixed 660×420 window so tiling compositors can float it without stretching the list to full monitor height. Give the list 204px and the detail pane 456px. Keep fixed capture and resume actions so long notes and window lists can scroll without hiding controls. Keep Quicksave for new snapshots and inline Save for edits. Share Lucide icons with the browser handoff. Pin lucide-react to 0.561.0 because 1.94.0 emitted module directive warnings in both client builds.

## 2026-12-22 · Native location pickers

Keep native dialogs in Electron’s main process and expose only the two picker actions through preload. File selection uses the canonical Git root or the containing folder so manual captures use the same relative path format as editor captures.

## 2026-12-22 · Project name

Use Where The Fuck Was I? for window titles and the web wordmark. Match the repository slug `where-the-fuck-was-i` in Electron and the pnpm workspace so package filters and compositor rules use the same identifier. Keep the existing SQLite directory so upgrades can still open saved slots.
