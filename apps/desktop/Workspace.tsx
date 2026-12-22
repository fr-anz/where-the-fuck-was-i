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
	visible,
	onDrift,
	onStale,
}: {
	slot: Slot;
	visible: boolean;
	onDrift: (label: string) => void;
	onStale: (value: boolean) => void;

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
		onStale(false);
		onDrift("");
		setError("");
		setPath("");
		invoke<Inspection>("inspect_slot", { slot: snapshot })
			.then((result) => {
				if (live) {
					setData(result);
					onDrift(
						!result.projectExists
							? "Project missing"
							: result.activeMissing
								? "File missing"
								: result.activeLineStale
									? "Line moved"
									: result.missing.length
										? `${result.missing.length} missing`
										: result.modified.length
											? `${result.modified.length} modified`
											: result.branchChanged
												? "Branch changed"
												: result.headChanged
													? "HEAD changed"
													: "",
					);
					onStale(
						result.projectExists &&
							(result.activeLineStale || result.activeMissing),
					);
					if (result.activeLineStale && snapshot.active)
						setPath(snapshot.active.path);
				}
			})
			.catch((e) => {
				if (live) setError(String(e));
			});
		return () => {
			live = false;
		};
	}, [snapshot, onStale, onDrift]);
	const { active } = slot;
	const stale = data?.activeMissing || data?.activeLineStale;
	return (
		<section hidden={!visible}>
			<div className="row">
				<p>
					<code>{slot.projectRoot}</code>
					{slot.head && (
						<>
							{" "}
							· <code>{slot.head.slice(0, 8)}</code>
						</>
					)}
				</p>
				<button type="button" onClick={() => setSnapshot({ ...slot })}>
					Refresh
				</button>
			</div>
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
						</div>
						{active && stale && (
							<>
								<p>
									{data.activeMissing
										? "Saved file moved or missing."
										: `Saved line is stale. File now has ${data.activeLineCount} lines.`}
								</p>
								<label>
									Project file
									<input
										id="relocate"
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
						)}
						{[
							...new Set([
								...data.modified,
								...data.missing,
								...data.current.changed,
								...data.current.untracked,
								...slot.changed,
								...slot.untracked,
								...Object.keys(slot.fingerprints),
							]),
						].map((p) => (
							<div className="row file" key={p}>
								<code>{p}</code>
								<small>
									{data.missing.includes(p)
										? "Missing"
										: data.modified.includes(p)
											? "Modified"
											: data.current.untracked.includes(p)
												? "Untracked"
												: data.current.changed.includes(p)
													? "Changed"
													: "Saved"}
								</small>
								<button
									type="button"
									disabled={data.missing.includes(p)}
									onClick={() => open(p, 1)}
								>
									Open
								</button>
							</div>
						))}
					</>
				))}
		</section>
	);
}
