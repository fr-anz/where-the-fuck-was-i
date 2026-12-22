import { createServer } from "node:http";
import { once } from "node:events";
import { it, expect } from "vitest";
import { transcribeClip } from "../../convex/assemblyai";

const clip = new Uint8Array([0, 255, 39, 42]).buffer;
it.each(["completed", "error", "timeout", "500"])(
	"AssemblyAI HTTP flow · %s",
	async (outcome) => {
		const calls: string[] = [];
		const bodies: Buffer[] = [];
		const server = createServer(async (req, res) => {
			calls.push(`${req.method} ${req.url} ${req.headers.authorization}`);
			const chunks: Buffer[] = [];
			for await (const part of req) chunks.push(part);
			bodies.push(Buffer.concat(chunks));
			if (outcome === "500" && calls.length === 4) {
				res.writeHead(500).end();
				return;
			}
			const responses = [
				{ upload_url: "https://audio.example/clip" },
				{ id: "chosen" },
				{ status: "processing" },
				{ status: outcome, text: "Round later", error: "Bad audio" },
			];
			res.end(JSON.stringify(responses[calls.length - 1]));
		});
		server.listen(0, "127.0.0.1");
		await once(server, "listening");
		try {
			const address = server.address();
			if (!address || typeof address === "string") throw Error("Missing port");
			const task = transcribeClip(clip, "fixture", {
				baseUrl: `http://127.0.0.1:${address.port}/v2`,
				pollIntervalMs: 1,
				maxAttempts: 2,
			});
			if (outcome === "completed")
				expect(await task).toEqual({ text: "Round later" });
			else
				await expect(task).rejects.toThrow(
					outcome === "error"
						? "Bad audio"
						: outcome === "500"
							? "failed (500)"
							: "timed out",
				);
			expect(calls).toEqual([
				"POST /v2/upload fixture",
				"POST /v2/transcript fixture",
				"GET /v2/transcript/chosen fixture",
				"GET /v2/transcript/chosen fixture",
			]);
			expect(bodies[0]).toEqual(Buffer.from(clip));
			expect(JSON.parse(bodies[1].toString())).toEqual({
				audio_url: "https://audio.example/clip",
			});
		} finally {
			server.close();
		}
	},
);
it("rejects invalid credentials and sizes before upload", async () => {
	await expect(transcribeClip(clip, undefined)).rejects.toThrow("key");
	for (const size of [0, 10 * 1024 * 1024 + 1])
		await expect(
			transcribeClip(new ArrayBuffer(size), "fixture"),
		).rejects.toThrow("10 MB");
});
