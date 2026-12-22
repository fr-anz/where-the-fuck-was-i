import {
	Search,
	Plus,
	Play,
	Mic,
	MessageSquareQuote,
	Share2,
	Trash2,
	RefreshCw,
	FileCode2,
	GitBranch,
	AppWindow,
	AlertTriangle,
	Folder,
	Pencil,
	Check,
	X,
} from "lucide-react";
import {
	entireListResult,
	entireSessionDetail,
	location,
	type Slot,
	slot,
} from "@where-the-fuck-was-i/shared";
import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Share } from "./Share";
import "@where-the-fuck-was-i/shared/tokens.css";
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
					await window.spot.entire_session_info({ root, id }),
				);
				setDetail(info);
				if (!info.exchanges.length) setStatus("No exchanges in this session.");
			} else {
				setSessions([]);
				const result = entireListResult.parse(
					await window.spot.entire_sessions({ root }),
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

function slotName(s: Slot) {
	return (
		s.title || s.projectRoot.split(/[\\/]/).pop() || s.projectRoot || "Desktop"
	);
}
function App() {
	const [query, setQuery] = useState("");
	const resumeButton = useRef<HTMLButtonElement>(null);
	const drawer = useRef<HTMLDivElement>(null);
	const [panel, setPanel] = useState("");

	const [stale, setStale] = useState(false);
	const [recording, setRecording] = useState(false);
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 60000);
		return () => clearInterval(timer);
	}, []);
	const [slots, setSlots] = useState<Slot[]>([]);
	const [selected, setSelected] = useState("");
	const [windows, setWindows] = useState<Slot["windows"]>([]);
	const manualLocation = useRef(false);
	const [root, setRoot] = useState("");
	const [path, setPath] = useState("");
	const [line, setLine] = useState(1);
	const [drafts, setDrafts] = useState<Record<string, string>>({});
	const [titles, setTitles] = useState<Record<string, string>>({});
	const stage = useRef<HTMLDivElement>(null);
	const [gate] = useState(quicksaveGate);
	const form = useRef<HTMLFormElement>(null);
	useEffect(() => {
		function shortcut(e: KeyboardEvent) {
			if (e.key === "Escape" && !e.isComposing) {
				const trigger = document.querySelector<HTMLButtonElement>(
					'button[aria-expanded="true"]',
				);
				if (trigger) {
					e.preventDefault();
					setPanel("");
					trigger.focus();
				}
			}
			if (e.isComposing) return;
			if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
				e.preventDefault();
				if (!e.repeat) resumeButton.current?.click();
			}
			if (
				(e.ctrlKey || e.metaKey) &&
				!e.shiftKey &&
				e.key.toLowerCase() === "s"
			) {
				e.preventDefault();
				if (!e.repeat) form.current?.requestSubmit();
			}
		}
		window.addEventListener("keydown", shortcut);
		return () => window.removeEventListener("keydown", shortcut);
	}, []);
	const [busy, setBusy] = useState(true);
	const [message, setMessage] = useState("");
	useEffect(() => {
		if (!message) return;
		const timer = setTimeout(() => setMessage(""), 6000);
		return () => clearTimeout(timer);
	}, [message]);
	useLayoutEffect(() => {
		if (panel) drawer.current?.scrollIntoView({ block: "nearest" });
	}, [panel]);
	const current = slots.find((s) => s.id === selected);
	const title = titles[selected] ?? current?.title ?? "";
	const draft = (s: Slot) => noteDraft(drafts, s);
	const note = noteDraft(drafts, current);
	const select = useCallback((s?: Slot) => {
		setMessage("");
		setPanel("");
		manualLocation.current = false;
		setSelected(s?.id ?? "");
		setWindows(s?.windows ?? []);
		setStale(false);
		setDrift("");
		setRoot(s?.projectRoot ?? "");
		setPath(s?.active?.path ?? "");
		setLine(s?.active?.line ?? 1);
		stage.current?.scrollTo(0, 0);
	}, []);
	const newSlot = useCallback(async () => {
		select();
		const capture = await window.spot.detectDesktop();
		setRoot(capture.projectRoot);
		setPath(capture.active?.path ?? "");
		setLine(capture.active?.line ?? 1);
		setWindows(capture.windows);
		return "";
	}, [select]);
	useEffect(() => {
		window.spot
			.list()
			.then(async (value) => {
				const rows = slot.array().parse(value);
				setSlots(rows);
				if (rows.length) select(rows[0]);
				else await newSlot();
			})
			.catch((error) => setMessage(String(error)))
			.finally(() => setBusy(false));
	}, [select, newSlot]);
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
		const detected =
			root && manualLocation.current && panel === "Edit location"
				? null
				: await window.spot.detectDesktop();
		const useDetected =
			!!detected?.projectRoot &&
			(!root || !manualLocation.current || panel !== "Edit location");
		const active = useDetected
			? detected.active
			: path
				? location.parse({
						path:
							window.spot.platform === "win32"
								? path.replaceAll("\\", "/")
								: path,
						line,
					})
				: (detected?.active ?? null);
		const saved = slot.parse(
			await window.spot.save({
				root: useDetected ? detected.projectRoot : root,
				active,
				windows: detected?.windows,
				nextMove: note || null,
			}),
		);
		setSlots([saved, ...slots]);
		setDrafts({ ...drafts, "": "" });
		setQuery("");
		select(saved);
		return "Saved";
	}
	async function remove() {
		await window.spot.delete({ id: selected });
		const rows = slots.filter((s) => s.id !== selected);
		setSlots(rows);
		select(rows[0]);
		return "Slot deleted";
	}
	async function detect() {
		await newSlot();
		setPanel("Edit location");
		return "New capture";
	}
	async function persist(updated: Slot) {
		await window.spot.update({ slot: updated });
		setSlots(slots.map((s) => (s.id === updated.id ? updated : s)));
	}
	async function edit(
		changes: Partial<Pick<Slot, "title" | "clue" | "nextMove">>,
	) {
		if (!current) return "Choose a slot";
		const updated = { ...current, ...changes };
		await persist(updated);
		if ("title" in changes) {
			setTitles({ ...titles, [selected]: updated.title ?? "" });
			return "Saved";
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
	const filtered = slots.filter((s) =>
		[
			slotName(s),
			draft(s),
			s.projectRoot,
			s.active?.path,
			s.branch,
			...s.windows.map((w) => w.title),
		]
			.join(" ")
			.toLowerCase()
			.includes(query.trim().toLowerCase()),
	);
	const canResume = current && ((active && !stale) || current.windows.length);
	function toggle(name: string) {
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
				window.spot.resume({
					root: current.projectRoot,
					active: { path, line },
				}),
			);
	}
	return (
		<main>
			<header>
				<div className="search">
					<Search />
					<input
						type="search"
						aria-label="Filter slots"
						placeholder="Filter slots…"
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						onKeyDown={(e) => {
							if (
								busy ||
								!filtered.length ||
								!["ArrowDown", "ArrowUp", "Enter"].includes(e.key)
							)
								return;
							e.preventDefault();
							const i = e.key === "ArrowUp" ? filtered.length - 1 : 0;
							if (filtered[i].id !== selected) select(filtered[i]);
							document
								.querySelectorAll<HTMLButtonElement>(".bank button")
								[i]?.focus();
						}}
					/>
				</div>
				<button
					type="button"
					title="Detect open windows & project"
					disabled={busy}
					onClick={() => perform(detect)}
				>
					<RefreshCw />
					Detect
				</button>
				<button type="submit" form="capture" className="quick" disabled={busy}>
					<Plus />
					Quicksave{" "}
					<kbd>{window.spot.platform === "darwin" ? "⌘S" : "Ctrl+S"}</kbd>
				</button>
			</header>
			<div className="split">
				<aside className="bank">
					{!filtered.length && !busy && (
						<p>{query ? "No matching slots" : "No saved slots"}</p>
					)}
					{filtered.map((s, i) => (
						<button
							type="button"
							key={s.id}
							disabled={busy}
							aria-pressed={selected === s.id}
							onClick={() => {
								if (selected !== s.id) select(s);
							}}
							onKeyDown={(e) => {
								const delta =
									e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
								if (delta) {
									e.preventDefault();
									const next = (i + delta + filtered.length) % filtered.length;
									if (filtered[next].id !== selected) select(filtered[next]);
									e.currentTarget.parentElement
										?.querySelectorAll("button")
										[next].focus();
								}
							}}
						>
							<time title={new Date(s.timestamp).toLocaleString()}>
								{age(s.timestamp, now)}
							</time>
							<b>{slotName(s)}</b>
							<span className="preview">
								<span>
									{draft(s) ||
										s.active?.path ||
										s.windows[0]?.title ||
										s.branch ||
										"No note"}
								</span>
								{s.clue && <MessageSquareQuote aria-label="Clue" />}
								{s.windows.length > 0 && (
									<>
										<AppWindow aria-label="Windows" />
										{s.windows.length}
									</>
								)}
							</span>
						</button>
					))}
				</aside>
				<div className="stage" ref={stage}>
					<fieldset disabled={busy}>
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
								{current ? (
									<input
										className="title"
										aria-label="Slot title"
										value={title}
										placeholder="Slot title"
										onChange={(e) =>
											setTitles({ ...titles, [selected]: e.target.value })
										}
									/>
								) : (
									<h1>New slot</h1>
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
										<Check />
										Save
									</button>
								)}
								<div className="row context">
									{active && current ? (
										<button
											type="button"
											title={active.path}
											onClick={() =>
												stale ? toggle("Files") : open(active.path, active.line)
											}
										>
											<FileCode2 />
											<code>
												{active.path}:{active.line}
											</code>
										</button>
									) : (
										<span className="branch">
											<Folder />
											<code>
												{current?.projectRoot || path || root || "Desktop"}
											</code>
										</span>
									)}
									{(current?.branch || current?.head) && (
										<span
											className="branch"
											title={current.branch || current.head || ""}
										>
											<GitBranch />
											<code>{current.branch || current.head?.slice(0, 7)}</code>
										</span>
									)}
									<button
										type="button"
										aria-label="Edit location"
										title="Edit location"
										aria-expanded={panel === "Edit location"}
										onClick={() => toggle("Edit location")}
									>
										<Pencil />
										{!current && "Edit location"}
									</button>
									{current?.projectRoot && (
										<button
											type="button"
											className={drift ? "drift" : ""}
											aria-expanded={panel === "Files"}
											onClick={() => toggle("Files")}
										>
											{drift ? <AlertTriangle /> : <Folder />}
											{drift || "Files"}
										</button>
									)}
								</div>
								{windows.length > 0 && (
									<div className="desktop-windows">
										{windows.map((w) => (
											<button
												type="button"
												key={JSON.stringify(w)}
												title={w.title || w.appId}
												onClick={() =>
													perform(() =>
														window.spot.resume({
															root,
															active: null,
															windows: [w],
														}),
													)
												}
											>
												<AppWindow />
												<span>{w.title || w.appId}</span>
											</button>
										))}
									</div>
								)}
								{current?.clue && (
									<blockquote>
										<MessageSquareQuote />
										{current.clue.excerpt}
										<small>
											{[current.clue.agent, ...current.clue.files].join(" · ")}
										</small>
									</blockquote>
								)}
							</div>
						</form>
					</fieldset>
					<div ref={drawer} hidden={!panel} className="drawer">
						<div className="row">
							<b>{panel}</b>
							<button
								type="button"
								aria-label="Close"
								onClick={() => setPanel("")}
							>
								<X />
							</button>
						</div>
						<fieldset
							disabled={busy || panel !== "Edit location"}
							className="coordinates"
							hidden={panel !== "Edit location"}
							onChange={() => {
								manualLocation.current = true;
							}}
						>
							<div className="location-picker">
								<label>
									Project
									<input
										form="capture"
										placeholder="Project directory"
										value={root}
										onChange={(e) => setRoot(e.target.value)}
									/>
								</label>
								<button
									type="button"
									aria-label="Browse for project"
									onClick={() =>
										perform(async () => {
											const selected = await window.spot.pickDirectory(
												root || undefined,
											);
											if (!selected) return message;
											manualLocation.current = true;
											setRoot(selected);
											return "";
										})
									}
								>
									<Folder />
									Browse
								</button>
							</div>
							<div className="location-picker">
								<label>
									File
									<input
										form="capture"
										placeholder="src/cart.ts"
										value={path}
										onChange={(e) => setPath(e.target.value)}
									/>
								</label>
								<button
									type="button"
									aria-label="Browse for file"
									onClick={() =>
										perform(async () => {
											const selected = await window.spot.pickFile(
												root || undefined,
											);
											if (!selected) return message;
											manualLocation.current = true;
											setRoot(selected.projectRoot);
											setPath(selected.path);
											return "";
										})
									}
								>
									<FileCode2 />
									Browse
								</button>
							</div>
							<label>
								Line
								<input
									form="capture"
									type="number"
									min="1"
									value={line}
									onChange={(e) => setLine(Number(e.target.value))}
								/>
							</label>
							<button type="submit" form="capture">
								<Plus />
								Quicksave here
							</button>
						</fieldset>
						{current?.projectRoot && (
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
				</div>
			</div>
			<footer>
				{Object.entries({
					Voice: Mic,
					Clue: MessageSquareQuote,
					Share: Share2,
				}).map(([name, Icon]) => (
					<button
						key={name}
						type="button"
						disabled={
							busy ||
							(name === "Clue"
								? !current?.projectRoot
								: name === "Share" && !current)
						}
						aria-expanded={panel === name}
						onClick={() => toggle(name)}
					>
						<Icon />
						{name === "Voice" && recording ? "Recording…" : name}
					</button>
				))}
				<button
					type="button"
					className="danger"
					title="Delete slot"
					aria-label="Delete slot"
					disabled={busy || !current}
					onClick={() => perform(remove)}
				>
					<Trash2 />
				</button>
				<span role="status" title={message}>
					{message}
				</span>
				<button
					type="button"
					ref={resumeButton}
					className="primary"
					title={
						window.spot.platform === "darwin"
							? "Resume (⌘Enter)"
							: "Resume (Ctrl+Enter)"
					}
					disabled={busy || !canResume}
					onClick={() =>
						current &&
						perform(() =>
							window.spot.resume({
								root: current.projectRoot,
								active: stale ? null : current.active,
								windows: current.windows,
							}),
						)
					}
				>
					<Play />
					Resume <kbd>↵</kbd>
				</button>
			</footer>
		</main>
	);
}
createRoot(document.getElementById("root") as HTMLElement).render(<App />);
