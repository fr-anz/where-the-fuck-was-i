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
import { useLayoutEffect, useRef } from "react";
import { age, applyReview, noteDraft, quicksaveGate } from "./state";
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
				if (!result.available) setStatus("Entire unavailable");
				else if (!result.sessions.length)
					setStatus("No Entire sessions for this worktree.");
			}
		} catch {
			setStatus("Couldn’t read Entire history");
		} finally {
			setLoading(false);
		}
	}
	return (
		<section className="history">
			{clue && (
				<>
					<p>
						{clue.agent} · {clue.sessionId}
					</p>
					{clue.checkpoint && <p>Checkpoint {clue.checkpoint}</p>}
					{clue.files.length > 0 && (
						<p>
							Files · <code>{clue.files.join(", ")}</code>
						</p>
					)}
					<blockquote>{clue.excerpt}</blockquote>
					<button type="button" onClick={() => update(null)}>
						Clear clue
					</button>
				</>
			)}
			<button type="button" disabled={loading} onClick={() => load()}>
				Load sessions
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
			{detail &&
				detail.exchanges.length > 0 &&
				detail.exchanges.map((exchange) => (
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
		</section>
	);
}

function App() {
	const [panel, setPanel] = useState("");
	const [editing, setEditing] = useState(false);
	const [stale, setStale] = useState(false);
	const [recording, setRecording] = useState(false);
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 60000);
		return () => clearInterval(timer);
	}, []);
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
			if (e.key === "Escape" && !e.isComposing) {
				const trigger = document.querySelector<HTMLButtonElement>(
					'.toolbar button[aria-expanded="true"]',
				);
				if (trigger) {
					e.preventDefault();
					setPanel("");
					setEditing(false);
					trigger.focus();
				}
			}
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
	const draft = (s: Slot) => noteDraft(drafts, s);
	const note = noteDraft(drafts, current);
	const select = useCallback((s?: Slot) => {
		setMessage("");
		setEditing(false);
		setPanel("");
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
		return "";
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
		if (!capture) return "No Zed workspace found";
		setPanel("");
		setEditing(true);
		setRoot(capture.projectRoot);
		setPath(capture.active?.path ?? "");
		setLine(capture.active?.line ?? 1);
		return capture.active
			? "Read saved location from Zed"
			: "No active file in Zed";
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
		if ("title" in changes) {
			setTitle(updated.title ?? "");
			return "";
		}
		return "clue" in changes
			? updated.clue
				? "Clue saved locally"
				: "Clue cleared"
			: "Next move updated";
	}
	const dirty =
		current &&
		(note !== (current.nextMove ?? "") || title !== (current.title ?? ""));
	const active = current?.active;
	const [drift, setDrift] = useState("");
	const expanded = editing || !current;
	function toggle(name: string) {
		setEditing(false);
		setPanel(panel === name ? "" : name);
	}
	const noteField = useRef<HTMLTextAreaElement>(null);
	useLayoutEffect(() => {
		const field = noteField.current;
		if (!field || field.value !== note) return;
		function fit() {
			if (!field) return;
			field.style.height = "auto";
			field.style.height = `${field.scrollHeight}px`;
		}
		fit();
		window.addEventListener("resize", fit);
		return () => window.removeEventListener("resize", fit);
	}, [note]);
	function open(path: string, line: number) {
		if (current)
			perform(() =>
				invoke<string>("resume", {
					root: current.projectRoot,
					active: { path, line },
				}),
			);
	}
	function revealWorkspace() {
		setEditing(false);
		setPanel("Files");
		requestAnimationFrame(() => document.getElementById("relocate")?.focus());
	}
	return (
		<main>
			<aside>
				<header>
					<button
						type="submit"
						className="quick"
						disabled={busy}
						form="capture"
					>
						＋ New <kbd>Ctrl+S</kbd>
					</button>
				</header>
				<div className="bank">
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
							<time title={new Date(s.timestamp).toLocaleString()}>
								{age(s.timestamp, now)}
							</time>
							<b>
								{s.title || s.projectRoot.split("/").pop() || s.projectRoot}
							</b>
							<span>{draft(s) || s.active?.path || " "}</span>
						</button>
					))}
				</div>
			</aside>
			<div className="stage">
				<fieldset disabled={busy}>
					<header className="toolbar">
						{current && (
							<>
								<button
									className="path"
									type="button"
									aria-label="Edit location"
									aria-expanded={expanded}
									onClick={() => {
										setPanel("");
										setEditing(!editing);
									}}
								>
									<code>
										{active
											? `${active.path}:${active.line}`
											: current.projectRoot}
									</code>
								</button>
								{(current.branch || current.head) && (
									<span className="branch">
										·{" "}
										{current.branch || <code>{current.head?.slice(0, 7)}</code>}
									</span>
								)}
								<button
									type="button"
									className={drift ? "drift" : ""}
									aria-expanded={panel === "Files"}
									onClick={() => toggle("Files")}
								>
									{drift || "Files"}
								</button>
							</>
						)}
						{!current && (
							<button type="button" onClick={() => perform(detect)}>
								Read from Zed
							</button>
						)}
						<nav>
							{(current ? ["Voice", "Clue", "Share"] : ["Voice"]).map(
								(name) => (
									<button
										key={name}
										type="button"
										aria-expanded={panel === name}
										onClick={() => toggle(name)}
									>
										{name === "Voice" && recording ? "Recording…" : name}
									</button>
								),
							)}
							{current && (
								<button type="button" onClick={() => perform(remove)}>
									Delete
								</button>
							)}
							{active && (
								<button
									className="primary"
									type="button"
									title="Resume in Zed"
									onClick={
										stale
											? revealWorkspace
											: () => open(active.path, active.line)
									}
								>
									{stale ? "Locate file" : "Resume"}
								</button>
							)}
						</nav>
					</header>
					<form
						id="capture"
						ref={form}
						onSubmit={(e) => {
							e.preventDefault();
							gate(performance.now(), async () => {
								await perform(save);
							});
						}}
					>
						<div className="writing">
							{current && (
								<input
									className="title"
									aria-label="Slot title"
									value={title}
									placeholder="Untitled"
									onChange={(e) => setTitle(e.target.value)}
								/>
							)}
							<textarea
								ref={noteField}
								rows={1}
								aria-label="Note"
								value={note}
								placeholder="What are you trying next?"
								onChange={(e) => {
									setMessage("");
									setDrafts({ ...drafts, [selected]: e.target.value });
								}}
							/>
							{current?.clue && (
								<blockquote>
									{current.clue.excerpt} — {current.clue.agent}
								</blockquote>
							)}
							{dirty && (
								<button
									type="button"
									onClick={() =>
										perform(() =>
											edit({
												title: title.trim() || null,
												nextMove: note || null,
											}),
										)
									}
								>
									Save
								</button>
							)}
							<p role="status">{message}</p>
						</div>
						<div
							className="coordinates"
							id="coordinates"
							hidden={!expanded}
							onInvalid={() => setEditing(true)}
						>
							<label>
								Project
								<input
									required
									placeholder="/home/me/project"
									value={root}
									onChange={(e) => setRoot(e.target.value)}
								/>
							</label>
							<label>
								File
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
							<div className="row">
								{current && (
									<button type="button" onClick={() => perform(detect)}>
										Read from Zed
									</button>
								)}
								<button className={active ? "" : "primary"} type="submit">
									Quicksave
								</button>
							</div>
						</div>
					</form>
				</fieldset>

				{current && (
					<fieldset disabled={busy}>
						<Workspace
							key={current.id}
							slot={current}
							open={open}
							visible={panel === "Files"}
							onDrift={setDrift}
							onStale={setStale}
						/>
					</fieldset>
				)}
				<div hidden={panel !== "Voice"}>
					<Voice
						visible={panel === "Voice"}
						onRecording={setRecording}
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
				</div>
				{current && (
					<>
						<fieldset hidden={panel !== "Clue"} disabled={busy}>
							<Previously
								key={current.id}
								current={current}
								update={(clue) => perform(() => edit({ clue }))}
							/>
						</fieldset>
						<div hidden={panel !== "Share"}>
							<Share key={current.id} slot={current} />
						</div>
					</>
				)}
			</div>
		</main>
	);
}
createRoot(document.getElementById("root") as HTMLElement).render(<App />);
