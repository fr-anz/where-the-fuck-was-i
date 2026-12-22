import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("the documented checkout fails by exactly one cent", () => {
	const read = (file: string) => readFileSync(`demo-checkout/${file}`, "utf8");
	const guide = read("README.md");
	expect(guide).toContain("src/cart.ts:12");
	expect(read("src/cart.ts").split("\n")[11]).toContain("Math.round(subtotal");
	expect(guide).toContain("test/cart.test.ts:10");
	const result = spawnSync(
		process.execPath,
		["--test", "demo-checkout/test/cart.test.ts"],
		{
			encoding: "utf8",
			env: { ...process.env, FORCE_COLOR: "0" },
		},
	);
	expect(result.status).toBe(1);
	expect(result.stdout).toContain("ERR_ASSERTION");
	expect(result.stdout).toContain("334 !== 335");
	expect(result.stdout).toContain("cart.test.ts:10:");
});
