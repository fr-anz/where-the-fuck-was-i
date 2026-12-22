import {
	editorCapture,
	entireListResult,
	entireSessionDetail,
	location,
	type Slot,
	slot,
} from "@spot/shared";
import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Share } from "./Share";
import "./style.css";
import { useRef } from "react";
import { applyReview, quicksaveGate } from "./state";
import { Voice } from "./Voice";
import { Workspace } from "./Workspace";

function Previously({
	current,
	update,
}: {
	current: Slot;
	update: (clue: Slot["clue"]) => void;
}) {
	const [sessions, setSessions] = useState<
		ReturnType<typeof entireListResult.parse>["sessions"]
	>([]);
	const [detail, setDetail] =
		useState<ReturnType<typeof entireSessionDetail.parse>>();
	const [loading, setLoading] = useState(false);
	const [status, setStatus] = useState("");
	const { projectRoot: root, clue } = current;

	async function load(id?: string) {
		setLoading(true);
		setDetail(undefined);
		setStatus("");
		try {
			if (id) {
				const info = entireSessionDetail.parse(
					await invoke("entire_session_info", { root, id }),
				);
				setDetail(info);
				if (!info.exchanges.length) setStatus("No exchanges in this session.");
			} else {
				setSessions([]);
				const result = entireListResult.parse(
					await invoke("entire_sessions", { root }),
				);
				setSessions(result.sessions);
				if (!result.available)
					setStatus("Entire is unavailable. Your slot is saved locally.");
				else if (!result.sessions.length)
					setStatus("No Entire sessions for this worktree.");
			}
		} catch {
			setStatus("Couldn’t read Entire history. Your slot is saved locally.");
		} finally {
			setLoading(false);
		}
	}
	return (
		<section className="history">
			<h2>Previously on…</h2>
			{clue && (
				<>
					<p>
						{clue.agent} · {clue.sessionId}
					</p>
					{clue.checkpoint && <p>Checkpoint {clue.checkpoint}</p>}
					{clue.files.length > 0 && <p>Files · {clue.files.join(", ")}</p>}
					<blockquote>{clue.excerpt}</blockquote>
					<button type="button" onClick={() => update(null)}>
						Clear clue
					</button>
				</>
			)}
			<button type="button" disabled={loading} onClick={() => load()}>
				Load Entire sessions
			</button>
			<p role="status">{loading ? "Reading local history…" : status}</p>
			{sessions.map((s) => (
				<button
					type="button"
					className="choice"
					key={s.sessionId}
					disabled={loading}
					aria-pressed={detail?.sessionId === s.sessionId}
					onClick={() => load(s.sessionId)}
				>
					<b>{s.title ?? s.agent}</b>
					{s.agent} · {s.sessionId} {s.updatedAt}
				</button>
			))}
			{detail && detail.exchanges.length > 0 && (
				<>
					<h2>{clue ? "Replace" : "Attach"} local clue</h2>
					{detail.exchanges.map((exchange) => (
						<button
							type="button"
							className="choice"
							key={exchange.id}
							onClick={() =>
								update({
									agent: detail.agent,
									sessionId: detail.sessionId,
									files: detail.files,
									checkpoint:
										detail.checkpoint ??
										sessions.find((s) => s.sessionId === detail.sessionId)
											?.checkpoint ??
										null,
									excerpt: exchange.excerpt,
								})
							}
						>
							<b>{exchange.label}</b>
							{exchange.excerpt}
						</button>
					))}
				</>
			)}
		</section>
	);
}

function App() {
	const [slots, setSlots] = useState<Slot[]>([]);
	const [selected, setSelected] = useState("");
	const [root, setRoot] = useState("");
	const [path, setPath] = useState("");
	const [line, setLine] = useState(1);
	const [drafts, setDrafts] = useState<Record<string, string>>({});
	const [title, setTitle] = useState("");
	const [gate] = useState(quicksaveGate);
	const form = useRef<HTMLFormElement>(null);
	useEffect(() => {
		function shortcut(e: KeyboardEvent) {
			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
				e.preventDefault();
				if (!e.repeat) form.current?.requestSubmit();
			}
		}
		window.addEventListener("keydown", shortcut);
		return () => window.removeEventListener("keydown", shortcut);
	}, []);
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState("");
	const current = slots.find((s) => s.id === selected);
	const draft = (s: Slot) => drafts[s.id] ?? s.nextMove ?? "";
	const note = current ? draft(current) : (drafts[""] ?? "");
	const select = useCallback((s?: Slot) => {
		setSelected(s?.id ?? "");
		setRoot(s?.projectRoot ?? "");
		setPath(s?.active?.path ?? "");
		setLine(s?.active?.line ?? 1);
		setTitle(s?.title ?? "");
	}, []);
	useEffect(() => {
		invoke("list")
			.then((value) => {
				const rows = slot.array().parse(value);
				setSlots(rows);
				select(rows[0]);
			})
			.catch((error) => setMessage(String(error)));
	}, [select]);
	async function perform(action: () => Promise<string>) {
		if (busy) return false;
		setBusy(true);
		try {
			setMessage(await action());
			return true;
		} catch (error) {
			setMessage(String(error));
			return false;
		} finally {
			setBusy(false);
		}
	}
	async function save() {
		setMessage("Saving locally…");
		const active = path ? location.parse({ path, line }) : null;
		const saved = slot.parse(
			await invoke("save", { root, active, nextMove: note || null }),
		);
		setSlots([saved, ...slots]);
		select(saved);
		return "Saved on this laptop";
	}
	async function remove() {
		await invoke("delete", { id: selected });
		const rows = slots.filter((s) => s.id !== selected);
		setSlots(rows);
		select(rows[0]);
		return "Slot deleted";
	}
	async function detect() {
		const capture = editorCapture
			.nullable()
			.parse(await invoke("detect_editor", { root: null }));
		if (!capture)
			return "No local Zed workspace found. Enter a directory to save manually.";
		setRoot(capture.projectRoot);
		setPath(capture.active?.path ?? "");
		setLine(capture.active?.line ?? 1);
		return capture.active
			? "Read saved location from Zed"
			: "Read project from Zed. No active local file.";
	}
	async function persist(updated: Slot) {
		await invoke("update", { slot: updated });
		setSlots(slots.map((s) => (s.id === updated.id ? updated : s)));
	}
	async function edit(
		changes: Partial<Pick<Slot, "title" | "clue" | "nextMove">>,
	) {
		if (!current) return "Choose a slot";
		const updated = { ...current, ...changes };
		await persist(updated);
		if ("title" in changes) return "Slot renamed";
		return "clue" in changes
			? updated.clue
				? "Clue saved locally"
				: "Clue cleared"
			: "Next move updated";
	}
	return (
		<main>
			<header>
				<strong>WHERE THE FUCK WAS I?</strong>
				<span>Hold My Spot / Local</span>
			</header>
			<div className="layout">
				<form
					ref={form}
					onSubmit={(e) => {
						e.preventDefault();
						gate(performance.now(), async () => {
							await perform(save);
						});
					}}
				>
					<fieldset disabled={busy}>
						<label>
							Next Move
							<textarea
								value={note}
								onChange={(e) =>
									setDrafts({ ...drafts, [selected]: e.target.value })
								}
								placeholder="What will you try next?"
							/>
						</label>
						<label>
							Project directory
							<input
								required
								placeholder="/home/me/project"
								value={root}
								onChange={(e) => setRoot(e.target.value)}
							/>
						</label>
						<div className="row">
							<label>
								File from project or Git root
								<input
									placeholder="src/cart.ts"
									value={path}
									onChange={(e) => setPath(e.target.value)}
								/>
							</label>
							<label>
								Line
								<input
									type="number"
									min="1"
									value={line}
									onChange={(e) => setLine(Number(e.target.value))}
								/>
							</label>
						</div>
						<button type="button" onClick={() => perform(detect)}>
							Read from Zed
						</button>
						<button className="primary" type="submit">
							Quicksave · Ctrl/⌘ S
						</button>
						{current && (
							<button
								type="button"
								onClick={() => perform(() => edit({ nextMove: note || null }))}
							>
								Update note
							</button>
						)}
						<p role="status">{message}</p>
					</fieldset>
					<Voice
						current={current}
						slots={slots}
						draft={draft}
						busy={busy}
						apply={(review) =>
							perform(async () => {
								const updated = applyReview(slots, review);
								await persist(updated);
								setDrafts({ ...drafts, [review.id]: review.text });
								return "Transcript applied";
							})
						}
					/>
					<fieldset disabled={busy}>
						{current && (
							<section>
								<label>
									Slot title
									<input
										value={title}
										onChange={(e) => setTitle(e.target.value)}
									/>
								</label>
								<button
									type="button"
									onClick={() =>
										perform(() => edit({ title: title.trim() || null }))
									}
								>
									Rename
								</button>
								<Workspace
									key={current.id}
									slot={current}
									open={(path, line) =>
										perform(() =>
											invoke<string>("resume", {
												root: current.projectRoot,
												active: { path, line },
											}),
										)
									}
								/>
								<Previously
									key={current.id}
									current={current}
									update={(clue) => perform(() => edit({ clue }))}
								/>
								<button type="button" onClick={() => perform(remove)}>
									Delete slot
								</button>
							</section>
						)}
					</fieldset>
					{current && <Share key={current.id} slot={current} />}
				</form>
				<aside>
					<h2>Save slots</h2>
					{!slots.length && <p>Your first quicksave will appear here.</p>}
					{slots.map((s, i) => (
						<button
							type="button"
							key={s.id}
							disabled={busy}
							aria-pressed={selected === s.id}
							onClick={() => select(s)}
							onKeyDown={(e) => {
								const delta =
									e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
								if (delta) {
									e.preventDefault();
									const next = (i + delta + slots.length) % slots.length;
									select(slots[next]);
									e.currentTarget.parentElement
										?.querySelectorAll("button")
										[next].focus();
								}
							}}
						>
							<b>Next Move · {s.nextMove || "Add a note"}</b>
							<small>
								Slot {slots.length - i} ·{" "}
								{new Date(s.timestamp).toLocaleString()}
							</small>
							<b>{s.title || s.projectRoot.split("/").pop()}</b>
							<small>
								Last open ·{" "}
								{s.active ? `${s.active.path}:${s.active.line}` : "No file"}
							</small>
							{s.branch ?? s.head?.slice(0, 8) ?? "Local folder"} ·{" "}
							{s.changed.length + s.untracked.length} changed
						</button>
					))}
				</aside>
			</div>
		</main>
	);
}
createRoot(document.getElementById("root") as HTMLElement).render(<App />);
