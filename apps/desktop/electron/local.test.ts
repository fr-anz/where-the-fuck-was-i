import { execFileSync, spawn } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, expect, test } from "vitest";
import { Store } from "./db";
import {
	captureDesktopWindows,
	detectDesktop,
	resumeDesktopWindows,
} from "./desktop";
import { capture, fileLocation, inspect, localFile, storedPath } from "./git";
import { listSessions, sessionInfo } from "./entire";
import { readActive, resume } from "./editor";

const dirs: string[] = [];
function temp() {
	const root = mkdtempSync(join(tmpdir(), "spot-"));
	dirs.push(root);
	return root;
}
afterEach(() => {
	for (const dir of dirs.splice(0))
		rmSync(dir, { recursive: true, force: true });
});
test("file picker uses the Git root or the containing folder", () => {
	const root = realpathSync(temp());
	const folder = join(root, "nested folder");
	mkdirSync(folder);
	const file = join(folder, "sample.ts");
	writeFileSync(file, "export {}");
	expect(fileLocation(file)).toEqual({
		projectRoot: folder,
		path: "sample.ts",
	});
	git(root, "init", "-b", "main");
	expect(fileLocation(file)).toEqual({
		projectRoot: root,
		path: "nested folder/sample.ts",
	});
});
function git(cwd: string, ...args: string[]) {
	return execFileSync(
		"git",
		["-c", "user.name=Fixture", "-c", "user.email=test@example.org", ...args],
		{
			cwd,
			encoding: "utf8",
			env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null" },
		},
	).trim();
}
test("two projects survive reopen, legacy title, rename, edit and delete", () => {
	const root = temp(),
		path = join(root, "slots.db");
	const first = capture(root, null, "Sum first"),
		second = capture(temp());
	let store = new Store(path);
	store.insert(first);
	store.insert(second);
	store.close();
	store = new Store(path);
	expect(store.list()).toEqual([second, first]);
	store.close();
	const db = new DatabaseSync(path);
	db.exec(
		"ALTER TABLE slots RENAME COLUMN timestamp TO saved; PRAGMA user_version=1; UPDATE slots SET data=json_remove(data,'$.title','$.windows')",
	);
	db.close();
	store = new Store(path);
	expect(store.list()[1].title).toBeNull();
	expect(store.list()[1].windows).toEqual([]);
	first.title = "Checkout";
	first.nextMove = "Then round";
	first.clue = {
		sessionId: "abc",
		agent: "local",
		files: ["cart"],
		checkpoint: null,
		excerpt: "Tax ruled out",
	};
	store.update(first);
	store.delete(second.id);
	store.close();
	store = new Store(path);
	expect(store.list()).toEqual([first]);
	store.close();
});
test("plain folder can save without Entire and rejects escapes", () => {
	const root = temp(),
		absent = join(root, "absent");
	expect(listSessions(root, absent).available).toBe(false);
	expect(sessionInfo(root, "abc", absent)).toBeNull();
	writeFileSync(join(root, "cart"), "abc");
	const s = capture(root, { path: "cart", line: 1 });
	expect(s).toMatchObject({ branch: null, head: null });
	expect(s.fingerprints.cart).toBe(
		"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
	);
	const store = new Store(join(root, "slots.db"));
	store.insert(s);
	store.close();
	symlinkSync("/etc/passwd", join(root, "escape"));
	for (const path of ["../cart", "escape", join(root, "cart"), "dir/../cart"])
		expect(() => localFile(root, path)).toThrow();
});
test("Git capture and inspection track disk, branch and HEAD without writing", () => {
	const root = temp(),
		file = join(root, "cart file");
	git(root, "init", "-b", "demo");
	expect(capture(root).head).toBeNull();
	writeFileSync(file, "before");
	git(root, "add", "cart file");
	git(root, "commit", "-m", "fixture");
	writeFileSync(file, "after");
	mkdirSync(join(root, "src"));
	writeFileSync(join(root, "src/new"), "abc");
	const s = capture(join(root, "src"));
	expect(s).toMatchObject({
		projectRoot: root,
		branch: "demo",
		head: git(root, "rev-parse", "HEAD"),
		changed: ["cart file"],
		untracked: ["src/new"],
	});
	expect(Object.keys(s.fingerprints)).toHaveLength(2);
	writeFileSync(file, "later");
	expect(inspect(s)).toMatchObject({
		hasUncommittedChanges: true,
		modified: ["cart file"],
		unchanged: ["src/new"],
	});
	expect(readFileSync(file, "utf8")).toBe("later");
	git(root, "switch", "-q", "-c", "next");
	git(root, "add", ".");
	git(root, "commit", "-m", "new");
	const head = git(root, "rev-parse", "HEAD");
	expect(inspect(s)).toMatchObject({
		branchChanged: true,
		headChanged: true,
		hasUncommittedChanges: false,
	});
	expect(git(root, "branch", "--show-current")).toBe("next");
	expect(git(root, "rev-parse", "HEAD")).toBe(head);
	expect(
		capture(root, { path: "cart file", line: 1 }).fingerprints["cart file"],
	).not.toBe(s.fingerprints["cart file"]);
});
test("Zed reads local byte selection, preferred workspace, scroll and buffer fallback", () => {
	const root = temp(),
		other = temp(),
		path = join(root, "db.sqlite");
	const db = new DatabaseSync(path);
	db.exec(`
        CREATE TABLE workspaces(workspace_id INTEGER PRIMARY KEY, paths TEXT, remote_connection_id INTEGER, timestamp TEXT);
        CREATE TABLE panes(pane_id INTEGER PRIMARY KEY, workspace_id INTEGER, active INTEGER);
        CREATE TABLE items(item_id INTEGER, workspace_id INTEGER, pane_id INTEGER, kind TEXT, position INTEGER, active INTEGER);
        CREATE TABLE editors(item_id INTEGER, workspace_id INTEGER, path BLOB, scroll_top_row INTEGER, buffer_path TEXT);
        CREATE TABLE editor_selections(item_id INTEGER PRIMARY KEY, editor_id INTEGER, workspace_id INTEGER, start INTEGER, end INTEGER);
        INSERT INTO panes VALUES(1,1,1);
        INSERT INTO items VALUES(7,1,1,'Editor',0,1);
`);
	db.prepare(
		"INSERT INTO workspaces VALUES(1,?,NULL,'2026-01-02'),(2,?,NULL,'2026-01-01'),(3,?,1,'2026-01-03')",
	).run(`missing-dir\n${root}`, other, other);
	const file = join(root, "cart.ts"),
		prefix = "€€\ntax\n";
	writeFileSync(file, `${prefix}x\ny\nz`);
	db.prepare("INSERT INTO editors VALUES(7,1,?,1,NULL)").run(Buffer.from(file));
	db.prepare("INSERT INTO editor_selections VALUES(9,7,1,?,?)").run(
		Buffer.byteLength(prefix),
		Buffer.byteLength(prefix),
	);
	const niri = fakeNiri(temp(), [
		{ id: 1, app_id: "dev.zed.Zed", title: "cart" },
	]);
	expect(
		detectDesktop({ niriBin: niri, platform: "linux" }, path),
	).toMatchObject({
		projectRoot: root,
		active: { path: "cart.ts", line: 3 },
		windows: [{ appId: "dev.zed.Zed" }],
	});
	expect(readActive(null, path)).toEqual({
		projectRoot: root,
		active: { path: "cart.ts", line: 3 },
	});
	expect(readActive(other, path)?.projectRoot).toBe(other);
	db.exec("DELETE FROM editor_selections");
	expect(readActive(null, path)?.active?.line).toBe(2);
	db.exec("UPDATE editors SET path=NULL, buffer_path='cart.ts'");
	expect(readActive(null, path)?.active?.path).toBe("cart.ts");
	db.exec("UPDATE editors SET path='/etc/passwd',buffer_path=NULL");
	expect(readActive(null, path)?.active).toBeNull();
	db.close();
});
test("resume uses canonical paths, editor-specific arguments and manual fallback", () => {
	const root = temp(),
		active = { path: "alias", line: 12 },
		target = join(root, "cart file.ts");
	writeFileSync(target, "test");
	symlinkSync(target, join(root, "alias"));
	const env = { PATH: root };
	const manual = `Open manually at ${target}:12`;
	expect(resume(root, active, env)).toBe(manual);
	for (const [name, settings, args] of [
		[
			"code",
			{ VISUAL: "code --ignored", EDITOR: "subl" },
			["--goto", `${target}:12`],
		],
		["subl", { EDITOR: join(root, "subl") }, [`${target}:12`]],
		["other", { EDITOR: "other" }, [target]],
		["xdg-open", {}, [target]],
	] as const) {
		const binary = join(root, name);
		writeFileSync(binary, '#!/bin/sh\nprintf "%s\\n" "$@" > "$0.target"\n', {
			mode: 0o755,
		});
		expect(resume(root, active, { ...env, ...settings })).toBe("Opened file");
		expect(readFileSync(`${binary}.target`, "utf8")).toBe(
			`${args.join("\n")}\n`,
		);
	}
	expect(resume(root, active, { ...env, VISUAL: "code;bad" })).toBe(
		"Opened file",
	);
	expect(resume(root, active, { ...env, EDITOR: "missing" })).toBe(
		"Opened file",
	);
});
test("Entire filters worktrees and only saves the selected exchange", () => {
	const dir = temp(),
		root = join(dir, "checkout"),
		binary = join(dir, "entire"),
		path = join(dir, "slots.db");
	for (const cwd of [root, join(dir, "checkout-other")]) {
		mkdirSync(cwd);
		git(cwd, "init", "-q");
	}
	writeFileSync(
		binary,
		`#!/bin/sh
case "$*" in
  'session list --json')
    cat <<JSON
{"sessions":[
 {"session_id":"a","agent":"One","worktree":"$PWD/."},
 {"sessionId":"b","agent":"Two","worktreePath":"$PWD","summary":"Tax"},
 {"id":"c","agent":"Three","worktree":"$PWD/../checkout-other","repo_root":"$PWD"},
 {"id":"d","agent":"Four"}]}
JSON
    ;;
  'session info b --json')
    echo '{"session_id":"b","agent":"Two","touched_files":["cart.ts"],"checkpoint_id":"rev","turns":[{"id":"1","label":"Other","excerpt":"Skip this"},{"id":"2","prompt":"Check tax","summary":"Tax ruled out"}]}'
    ;;
  *) exit 1 ;;
esac
`,
		{ mode: 0o755 },
	);
	const s = capture(root);
	let store = new Store(path);
	store.insert(s);
	const list = listSessions(root, binary);
	expect(list.available).toBe(true);
	expect(list.sessions.map((row) => row.sessionId)).toEqual(["a", "b"]);
	expect(list.sessions[1].title).toBe("Tax");
	const info = sessionInfo(root, list.sessions[1].sessionId, binary);
	if (!info) throw new Error("Session missing");
	expect(info.exchanges).toHaveLength(2);
	expect(info.exchanges[1]).toMatchObject({ id: "2", label: "Check tax" });
	const { agent, sessionId, files, checkpoint } = info;
	s.clue = {
		agent,
		sessionId,
		files,
		checkpoint,
		excerpt: info.exchanges[1].excerpt,
	};
	store.update(s);
	store.close();
	store = new Store(path);
	expect(store.list()[0].clue).toEqual({
		agent: "Two",
		sessionId: "b",
		files: ["cart.ts"],
		checkpoint: "rev",
		excerpt: "Tax ruled out",
	});
	store.close();
	for (const script of ["exit 1", "echo broken"]) {
		writeFileSync(binary, `#!/bin/sh\n${script}\n`);
		expect(listSessions(root, binary)).toEqual({
			available: false,
			sessions: [],
		});
	}
});
test("stale lines, moved files and deleted projects stay safe", () => {
	const root = temp(),
		file = join(root, "original");
	writeFileSync(file, "one\ntwo\nthree");
	const s = capture(root, { path: "original", line: 3 }, "touch executed");
	expect(inspect(s).activeLineStale).toBe(false);
	writeFileSync(file, "one\ntwo\n");
	expect(inspect(s)).toMatchObject({
		activeLineStale: true,
		activeLineCount: 2,
	});
	renameSync(file, join(root, "moved"));
	mkdirSync(join(root, "target"));
	writeFileSync(join(root, "target/skip"), "ignored");
	symlinkSync("/etc/passwd", join(root, "outside"));
	expect(inspect(s)).toMatchObject({
		activeMissing: true,
		missing: ["original"],
		files: ["moved"],
	});
	expect(readFileSync(join(root, "moved"), "utf8")).toBe("one\ntwo\n");
	for (let i = 0; i < 201; i++) writeFileSync(join(root, String(i)), "");
	expect(inspect(s).files).toHaveLength(200);
	rmSync(root, { recursive: true });
	expect(inspect(s)).toMatchObject({
		projectExists: false,
		activeMissing: true,
		missing: ["original"],
		files: [],
	});
});

function fakeNiri(dir: string, windows: unknown[]) {
	const binary = join(dir, "niri");
	writeFileSync(
		binary,
		`#!/bin/sh
if [ "$*" = "msg -j windows" ]; then
cat <<'JSON'
${JSON.stringify(windows)}
JSON
else
echo "$*" >> "$0.calls"
fi
`,
		{ mode: 0o755 },
	);
	return binary;
}
test("niri captures recent unique windows locally and restores by id or safe desktop id", async () => {
	const dir = temp(),
		path = join(dir, "slots.db"),
		launchBin = join(dir, "launch");
	const niriBin = fakeNiri(dir, [
		{
			id: 1,
			app_id: "browser",
			title: "Tab",
			focus_timestamp: { secs: 1, nanos: 5 },
		},
		{ id: 2, app_id: "where-the-fuck-was-i", title: "Where The Fuck Was I?" },
		{ id: 3, app_id: "electron", title: "Where The Fuck Was I?" },
		{ id: 4, app_id: "other", pid: process.pid },
		{
			id: 5,
			app_id: "terminal",
			title: "Shell",
			focus_timestamp: { secs: 2, nanos: 1 },
		},
		{
			id: 6,
			app_id: "browser",
			title: "Tab",
			workspace_id: 3,
			focus_timestamp: { secs: 2, nanos: 2 },
		},
		{ id: 7, app_id: "closed.app", title: "$(unsafe)" },
	]);
	const windows = captureDesktopWindows({ niriBin, platform: "linux" });
	expect(windows).toEqual([
		{ appId: "browser", title: "Tab", workspaceId: 3 },
		{ appId: "terminal", title: "Shell", workspaceId: null },
		{ appId: "closed.app", title: "$(unsafe)", workspaceId: null },
	]);
	let store = new Store(path);
	store.insert(capture("", null, null, windows));
	store.close();
	store = new Store(path);
	const saved = store.list()[0];
	store.close();
	expect(saved.windows).toEqual(windows);
	fakeNiri(dir, [
		{ id: 15, app_id: "terminal", title: "Different" },
		{ id: 16, app_id: "browser", title: "Other" },
		{ id: 17, app_id: "browser", title: "Tab" },
	]);
	writeFileSync(launchBin, '#!/bin/sh\necho "$# $*" >> "$0.calls"\n', {
		mode: 0o755,
	});
	const unsafe = ["bad;echo", "../bin", "--help"].map((appId) => ({
		appId,
		title: "",
		workspaceId: null,
	}));
	expect(
		await resumeDesktopWindows([...saved.windows, ...unsafe], {
			platform: "linux",
			niriBin,
			launchBin,
		}),
	).toBe("Focused 2 windows · Opened 1 app · 3 unavailable");
	expect(readFileSync(`${niriBin}.calls`, "utf8")).toBe(
		"msg action focus-window --id 15\nmsg action focus-window --id 17\n",
	);
	expect(readFileSync(`${launchBin}.calls`, "utf8")).toBe("1 closed.app\n");
	rmSync(niriBin);
	expect(
		captureDesktopWindows({
			platform: "linux",
			run: () => {
				throw new Error("missing");
			},
		}),
	).toEqual([]);
	expect(
		await resumeDesktopWindows([windows[2]], {
			platform: "linux",
			run: () => {
				throw new Error("missing");
			},
			launchBin: niriBin,
		}),
	).toBe("1 unavailable");
});

test.runIf(process.platform === "linux")(
	"detects the repository of a live window process",
	() => {
		const dir = temp(),
			sub = join(dir, "src");
		git(dir, "init", "-q");
		mkdirSync(sub);
		const child = spawn("sleep", ["15"], { cwd: sub });
		try {
			const niri = fakeNiri(dir, [
				{ id: 9, pid: child.pid, app_id: "terminal", title: "Shell" },
			]);
			expect(
				detectDesktop({ niriBin: niri, platform: "linux" }, join(dir, "absent"))
					.projectRoot,
			).toBe(dir);
		} finally {
			child.kill();
		}
	},
);

test.each(["linux", "darwin", "win32"] as const)(
	"%s saves notes without window utilities",
	(platform) => {
		const windows = captureDesktopWindows({
			platform,
			run: () => {
				throw new Error("missing");
			},
		});
		expect(windows).toEqual([]);
		const store = new Store(join(temp(), "notes.db"));
		store.insert(capture("", null, "Continue", windows));
		expect(store.list()[0]).toMatchObject({
			nextMove: "Continue",
			windows: [],
		});
		store.close();
	},
);
test.each([
	[
		"hyprctl",
		JSON.stringify([
			{ class: "Browser", address: "0x12", title: "Tab", workspace: { id: 2 } },
			{ class: "where-the-fuck-was-i", address: "0x13" },
		]),
		["dispatch", "focuswindow", "address:0x12"],
	],
	[
		"wmctrl",
		`0x12 2 0 host Tab\n0x13 2 ${process.pid} host Where The Fuck Was I?`,
		["-i", "-a", "0x12"],
	],
] as const)(
	"Linux falls back to %s and focuses by live handle",
	async (binary, output, focus) => {
		const calls: string[][] = [];
		const options = {
			platform: "linux" as const,
			run: (bin: string, args: string[]) => {
				calls.push([bin, ...args]);
				if (bin !== binary) throw new Error("missing");
				return output;
			},
		};
		const windows = captureDesktopWindows(options);
		expect(windows).toEqual([
			{
				title: "Tab",
				workspaceId: 2,
				appId: binary === "wmctrl" ? "X11" : "Browser",
			},
		]);
		expect(await resumeDesktopWindows(windows, options)).toBe(
			"Focused 1 window",
		);
		expect(calls[0]).toEqual(["niri", "msg", "-j", "windows"]);
		expect(calls.at(-1)).toEqual([binary, ...focus]);
	},
);
test("macOS excludes Electron and opens only app names as separate arguments", async () => {
	const calls: string[][] = [];
	const options = {
		platform: "darwin" as const,
		run: (bin: string, args: string[]) => {
			calls.push([bin, ...args]);
			return JSON.stringify(
				["Visual Studio Code", "Electron", "Where The Fuck Was I?"].map((appId) => ({
					appId,
					title: "$(bad)",
				})),
			);
		},
	};
	const windows = captureDesktopWindows(options);
	expect(windows).toEqual([
		{ appId: "Visual Studio Code", title: "$(bad)", workspaceId: null },
	]);
	expect(
		await resumeDesktopWindows(
			[
				...windows,
				{ ...windows[0], appId: "Safari" },
				{ ...windows[0], appId: "--args" },
			],
			options,
		),
	).toBe("Focused 1 window · Opened 1 app · 1 unavailable");
	expect(calls[0].slice(0, 4)).toEqual(["osascript", "-l", "JavaScript", "-e"]);
	expect(calls.slice(2)).toEqual([
		["open", "-a", "Safari"],
		["open", "-a", "Visual Studio Code"],
	]);
});
test("Windows parses singleton and array results and keeps process data out of PowerShell code", async () => {
	const app = { ProcessName: "Code", MainWindowTitle: "$(bad)", Id: 999999 };
	const calls: string[][] = [];
	let output = JSON.stringify([
		app,
		{ ProcessName: "Where The Fuck Was I?", MainWindowTitle: "Where The Fuck Was I?" },
	]);
	const options = {
		platform: "win32" as const,
		run: (bin: string, args: string[], env?: NodeJS.ProcessEnv) => {
			calls.push([bin, ...args, env?.SPOT_APP ?? "", env?.SPOT_PID ?? ""]);
			return output;
		},
	};
	const windows = captureDesktopWindows(options);
	expect(windows).toEqual([
		{ appId: "Code", title: "$(bad)", workspaceId: null },
	]);
	output = JSON.stringify(app);
	expect(
		await resumeDesktopWindows(
			[
				...windows,
				{ ...windows[0], appId: "Notepad" },
				{ ...windows[0], appId: "bad;exit" },
			],
			options,
		),
	).toBe("Focused 1 window · Opened 1 app · 1 unavailable");
	expect(calls).toHaveLength(4);
	expect(calls[0][4]).toContain("Get-Process");
	expect(calls[2].slice(-2)).toEqual(["Notepad", ""]);
	expect(calls[3].slice(-2)).toEqual(["Code", "999999"]);
	expect(calls[2][4]).toBe(calls[3][4]);
	expect(calls[2][4]).toContain("AppActivate");
	expect(calls[2][4]).not.toMatch(/Notepad|Code|bad/);
});
test("portable relative paths preserve POSIX literal backslashes", () => {
	expect(storedPath("src\\index.ts", "\\")).toBe("src/index.ts");
	expect(storedPath("a\\b", "/")).toBe("a\\b");
});
test.each([
	["darwin", "open"],
	["win32", "explorer.exe"],
	["linux", "xdg-open"],
] as const)(
	"%s opens canonical files through native fallback",
	(platform, opener) => {
		const root = temp(),
			file = join(root, "file & notes.txt");
		writeFileSync(file, "hi");
		const record = join(root, "args");
		for (const name of [opener, "Code.exe"])
			writeFileSync(
				join(root, name),
				'#!/bin/sh\nprintf "%s\\n" "$@" > "$RECORD"\n',
				{ mode: 0o755 },
			);
		const env = { PATH: root, RECORD: record, VISUAL: "missing" };
		const active = { path: "file & notes.txt", line: 3 };
		expect(resume(root, active, env, platform)).toBe("Opened file");
		expect(readFileSync(record, "utf8")).toBe(`${file}\n`);
		expect(resume(root, active, { ...env, EDITOR: "Code.exe" }, platform)).toBe(
			"Opened file",
		);
		expect(readFileSync(record, "utf8")).toBe(`--goto\n${file}:3\n`);
	},
);
