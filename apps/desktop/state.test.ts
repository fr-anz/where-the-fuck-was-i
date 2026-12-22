import { once } from "node:events";
import { createServer } from "node:http";
import { transcribeClip } from "../../convex/assemblyai";
import { it, expect } from "vitest";
import { slot } from "@where-the-fuck-was-i/shared";
import { age, applyReview, noteDraft, quicksaveGate, reconcile } from "./state";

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

it.each([
	[0, "now"],
	[5, "5m"],
	[120, "2h"],
	[1440, "1d"],
] as const)("shows the slot age after %i minutes", (minutes, label) => {
	expect(age(original.timestamp, original.timestamp + minutes * 60000)).toBe(
		label,
	);
});

it.each(["500", "timeout"])(
	"preserves edits during transcription %s and subsequent offline typing",
	async (failure) => {
		const server = createServer((req, res) => {
			if (req.url === "/upload")
				res.end(JSON.stringify({ upload_url: "https://example.org/audio" }));
			else if (req.url === "/transcript")
				res.end(JSON.stringify({ id: "clip" }));
			else if (failure === "500") res.writeHead(500).end();
			else res.end(JSON.stringify({ status: "processing" }));
		});
		server.listen(0, "127.0.0.1");
		await once(server, "listening");
		const address = server.address();
		if (!address || typeof address === "string") throw Error("Missing port");
		const drafts: Record<string, string> = {};
		const before = { id: original.id, note: noteDraft(drafts, original) };
		try {
			const sending = transcribeClip(new Uint8Array([1]).buffer, "fixture", {
				baseUrl: `http://127.0.0.1:${address.port}`,
				maxAttempts: 1,
			});
			drafts[original.id] = "  Check freight\nthen tax  ";
			await expect(sending).rejects.toThrow(
				failure === "500" ? /500/ : /timed out/,
			);
		} finally {
			server.close();
		}
		const resolution = reconcile(
			before,
			original.id,
			noteDraft(drafts, original),
		);
		expect(resolution).toEqual({ conflict: true, review: null });
		drafts[""] = "Different project";
		expect(noteDraft(drafts)).toBe("Different project");
		expect(noteDraft(drafts, original)).toBe("  Check freight\nthen tax  ");
		drafts[original.id] = "";
		expect(noteDraft(drafts, original)).toBe("");
	},
);
