import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import {
	basename,
	win32,
	isAbsolute,
	join,
	relative,
	resolve,
} from "node:path";
import { DatabaseSync } from "node:sqlite";
import { location, type Slot } from "@where-the-fuck-was-i/shared";
import { localFile, storedPath, toplevel } from "./git";

const data = process.env.XDG_DATA_HOME;
export const dataHome =
	process.platform === "darwin"
		? join(homedir(), "Library", "Application Support")
		: process.platform === "win32"
			? process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local")
			: data && isAbsolute(data)
				? data
				: join(homedir(), ".local/share");

function activeLocation(
	db: DatabaseSync,
	id: number,
	workspace: string,
	root: string,
) {
	const row = db
		.prepare(`SELECT CAST(e.path AS TEXT) AS path,e.buffer_path, COALESCE(e.scroll_top_row,0) AS scroll,
(SELECT start FROM editor_selections s WHERE s.workspace_id=e.workspace_id
AND s.editor_id=e.item_id ORDER BY s.item_id LIMIT 1) AS offset
FROM panes p JOIN items i USING(workspace_id,pane_id)
JOIN editors e USING(workspace_id,item_id)
WHERE p.workspace_id=? AND p.active=1 AND i.active=1 AND i.kind='Editor' LIMIT 1`)
		.get(id);
	if (!row) return null;
	for (const candidate of [row.path, row.buffer_path]) {
		if (typeof candidate !== "string") continue;
		const path = storedPath(relative(root, resolve(workspace, candidate)));
		let file: string;
		try {
			file = localFile(root, path);
		} catch {
			continue;
		}
		let line = Math.max(0, Number(row.scroll)) + 1;
		if (typeof row.offset === "number" && row.offset >= 0) {
			try {
				const prefix = readFileSync(file).subarray(0, row.offset);
				line = 1;
				for (const byte of prefix) if (byte === 10) line++;
			} catch {
				/* Keep the saved scroll position. */
			}
		}
		const result = location.safeParse({ path, line });
		if (result.success) return result.data;
	}
	return null;
}
export function readActive(
	preferredRoot: string | null = null,
	path = join(dataHome, "zed/db/0-stable/db.sqlite"),
) {
	if (!existsSync(path)) return null;
	const preferred = preferredRoot && realpathSync(preferredRoot);
	const db = new DatabaseSync(path, { readOnly: true });
	try {
		for (const row of db
			.prepare(
				`SELECT workspace_id, paths FROM workspaces WHERE remote_connection_id IS NULL AND paths IS NOT NULL ORDER BY timestamp DESC,workspace_id DESC`,
			)
			.iterate()) {
			for (const dir of String(row.paths).split(/\r?\n/)) {
				if (
					!isAbsolute(dir) ||
					!statSync(dir, { throwIfNoEntry: false })?.isDirectory()
				)
					continue;
				const workspace = realpathSync(dir);
				const projectRoot = toplevel(workspace) ?? workspace;
				if (preferred && preferred !== workspace && preferred !== projectRoot)
					continue;
				return {
					projectRoot,
					active: activeLocation(
						db,
						Number(row.workspace_id),
						workspace,
						projectRoot,
					),
				};
			}
		}
		return null;
	} finally {
		db.close();
	}
}
export function resume(
	root: string,
	active: NonNullable<Slot["active"]>,
	env = process.env,
	platform: NodeJS.Platform = process.platform,
) {
	const { path, line } = location.parse(active);
	const file = localFile(root, path);
	const target = `${file}:${line}`;
	for (const value of [env.VISUAL, env.EDITOR]) {
		const configured = value?.trim();
		if (!configured) continue;
		const binary =
			configured.match(/^"([^"]+)"(?:\s|$)/)?.[1] ??
			(platform === "win32" && win32.isAbsolute(configured)
				? configured.match(/^.+?\.exe(?=\s|$)/i)?.[0]
				: undefined) ??
			configured.split(/\s+/)[0];
		if (!binary || binary.includes("\0")) continue;
		const name = (
			platform === "win32" ? win32.basename(binary) : basename(binary)
		)
			.replace(/\.exe$/i, "")
			.toLowerCase();
		let args = [file];
		if (
			["code", "code-insiders", "codium", "cursor", "windsurf"].includes(name)
		)
			args = ["--goto", target];
		else if (["zed", "zeditor", "subl", "hx", "helix"].includes(name))
			args = [target];
		if (spawnSync(binary, args, { env, stdio: "ignore" }).status === 0)
			return "Opened file";
	}
	const opener =
		platform === "darwin"
			? "open"
			: platform === "win32"
				? "explorer.exe"
				: "xdg-open";
	if (
		spawnSync(opener, [file], { env, stdio: "ignore", windowsHide: true })
			.status === 0
	)
		return "Opened file";
	return `Open manually at ${target}`;
}
