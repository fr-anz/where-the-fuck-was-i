/// <reference types="vite/client" />
import { handoff } from "@spot/shared";
import {
	ConvexProvider,
	ConvexReactClient,
	useAction,
	useMutation,
	useQuery,
} from "convex/react";
import {
	type ApiFromModules,
	type FunctionReturnType,
	makeFunctionReference,
} from "convex/server";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { read } from "../../convex/handoffs";
import "./style.css";

const readSlot = makeFunctionReference<
	"query",
	{ link: string },
	FunctionReturnType<
		ApiFromModules<{ handoffs: { read: typeof read } }>["handoffs"]["read"]
	>
>("handoffs:read");
const status = {
	idle: "Ready to launch",
	launching: "Launching sandbox…",
	running_test: "Running checkout test…",
	ready: "Sandbox ready",
	failed: "Failed — handoff still readable",
	stopped: "Stopped",
};
function Viewer({ link }: { link: string }) {
	const row = useQuery(readSlot, { link });
	const claim = useMutation(
		makeFunctionReference<"mutation">("handoffs:claim"),
	);
	const release = useMutation(
		makeFunctionReference<"mutation">("handoffs:returnSlot"),
	);
	const launch = useAction(makeFunctionReference<"action">("providers:launch"));
	const rerun = useAction(makeFunctionReference<"action">("providers:rerun"));
	const key = `claim:${link}`;
	const [token, setToken] = useState(() => sessionStorage.getItem(key));
	const [now, setNow] = useState(Date.now);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [draft, setDraft] = useState<string>();
	const expires = row?.expiresAt;
	useEffect(() => {
		if (!expires) return;
		const tick = () => setNow(Date.now());
		const interval = setInterval(tick, 1000);
		const timer = setTimeout(tick, Math.max(0, expires - Date.now()));
		return () => {
			clearTimeout(timer);
			clearInterval(interval);
		};
	}, [expires]);
	async function perform(task: () => Promise<unknown>) {
		setBusy(true);
		setError("");
		try {
			await task();
		} catch {
			setError(
				"Request failed. Check your connection and whether this tab holds the slot.",
			);
		} finally {
			setBusy(false);
		}
	}
	if (row === undefined) return <main>Loading handoff…</main>;
	const data = handoff.safeParse(row?.payload);
	if (!row || !data.success || row.expiresAt <= now)
		return (
			<main>
				<h1>Handoff unavailable</h1>
			</main>
		);
	const { title, nextMove, locations, reviewedExcerpt, demoRevision } =
		data.data;
	const { claimed, cloud } = row;
	const remaining = Math.ceil((row.expiresAt - now) / 1000);
	const access = token ? { link, claimToken: token } : { link };
	const locked = claimed && !token;
	const sourceCode = draft ?? cloud?.sourceCode ?? "";
	const phase = cloud?.status ?? "idle";
	return (
		<main>
			<header>
				<strong>Hold My Spot</strong>
				<span>{claimed ? "Claimed" : "Available"}</span>
				<time>
					Expires in {Math.floor(remaining / 60)}:
					{String(remaining % 60).padStart(2, "0")}
				</time>
			</header>
			<h1>{title}</h1>
			<section>
				<h2>Next Move</h2>
				<p className="move">{nextMove}</p>
				{locations.map((l) => (
					<code key={`${l.path}:${l.line}`}>
						{l.path}:{l.line}
					</code>
				))}
				{reviewedExcerpt && <blockquote>{reviewedExcerpt}</blockquote>}
				<p>
					Demo revision <code>{demoRevision}</code>
				</p>
				<aside>Local uncommitted edits stay on the original machine.</aside>
				{!claimed ? (
					<button
						type="button"
						disabled={busy}
						onClick={() =>
							perform(async () => {
								const { claimToken } = await claim({ link });
								sessionStorage.setItem(key, claimToken);
								setToken(claimToken);
							})
						}
					>
						Claim slot
					</button>
				) : token ? (
					<button
						type="button"
						disabled={busy}
						onClick={() =>
							perform(async () => {
								await release(access);
								sessionStorage.removeItem(key);
								setToken(null);
								setDraft(undefined);
							})
						}
					>
						Return slot
					</button>
				) : (
					<p>Another window holds this slot. You can follow along here.</p>
				)}
			</section>
			<section>
				<h2>Continue in Cloud</h2>
				<p role="status">{status[phase]}</p>
				{cloud?.error && <p className="warn">{cloud.error}</p>}
				{(phase === "idle" || phase === "failed") && (
					<button
						type="button"
						disabled={busy || locked}
						onClick={() =>
							perform(async () => {
								await launch(access);
								setDraft(undefined);
							})
						}
					>
						{phase === "failed" ? "Retry" : "Continue in Cloud"}
					</button>
				)}
				{cloud?.sourceCode && (
					<>
						<label htmlFor="source">
							{cloud.sourceFile} <mark>Line {cloud.sourceLine}</mark>
						</label>
						<textarea
							id="source"
							wrap="off"
							spellCheck={false}
							rows={16}
							value={sourceCode}
							readOnly={busy || locked || phase !== "ready"}
							onChange={(e) => setDraft(e.target.value)}
						/>
						<small>
							Edits and output are visible to everyone with this link.
						</small>
						<button
							type="button"
							disabled={
								busy ||
								locked ||
								phase !== "ready" ||
								!sourceCode.trim() ||
								new TextEncoder().encode(sourceCode).length > 32768
							}
							onClick={() =>
								perform(async () => {
									await rerun({ ...access, sourceCode });
									setDraft(undefined);
								})
							}
						>
							Save fix &amp; rerun test
						</button>
						<h3 className={cloud.testPassed ? "pass" : "warn"}>
							{cloud.testPassed ? "Passed" : "Failed"} · checkout test
						</h3>
						<pre>{cloud.testOutput}</pre>
					</>
				)}
			</section>
			{error && (
				<p role="alert" className="warn">
					{error}
				</p>
			)}
		</main>
	);
}
const url = import.meta.env.VITE_CONVEX_URL;
const link = location.hash.slice(1);
window.addEventListener("hashchange", () => location.reload());
createRoot(document.getElementById("root") as HTMLElement).render(
	url && link ? (
		<ConvexProvider client={new ConvexReactClient(url)}>
			<Viewer link={link} />
		</ConvexProvider>
	) : (
		<main>Open a handoff link on a configured viewer.</main>
	),
);
