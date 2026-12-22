import { z } from "zod";

const relative = z
	.string()
	.min(1)
	.max(512)
	.refine(
		(path) =>
			!/[\\:\p{Cc}]/u.test(path) &&
			!path.startsWith("~") &&
			path.split("/").every((part) => part && part !== "." && part !== ".."),
	);
export const location = z.strictObject({
	path: relative,
	line: z.int().positive(),
});
export const editorCapture = z.strictObject({
	projectRoot: z.string(),
	active: location.nullable(),
});
export const entireSessionSummary = z.strictObject({
	sessionId: z.string().min(1),
	agent: z.string(),
	worktree: z.string(),
	checkpoint: z.string().nullable(),
	updatedAt: z.string().nullable(),
	title: z.string().nullable(),
});
export const entireListResult = z.strictObject({
	available: z.boolean(),
	sessions: entireSessionSummary.array(),
});
export const entireExchange = z.strictObject({
	id: z.string(),
	label: z.string(),
	excerpt: z.string(),
});
export const entireSessionDetail = entireSessionSummary
	.pick({ sessionId: true, agent: true, checkpoint: true })
	.extend({
		files: z.string().array(),
		exchanges: entireExchange.array(),
	});
export const entireReference = z.strictObject({
	sessionId: z.string(),
	agent: z.string(),
	files: z.array(z.string()),
	checkpoint: z.string().nullable(),
	excerpt: z.string(),
});
export const desktopWindow = z.strictObject({
	appId: z.string().min(1),
	title: z.string(),
	workspaceId: z.int().nullable().default(null),
});
export type DesktopWindow = z.infer<typeof desktopWindow>;
export const slot = z.strictObject({
	windows: z.array(desktopWindow).default([]),
	id: z.uuid(),
	title: z.string().nullable().default(null),
	timestamp: z.int(),
	projectRoot: z.string(),
	branch: z.string().nullable(),
	head: z.string().nullable(),
	changed: z.array(z.string()),
	untracked: z.array(z.string()),
	fingerprints: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)),
	active: location.nullable(),
	nextMove: z.string().nullable(),
	clue: entireReference.nullable(),
});
export type Slot = z.infer<typeof slot>;

// Only reviewed, single-line text. These checks catch common accidental pastes.
// Human review is still required for arbitrary secrets in natural language.
const unsafe =
	/(?:^|[:\s"'(=])(?:\/|~\/|[a-z]:[\\/])|\\|[\r\n]|diff --git|@@ |--- |\+\+\+ |(?:password|passwd|secret|token|api[_ -]?key|authorization)\s*[:=]|(?:basic|bearer)\s|gh[pousr]_|github_pat_|sk-|AKIA[A-Z0-9]{16}|PRIVATE KEY|:\/\/|data:audio|[{}]/i;
const reviewed = z
	.string()
	.min(1)
	.max(500)
	.refine((s) => Boolean(s.trim()) && !unsafe.test(s));
export const handoff = z.strictObject({
	title: reviewed,
	nextMove: reviewed,
	locations: z
		.array(location.extend({ path: relative.refine((s) => !unsafe.test(s)) }))
		.max(20),
	reviewedExcerpt: reviewed.optional(),
	demoRevision: z.string().regex(/^[a-f0-9]{40}$/),
});
export type Handoff = z.infer<typeof handoff>;

export function prepareHandoff(
	slot: Slot,
	selected: ReadonlySet<string>,
	revision: string,
	{ title, next, excerpt }: { title?: string; next?: string; excerpt?: string },
) {
	const paths = [
		...new Set([
			...(slot.active ? [slot.active.path] : []),
			...slot.changed,
			...slot.untracked,
			...(slot.clue?.files ?? []),
		]),
	];
	const choices = paths.map((path) => ({
		path,
		line: slot.active?.path === path ? slot.active.line : 1,
	}));
	const draft = {
		title: title ?? slot.title ?? "",
		nextMove: next ?? slot.nextMove ?? "",
		locations: choices.filter((l) => selected.has(l.path)),
		...(excerpt !== undefined ? { reviewedExcerpt: excerpt } : {}),
		demoRevision: revision,
	};
	return { choices, draft };
}
