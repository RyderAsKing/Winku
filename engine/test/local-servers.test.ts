// local_servers probing: no network, fetch is injected.
import { expect, test } from "bun:test";
import { localServers } from "../src/runtime.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

test("a running server lists its models; one that refuses is not running", async () => {
	const fetchMock = async (url: string | URL | Request) => {
		if (String(url) === "http://localhost:11434/v1/models") return json({ data: [{ id: "llama3" }, { id: "qwen" }] });
		throw new TypeError("fetch failed: ECONNREFUSED");
	};
	const [ollama, lm] = await localServers({ fetch: fetchMock as typeof fetch });
	expect(ollama).toMatchObject({ name: "Ollama", running: true, downloadUrl: "https://ollama.com/download" });
	expect(ollama.models.map((m) => m.id)).toEqual(["llama3", "qwen"]);
	expect(lm).toMatchObject({ name: "LM Studio", baseUrl: "http://localhost:1234/v1", running: false, models: [], downloadUrl: "https://lmstudio.ai" });
});

test("a non-2xx answer is not running", async () => {
	const results = await localServers({ fetch: (async () => json({ error: "x" }, 500)) as unknown as typeof fetch });
	expect(results.every((s) => !s.running && s.models.length === 0)).toBe(true);
});

test("a server that never answers times out as not running", async () => {
	const hang = ((_url: string, init?: RequestInit) =>
		new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted"))))) as unknown as typeof fetch;
	const started = Date.now();
	const results = await localServers({ fetch: hang, timeoutMs: 50 });
	expect(results.every((s) => !s.running)).toBe(true);
	expect(Date.now() - started).toBeLessThan(1000);
});
