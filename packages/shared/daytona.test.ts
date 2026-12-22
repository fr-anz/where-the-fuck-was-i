import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { config, validateSource } from "../../convex/daytona";
import { api, app, payload } from "./handoffFixture";

const repo = "https://example.org/demo.git";
let root: string, revision: string, base: string;
let hook: (path: string) => Promise<void>;
let fail: boolean;
let stall: boolean;
const calls: string[] = [];
const server = createServer(async (req, res) => {
	const path = req.url ?? "";
	calls.push(`${req.method} ${path}`);
	if (req.headers.authorization !== "Bearer fixture") {
		res.writeHead(401).end();
		return;
	}
	let raw = "";
	for await (const part of req) raw += part;
	await hook(path);
	if (stall && path === "/sandbox/private-id") {
		await vi.advanceTimersByTimeAsync(60001);
		return;
	}
	const send = (value: unknown) => res.end(JSON.stringify(value));
	if (path === "/sandbox") {
		if (fail) {
			res.writeHead(503).end("private provider details");
			return;
		}
		send({ id: "private-id" });
	} else if (req.method === "DELETE" || path.endsWith("/stop"))
		res.writeHead(204).end();
	else if (path === "/sandbox/private-id")
		send({ state: "started", toolboxProxyUrl: base });
	else if (path === "/private-id/process/execute") {
		const { command, envs } = JSON.parse(raw);
		if (
			![
				"cd checkout && node --test test/cart.test.ts",
				'cd checkout && printf %s "$CART_SOURCE" > src/cart.ts',
				'git clone --quiet -- "$REPO" checkout && cd checkout && git checkout --quiet --detach "$REVISION" && cat src/cart.ts',
			].includes(command) ||
			(envs?.REPO && (envs.REPO !== repo || envs.REVISION !== revision))
		) {
			res.writeHead(400).end();
			return;
		}
		const result = spawnSync("sh", ["-c", command], {
			cwd: root,
			encoding: "utf8",
			env: {
				PATH: process.env.PATH,
				HOME: root,
				GIT_CONFIG_COUNT: "1",
				GIT_CONFIG_KEY_0: `url.${root}/origin.insteadOf`,
				GIT_CONFIG_VALUE_0: repo,
				...envs,
			},
		});
		send({ exitCode: result.status, result: result.stdout + result.stderr });
	} else res.writeHead(404).end();
});
beforeEach(async () => {
	root = mkdtempSync(join(tmpdir(), "spot-"));
	const origin = join(root, "origin");
	for (const dir of ["src", "test"])
		cpSync(`demo-checkout/${dir}`, join(origin, dir), { recursive: true });
	const git = (...args: string[]) =>
		execFileSync("git", args, { cwd: origin, encoding: "utf8" }).trim();
	git("init", "-q");
	git("add", ".");
	git(
		"-c",
		"user.name=Fixture",
		"-c",
		"user.email=test@example.org",
		"commit",
		"-qm",
		"demo",
	);
	revision = git("rev-parse", "HEAD");
	calls.length = 0;
	fail = false;
	stall = false;
	hook = async () => {};
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const address = server.address();
	if (!address || typeof address === "string") throw new Error("No port");
	base = `http://127.0.0.1:${address.port}`;
	vi.stubEnv("DAYTONA_API_URL", base);
	vi.stubEnv("DAYTONA_API_KEY", "fixture");
	vi.stubEnv("DEMO_REPO_URL", repo);
	vi.stubEnv("DEMO_REVISION", revision);
	vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
});
afterEach(async () => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
	await new Promise<void>((resolve) => server.close(() => resolve()));
	rmSync(root, { recursive: true, force: true });
});
async function publish() {
	const t = app.createTest();
	const { link, ownerToken } = await t.mutation(api.handoffs.publish, {
		payload: { ...payload, demoRevision: revision },
	});
	const read = () => t.query(api.handoffs.read, { link });
	const revoke = () => t.mutation(api.handoffs.revoke, { link, ownerToken });
	return { t, link, read, revoke };
}
const removed = ["POST /sandbox/private-id/stop", "DELETE /sandbox/private-id"];
test("claim, reproduce, edit and rerun in an isolated checkout, then revoke", async () => {
	const { t, link, read, revoke } = await publish();
	const { claimToken } = await t.mutation(api.handoffs.claim, { link });
	await expect(t.action(api.providers.launch, { link })).rejects.toThrow();
	expect(calls).toEqual([]);
	const phases = new Set<string>();
	hook = async () => {
		phases.add((await read())?.cloud?.status ?? "missing");
	};
	await t.action(api.providers.launch, { link, claimToken });
	expect([...phases]).toEqual(["launching", "running_test"]);
	await expect(
		t.action(api.providers.launch, { link, claimToken }),
	).rejects.toThrow(/Already launched/);
	expect(calls.filter((call) => call === "POST /sandbox")).toHaveLength(1);
	const row = await read();
	expect(JSON.stringify(row)).not.toContain("private-id");
	expect(row?.cloud?.testOutput).toContain("334 !== 335");
	expect(row?.cloud?.testPassed).toBe(false);
	const original = readFileSync("demo-checkout/src/cart.ts", "utf8");
	expect(row?.cloud?.sourceCode).toBe(original);
	const sourceCode = original
		.replace("return items.reduce", "return Math.round(items.reduce")
		.replace("Math.round(subtotal * (1 + taxRate))", "subtotal * (1 + taxRate)")
		.replace("}, 0);", "}, 0));");
	await expect(
		t.action(api.providers.rerun, { link, sourceCode }),
	).rejects.toThrow();
	await t.action(api.providers.rerun, { link, sourceCode, claimToken });
	expect((await read())?.cloud).toMatchObject({
		status: "ready",
		testPassed: true,
		sourceCode,
	});
	expect(readFileSync("demo-checkout/src/cart.ts", "utf8")).toBe(original);
	await revoke();
	await vi.advanceTimersByTimeAsync(10);
	await t.finishInProgressScheduledFunctions();
	expect(calls.slice(-2)).toEqual(removed);
	expect(await read()).toBeNull();
});
test.each(["/sandbox", "/private-id/process/execute"])(
	"revoke while awaiting %s",
	async (path) => {
		const { t, link, revoke, read } = await publish();
		hook = async (url) => {
			if (url === path) {
				hook = async () => {};
				await revoke();
			}
		};
		await expect(t.action(api.providers.launch, { link })).rejects.toThrow(
			/Handoff revoked/,
		);
		expect(await read()).toBeNull();
		expect(calls.slice(-2)).toEqual(removed);
	},
);
test.each(["503", "timeout"])(
	"%s leaves a readable handoff, retry succeeds and expiry removes it",
	async (failure) => {
		const { t, link, read } = await publish();
		fail = failure === "503";
		stall = failure === "timeout";
		await expect(t.action(api.providers.launch, { link })).rejects.toThrow(
			stall ? /abort/i : /503/,
		);
		if (stall) expect(calls.slice(-2)).toEqual(removed);
		expect(await read()).toMatchObject({
			payload: { title: payload.title },
			cloud: { status: "failed", error: expect.stringContaining("retry") },
		});
		fail = false;
		stall = false;
		await t.action(api.providers.launch, { link });
		const retried = (await read())?.cloud;
		expect(retried).toMatchObject({
			status: "ready",
			testPassed: false,
			testOutput: expect.stringContaining("334 !== 335"),
		});
		expect(retried?.error).toBeUndefined();
		await vi.advanceTimersByTimeAsync(3600000);
		await t.finishInProgressScheduledFunctions();
		expect(calls.slice(-2)).toEqual(removed);
		expect(await read()).toBeNull();
	},
);
test("rejects mismatches and missing credentials before requests", async () => {
	const { t, link } = await publish();
	vi.stubEnv("DEMO_REVISION", "main");
	expect(config).toThrow();
	vi.stubEnv("DEMO_REVISION", payload.demoRevision);
	await expect(t.action(api.providers.launch, { link })).rejects.toThrow();
	vi.stubEnv("DAYTONA_API_KEY", undefined);
	expect(config).toThrow(/DAYTONA_API_KEY/);
	vi.stubEnv("DEMO_REPO_URL", undefined);
	expect(config).toThrow(/DEMO_REPO_URL/);
	expect(() => validateSource(" ")).toThrow();
	expect(() => validateSource("é".repeat(16385))).toThrow();
	expect(calls).toEqual([]);
});
