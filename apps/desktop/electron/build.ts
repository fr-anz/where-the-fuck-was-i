import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { build } from "esbuild";
import { createServer } from "vite";

await build({
	entryPoints: [
		"electron/main.ts",
		"electron/preload.ts",
		"electron/backend.ts",
	],
	outdir: "dist-electron",
	outExtension: { ".js": ".cjs" },
	bundle: true,
	platform: "node",
	format: "cjs",
	external: ["electron"],
});
if (process.argv.includes("--dev")) {
	const electron: string = createRequire(import.meta.url)("electron");
	const server = await createServer({
		server: { host: "127.0.0.1", port: 1420, strictPort: true },
	});
	await server.listen();
	server.printUrls();
	const child = spawn(electron, ["."], {
		stdio: "inherit",
		env: {
			...process.env,
			ELECTRON_RUN_AS_NODE: undefined,
			VITE_DEV_SERVER_URL: server.resolvedUrls?.local[0],
		},
	});
	for (const signal of ["SIGINT", "SIGTERM"] as const)
		process.once(signal, () => child.kill(signal));
	child.once("exit", async (code) => {
		await server.close();
		process.exitCode = code ?? 0;
	});
}
