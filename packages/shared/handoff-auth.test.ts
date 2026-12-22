import { handoff, prepareHandoff, slot } from "./index";
import { afterEach, expect, test, vi } from "vitest";
import { hashToken } from "../../convex/handoffs";
import { api, app, payload } from "./handoffFixture";

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
});
test("independent capabilities control private writes and public updates", async () => {
	vi.useFakeTimers();
	const t = app.createTest(),
		h = api.handoffs;
	vi.stubEnv("DEMO_REVISION", undefined);
	await expect(t.mutation(h.publish, { payload })).rejects.toThrow();
	vi.stubEnv("DEMO_REVISION", payload.demoRevision);
	await expect(
		t.mutation(h.publish, {
			payload: { ...payload, nextMove: "/home/private" },
		}),
	).rejects.toThrow();
	const { link, ownerToken, expiresAt } = await t.mutation(h.publish, {
		payload,
	});
	expect(expiresAt - Date.now()).toBe(3600000);
	const { claimToken } = await t.mutation(h.claim, { link });
	expect(await hashToken("abc")).toBe(
		"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
	);
	expect(await t.run((ctx) => ctx.db.query("handoffs").unique())).toMatchObject(
		{
			ownerTokenHash: await hashToken(ownerToken),
			claimTokenHash: await hashToken(claimToken),
		},
	);
	await expect(t.mutation(h.claim, { link })).rejects.toThrow();
	await expect(
		t.mutation(h.returnSlot, { link, claimToken: ownerToken }),
	).rejects.toThrow();
	await expect(
		t.mutation(h.revoke, { link, ownerToken: claimToken }),
	).rejects.toThrow();
	await expect(
		t.mutation(h.update, { link, ownerToken: claimToken, payload }),
	).rejects.toThrow();
	await expect(
		t.mutation(h.update, {
			link,
			ownerToken,
			payload: { ...payload, demoRevision: "b".repeat(40) },
		}),
	).rejects.toThrow();
	const updated = { ...payload, nextMove: "Check totals" };
	await t.mutation(h.update, { link, ownerToken, payload: updated });
	expect(await t.query(h.read, { link })).toEqual({
		payload: updated,
		claimed: true,
		expiresAt,
	});
	await t.mutation(h.returnSlot, { link, claimToken });
	expect((await t.query(h.read, { link }))?.claimed).toBe(false);
	await t.mutation(h.revoke, { link, ownerToken });
	expect(await t.query(h.read, { link })).toBeNull();
	await expect(t.mutation(h.claim, { link })).rejects.toThrow();
	await expect(t.action(api.providers.launch, { link })).rejects.toThrow();
});
test("expiry blocks reads and writes before cleanup runs", async () => {
	vi.useFakeTimers();
	vi.stubEnv("DEMO_REVISION", payload.demoRevision);
	const t = app.createTest(),
		h = api.handoffs;
	const { link, ownerToken, expiresAt } = await t.mutation(h.publish, {
		payload,
	});
	vi.setSystemTime(expiresAt);
	expect(await t.query(h.read, { link })).toBeNull();
	await expect(
		t.mutation(h.update, { link, ownerToken, payload }),
	).rejects.toThrow();
	await expect(t.action(api.providers.launch, { link })).rejects.toThrow();
});

test("recipient gets only the reviewed preview, even with private notes and clues", async () => {
	vi.useFakeTimers();
	vi.stubEnv("DEMO_REVISION", payload.demoRevision);
	const phrase = "PRIVATE_PHRASE_DO_NOT_LEAK";
	const local = slot.parse({
		id: crypto.randomUUID(),
		timestamp: Date.now(),
		title: payload.title,
		projectRoot: "/home/private/demo",
		branch: "private-branch",
		head: "b".repeat(40),
		changed: ["src/cart.ts"],
		untracked: ["private.txt"],
		fingerprints: { "src/cart.ts": "c".repeat(64) },
		active: payload.locations[0],
		nextMove: phrase,
		clue: {
			agent: "local",
			sessionId: "private-session",
			checkpoint: null,
			files: ["private.txt"],
			excerpt: phrase,
		},
	});
	const { draft } = prepareHandoff(
		local,
		new Set(["src/cart.ts"]),
		payload.demoRevision,
		{ next: payload.nextMove },
	);
	const t = app.createTest();
	const { link, ownerToken } = await t.mutation(api.handoffs.publish, {
		payload: handoff.parse(draft),
	});
	const recipient = await t.query(api.handoffs.read, { link });
	expect(recipient?.payload).toEqual(payload);
	const wire = JSON.stringify(recipient);
	for (const value of [
		phrase,
		"projectRoot",
		"fingerprints",
		"ownerToken",
		ownerToken,
		local.projectRoot,
		"private.txt",
		"private-session",
	])
		expect(wire).not.toContain(value);
});
