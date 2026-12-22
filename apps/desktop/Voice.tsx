/// <reference types="vite/client" />
import { Mic, Square, Check } from "lucide-react";
import type { Slot } from "@where-the-fuck-was-i/shared";
import { ConvexHttpClient } from "convex/browser";
import { makeFunctionReference } from "convex/server";
import { useEffect, useState, useRef } from "react";
import { reconcile, type VoiceTarget } from "./state";

const url = import.meta.env.VITE_CONVEX_URL;
const action = makeFunctionReference<
	"action",
	{ clip: ArrayBuffer },
	{ text: string }
>("providers:transcribe");

export function Voice({
	visible,
	current,
	slots,
	draft,
	apply,
	busy,
	onRecording,
}: {
	visible: boolean;
	current?: Slot;
	slots: Slot[];
	draft: (s: Slot) => string;
	busy: boolean;
	onRecording: (value: boolean) => void;
	apply: (review: VoiceTarget & { text: string }) => Promise<boolean>;
}) {
	const [clip, setClip] = useState<{ blob: Blob; src: string }>();
	const recorder = useRef<MediaRecorder | null>(null);
	const [phase, setPhase] = useState("idle");
	useEffect(() => onRecording(phase === "recording"), [phase, onRecording]);
	useEffect(() => {
		if (!visible && phase === "recording") {
			recorder.current?.stop();
			setPhase("stopping");
		}
	}, [visible, phase]);
	const [status, setStatus] = useState("");
	const [result, setResult] = useState<{
		target: VoiceTarget;
		text?: string;
	}>();
	useEffect(
		() => () => {
			if (clip) URL.revokeObjectURL(clip.src);
		},
		[clip],
	);
	useEffect(
		() => () => {
			recorder.current?.stream.getTracks().forEach((track) => {
				track.stop();
			});
		},
		[],
	);
	async function record() {
		setPhase("starting");
		setStatus("");
		let stream: MediaStream | undefined;
		try {
			stream = await navigator.mediaDevices.getUserMedia({ audio: true });
			const mic = new MediaRecorder(stream);
			recorder.current = mic;
			const chunks: Blob[] = [];
			mic.ondataavailable = (e) => chunks.push(e.data);
			mic.onerror = () => {
				setStatus("Recording failed.");
				mic.stream.getTracks().forEach((track) => {
					track.stop();
				});
				setPhase("idle");
			};
			mic.onstop = () => {
				mic.stream.getTracks().forEach((track) => {
					track.stop();
				});
				const blob = new Blob(chunks, { type: mic.mimeType });
				if (blob.size) setClip({ blob, src: URL.createObjectURL(blob) });
				else setStatus("No audio captured.");
				setPhase("idle");
			};
			mic.start();
			setPhase("recording");
		} catch {
			stream?.getTracks().forEach((track) => {
				track.stop();
			});
			setPhase("idle");
			setStatus("Microphone unavailable.");
		}
	}
	async function transcribe() {
		if (!clip || !current) return;
		if (clip.blob.size > 10 * 1024 * 1024) {
			setStatus("Clip exceeds 10 MB. ");
			return;
		}
		if (!url || !navigator.onLine) {
			setStatus("Offline or transcription unconfigured.");
			return;
		}
		const target = { id: current.id, note: draft(current) };
		setPhase("sending");
		setStatus("Transcribing…");
		try {
			const { text } = await new ConvexHttpClient(url).action(action, {
				clip: await clip.blob.arrayBuffer(),
			});
			setResult({ target, text });
			setStatus("");
		} catch {
			setResult({ target });
			setStatus(
				"Transcription failed. Your note is unchanged. Retry or keep typing.",
			);
		} finally {
			setPhase("idle");
		}
	}
	const original = slots.find((s) => s.id === result?.target.id);
	const resolution =
		result &&
		reconcile(
			result.target,
			current?.id ?? "",
			original ? draft(original) : "",
			result.text,
		);
	const review = resolution?.review;
	return (
		<section className="history tape">
			{phase === "recording" ? (
				<button
					type="button"
					onClick={() => {
						setPhase("stopping");
						recorder.current?.stop();
					}}
				>
					<Square />
					Stop
				</button>
			) : (
				!clip && (
					<button type="button" disabled={phase !== "idle"} onClick={record}>
						<Mic />
						Record
					</button>
				)
			)}
			{clip && (
				<>
					<audio aria-label="Selected voice clip" controls src={clip.src}>
						<track kind="captions" />
					</audio>
					{!current && <p>Quicksave or choose a slot to transcribe.</p>}
					{!review && (
						<>
							<button
								type="button"
								disabled={!current || phase !== "idle"}
								onClick={transcribe}
							>
								Transcribe
							</button>
							<small>Uploads clip to AssemblyAI</small>
						</>
					)}
					<button
						type="button"
						disabled={phase !== "idle" || busy}
						onClick={() => {
							setClip(undefined);
							setResult(undefined);
							setStatus("");
						}}
					>
						Discard
					</button>
				</>
			)}
			<p role="status">{status}</p>
			{review && (
				<>
					<label>
						Transcript ·{" "}
						{original ? original.title || original.projectRoot : "Deleted slot"}{" "}
						· {original && new Date(original.timestamp).toLocaleString()}
						<textarea
							disabled={busy}
							value={review.text}
							onChange={(e) =>
								setResult({
									target: { id: review.id, note: review.note },
									text: e.target.value,
								})
							}
						/>
					</label>
					{resolution.conflict && (
						<p>
							The slot or note changed. Your edits are intact. Applying replaces
							the original slot’s next move.
						</p>
					)}
					<button
						type="button"
						disabled={!original || busy || !review.text.trim()}
						onClick={async () => {
							if (await apply(review)) {
								setResult(undefined);
								setClip(undefined);
								setStatus("Transcript saved locally.");
							}
						}}
					>
						<Check />
						Apply
					</button>
				</>
			)}
		</section>
	);
}
