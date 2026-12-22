type Client = { apiKey: string; baseUrl?: string; fetch?: typeof fetch };
type Config = Client & { repoUrl: string; revision: string };

export function client(): Client {
	const apiKey = process.env.DAYTONA_API_KEY;
	if (!apiKey) throw new Error("Missing DAYTONA_API_KEY");
	return { apiKey, baseUrl: process.env.DAYTONA_API_URL };
}
export function config(): Config {
	const repoUrl = process.env.DEMO_REPO_URL,
		revision = process.env.DEMO_REVISION;
	if (!repoUrl || !/^https:\/\/[a-z0-9.-]+\/[\w./-]+$/i.test(repoUrl))
		throw new Error("Invalid DEMO_REPO_URL");
	if (!revision || !/^[a-f0-9]{40}$/.test(revision))
		throw new Error("Invalid DEMO_REVISION");
	return { ...client(), repoUrl, revision };
}
const base = (c: Client) =>
	(c.baseUrl || "https://app.daytona.io/api").replace(/\/+$/, "");
async function request(
	c: Client,
	url: string,
	method = "GET",
	body?: object,
	cleanup = false,
) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 60000);
	try {
		const res = await (c.fetch ?? fetch)(url, {
			method,
			redirect: "error",
			signal: controller.signal,
			headers: {
				Authorization: `Bearer ${c.apiKey}`,
				"Content-Type": "application/json",
			},
			body: body && JSON.stringify(body),
		});
		if (cleanup && (res.status === 404 || res.status === 410)) return null;
		if (!res.ok) throw new Error(`Daytona HTTP ${res.status}`);
		return cleanup ? null : await res.json();
	} finally {
		clearTimeout(timer);
	}
}
const sandbox = (c: Client, id: string) =>
	`${base(c)}/sandbox/${encodeURIComponent(id)}`;
export async function createSandbox(c: Config): Promise<string> {
	const { id } = await request(c, `${base(c)}/sandbox`, "POST", {
		buildInfo: { dockerfileContent: "FROM node:26-bookworm" },
		public: false,
		autoStopInterval: 60,
		ttlMinutes: 60,
		autoDeleteInterval: 0,
	});
	if (typeof id !== "string" || !id) throw new Error("Sandbox creation failed");
	return id;
}
async function toolbox(c: Config, id: string) {
	const endpoint = sandbox(c, id);
	for (let i = 0; i < 90; i++) {
		const info = await request(c, endpoint);
		if (info.state === "started") {
			const proxy =
				info.toolboxProxyUrl ??
				(await request(c, `${endpoint}/toolbox-proxy-url`)).url;
			const url = `${proxy.replace(/\/+$/, "")}/${encodeURIComponent(id)}/process/execute`;
			return async (command: string, envs?: Record<string, string>) => {
				const response = await request(c, url, "POST", {
					command,
					envs,
					timeout: 45,
				});
				const code = response.exitCode ?? response.code;
				if (typeof code !== "number" || typeof response.result !== "string")
					throw new Error("Invalid command response");
				return { code, output: response.result as string };
			};
		}
		if (["error", "build_failed", "destroyed", "stopped"].includes(info.state))
			break;
		await new Promise((resolve) => setTimeout(resolve, 1000));
	}
	throw new Error("Sandbox did not start");
}
type Execute = Awaited<ReturnType<typeof toolbox>>;
async function run(execute: Execute, sourceCode: string) {
	const test = await execute("cd checkout && node --test test/cart.test.ts");
	if (test.code !== 0 && test.code !== 1)
		throw new Error("Test runner unavailable");
	return {
		sourceCode,
		testOutput: test.output.slice(-32768),
		testPassed: test.code === 0,
	};
}
export async function setupAndRunDemo(c: Config, id: string) {
	const execute = await toolbox(c, id);
	const source = await execute(
		'git clone --quiet -- "$REPO" checkout && cd checkout && git checkout --quiet --detach "$REVISION" && cat src/cart.ts',
		{ REPO: c.repoUrl, REVISION: c.revision },
	);
	if (source.code !== 0) throw new Error("Checkout failed");
	validateSource(source.output);
	return run(execute, source.output);
}
export function validateSource(source: string) {
	if (
		!source.trim() ||
		new TextEncoder().encode(source).length > 32768 ||
		source.includes("\0")
	)
		throw new Error("Expected 1–32768 bytes of source");
}
export async function updateCartAndRerun(
	c: Config,
	id: string,
	sourceCode: string,
) {
	validateSource(sourceCode);
	const execute = await toolbox(c, id);
	const write = await execute(
		'cd checkout && printf %s "$CART_SOURCE" > src/cart.ts',
		{ CART_SOURCE: sourceCode },
	);
	if (write.code !== 0) throw new Error("Write failed");
	return run(execute, sourceCode);
}
export async function stopAndRemoveSandbox(c: Client, id: string) {
	const endpoint = sandbox(c, id);
	// Stopping an ephemeral sandbox may already remove it.
	await request(c, `${endpoint}/stop`, "POST", undefined, true).catch(
		() => null,
	);
	await request(c, endpoint, "DELETE", undefined, true);
}
