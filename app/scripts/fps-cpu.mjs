// Measures the CPU the page spends on a continuous dot effect at each frame-rate cap (SPEC §4,
// Settings > Eyes > Motion > Frame rate). A slow mock reply keeps "speaking" (dot columns plus the
// bounce) running while Chrome's Performance.getMetrics is sampled over WINDOW_MS; TaskDuration
// and ScriptDuration are reported as a share of one core, with the frames the page really asked for.
//
//   bun run fps-cpu                 # caps 30, 24, 15 on this checkout
//   FPS_LIST=base bun run fps-cpu   # the uncapped baseline (code from before the cap: `?fps` is ignored)
//   RUNS=3 WINDOW_MS=10000 bun run fps-cpu
//
// Starts its own Vite server unless BASE_URL is set. Needs the mock's `?slow=1` (a long reply).
import path from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";

const WINDOW_MS = Number(process.env.WINDOW_MS ?? 10_000);
const RUNS = Number(process.env.RUNS ?? 2);
const LIST = (process.env.FPS_LIST ?? "30,24,15").split(",").map((s) => s.trim());

let server;
let baseURL = process.env.BASE_URL;
if (!baseURL) {
	server = await createServer({
		configFile: path.resolve(import.meta.dirname, "..", "vite.config.ts"),
		server: { port: 5175, strictPort: false, host: "127.0.0.1" },
		logLevel: "error",
	});
	await server.listen();
	baseURL = server.resolvedUrls.local[0];
}

const browser = await chromium.launch({ headless: true, ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });

async function measure(label) {
	const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
	context.setDefaultTimeout(60000);
	await context.addInitScript(() => {
		window.__frames = 0;
		const raf = window.requestAnimationFrame.bind(window);
		window.requestAnimationFrame = (cb) => raf((t) => (window.__frames++, cb(t)));
	});
	const page = await context.newPage();
	const fps = label === "base" ? "" : `&fps=${label}`;
	await page.goto(`${baseURL}?slow=1${fps}`);
	await page.getByRole("button", { name: "Open Winku" }).click();
	await page.getByRole("textbox", { name: "Message" }).fill("hello");
	await page.keyboard.press("Enter");
	await page.waitForFunction(() => document.querySelector(".eyes[role=img]")?.getAttribute("aria-label") === "Winku is speaking");
	await page.mouse.move(4, 4);
	await page.waitForTimeout(1500); // settle: fade-in
	const cdp = await context.newCDPSession(page);
	await cdp.send("Performance.enable");
	const read = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
	const f0 = await page.evaluate(() => window.__frames);
	const a = await read();
	await page.waitForTimeout(WINDOW_MS);
	const b = await read();
	const f1 = await page.evaluate(() => window.__frames);
	const stillSpeaking = await page.evaluate(() => document.querySelector(".eyes[role=img]")?.getAttribute("aria-label") === "Winku is speaking");
	await context.close();
	const secs = (b.Timestamp - a.Timestamp) || WINDOW_MS / 1000;
	return {
		task: ((b.TaskDuration - a.TaskDuration) / secs) * 100,
		script: ((b.ScriptDuration - a.ScriptDuration) / secs) * 100,
		fps: (f1 - f0) / (WINDOW_MS / 1000),
		stillSpeaking,
	};
}

const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
console.log(`| cap | task CPU (% of a core) | script CPU | frames/s asked for |`);
console.log(`|---|---|---|---|`);
try {
	for (const label of LIST) {
		const runs = [];
		for (let i = 0; i < RUNS; i++) {
			const r = await measure(label);
			if (!r.stillSpeaking) console.error(`(the reply ended before the window closed at cap ${label}; numbers include a quiet tail)`);
			runs.push(r);
		}
		const name = label === "base" ? "uncapped (before)" : `${label} fps`;
		console.log(`| ${name} | ${mean(runs.map((r) => r.task)).toFixed(1)} | ${mean(runs.map((r) => r.script)).toFixed(1)} | ${mean(runs.map((r) => r.fps)).toFixed(0)} |`);
	}
} finally {
	await browser.close();
	await server?.close();
}
