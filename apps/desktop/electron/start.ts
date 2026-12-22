import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const electron: string = createRequire(import.meta.url)("electron");
const child = spawn(electron, ["."], {
	stdio: "inherit",
	env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined },
});
child.once("exit", (code) => {
	process.exitCode = code ?? 1;
});
