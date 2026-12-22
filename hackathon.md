# Hold My Spot build log

## Day 1 · Local capture

Run `pnpm install --frozen-lockfile` and `pnpm verify` with Node 26, pnpm 12, stable Rust with rustfmt and Clippy, Git and the Linux Tauri libraries listed in the CI workflow. Start the app with `pnpm desktop`. Enter an absolute project directory and optionally a file relative to the Git root or plain folder and its line. Save two projects, restart, select a slot with the arrow keys and resume in VS Code.

- Public checkout demo is pending. Record the repository, pinned SHA, source line, failing command and assertion here once verified.
- Automated evidence lives in `apps/desktop/src-tauri/tests/local.rs` and `packages/shared/privacy.test.ts`. The Entire adapter covers absent CLI behavior. Worktree selection and a public example exchange are pending.
- Keep private notes, credentials, audio and session dumps out of this log.

## Day 2 · Voice and resume

Record consent, transcription, edit preservation and offline fallback evidence. Automatic editor capture and stale-file warnings are pending.

## Day 3 · Live handoff

Configure authentication and DEMO_REVISION on the Convex deployment. Use `pnpm exec convex dev` for backend development. Set VITE_CONVEX_URL in the web app environment and run `pnpm web` with a link fragment of the form `#<link>`. The viewer is read-only. Record claim, return, revocation and expiry in two windows. AssemblyAI and Daytona actions are disabled until implemented.

## Day 4 · Rehearsal

Add public demo links, Linux package, recovery timings and evidence of sandbox cleanup.
