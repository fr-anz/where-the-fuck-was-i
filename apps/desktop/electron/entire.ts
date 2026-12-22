import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { isAbsolute } from "node:path";
import type { entireListResult, entireSessionDetail } from "@where-the-fuck-was-i/shared";
import { toplevel } from "./git";

function field(row: unknown, key: string): unknown {
	return row && typeof row === "object"
		? (row as Record<string, unknown>)[key]
		: undefined;
}
function text(row: unknown, ...keys: string[]) {
	for (const key of keys) {
		const value = field(row, key);
		if (typeof value === "string" && value.trim()) return value;
	}
	return null;
}
function array(row: unknown, ...keys: string[]): unknown[] {
	for (const key of keys) {
		const value = field(row, key);
		if (Array.isArray(value)) return value;
	}
	return [];
}
const worktree = (row: unknown) =>
	text(
		row,
		"worktree",
		"worktree_path",
		"worktreePath",
		"cwd",
		"repo_root",
		"path",
	);
const sessionId = (row: unknown) => text(row, "session_id", "sessionId", "id");
const checkpoint = (row: unknown) =>
	text(row, "checkpoint", "checkpoint_id", "checkpointId");
function lookup(root: string, binary: string, ...args: string[]) {
	const cwd = realpathSync(root);
	const data: unknown = JSON.parse(
		execFileSync(binary, ["session", ...args, "--json"], {
			cwd,
			encoding: "utf8",
			timeout: 15000,
			maxBuffer: 16 * 1024 * 1024,
			stdio: ["ignore", "pipe", "pipe"],
		}),
	);
	const top = toplevel(cwd);
	return {
		data,
		matches(path: string) {
			if (!isAbsolute(path)) return false;
			try {
				const dir = realpathSync(path);
				return dir === cwd || dir === top;
			} catch {
				return false;
			}
		},
	};
}
export function listSessions(
	root: string,
	binary = "entire",
): ReturnType<typeof entireListResult.parse> {
	const unavailable = { available: false, sessions: [] };
	try {
		const { data, matches } = lookup(root, binary, "list");
		const rows: unknown = Array.isArray(data) ? data : field(data, "sessions");
		if (!Array.isArray(rows)) return unavailable;
		return {
			available: true,
			sessions: rows.flatMap((row) => {
				const path = worktree(row),
					id = sessionId(row);
				if (!path || !matches(path) || !id || id.startsWith("-")) return [];
				return [
					{
						sessionId: id,
						agent: text(row, "agent") ?? "Unknown agent",
						worktree: path,
						checkpoint: checkpoint(row),
						updatedAt: text(row, "updated_at", "updatedAt"),
						title: text(row, "title", "summary"),
					},
				];
			}),
		};
	} catch {
		return unavailable;
	}
}
export function sessionInfo(
	root: string,
	id: string,
	binary = "entire",
): ReturnType<typeof entireSessionDetail.parse> | null {
	if (!id.trim() || id.startsWith("-")) return null;
	try {
		const { data, matches } = lookup(root, binary, "info", id);
		const path = worktree(data),
			agent = text(data, "agent");
		if (!agent || sessionId(data) !== id || (path && !matches(path)))
			return null;
		return {
			sessionId: id,
			agent,
			checkpoint: checkpoint(data),
			files: array(data, "files", "touched_files", "touchedFiles").filter(
				(v) => typeof v === "string",
			),
			exchanges: array(data, "exchanges", "turns", "messages").flatMap(
				(row, i) => {
					const label = text(row, "label", "prompt");
					const excerpt = text(row, "excerpt", "summary", "content") ?? label;
					return excerpt
						? [
								{
									id: text(row, "id") ?? String(i),
									label: label ?? `Exchange ${i + 1}`,
									excerpt,
								},
							]
						: [];
				},
			),
		};
	} catch {
		return null;
	}
}
