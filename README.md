# Where The Fuck Was I?

Save your next move, Git state and file location in a local Electron app for Linux, macOS and Windows. Resume in your preferred editor after an interruption, or share a reviewed note and a runnable checkout demo with someone in a browser.

## Run locally

Use Node 26, pnpm 12.30.1, Git and a desktop session on Linux, macOS or Windows. Electron downloads its Chromium runtime on first launch. Run these commands from the workspace root.

```sh
pnpm install
pnpm desktop   # Vite + Electron desktop
pnpm web       # recipient viewer in another terminal
pnpm verify    # lint, typecheck, tests and builds
```

Local saves work without accounts or keys. New slots capture available desktop windows and look for a project and active file in the background. Choose **Detect desktop** to refresh or enter a project directory and optional relative file and line. Type your next move and press **Ctrl+S** (**⌘S** on macOS) to create a slot. **Save** updates the selected note. **Escape** closes a drawer.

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

## Desktop build and shortcuts

The 660×420 window stays compact on tiling desktops. While the app is running, **Ctrl+Shift+S** (**⌘⇧S** on macOS) brings it forward when the OS permits global shortcuts. Use **Ctrl+Enter** (**⌘Enter** on macOS) to resume the selected slot.

- Linux tries niri, Hyprland (`hyprctl`) and X11 (`wmctrl`) in order. Missing apps need a matching desktop ID for `gtk-launch`.
- macOS uses System Events through `osascript`. Window access may require Automation and Accessibility permission. Resume activates the app with `open -a`.
- Windows uses PowerShell to capture the main window per process and activate it by process ID. Relaunch requires an executable discoverable through PATH.

If window access fails, you can still save a note or enter a project manually.

`pnpm desktop:build` compiles the renderer into `apps/desktop/dist/` and the Electron main process, preload and worker into `apps/desktop/dist-electron/`. Run the built app with `pnpm --filter @where-the-fuck-was-i/desktop start` from the repository root. The build requires the installed workspace dependencies.

### Optional niri configuration

To force floating even with custom tiling defaults, add this rule to `~/.config/niri/config.kdl`.

```kdl
window-rule {
    match app-id="^where-the-fuck-was-i$"
    open-floating true
}
```

Add this binding to `~/.config/niri/config.kdl` (uses `jq`). Replace `/path/to/repo` with your checkout. Merge it into an existing `binds` block if present.

```kdl
binds {
    Mod+Shift+S { spawn-sh r#"id=$(niri msg -j windows | jq -r 'first(.[] | select(.title == "Where The Fuck Was I?") | .id) // empty'); if [ -n "$id" ]; then niri msg action focus-window --id "$id"; else pnpm --dir /path/to/repo --filter @where-the-fuck-was-i/desktop start; fi"#; }
}
```

## Privacy and limits

Electron uses Node’s built-in `node:sqlite` for local slots. Look for `dev.holdmyspot.desktop/slots.db` under `$XDG_DATA_HOME` (default `~/.local/share`) on Linux, `~/Library/Application Support` on macOS or `%LOCALAPPDATA%` on Windows. Resume validates the file inside the project and tries `VISUAL`, then `EDITOR`, ignoring extra flags. Quote executable paths containing spaces. If neither works, it tries `xdg-open`, `open` or Windows Explorer. Supported editors receive the line number. Other apps receive only the file. If launch fails, open the displayed location manually. It cannot restore unsaved buffers, switch branches or recover deleted files. Detected file locations come from saved state and can drift.

Only Transcribe sends audio through Convex to AssemblyAI. Review every shared field, including paths and optional excerpts. Anyone with the link can read it for up to one hour or until revocation. Keep links private. The transcription endpoint needs abuse controls before public distribution.

Daytona runs recipient edits against the pinned public demo only. Local files and uncommitted changes stay on your machine. The browser cannot resume a desktop workspace or write fixes back to it.
