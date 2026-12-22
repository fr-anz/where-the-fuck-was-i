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
					setMessage("Updated");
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
			<label>
				Title
				<input value={draft.title} onChange={(e) => setTitle(e.target.value)} />
			</label>
			<label>
				Next move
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
					<code>
						{path}:{line}
					</code>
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
					Include excerpt
				</label>
			)}
			{excerpt !== undefined && (
				<label>
					Excerpt
					<textarea
						value={excerpt}
						onChange={(e) => setExcerpt(e.target.value)}
					/>
				</label>
			)}
			<label>
				Revision
				<input value={revision} onChange={(e) => setRevision(e.target.value)} />
			</label>
			{!preview.success && (
				<p className="warnings">
					Check{" "}
					{[
						...new Set(
							preview.error.issues.map((issue) => issue.path.join(".")),
						),
					].join(", ")}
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
					<button
						type="button"
						onClick={async () => {
							try {
								await navigator.clipboard.writeText(`${web}/#${grant.link}`);
								setMessage("Copied");
							} catch {
								setMessage("Copy unavailable");
							}
						}}
					>
						Copy
					</button>
					<button type="button" className="revoke" onClick={() => send(true)}>
						Revoke
					</button>
				</>
			)}
			{url && web ? (
				<button
					className="publish"
					type="button"
					disabled={!preview.success}
					onClick={() => send()}
				>
					{grant ? "Update" : "Publish"}
				</button>
			) : (
				<p>Sharing offline</p>
			)}
			<p role="status">{message}</p>
		</fieldset>
	);
}
