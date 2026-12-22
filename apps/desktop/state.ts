import type { Slot } from "@where-the-fuck-was-i/shared";

export function quicksaveGate() {
	let last = -Infinity;
	let pending = false;
	return async (now: number, save: () => Promise<void>) => {
		if (pending || now - last < 600) return;
		pending = true;
		last = now;
		try {
			await save();
		} finally {
			pending = false;
		}
	};
}

export type VoiceTarget = { id: string; note: string };
export function reconcile(
	target: VoiceTarget,
	selected: string,
	note: string,
	text?: string,
) {
	return {
		review: text === undefined ? null : { ...target, text },
		conflict: selected !== target.id || note !== target.note,
	};
}

export function applyReview(
	slots: Slot[],
	review: VoiceTarget & { text: string },
) {
	const original = slots.find((s) => s.id === review.id);
	if (!original) throw new Error("Original slot was deleted");
	return { ...original, nextMove: review.text };
}

export function age(timestamp: Slot["timestamp"], now: number) {
	const minutes = Math.floor((now - timestamp) / 60000);
	if (minutes < 1) return "now";
	if (minutes < 60) return `${minutes}m`;
	if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
	return `${Math.floor(minutes / 1440)}d`;
}

export function noteDraft(drafts: Record<string, string>, slot?: Slot) {
	return drafts[slot?.id ?? ""] ?? slot?.nextMove ?? "";
}
