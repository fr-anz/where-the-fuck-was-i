/// <reference types="vite/client" />
import { handoff } from "@spot/shared";
import { ConvexProvider, ConvexReactClient, useQuery } from "convex/react";
import { makeFunctionReference } from "convex/server";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

function Viewer({ link }: { link: string }) {
	const row = useQuery(makeFunctionReference<"query">("handoffs:read"), {
		link,
	});
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		if (!row) return;
		const timer = setTimeout(
			() => setNow(Date.now()),
			Math.max(0, row.expiresAt - Date.now()),
		);
		return () => clearTimeout(timer);
	}, [row]);
	if (row === undefined) return <p>Loading handoff…</p>;
	const data = handoff.safeParse(row?.payload);
	if (!data.success || row.expiresAt <= now) return <p>Handoff unavailable</p>;
	const { title, nextMove, locations, reviewedExcerpt, demoRevision } =
		data.data;
	return (
		<main>
			<small>{row.claimed ? "Claimed" : "Available"}</small>
			<h1>{title}</h1>
			<h2>Next Move</h2>
			<p>{nextMove}</p>
			{locations.map((l) => (
				<p key={`${l.path}:${l.line}`}>
					{l.path}:{l.line}
				</p>
			))}
			<blockquote>{reviewedExcerpt}</blockquote>
			<code>{demoRevision}</code>
			<p>Local edits stay on the original machine.</p>
		</main>
	);
}
const url = import.meta.env.VITE_CONVEX_URL;
const link = location.hash.slice(1);
createRoot(document.getElementById("root") as HTMLElement).render(
	url && link ? (
		<ConvexProvider client={new ConvexReactClient(url)}>
			<Viewer link={link} />
		</ConvexProvider>
	) : (
		<p>Open a handoff link on a configured viewer.</p>
	),
);
