// Checks the eyes' motion budget (SPEC §4) in a real browser against the mock shell:
//   - the resting pill may play one-off blinks and glances (and does, within about 15 s), but never
//     an endless loop and never draws frames from script; with "reduce motion" it keeps still;
//   - the open bar runs no endless loop while idle (blinks are one-off timers);
//   - while a reply streams the speaking bounce runs, and it stops once the bar is hidden;
//   - with "reduce motion" nothing loops, even while speaking;
//   - resting the pointer on the pill shows the hover look, and leaving it leaves nothing running;
//   - shaking the pointer rattles the eyes in Lively and leaves nothing running once it is over (nothing at all with reduced motion);
//   - no script draws frames at rest (the dot field behind the face stops when nothing plays);
//   - resting blinks and glances, and the eyes following a moving pointer, cause no layout: each
//     moves its own layer, so the glow is never laid out or repainted for it.
// Starts its own Vite server unless BASE_URL is set.
//
//   bun run motion-check
import path from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";

let server;
let baseURL = process.env.BASE_URL;
if (!baseURL) {
	server = await createServer({
		configFile: path.resolve(import.meta.dirname, "..", "vite.config.ts"),
		server: { port: 5174, strictPort: false, host: "127.0.0.1" },
		logLevel: "error",
	});
	await server.listen();
	baseURL = server.resolvedUrls.local[0];
}

/** Animations currently running on the page, endless ones flagged. */
const running = (page) =>
	page.evaluate(() =>
		document
			.getAnimations()
			.filter((a) => a.playState === "running")
			.map((a) => ({
				name: a.animationName ?? (a.id || a.constructor.name),
				endless: a.effect?.getComputedTiming().iterations === Infinity,
			})),
	);

/** Animation frames the page asks for over `ms`: none means nothing is being drawn by script. */
const frames = (page, ms = 600) =>
	page.evaluate(
		(wait) =>
			new Promise((done) => {
				const before = window.__frames;
				setTimeout(() => done(window.__frames - before), wait);
			}),
		ms,
	);

/** Lit pixels in the dot field behind the face. */
const litDots = (page) =>
	page.evaluate(() => {
		const canvas = document.querySelector("canvas.dots");
		const ctx = canvas?.getContext("2d");
		if (!canvas || !ctx || !canvas.width) return 0;
		const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
		let n = 0;
		for (let i = 3; i < data.length; i += 4) if (data[i] > 0) n++;
		return n;
	});

const failures = [];
function expect(name, ok, detail) {
	console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: ${JSON.stringify(detail)}`}`);
	if (!ok) failures.push(name);
}

async function streamReply(page) {
	await page.getByRole("textbox", { name: "Message" }).fill("hello");
	await page.keyboard.press("Enter");
	await page.waitForFunction(() => document.querySelector(".eyes[role=img]")?.getAttribute("aria-label") === "Winku is speaking");
}

const browser = await chromium.launch({ headless: true, ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });
try {
	for (const [reducedMotion, effects] of [
		["no-preference", "lively"],
		["reduce", "lively"],
	]) {
		// Lively allows one-off timers on the resting pill, except with reduced motion.
		const lively = effects === "lively" && reducedMotion !== "reduce";
		const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion });
		context.setDefaultTimeout(15000);
		// Count every frame callback the page queues (the probe's own don't run through this).
		await context.addInitScript(() => {
			window.__frames = 0;
			const raf = window.requestAnimationFrame.bind(window);
			window.requestAnimationFrame = (cb) => raf((t) => (window.__frames++, cb(t)));
		});
		const page = await context.newPage();
		page.on("pageerror", (e) => console.error("page error:", e.message));
		await page.goto(baseURL);
		const pill = page.getByRole("button", { name: "Open Winku" });
		await pill.waitFor({ timeout: 60000 }); // the first load compiles the UI
		const tag = `${reducedMotion === "reduce" ? " (reduce motion)" : ""} [${effects}]`;

		const cdp = await context.newCDPSession(page);
		await cdp.send("Performance.enable");
		const layouts = async () => (await cdp.send("Performance.getMetrics")).metrics.find((m) => m.name === "LayoutCount")?.value ?? 0;

		await page.waitForTimeout(1200); // let mount transitions finish
		let anims = await running(page);
		if (lively) expect(`resting pill runs no endless loop${tag}`, !anims.some((a) => a.endless), anims);
		else expect(`resting pill runs no animations${tag}`, anims.length === 0, anims);
		let drawn = await frames(page);
		expect(`resting pill draws no frames${tag}`, drawn === 0, drawn);

		const laidOut = await layouts();
		if (lively) {
			// Lively blinks or glances on the resting pill every 5-12 s: one-off animations.
			let seen = false;
			const deadline = Date.now() + 15000;
			while (!seen && Date.now() < deadline) {
				seen = (await running(page)).length > 0;
				if (!seen) await page.waitForTimeout(50);
			}
			expect(`resting pill blinks or glances on its own${tag}`, seen, null);
			expect(`resting pill blink is not endless${tag}`, !(await running(page)).some((a) => a.endless), null);
			await page.waitForTimeout(800); // let it finish
			expect(`resting blinks and glances cause no layout${tag}`, (await layouts()) === laidOut, (await layouts()) - laidOut);
		}

		// Following the pointer: the shell's gaze reports, 20 a second, the pointer circling slowly
		// far from the pill (no shake). The jump, the shine's drift and the gaze ease lay out nothing.
		const sweepFrom = await layouts();
		for (let i = 0; i < 40; i++) {
			await page.evaluate((a) => window.__mockEmit?.("ui", { kind: "gaze", x: Math.round(250 + 300 * Math.cos(a)), y: Math.round(200 + 200 * Math.sin(a)) }), i / 10);
			await page.waitForTimeout(50);
		}
		await page.waitForTimeout(400);
		expect(`following the pointer causes no layout${tag}`, (await layouts()) === sweepFrom, (await layouts()) - sweepFrom);
		await page.waitForTimeout(4500); // the eyes drift back to the middle

		// Hover: the pointer resting on the pill shows the hover look (a still pose
		// and with reduced motion), and once it leaves nothing keeps running.
		const label = () => page.evaluate(() => document.querySelector(".eyes[role=img]")?.getAttribute("aria-label") ?? "");
		await pill.hover();
		await page.waitForFunction(() => document.querySelector(".eyes[role=img]")?.getAttribute("aria-label") === "Winku is hover");
		expect(`hover shows the hover look${tag}`, (await label()) === "Winku is hover", await label());
		await page.waitForTimeout(1500);
		expect(`hovering runs no endless loop${tag}`, !(await running(page)).some((a) => a.endless), null);
		await page.mouse.move(4, 4);
		await page.waitForFunction(() => document.querySelector(".eyes[role=img]")?.getAttribute("aria-label") !== "Winku is hover");
		await page.waitForTimeout(1500);
		anims = await running(page);
		if (lively) expect(`leaving the hover leaves no endless loop${tag}`, !anims.some((a) => a.endless), anims);
		else expect(`leaving the hover leaves no animation${tag}`, anims.length === 0, anims);
		expect(`leaving the hover draws no frames${tag}`, (await frames(page)) === 0, null);

		// Confusion: shaking the pointer (shell events) builds pressure in Lively, and once it stops
		// and calms nothing keeps running. Reduced motion ignores the shake.
		for (let i = 0; i < 30; i++) {
			await page.evaluate((x) => window.__mockEmit?.("ui", { kind: "gaze", x, y: 300 }), i % 2 ? 900 : 200);
			await page.waitForTimeout(50);
		}
		if (lively) {
			expect(`shaking strains the eyes${tag}`, /^Winku is (rattled|reeling|overloaded)$/.test(await label()), await label());
			expect(`the strain wobbles while it lasts${tag}`, (await running(page)).some((a) => a.endless), null);
			await page.waitForFunction(() => !/rattled|reeling|overloaded|dazed|relieved/.test(document.querySelector(".eyes[role=img]")?.getAttribute("aria-label") ?? ""), null, { timeout: 20000 });
			await page.waitForTimeout(1500);
			expect(`after the puff no endless loop is left${tag}`, !(await running(page)).some((a) => a.endless), await running(page));
			expect(`after the puff no frames are drawn${tag}`, (await frames(page)) === 0, null);
		} else {
			expect(`shaking does nothing${tag}`, !/rattled|reeling|overloaded|dazed|relieved/.test(await label()), await label());
			anims = await running(page);
			expect(`shaking starts no animation${tag}`, anims.length === 0, anims);
		}

		await pill.click();
		await page.getByRole("textbox", { name: "Message" }).waitFor();
		await page.mouse.move(4, 4); // the click left the pointer on the pill: let its hover ripple end
		await page.waitForTimeout(1600);
		anims = await running(page);
		expect(`idle bar runs no endless loop${tag}`, !anims.some((a) => a.endless), anims);
		drawn = await frames(page);
		expect(`idle bar draws no frames${tag}`, drawn === 0, drawn);

		await streamReply(page);
		anims = await running(page);
		if (reducedMotion === "reduce") expect(`speaking runs no loop${tag}`, !anims.some((a) => a.endless), anims);
		else expect("speaking runs the bounce while the bar shows", anims.some((a) => a.endless && a.name.endsWith("bounce")), anims);
		const lit = await litDots(page);
		if (reducedMotion === "reduce") expect(`speaking lights no dots${tag}`, lit === 0, lit);
		else expect("speaking lights the dot field", lit > 0, lit);

		// Wait for reply_end: the eyes leave speaking for the after-reply look.
		await page.waitForFunction(() => !/thinking|speaking/.test(document.querySelector(".eyes[role=img]")?.getAttribute("aria-label") ?? ""));
		await page.keyboard.press("Escape");
		await pill.waitFor();
		await page.waitForTimeout(3000); // the happy look after a reply, then back to rest
		anims = await running(page);
		if (lively) expect(`pill has no endless loop after a reply${tag}`, !anims.some((a) => a.endless), anims);
		else expect(`pill is still again after a reply${tag}`, anims.length === 0, anims);
		drawn = await frames(page);
		expect(`pill draws no frames after a reply${tag}`, drawn === 0, drawn);
		await context.close();
	}
} finally {
	await browser.close();
	await server?.close();
}

if (failures.length) {
	console.error(`${failures.length} motion check(s) failed`);
	process.exit(1);
}
