import { execFileSync, spawn } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import type { DesktopWindow } from "@where-the-fuck-was-i/shared";
import { z } from "zod";
import { readActive } from "./editor";
import { toplevel } from "./git";

const windowInfo = z.object({
	id: z.int(),
	app_id: z.string().min(1),
	title: z.string().nullish(),
	pid: z.int().positive().nullish(),
	workspace_id: z.int().nullish(),
	focus_timestamp: z.object({ secs: z.int(), nanos: z.int() }).nullish(),
});
type WindowInfo = Omit<z.infer<typeof windowInfo>, "id"> & {
	id?: number | string;
	source?: "hyprctl" | "wmctrl";
};
type Options = {
	platform?: NodeJS.Platform;
	niriBin?: string;
	launchBin?: string;
	run?: typeof execute;
};
function execute(
	binary: string,
	args: string[],
	env: NodeJS.ProcessEnv = process.env,
) {
	return execFileSync(binary, args, {
		encoding: "utf8",
		timeout: 3000,
		windowsHide: true,
		env,
		stdio: ["ignore", "pipe", "ignore"],
	});
}
const listMac = `const result = [];
for (const app of Application("System Events").applicationProcesses.whose({visible:true})()) {
 try {
 const appId = app.name();
 for (const title of app.windows.name()) result.push({appId,title});
 } catch {}
}
JSON.stringify(result)`;
const listWindows = `[Console]::OutputEncoding = [Text.Encoding]::UTF8
Get-Process | Where-Object { $_.MainWindowTitle } | Select-Object ProcessName, MainWindowTitle, Id | ConvertTo-Json -Compress`;
const activateWindows = `$ErrorActionPreference = 'Stop'
if ($env:SPOT_PID) {
 if (!(New-Object -ComObject WScript.Shell).AppActivate([int]$env:SPOT_PID)) { exit 1 }
} else {
 $app = Get-Command -Name ($env:SPOT_APP + '.exe') -CommandType Application -ErrorAction Stop | Select-Object -First 1
 Start-Process -FilePath $app.Source
}`;
const powershell = (script: string) => [
	"-NoProfile",
	"-NonInteractive",
	"-Command",
	script,
];

function rows<T>(json: string, schema: z.ZodType<T>) {
	return z
		.array(z.unknown())
		.parse(JSON.parse(json))
		.flatMap((item) => {
			const parsed = schema.safeParse(item);
			return parsed.success ? [parsed.data] : [];
		});
}
function x11(output: string): WindowInfo[] {
	return output.split(/\r?\n/).flatMap((line) => {
		const parts = /^(0x[\da-f]+)\s+(-?\d+)\s+(\d+)\s+\S+\s*(.*)$/i.exec(line);
		if (!parts) return [];
		const [, id, workspace, processId, title] = parts;
		const pid = Number(processId);
		let app_id = "X11";
		try {
			app_id = readFileSync(`/proc/${pid}/comm`, "utf8").trim() || app_id;
		} catch {
			/* Some clients omit the PID. */
		}
		return [
			{
				id,
				app_id,
				title,
				pid,
				workspace_id: Number(workspace),
				source: "wmctrl" as const,
			},
		];
	});
}
function query({
	platform = process.platform,
	niriBin = "niri",
	run = execute,
}: Options): WindowInfo[] {
	try {
		switch (platform) {
			case "darwin":
				return rows(
					run("osascript", ["-l", "JavaScript", "-e", listMac]),
					z.object({ appId: z.string().min(1), title: z.string().nullish() }),
				).map((w) => ({ app_id: w.appId, title: w.title }));
			case "win32": {
				const output = run("powershell.exe", powershell(listWindows)).trim();
				if (!output) return [];
				return rows(
					output.startsWith("[") ? output : `[${output}]`,
					z.object({
						ProcessName: z.string().min(1),
						MainWindowTitle: z.string().min(1),
						Id: z.int().positive().optional(),
					}),
				).map((w) => ({
					app_id: w.ProcessName,
					title: w.MainWindowTitle,
					pid: w.Id,
				}));
			}
			case "linux":
				try {
					return rows(run(niriBin, ["msg", "-j", "windows"]), windowInfo);
				} catch {
					try {
						return rows(
							run("hyprctl", ["clients", "-j"]),
							z.object({
								address: z.string().regex(/^0x[\da-f]+$/i),
								class: z.string().min(1),
								title: z.string().optional(),
								pid: z.int().optional(),
								workspace: z.object({ id: z.int() }).optional(),
							}),
						).map((w) => ({
							source: "hyprctl",
							id: w.address,
							app_id: w.class,
							title: w.title,
							pid: w.pid,
							workspace_id: w.workspace?.id,
						}));
					} catch {
						return x11(run("wmctrl", ["-lp"]));
					}
				}
			default:
				return [];
		}
	} catch {
		return [];
	}
}
function recent(
	raw: WindowInfo[],
	platform: NodeJS.Platform = process.platform,
) {
	return raw
		.filter(
			(w) =>
				w.pid !== process.pid &&
				!/^where[ -]?the[ -]?fuck[ -]?was[ -]?i\??$/i.test(w.app_id) &&
				!(
					w.app_id.toLowerCase() === "electron" &&
					(platform === "darwin" || w.title === "Where The Fuck Was I?")
				),
		)
		.sort(
			(a, b) =>
				(b.focus_timestamp?.secs ?? 0) - (a.focus_timestamp?.secs ?? 0) ||
				(b.focus_timestamp?.nanos ?? 0) - (a.focus_timestamp?.nanos ?? 0),
		);
}

function snapshot(raw: WindowInfo[]) {
	const windows: DesktopWindow[] = [];
	const seen = new Set<string>();
	for (const w of raw) {
		const title = w.title ?? "";
		const key = JSON.stringify([w.app_id, title]);
		if (seen.has(key)) continue;
		seen.add(key);
		windows.push({
			appId: w.app_id,
			title,
			workspaceId: w.workspace_id ?? null,
		});
	}
	return windows;
}

export function captureDesktopWindows(options: Options = {}) {
	return snapshot(recent(query(options), options.platform));
}

export function detectProjectFromWindows(rawWindows: WindowInfo[]) {
	for (const { pid } of recent(rawWindows)) {
		if (!pid) continue;
		try {
			const root = toplevel(realpathSync(`/proc/${pid}/cwd`));
			if (root) return root;
		} catch {
			/* The process may have exited. */
		}
	}
	return null;
}
const isZed = (id: string) =>
	/^(dev\.zed\.Zed(?:-Preview)?|zed|zeditor)$/i.test(id);
export function detectDesktop(options: Options = {}, zedDb?: string) {
	const raw = recent(query(options), options.platform);
	const windows = snapshot(raw);
	if (!raw.length || raw.some((w) => isZed(w.app_id))) {
		try {
			const editor = readActive(null, zedDb);
			if (editor) return { ...editor, windows };
		} catch {
			/* A locked or incompatible editor database should not block capture. */
		}
	}
	return {
		projectRoot:
			(options.platform ?? process.platform) === "linux"
				? (detectProjectFromWindows(raw) ?? "")
				: "",
		active: null,
		windows,
	};
}

const fallbacks = new Map([
	["org.mozilla.firefox", "firefox"],
	["org.gnome.Nautilus", "nautilus"],
]);
function launch(binary: string, args: string[], wait: boolean) {
	return new Promise<boolean>((resolve) => {
		const child = spawn(binary, args, { detached: true, stdio: "ignore" });
		child.once("error", () => resolve(false));
		if (wait) {
			const timer = setTimeout(() => {
				child.kill();
				resolve(false);
			}, 3000);
			child.once("close", (code) => {
				clearTimeout(timer);
				resolve(code === 0);
			});
		} else
			child.once("spawn", () => {
				child.unref();
				resolve(true);
			});
	});
}

export async function resumeDesktopWindows(
	windows: DesktopWindow[],
	options: Options = {},
) {
	if (!windows.length) return "";
	const {
		platform = process.platform,
		niriBin = "niri",
		launchBin = "gtk-launch",
		run = execute,
	} = options;
	const live = recent(query(options), options.platform);
	let focused = 0,
		launched = 0,
		failed = 0;
	const attempted = new Set<string>();
	// Focus the most recently used window last.
	for (const { appId, title } of [...windows].reverse()) {
		const instances = live.filter((w) => w.app_id === appId);
		const match =
			instances.find((w) => (w.title ?? "") === title) ??
			(instances.length === 1 ? instances[0] : undefined);
		try {
			if (!match && attempted.has(appId)) continue;
			if (!match) attempted.add(appId);
			if (platform === "darwin" || platform === "win32") {
				if (platform === "darwin") {
					if (!/^[\p{L}\p{N}][\p{L}\p{N} ._()+-]*$/u.test(appId))
						throw new Error("Invalid app name");
					run("open", ["-a", appId]);
				} else {
					if (!/^[\p{L}\p{N}][\p{L}\p{N} ._()-]*$/u.test(appId))
						throw new Error("Invalid process name");
					run("powershell.exe", powershell(activateWindows), {
						...process.env,
						SPOT_APP: appId,
						SPOT_PID: match?.pid?.toString() ?? "",
					});
				}
				if (match) focused++;
				else launched++;
				continue;
			}
			if (platform !== "linux") throw new Error("Unsupported platform");
			if (match) {
				if (match.source === "wmctrl")
					run("wmctrl", ["-i", "-a", String(match.id)]);
				else if (match.source === "hyprctl")
					run("hyprctl", ["dispatch", "focuswindow", `address:${match.id}`]);
				else
					run(niriBin, [
						"msg",
						"action",
						"focus-window",
						"--id",
						String(match.id),
					]);
				focused++;
				continue;
			}
			if (!/^[A-Za-z0-9._-]+$/.test(appId) || appId.startsWith("-")) {
				failed++;
				continue;
			}
			if (appId === "X11") {
				failed++;
				continue;
			}
			const fallback = fallbacks.get(appId);
			if (
				(await launch(launchBin, [appId], true)) ||
				(fallback && (await launch(fallback, [], false)))
			)
				launched++;
			else failed++;
		} catch {
			failed++;
		}
	}
	const parts = [
		focused && `Focused ${focused} window${focused === 1 ? "" : "s"}`,
		launched && `Opened ${launched} app${launched === 1 ? "" : "s"}`,
		failed && `${failed} unavailable`,
	];
	return parts.filter(Boolean).join(" · ");
}
