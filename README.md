# Hold My Spot

Save your next move, Git state and file location in a local Linux desktop app. Resume in Zed after an interruption, or share a reviewed note and a runnable checkout demo with someone in a browser.

## Run locally

Use Node 26, pnpm 12.30.1, Git, stable Rust and the Tauri 2 Linux build dependencies, including GTK 3 and WebKitGTK 4.1. Run these commands from the workspace root.

```sh
pnpm install
pnpm desktop   # Tauri desktop
pnpm web       # recipient viewer in another terminal
pnpm verify    # lint, typecheck, tests and builds
```

Local saves work without accounts or keys. Choose **Read from Zed** or enter a project directory and optional relative file and line. Type your next move and press **Ctrl+S** to create a slot. **Save** updates the selected note. **Escape** closes a drawer.

## Connect the demo

1. Publish the contents of [demo-checkout](demo-checkout/README.md) as a standalone public Git repository. Record the full lowercase commit SHA. Run `node --test test/cart.test.ts` there to confirm the intentional `334 !== 335` failure.
2. Run `pnpm exec convex dev` at the workspace root to configure a deployment and sync the functions. Use [.env.example](.env.example) as a reference. Keep the CLI's `CONVEX_DEPLOYMENT` setting.
3. In root `.env.local`, set `VITE_CONVEX_URL` to that deployment's URL, `VITE_WEB_URL` to the viewer origin (locally `http://localhost:5173`) and `VITE_DEMO_REVISION` to the SHA. Restart both apps or rebuild after changes.
4. In the **Convex deployment dashboard**, set `ASSEMBLYAI_API_KEY`, `DAYTONA_API_KEY`, `DEMO_REPO_URL` (public HTTPS clone URL) and `DEMO_REVISION` (same SHA). Only override `DAYTONA_API_URL` for a different endpoint. Never put provider keys in client settings.

| Integration | Rehearsal |
| --- | --- |
| Entire | With the CLI on PATH, open Clue, load sessions for this worktree and select an exchange. |
| AssemblyAI | Record a clip in Voice, choose Transcribe, correct the text and apply it. |
| Convex | Review Share, publish, open the link in a fresh window, claim it and check that desktop updates appear there. |
| Daytona | Continue in Cloud, reproduce the failure, round once after summing and use Save & rerun. |

## Linux release and niri

`pnpm desktop:build` produces `apps/desktop/src-tauri/target/release/hold-my-spot`. For a Debian package run `pnpm --filter @spot/desktop tauri build --bundles deb`. Install the package or put the binary on PATH.

Add this binding to `~/.config/niri/config.kdl` (uses `jq`). Merge it into an existing `binds` block if present.

```kdl
binds {
    Mod+Shift+S { spawn-sh r#"id=$(niri msg -j windows | jq -r 'first(.[] | select(.title == "Hold My Spot") | .id) // empty'); if [ -n "$id" ]; then niri msg action focus-window --id "$id"; else hold-my-spot; fi"#; }
}
```

## Privacy and limits

Slots live in local SQLite. Resume checks disk and opens a location with `zeditor` or `zed`. It cannot restore unsaved buffers, switch branches or recover deleted files. Zed locations come from saved state and can drift.

Only Transcribe sends audio through Convex to AssemblyAI. Review every shared field, including paths and optional excerpts. Anyone with the link can read it for up to one hour or until revocation. Keep links private. The transcription endpoint needs abuse controls before public distribution.

Daytona runs recipient edits against the pinned public demo only. Local files and uncommitted changes stay on your machine. The browser cannot resume a desktop workspace or write fixes back to it.
