/// <reference types="vite/client" />
import {
	Clock,
	FileCode2,
	GitBranch,
	Play,
	RotateCw,
	CheckCircle2,
	XCircle,
	MessageSquareQuote,
} from "lucide-react";
import { handoff } from "@where-the-fuck-was-i/shared";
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
import { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import type { read } from "../../convex/handoffs";
import "@where-the-fuck-was-i/shared/tokens.css";
import "./style.css";

const readSlot = makeFunctionReference<
	"query",
	{ link: string },
	FunctionReturnType<
		ApiFromModules<{ handoffs: { read: typeof read } }>["handoffs"]["read"]
	>
>("handoffs:read");
const status = {
	idle: "",
	launching: "Launching…",
	running_test: "Running…",
	ready: "Ready",
	failed: "Failed",
	stopped: "Stopped",
};
function Unavailable() {
	return (
		<main className="empty">
			<h1>Handoff unavailable</h1>
		</main>
	);
}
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
	const editor = useRef<HTMLTextAreaElement>(null);
	const target = row?.cloud?.sourceLine;
	useEffect(() => {
		if (editor.current && target)
			editor.current.scrollTop = Math.max(0, target - 6) * 22;
	}, [target]);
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
	if (row === undefined) return <main className="empty">Loading handoff…</main>;
	const data = handoff.safeParse(row?.payload);
	if (!row || !data.success || row.expiresAt <= now) return <Unavailable />;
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
				<strong className="brand">Where The Fuck Was I?</strong>
				<span>
					<time title="Time remaining">
						<Clock />
						{remaining >= 60
							? `${Math.ceil(remaining / 60)}m`
							: `${remaining}s`}
					</time>
				</span>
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
						Claim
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
						Return
					</button>
				) : (
					<p>Claimed</p>
				)}
			</header>
			<section className="dossier">
				<h1>{title}</h1>

				<p className="move">{nextMove}</p>
				<div className="meta">
					{locations.map((l) => (
						<code key={l.path}>
							<FileCode2 />
							{l.path}:{l.line}
						</code>
					))}
					<code title={demoRevision}>
						<GitBranch />
						{demoRevision.slice(0, 7)}
					</code>
				</div>
				{reviewedExcerpt && (
					<blockquote>
						<MessageSquareQuote />
						{reviewedExcerpt}
					</blockquote>
				)}
			</section>
			<section className="cloud">
				<div className="row">
					<code>
						{cloud?.sourceFile
							? `${cloud.sourceFile}:${cloud.sourceLine}`
							: locations[0] && `${locations[0].path}:${locations[0].line}`}
					</code>
					<span role="status">
						{phase === "ready" && cloud?.testPassed !== undefined
							? cloud.testPassed
								? "Passed"
								: "Failed"
							: status[phase]}
					</span>
					{(phase === "idle" || phase === "failed") && (
						<button
							type="button"
							className="primary"
							disabled={busy || locked}
							onClick={() =>
								perform(async () => {
									await launch(access);
									setDraft(undefined);
								})
							}
						>
							{phase === "failed" ? <RotateCw /> : <Play />}
							{phase === "failed" ? "Retry" : "Continue in Cloud"}
						</button>
					)}
					{cloud?.sourceCode && phase === "ready" && (
						<button
							type="button"
							className="primary"
							disabled={
								busy ||
								locked ||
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
							<RotateCw />
							Save &amp; rerun
						</button>
					)}
				</div>
				{cloud?.error && <p className="warn">{cloud.error}</p>}
				{cloud?.sourceCode && (
					<>
						<div className="editor">
							<div className="lines" aria-hidden="true">
								{sourceCode
									.split("\n")
									.map((_, i) => i + 1)
									.map((n) => (
										<div key={n} className={n === target ? "target" : ""}>
											{n}
										</div>
									))}
							</div>
							<textarea
								ref={editor}
								onScroll={(e) => {
									const gutter = e.currentTarget.previousElementSibling;
									if (gutter) gutter.scrollTop = e.currentTarget.scrollTop;
								}}
								id="source"
								aria-label="Source code"
								style={{
									backgroundPositionY: target
										? `${(target - 1) * 22}px`
										: "-22px",
								}}
								wrap="off"
								spellCheck={false}
								rows={16}
								value={sourceCode}
								readOnly={busy || locked || phase !== "ready"}
								onChange={(e) => setDraft(e.target.value)}
							/>
						</div>
						{cloud.testPassed !== undefined && (
							<pre className={cloud.testPassed ? "pass" : "warn"}>
								{cloud.testPassed ? (
									<>
										<CheckCircle2 />
										Passed
									</>
								) : (
									<>
										<XCircle />
										Failed
									</>
								)}
								{cloud.testOutput &&
									`
${cloud.testOutput}`}
							</pre>
						)}
					</>
				)}
			</section>
			<footer>Pinned demo · local edits stay local</footer>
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
		<Unavailable />
	),
);
