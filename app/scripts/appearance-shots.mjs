// Screenshots of every Appearance style (Settings > Appearance, SPEC §4) from the eyes gallery,
// on the browser mock: one picture per row (hair, mustache, beard), on Midnight and Snow, the
// Settings page's three tabs, and the main window clipped to its window region for every hair
// style (window-small.png, window-large.png). Start the UI first:  bun run ui:dev
//
//   node scripts/appearance-shots.mjs [hairhex]
//   BASE_URL=http://127.0.0.1:5173 node scripts/appearance-shots.mjs 3a2720
//
// Output: app/.screenshots/appearance/<part>.png and settings-<tab>.png
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const baseURL = process.env.BASE_URL || "http://127.0.0.1:5173";
const hex = process.argv[2];
const out = path.join(import.meta.dirname, "..", ".screenshots", "appearance");
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
await page.goto(`${baseURL}/eyes.html${hex ? `?hairhex=${hex}` : ""}`);
for (const part of ["hair", "mustache", "beard"]) {
	const row = page.locator(`[data-shot="${part}"]`);
	await row.scrollIntoViewIfNeeded();
	await row.screenshot({ path: path.join(out, `${part}${hex ? `-${hex}` : ""}.png`) });
}

// Settings > Appearance, each tab, with a few parts picked so the preview shows them.
await page.setViewportSize({ width: 860, height: 900 });
await page.goto(`${baseURL}/settings.html?hair=swept&mustache=classic&beard=goatee&lashes=feminine&brows=natural#appearance`);
for (const tab of ["Hair", "Eyes", "Face"]) {
	await page.getByRole("tab", { name: tab }).click();
	await page.waitForTimeout(150);
	await page.locator("main, .content").first().screenshot({ path: path.join(out, `settings-${tab.toLowerCase()}.png`) });
}
// The main window with the window region applied (?clip, mock.ts): every hair style at Small and
// Large, with the pill against the right and the left screen edge. Anything the real window
// would cut off is cut off here too. One contact sheet per size.
const STYLES = ["tuft", "bangs", "bun", "curly", "spiky", "swept", "sidebangs", "bob", "long", "waves", "ponytail", "pigtails"];
await page.setViewportSize({ width: 1400, height: 900 });
for (const size of ["small", "large"]) {
	const tiles = [];
	for (const hair of STYLES) {
		for (const side of ["right", "left"]) {
			await page.goto(`${baseURL}/?clip&size=${size}&hair=${hair}${side === "left" ? "&left" : ""}${hex ? `&hairhex=${hex}` : ""}`);
			await page.getByRole("button", { name: "Open Winku" }).waitFor();
			await page.waitForTimeout(400);
			// The whole window: the stage plus its room past the pill's outer side.
			const box = await page.locator(".stage").evaluate((el) => {
				const r = el.getBoundingClientRect();
				const cs = getComputedStyle(el);
				const side = parseFloat(cs.marginLeft) + parseFloat(cs.marginRight);
				return { x: r.x - parseFloat(cs.marginLeft), y: r.y, w: r.width + side };
			});
			const w = size === "small" ? 150 : 210;
			const clip = { x: side === "right" ? box.x + box.w - w : box.x, y: box.y, width: w, height: size === "small" ? 150 : 210 };
			const png = await page.screenshot({ clip });
			tiles.push({ label: `${hair} · ${side}`, src: `data:image/png;base64,${png.toString("base64")}` });
		}
	}
	const sheet = await browser.newPage({ viewport: { width: 1400, height: 600 }, deviceScaleFactor: 1 });
	await sheet.setContent(`<body style="margin:0;padding:12px;background:#1d2230;font:13px system-ui;color:#ccd">
		<div style="display:grid;grid-template-columns:repeat(8,auto);gap:10px">${tiles
			.map((t) => `<figure style="margin:0;text-align:center"><img src="${t.src}" style="display:block;outline:1px dashed #556"><figcaption>${t.label}</figcaption></figure>`)
			.join("")}</div></body>`);
	await sheet.screenshot({ path: path.join(out, `window-${size}.png`), fullPage: true });
	await sheet.close();
}
await browser.close();
console.log(`saved to ${out}`);
