export async function transcribeClip(
	clip: ArrayBuffer,
	key: string | undefined,
	{
		baseUrl = "https://api.assemblyai.com/v2",
		pollIntervalMs = 1000,
		maxAttempts = 90,
	} = {},
) {
	if (!key?.trim()) throw new Error("AssemblyAI key is missing");
	if (!clip.byteLength || clip.byteLength > 10 * 1024 * 1024)
		throw new Error("Choose a nonempty clip up to 10 MB");
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 120000);
	async function request(path: string, body?: ArrayBuffer | string) {
		const response = await fetch(baseUrl + path, {
			method: body ? "POST" : "GET",
			body,
			signal: controller.signal,
			headers: {
				Authorization: key as string,
				...(body
					? {
							"Content-Type":
								typeof body === "string"
									? "application/json"
									: "application/octet-stream",
						}
					: {}),
			},
		});
		if (!response.ok)
			throw new Error(`AssemblyAI request failed (${response.status})`);
		return await response.json();
	}
	try {
		const { upload_url } = await request("/upload", clip);
		if (typeof upload_url !== "string" || !upload_url)
			throw new Error("Missing upload URL");
		const { id } = await request(
			"/transcript",
			JSON.stringify({ audio_url: upload_url }),
		);
		if (typeof id !== "string" || !id) throw new Error("Missing transcript ID");
		for (let i = 0; i < maxAttempts; i++) {
			if (i)
				await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
			const result = await request(`/transcript/${encodeURIComponent(id)}`);
			if (result.status === "error")
				throw new Error(result.error || "Transcription failed");
			if (result.status === "completed") {
				if (typeof result.text !== "string")
					throw new Error("Missing transcript");
				return { text: result.text as string };
			}
		}
		throw new Error("Transcription timed out");
	} finally {
		clearTimeout(timer);
	}
}
