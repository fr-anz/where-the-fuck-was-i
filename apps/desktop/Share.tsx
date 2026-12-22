import { type Handoff, handoff, type Slot } from "@spot/shared";
import { ConvexHttpClient } from "convex/browser";
import { makeFunctionReference } from "convex/server";
import { useEffect, useState } from "react";

const url = import.meta.env.VITE_CONVEX_URL;
const web = import.meta.env.VITE_WEB_URL?.replace(/\/+$/, "");
type Grant = { link: string; ownerToken: string; expiresAt: number };
const publish = makeFunctionReference<"mutation", { payload: Handoff }, Grant>(
	"handoffs:publish",
);
export function Share({ slot }: { slot: Slot }) {
	const key = `handoff:${url}:${slot.id}`;
	const [grant, setGrant] = useState<Grant | null>(() =>
		JSON.parse(localStorage.getItem(key) ?? "null"),
	);
	const [title, setTitle] = useState<string>();
	const [next, setNext] = useState<string>();
	const [excerpt, setExcerpt] = useState<string>();
	const [revision, setRevision] = useState(
		import.meta.env.VITE_DEMO_REVISION ?? "",
	);
	const [selected, setSelected] = useState(
		() => new Set(slot.active ? [slot.active.path] : []),
	);
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState("");
	useEffect(() => {
		if (!grant) return;
		const timer = setTimeout(
			() => {
				localStorage.removeItem(key);
				setGrant(null);
				setMessage("Link expired.");
			},
			Math.max(0, grant.expiresAt - Date.now()),
		);
		return () => clearTimeout(timer);
	}, [grant, key]);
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
	const preview = handoff.safeParse(draft);
	async function send(revoke = false) {
		setBusy(true);
		setMessage("");
		try {
			const client = new ConvexHttpClient(url);
			if (grant) {
				const { link, ownerToken } = grant;
				if (revoke) {
					await client.mutation(
						makeFunctionReference<"mutation">("handoffs:revoke"),
						{ link, ownerToken },
					);
					localStorage.removeItem(key);
					setGrant(null);
					setMessage("Link revoked.");
				} else if (preview.success) {
					await client.mutation(
						makeFunctionReference<"mutation">("handoffs:update"),
						{ link, ownerToken, payload: preview.data },
					);
					setMessage("Recipient preview sent.");
				}
			} else if (preview.success) {
				const result = await client.mutation(publish, {
					payload: preview.data,
				});
				setGrant(result);
				localStorage.setItem(key, JSON.stringify(result));
			}
		} catch {
			setMessage(
				"Could not share. Check your connection, link expiry and configured demo revision.",
			);
		} finally {
			setBusy(false);
		}
	}
	return (
		<fieldset className="history share" disabled={busy}>
			<legend>Hand off</legend>
			<p>
				Excluded by default — absolute paths, credentials, raw audio,
				screenshots, terminal history, local diffs and raw Entire sessions.
				Review all text before sharing.
			</p>
			<label>
				Title
				<input value={draft.title} onChange={(e) => setTitle(e.target.value)} />
			</label>
			<label>
				Next Move
				<textarea
					value={draft.nextMove}
					onChange={(e) => setNext(e.target.value)}
				/>
			</label>
			{choices.map(({ path, line }) => (
				<label className="choice" key={path}>
					<input
						type="checkbox"
						checked={selected.has(path)}
						onChange={(e) => {
							const copy = new Set(selected);
							if (e.target.checked) copy.add(path);
							else copy.delete(path);
							setSelected(copy);
						}}
					/>
					{path}:{line}
				</label>
			))}
			{slot.clue && (
				<label className="choice">
					<input
						type="checkbox"
						checked={excerpt !== undefined}
						onChange={(e) =>
							setExcerpt(e.target.checked ? slot.clue?.excerpt : undefined)
						}
					/>
					Include reviewed Entire excerpt
				</label>
			)}
			{excerpt !== undefined && (
				<label>
					Reviewed excerpt
					<textarea
						value={excerpt}
						onChange={(e) => setExcerpt(e.target.value)}
					/>
				</label>
			)}
			<label>
				Public demo revision
				<input value={revision} onChange={(e) => setRevision(e.target.value)} />
			</label>
			<h2>Recipient preview</h2>
			{preview.success ? (
				<article>
					<h3>{preview.data.title}</h3>
					<h2>Next Move</h2>
					<p>{preview.data.nextMove}</p>
					{preview.data.locations.map(({ path, line }) => (
						<code key={path}>
							{path}:{line}
						</code>
					))}
					{preview.data.reviewedExcerpt && (
						<blockquote>{preview.data.reviewedExcerpt}</blockquote>
					)}
					<p>
						Demo revision <code>{preview.data.demoRevision}</code>
					</p>
					<p>Local uncommitted edits stay on the original machine.</p>
				</article>
			) : (
				<p className="warnings">
					Check{" "}
					{[
						...new Set(
							preview.error.issues.map((issue) => issue.path.join(".")),
						),
					].join(", ")}
					. Use single lines of 1–500 characters, no private paths, secrets or
					diffs, up to 20 relative files and a full lowercase commit SHA.
				</p>
			)}
			{grant && (
				<>
					<label>
						Recipient link · expires{" "}
						{new Date(grant.expiresAt).toLocaleTimeString()}
						<input
							readOnly
							value={`${web}/#${grant.link}`}
							onFocus={(e) => e.target.select()}
						/>
					</label>
					<button type="button" onClick={() => send(true)}>
						Revoke link
					</button>
				</>
			)}
			{url && web ? (
				<button
					className="primary"
					type="button"
					disabled={!preview.success}
					onClick={() => send()}
				>
					{grant ? "Push updated Next Move" : "Publish handoff"}
				</button>
			) : (
				<p>Sharing offline. Configure VITE_CONVEX_URL and VITE_WEB_URL.</p>
			)}
			<p role="status">{message}</p>
		</fieldset>
	);
}
