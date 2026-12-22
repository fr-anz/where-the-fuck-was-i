import { invoke } from "@tauri-apps/api/core";
import { slot, location, type Slot } from "@spot/shared";
import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

function App() {
	const [slots, setSlots] = useState<Slot[]>([]);
	const [selected, setSelected] = useState("");
	const [root, setRoot] = useState("");
	const [path, setPath] = useState("");
	const [line, setLine] = useState(1);
	const [note, setNote] = useState("");
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState("");
	const current = slots.find((s) => s.id === selected);
	const select = useCallback((s?: Slot) => {
		setSelected(s?.id ?? "");
		setRoot(s?.projectRoot ?? "");
		setPath(s?.active?.path ?? "");
		setLine(s?.active?.line ?? 1);
		setNote(s?.nextMove ?? "");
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
		if (busy) return;
		setBusy(true);
		try {
			setMessage(await action());
		} catch (error) {
			setMessage(String(error));
		} finally {
			setBusy(false);
		}
	}
	async function save() {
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
	async function edit() {
		const updated = { ...(current as Slot), nextMove: note || null };
		await invoke("update", { slot: updated });
		setSlots(slots.map((s) => (s.id === selected ? updated : s)));
		return "Next move updated";
	}
	return (
		<main>
			<header>
				<strong>WHERE THE FUCK WAS I?</strong>
				<span>Hold My Spot / Local</span>
			</header>
			<div className="layout">
				<form
					onSubmit={(e) => {
						e.preventDefault();
						perform(save);
					}}
				>
					<fieldset disabled={busy}>
						<label>
							Next Move
							<textarea
								value={note}
								onChange={(e) => setNote(e.target.value)}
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
						<button className="primary" type="submit">
							Quicksave
						</button>
						{current && (
							<button type="button" onClick={() => perform(edit)}>
								Update note
							</button>
						)}
						<p role="status">{message}</p>
						{current && (
							<section>
								<h2>Saved location</h2>
								<p>
									{current.branch ??
										current.head?.slice(0, 8) ??
										"Local folder"}{" "}
									· {current.changed.length} changed ·{" "}
									{current.untracked.length} untracked
								</p>
								{current.active && (
									<>
										<p>
											{current.active.path}:{current.active.line}
										</p>
										<button
											type="button"
											onClick={() =>
												perform(() =>
													invoke<string>("resume", {
														root: current.projectRoot,
														active: current.active,
													}),
												)
											}
										>
											Resume in VS Code
										</button>
									</>
								)}
								{current.clue && <p>Previously on… {current.clue.excerpt}</p>}
								<button type="button" onClick={() => perform(remove)}>
									Delete slot
								</button>
							</section>
						)}
					</fieldset>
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
							<small>
								Slot {slots.length - i} ·{" "}
								{new Date(s.timestamp).toLocaleString()}
							</small>
							<b>{s.projectRoot.split("/").pop()}</b>
							{s.nextMove}
						</button>
					))}
				</aside>
			</div>
		</main>
	);
}
createRoot(document.getElementById("root") as HTMLElement).render(<App />);
