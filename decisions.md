# Project decisions

## 2026-12-22 · Keep quicksave local and make one checkpoint playable online

An interruption can happen before a network request finishes. Save to SQLite immediately. Attach the selected Entire session locally and offer AssemblyAI transcription for a voice note on request. The user can always type or resume offline.

Use Convex to share only fields the user approves and to coordinate a live handoff. Limit Daytona to a pinned public demo commit for the four-day build. This lets a judge reproduce the failing test without uploading a private workspace or executing instructions from a shared note. Local uncommitted changes stay on the original machine.

See the [idea](docs/Idea.md) and [four-day build guide](docs/BuildGuide.md).

## 2026-12-22 · Separate the two entry points

Use a pnpm workspace with two Vite apps. Tauri IPC belongs in `apps/desktop`. The read-only recipient in `apps/web` subscribes to root Convex functions and never imports desktop code. Both consume `packages/shared` directly as TypeScript. Convex uses generic registrations so a clean checkout can typecheck offline without a deployment or generated bindings.

## 2026-12-22 · Persist a local snapshot before looking up clues

Tauri v2 owns a bundled rusqlite database under the app data directory. Version migrations with SQLite user_version and keep each snapshot as JSON alongside its ID and ordering timestamp. This keeps the initial migration small while allowing optional clue fields. Fingerprint active, changed and untracked regular files inside the project. VS Code receives an explicit file and line. Entire runs only through a separate local command.

## 2026-12-22 · Review before publishing

Keep local slots and reviewed handoffs separate. Strict Zod objects reject extra fields at every level. Validate again on the server and require the configured demo revision. Paste checks catch common secrets and diffs, but people still need to review free text. Use one-hour bearer links for reads and verified identities for ownership and claims. Provider actions remain internal and fail closed until integration.

## 2026-12-22 · Run the same gate locally and in CI

Run `pnpm verify` before opening a PR. Biome, rustfmt, Clippy, TypeScript, Vitest, Cargo tests, both Vite builds and Cargo check run without provider accounts. Temporary repositories and reopened SQLite connections exercise the actual persistence and capture paths.

## 2026-12-22 · Capture Zed and keep Entire clues local

Read Zed’s stable SQLite database in read-only mode on request. Resolve saved byte offsets against disk and fall back to the scroll row. Use the Git root for relative paths so quicksave and `zeditor` resume agree. Unsaved buffer edits can shift the reported line.

Run Entire list and info separately from quicksave. Match canonical worktree paths and persist only the selected exchange excerpt and session metadata in the local slot. This keeps unrelated history out of the picker and leaves saving available offline.

Keep the checkout example outside the workspace with zero dependencies. Node 26 runs its intentionally failing TypeScript test directly. Vitest verifies the one-cent discrepancy and source location before the demo is published independently.

## 2026-12-22 · Review voice clues before changing a slot

Keep one clip in desktop memory for playback. Only Transcribe sends bytes to the public Convex action, which checks the size and uses the server’s AssemblyAI key. Keep audio out of slots and handoffs. Bind transcript review to the original slot ID and starting note. Only explicit application writes corrected text, so offline typing, late replies and slot changes leave drafts intact. The public action needs abuse controls before wider distribution.

## 2026-12-22 · Inspect before resuming

Read Git status with optional locks disabled and compare saved SHA-256 fingerprints against disk. Keep saved locations visible when a file moves or shrinks. Offer in-project paths and validate the canonical file again when opening Zed. Never restore file contents, change branches or interpret note text as a command.

## 2026-12-22 · Pass a reviewed slot between windows

Replace sign-in with separate one-hour link, owner and claimant capabilities. Convex retains SHA-256 hashes of the write tokens. The owner token stays in desktop local storage and the claimant token in browser session storage. Only the approved payload crosses the desktop boundary. Expiry and revocation invalidate reads and schedule sandbox removal.

Use one private Daytona sandbox per active demo. Reserve launches atomically, pin the public repository and revision on the server, and recheck access after creation and execution. Send editable cart code as data to a fixed write command. Running the test executes recipient code inside the sandbox, so keep secrets outside it and restrict demo link distribution. Retry removal on provider errors.

Both Vite apps read public settings from the workspace root. The environment template separates these from AssemblyAI and Daytona credentials configured on the Convex deployment.

## 2026-12-22 · Put the next move first

Use the [native utility layout](docs/BrandKit.md) across desktop and web. Keep the note and Resume visible while secondary tools open on demand. Put upload consent beside Transcribe and keep the pinned demo boundary beside the cloud editor. Bundle both fonts locally for offline use.

## 2026-12-22 · Rehearse failures and package Linux

Build the standalone Linux binary with `pnpm desktop:build` and use Tauri’s Debian target for installation. Keep the release title and niri focus binding consistent. Use the Cargo package version and existing 64px PNG for the bundle.

Limit each Daytona HTTP request to 60 seconds so stalled responses reach cleanup and retry. Exercise the desktop preview through Convex to catch private field leaks. Stop microphone capture when Voice closes and retain the clip locally for review.
