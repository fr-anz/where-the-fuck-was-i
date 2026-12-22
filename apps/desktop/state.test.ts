import { it, expect } from "vitest";
import { slot } from "@spot/shared";
import { applyReview, quicksaveGate, reconcile } from "./state";

it("blocks shortcut bursts and overlapping saves, then unlocks", async () => {
	const gate = quicksaveGate();
	let saves = 0;
	let finish = () => {};
	const waiting = new Promise<void>((resolve) => {
		finish = resolve;
	});
	const save = async () => {
		saves++;
		await waiting;
	};
	const first = gate(0, save);
	await gate(800, save);
	expect(saves).toBe(1);
	finish();
	await first;
	await gate(900, save);
	await gate(950, save);
	expect(saves).toBe(2);
});
const target = { id: crypto.randomUUID(), note: "Check tax" };
const original = slot.parse({
	id: target.id,
	timestamp: 1,
	projectRoot: "/demo",
	branch: null,
	head: null,
	changed: [],
	untracked: [],
	fingerprints: {},
	active: null,
	nextMove: target.note,
	clue: null,
});
it("keeps late and failed transcription separate from manual edits", () => {
	const edited = { ...original, nextMove: "Check freight" };
	for (const text of ["Check text", undefined]) {
		const result = reconcile(target, edited.id, edited.nextMove, text);
		expect(result.conflict).toBe(true);
		expect(result.review).toEqual(text ? { ...target, text } : null);
		expect(edited.nextMove).toBe("Check freight");
	}
});
it("applies corrected text to the original slot after a switch", () => {
	const other = { ...original, id: crypto.randomUUID() };
	const result = reconcile(target, other.id, target.note, "Check text");
	expect(result.conflict).toBe(true);
	if (!result.review) throw Error("Missing review");
	const corrected = { ...result.review, text: "Check tax rounding" };
	const renamed = { ...original, title: "Checkout" };
	expect(applyReview([other, renamed], corrected)).toEqual({
		...renamed,
		nextMove: corrected.text,
	});
	expect(() => applyReview([other], corrected)).toThrow("deleted");
	expect(original.title).toBeNull();
});
