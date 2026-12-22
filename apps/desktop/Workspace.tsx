import type { Slot } from "@spot/shared";
import { invoke } from "@tauri-apps/api/core";
import { useState, useEffect } from "react";

type Inspection = {
	projectExists: boolean;
	branchChanged: boolean;
	headChanged: boolean;
	hasUncommittedChanges: boolean;
	current: Pick<Slot, "branch" | "head" | "changed" | "untracked">;
	modified: string[];
	missing: string[];
	activeMissing: boolean;
	activeLineStale: boolean;
	activeLineCount: number | null;
	files: string[];
};
export function Workspace({
	slot,
	open,
}: {
	slot: Slot;
	open: (path: string, line: number) => void;
}) {
	const [data, setData] = useState<Inspection>();
	const [error, setError] = useState("");
	const [snapshot, setSnapshot] = useState(slot);
	const [path, setPath] = useState("");
	const [line, setLine] = useState(1);
	useEffect(() => {
		let live = true;
		setData(undefined);
		setError("");
		setPath("");
		invoke<Inspection>("inspect_slot", { slot: snapshot })
			.then((result) => {
				if (live) setData(result);
			})
			.catch((e) => {
				if (live) setError(String(e));
			});
		return () => {
			live = false;
		};
	}, [snapshot]);
	const { active } = slot;
	const stale = data?.activeMissing || data?.activeLineStale;
	return (
		<section>
			<h2>Saved location</h2>
			<p>
				{slot.projectRoot} · {slot.branch ?? "Local"} · {slot.head?.slice(0, 8)}
			</p>
			{active && (
				<p>
					<strong>
						{active.path}:{active.line}
					</strong>
				</p>
			)}
			<button type="button" onClick={() => setSnapshot({ ...slot })}>
				Re-check workspace
			</button>
			{!data && <p role="status">{error || "Checking workspace…"}</p>}
			{data &&
				(!data.projectExists ? (
					<p>Project directory missing or moved.</p>
				) : (
					<>
						<div className="warnings">
							{data.branchChanged && (
								<p>
									Branch changed to{" "}
									{data.current.branch ?? "detached or unavailable"}.
								</p>
							)}
							{data.headChanged && (
								<p>
									HEAD changed to{" "}
									{data.current.head?.slice(0, 8) ?? "unavailable"}.
								</p>
							)}
							{data.hasUncommittedChanges && (
								<p>
									Uncommitted work · {data.current.changed.length} changed ·{" "}
									{data.current.untracked.length} untracked. Opening files
									preserves edits.
								</p>
							)}
							{data.modified.map((p) => (
								<p key={p}>Since you left, {p} changed on disk.</p>
							))}
							{data.missing.map((p) => (
								<p key={p}>{p} is missing.</p>
							))}
						</div>
						{active &&
							(stale ? (
								<>
									<p>
										{data.activeMissing
											? "Saved file moved or missing."
											: `Saved line is stale. File now has ${data.activeLineCount} lines.`}
									</p>
									<label>
										Project file
										<input
											list="files"
											value={path}
											placeholder="Choose or enter relative path"
											onChange={(e) => setPath(e.target.value)}
										/>
										<datalist id="files">
											{data.files.map((p) => (
												<option key={p} value={p}>
													{p}
												</option>
											))}
										</datalist>
									</label>
									<label>
										Open at line
										<input
											type="number"
											min="1"
											value={line}
											onChange={(e) => setLine(Number(e.target.value))}
										/>
									</label>
									<button
										type="button"
										disabled={!path || line < 1}
										onClick={() => open(path, line)}
									>
										Open selected file
									</button>
								</>
							) : (
								<button
									type="button"
									onClick={() => open(active.path, active.line)}
								>
									Resume in Zed
								</button>
							))}
						{[
							...new Set([
								...slot.changed,
								...slot.untracked,
								...Object.keys(slot.fingerprints),
							]),
						]
							.filter((p) => p !== active?.path)
							.map((p) => (
								<button
									className="choice"
									key={p}
									type="button"
									disabled={data.missing.includes(p)}
									onClick={() => open(p, 1)}
								>
									Open {p}:1
								</button>
							))}
					</>
				))}
		</section>
	);
}
