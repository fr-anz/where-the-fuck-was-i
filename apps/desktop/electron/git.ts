import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
	closeSync,
	openSync,
	readSync,
	readdirSync,
	realpathSync,
	statSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { type Slot, slot, location } from "@where-the-fuck-was-i/shared";

function git(cwd: string, ...args: string[]) {
	return execFileSync("git", args, {
		cwd,
		encoding: "utf8",
		env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
		stdio: ["ignore", "pipe", "pipe"],
		maxBuffer: 32 * 1024 * 1024,
	});
}
function ref(root: string, ...args: string[]) {
	try {
		return git(root, ...args).replace(/\n$/, "");
	} catch {
		return null;
	}
}
export function toplevel(root: string) {
	const top = ref(root, "rev-parse", "--show-toplevel");
	return top ? realpathSync(top) : null;
}
export function storedPath(path: string, separator: string = sep) {
	return path.split(separator).join("/");
}
export function fileLocation(selected: string) {
	const file = realpathSync(selected);
	const parent = dirname(file);
	const projectRoot = toplevel(parent) ?? parent;
	return { projectRoot, path: storedPath(relative(projectRoot, file)) };
}
export function localFile(root: string, path: string) {
	if (
		isAbsolute(path) ||
		storedPath(path)
			.split("/")
			.some((p) => !p || p === ".." || p === ".")
	)
		throw new Error("Expected a relative path");
	const base = realpathSync(root);
	const file = realpathSync(join(base, path));
	const rel = relative(base, file);
	if (
		rel === ".." ||
		rel.startsWith(`..${sep}`) ||
		isAbsolute(rel) ||
		!statSync(file).isFile()
	)
		throw new Error("File outside project or missing");
	return file;
}
function existing(root: string, path: string) {
	try {
		return localFile(root, path);
	} catch {
		return null;
	}
}
function scan(file: string, visit: (chunk: Buffer) => void) {
	const buffer = Buffer.allocUnsafe(65536);
	const fd = openSync(file, "r");
	try {
		for (let n = readSync(fd, buffer); n; n = readSync(fd, buffer))
			visit(buffer.subarray(0, n));
	} finally {
		closeSync(fd);
	}
}
function fingerprint(file: string) {
	const hash = createHash("sha256");
	scan(file, (chunk) => hash.update(chunk));
	return hash.digest("hex");
}
function lines(file: string) {
	let count = 0,
		tail = false;
	scan(file, (chunk) => {
		for (const byte of chunk) if (byte === 10) count++;
		tail = chunk.at(-1) !== 10;
	});
	return count + Number(tail);
}
type Status = Pick<Slot, "branch" | "head" | "changed" | "untracked">;
function status(root?: string): Status {
	const result: Status = {
		branch: null,
		head: null,
		changed: [],
		untracked: [],
	};
	if (!root || toplevel(root) !== root) return result;
	result.branch = ref(root, "symbolic-ref", "--short", "HEAD");
	result.head = ref(root, "rev-parse", "--verify", "HEAD");
	for (const entry of git(
		root,
		"status",
		"--porcelain=v1",
		"-z",
		"--no-renames",
		"--untracked-files=all",
	).split("\0")) {
		if (entry)
			(entry.startsWith("?? ") ? result.untracked : result.changed).push(
				storedPath(entry.slice(3)),
			);
	}
	return result;
}
export function capture(
	dir: string,
	active: Slot["active"] = null,
	nextMove: string | null = null,
	windows: Slot["windows"] = [],
): Slot {
	if (dir ? !statSync(dir).isDirectory() : active)
		throw new Error("Choose a project directory");
	const root = dir ? (toplevel(dir) ?? realpathSync(dir)) : "";
	const current = status(root);
	const paths = new Set([...current.changed, ...current.untracked]);
	if (active) {
		active = location.parse({ ...active, path: storedPath(active.path) });
		localFile(root, active.path);
		paths.add(active.path);
	}
	const fingerprints: Record<string, string> = Object.create(null);
	for (const path of paths) {
		const file = existing(root, path);
		if (file) fingerprints[path] = fingerprint(file);
	}
	return slot.parse({
		...current,
		windows,
		projectRoot: root,
		id: randomUUID(),
		timestamp: Date.now(),
		active,
		nextMove,
		clue: null,
		fingerprints,
	});
}
function candidates(root: string) {
	const files: string[] = [],
		dirs = [root];
	while (dirs.length && files.length < 200) {
		const dir = dirs.pop();
		if (!dir) break;
		try {
			for (const entry of readdirSync(dir, { withFileTypes: true })) {
				if ([".git", "target", "dist", "node_modules"].includes(entry.name))
					continue;
				const file = join(dir, entry.name);
				if (entry.isDirectory()) dirs.push(file);
				else if (
					entry.isFile() &&
					files.push(storedPath(relative(root, file))) === 200
				)
					break;
			}
		} catch {
			/* Skip unreadable directories. */
		}
	}
	return files.sort();
}
export function inspect(s: Slot) {
	const { projectRoot: root, active } = s;
	const projectExists =
		!!statSync(root, { throwIfNoEntry: false })?.isDirectory() &&
		realpathSync(root) === root;
	const current = status(projectExists ? root : undefined);
	const missing: string[] = [],
		unchanged: string[] = [],
		modified: string[] = [];
	for (const [path, hash] of Object.entries(s.fingerprints)) {
		const file = projectExists && existing(root, path);
		if (!file) missing.push(path);
		else if (fingerprint(file) === hash) unchanged.push(path);
		else modified.push(path);
	}
	const file = projectExists && active && existing(root, active.path);
	const activeMissing = !!active && !file;
	const activeLineCount = file ? lines(file) : null;
	const activeLineStale =
		!!active && activeLineCount !== null && active.line > activeLineCount;
	return {
		projectExists,
		current,
		missing,
		unchanged,
		modified,
		activeMissing,
		activeLineCount,
		activeLineStale,
		branchChanged: projectExists && current.branch !== s.branch,
		headChanged: projectExists && current.head !== s.head,
		hasUncommittedChanges:
			current.changed.length + current.untracked.length > 0,
		files:
			projectExists && (activeMissing || activeLineStale)
				? candidates(root)
				: [],
	};
}
export type Inspection = ReturnType<typeof inspect>;
