import { expect, test } from "vitest";
import { handoff } from "./index";

const approved = {
	title: "Rounding",
	nextMove: "Sum first",
	locations: [{ path: "src/cart.ts", line: 84 }],
	reviewedExcerpt: "Tax was ruled out",
	demoRevision: "a".repeat(40),
};
test("preserves exactly the reviewed fields", () =>
	expect(handoff.parse(approved)).toEqual(approved));
for (const field of [
	"audio",
	"session",
	"diff",
	"credentials",
	"projectRoot",
	"script",
	"repository",
	"terminalHistory",
]) {
	test(`rejects ${field}`, () =>
		expect(handoff.safeParse({ ...approved, [field]: "private" }).success).toBe(
			false,
		));
}
for (const path of [
	"/etc/passwd",
	"C:\\Users\\me",
	"../secret",
	"src/../secret",
	"~/notes",
	"//server/file",
]) {
	test(`rejects ${path}`, () =>
		expect(
			handoff.safeParse({ ...approved, locations: [{ path, line: 1 }] })
				.success,
		).toBe(false));
}
test("checks nested fields", () =>
	expect(
		handoff.safeParse({
			...approved,
			locations: [{ path: "a", line: 1, contents: "private" }],
		}).success,
	).toBe(false));
for (const reviewedExcerpt of [
	"diff --git a/cart b/cart",
	"Try /home/me/cart",
	"api_key=secret",
	"Bearer abc",
	"ghp_abc",
	'{"session":"dump"}',
	"data:audio/mp3;base64,secret",
]) {
	test(`blocks accidental paste ${reviewedExcerpt}`, () =>
		expect(handoff.safeParse({ ...approved, reviewedExcerpt }).success).toBe(
			false,
		));
}

test("does not accept a local slot as a publish request", () => {
	expect(
		handoff.safeParse({
			...approved,
			clue: { sessionId: "local" },
			fingerprints: {},
			changed: ["cart"],
		}).success,
	).toBe(false);
});
test("rejects malformed revisions and invalid line numbers", () => {
	expect(handoff.safeParse({ ...approved, demoRevision: "main" }).success).toBe(
		false,
	);
	expect(
		handoff.safeParse({ ...approved, locations: [{ path: "cart", line: 0 }] })
			.success,
	).toBe(false);
});

test("rejects private desktop windows", () => {
	expect(
		handoff.safeParse({
			...approved,
			windows: [{ appId: "browser", title: "Private tab", workspaceId: 1 }],
		}).success,
	).toBe(false);
});
