# Hackathon log

- **Project:** Where The Fuck Was I?
- **Event:** Build Break
- **What it does:** Local-first developer quicksave desktop app (Electron and SQLite) that captures workspace context and shares reviewed live handoffs through Convex.
- **Live app:** not deployed
- **Repo:** https://github.com/fr-anz/where-the-fuck-was-i
- **Frontend:** not deployed
- **Convex deployment:** not deployed
- **Components:** none
- **Partner stack:** convex, daytona, assemblyai, entire
- **Convex features:** schema, tables, indexes, queries, mutations, actions, scheduled functions, realtime queries
- **Auth:** none
- **AI models:** none
- **Started:** 2026-12-22T10:21:31Z
- **Last updated:** 2026-12-22T12:51:35Z

## Partner evidence

- **Convex:** schema, indexes, capability-token handoff queries and mutations, server-side AssemblyAI and Daytona actions, scheduled expiry/revocation cleanup, and a realtime browser handoff UI (`convex/schema.ts`, `convex/handoffs.ts`, `convex/providers.ts`, `apps/web/main.tsx`, `apps/desktop/Share.tsx`)
- **Daytona:** server-side sandbox launch, pinned checkout demo test run, in-browser `src/cart.ts` edit/rerun, and revocation/expiry cleanup via `DAYTONA_API_KEY` (`convex/daytona.ts`, `convex/providers.ts`, `apps/web/main.tsx`)
- **AssemblyAI:** opt-in server-side voice clip upload and transcription polling via `ASSEMBLYAI_API_KEY` (`convex/assemblyai.ts`, `convex/providers.ts`, `apps/desktop/Voice.tsx`)
- **Entire:** optional local CLI session list/info lookup with canonical worktree matching, exchange selection, and local clue persistence in the desktop app (`apps/desktop/electron/entire.ts`, `apps/desktop/electron/main.ts`, `apps/desktop/main.tsx`)

## Log

### 2026-12-22 - f5ba426
Scaffolded the pnpm workspace with a Tauri v2 desktop app, a read-only browser handoff viewer, shared Zod privacy schemas, and a local/CI verification gate. Implemented SQLite slot persistence, Git and non-Git workspace capture with SHA-256 file fingerprints, VS Code resume, and an optional local Entire CLI lookup (`apps/desktop/src-tauri/src/db.rs`, `apps/desktop/src-tauri/src/git.rs`, `apps/desktop/src-tauri/src/entire.rs`, `packages/shared/index.ts`). Added the Convex handoff table, `by_link` index, expiring link read/publish/claim/return/update/revoke functions, fail-closed internal action stubs, and the realtime viewer (`convex/schema.ts`, `convex/handoffs.ts`, `convex/providers.ts`, `apps/web/main.tsx`). Convex features: schema, tables, indexes, queries, mutations, actions, realtime queries.

### 2026-12-22 - 3fc4559
Added read-only Zed SQLite active workspace/file/cursor-line capture and `zeditor` resume, plus worktree-filtered Entire session listing, session info exchange selection, and **Previously on…** local clue persistence in the desktop UI (`apps/desktop/src-tauri/src/editor.rs`, `apps/desktop/src-tauri/src/entire.rs`, `apps/desktop/src-tauri/src/main.rs`, `apps/desktop/main.tsx`, `packages/shared/index.ts`). Added the zero-dependency checkout rounding demo reproducing the one-cent mismatch (`334 !== 335`) at `demo-checkout/src/cart.ts:12` (`demo-checkout/test/cart.test.ts`), verified by real Rust and Vitest integration tests (`apps/desktop/src-tauri/tests/local.rs`, `packages/shared/demo.test.ts`).

### 2026-12-22 - 1885c60
Added slot renaming, duplicate-shortcut debounce, and a Next-Move-first save menu (`apps/desktop/main.tsx`, `apps/desktop/state.ts`, `apps/desktop/state.test.ts`). Added local push-to-talk recording with pre-record upload consent, local playback, opt-in server-side AssemblyAI v2 transcription through Convex (`convex/assemblyai.ts`, `convex/providers.ts`, `apps/desktop/Voice.tsx`), and edit-preserving transcript review bound to the original slot. Added read-only workspace drift inspection comparing branch, HEAD, uncommitted files, and SHA-256 fingerprints with stale-line detection and an in-project file picker for moved files (`apps/desktop/src-tauri/src/git.rs`, `apps/desktop/Workspace.tsx`, `apps/desktop/src-tauri/tests/local.rs`).

### 2026-12-22 - adf0eb2
Added the desktop share preview and publish/update/revoke flow enforcing strict `@spot/shared` privacy validation (`apps/desktop/Share.tsx`, `apps/desktop/main.tsx`). Upgraded Convex handoffs with SHA-256-hashed owner and claimant capability tokens, live two-window claim/return/update/revoke, streamed cloud launch status, and scheduled sandbox cleanup on expiry or revocation (`convex/schema.ts`, `convex/handoffs.ts`, `convex/providers.ts`, `apps/web/main.tsx`). Wired server-side Daytona sandbox orchestration pinned to `DEMO_REPO_URL` and `DEMO_REVISION` with in-browser `src/cart.ts` editing, test reruns, and post-revocation cleanup (`convex/daytona.ts`), plus `.env.example` and real local HTTP/Git/Node tests (`packages/shared/daytona.test.ts`, `packages/shared/handoff-auth.test.ts`). Convex features: schema, tables, indexes, queries, mutations, actions, scheduled functions, realtime queries.

### 2026-12-22 - a7fd94a
Created the brand kit and rebuilt the desktop and web interfaces into a minimal native layout with a compact slot sidebar, top toolbar, on-demand drawers, and a unified dark code/test frame (`docs/BrandKit.md`, `packages/shared/tokens.css`, `apps/desktop/main.tsx`, `apps/desktop/style.css`, `apps/web/main.tsx`, `apps/web/style.css`).

### 2026-12-22 - 6accc8b
Added Day 4 failure-mode and privacy isolation tests covering excluded private phrases, Daytona timeout/retry, failed AssemblyAI transcription, missing repo/editor, and stale lines (`packages/shared/handoff-auth.test.ts`, `packages/shared/daytona.test.ts`, `packages/shared/assemblyai.test.ts`, `apps/desktop/state.test.ts`, `apps/desktop/src-tauri/tests/local.rs`). Added Escape drawer dismissal, live relative timestamps, minimal empty states, Linux release binary and `.deb` packaging (`apps/desktop/src-tauri/tauri.conf.json`, `package.json`), and setup/privacy documentation (`README.md`).

### 2026-12-22 - 134f27d
Migrated the desktop app from Tauri/Rust to Electron 45 with TypeScript and Node built-in `node:sqlite`, porting SQLite persistence, Git/SHA-256 drift inspection, worktree-filtered Entire CLI lookup, and all backend integration tests (`apps/desktop/electron/db.ts`, `apps/desktop/electron/git.ts`, `apps/desktop/electron/entire.ts`, `apps/desktop/electron/main.ts`, `apps/desktop/electron/local.test.ts`). Added cross-platform desktop window capture and Resume across Linux (`niri`/`hyprctl`/`wmctrl`), macOS (`osascript`/`open -a`), and Windows (PowerShell), editor-agnostic file opening (`$VISUAL`/`$EDITOR` and `shell.openPath`), and native OS folder/file pickers (`apps/desktop/electron/desktop.ts`, `apps/desktop/electron/editor.ts`, `apps/desktop/electron/main.ts`). Rebuilt desktop and web into a compact floating `660×420` utility layout with `lucide-react` icons, live slot filtering, and a fixed bottom action bar (`apps/desktop/main.tsx`, `apps/desktop/style.css`, `apps/web/main.tsx`, `apps/web/style.css`), fixed Vite shared CSS loading (`packages/shared/package.json`), and simplified CI to pure Node/pnpm (`.github/workflows/ci.yml`).

### 2026-12-22 - working tree
Renamed the project, workspace packages, Electron app metadata, web branding, tests, and documentation to `where-the-fuck-was-i` / **Where The Fuck Was I?** (`package.json`, `apps/desktop/electron/main.ts`, `apps/web/main.tsx`, `README.md`, `decisions.md`).
