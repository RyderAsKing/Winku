// The main window with the bar open, clipped to its window region (?clip, mock.ts), for every
// hair style: the hair must stay whole round the eyes on both sides, the bar's side included.
// One contact sheet per size and state (open-<size>-typing.png, open-<size>-reply.png), with the
// pill against the right and the left screen edge. Start the UI first:  bun run ui:dev
//
//   BASE_URL=http://127.0.0.1:5173 node scripts/appearance-open-shots.mjs
//
// Output: app/.screenshots/appearance/open-*.png
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const baseURL = process.env.BASE_URL || "http://127.0.0.1:5173";
const out = path.join(import.meta.dirname, "..", ".screenshots", "appearance");
await mkdir(out, { recursive: true });

const STYLES = ["tuft", "bangs", "bun", "curly", "spiky", "swept", "sidebangs", "bob", "long", "waves", "ponytail", "pigtails"];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
for (const size of ["small", "large"]) {
	for (const state of ["typing", "reply"]) {
		const tiles = [];
		for (const hair of STYLES) {
			for (const side of ["right", "left"]) {
				await page.goto(`${baseURL}/?clip&size=${size}&hair=${hair}${side === "left" ? "&left" : ""}`);
				const eyes = page.getByRole("button", { name: "Open Winku" });
				await eyes.waitFor();
				await eyes.click();
				const box = page.getByRole("textbox", { name: "Message" });
				await box.waitFor();
				await box.fill("Hello there");
				if (state === "reply") {
					await box.press("Enter");
					await page.locator(".bubbles").first().waitFor();
					await page.waitForTimeout(900);
				} else await page.waitForTimeout(450);
				// The window: the stage plus its room past the pill's outer side.
				const r = await page.locator(".stage").evaluate((el) => {
					const b = el.getBoundingClientRect();
					const cs = getComputedStyle(el);
					return { x: b.x - parseFloat(cs.marginLeft), y: b.y, w: b.width + parseFloat(cs.marginLeft) + parseFloat(cs.marginRight), h: b.height };
				});
				const w = size === "small" ? 460 : 640;
				const h = state === "reply" ? (size === "small" ? 260 : 320) : size === "small" ? 150 : 210;
				const png = await page.screenshot({ clip: { x: side === "right" ? r.x + r.w - w : r.x, y: r.y, width: w, height: h } });
				tiles.push({ label: `${hair} · ${side}`, src: `data:image/png;base64,${png.toString("base64")}` });
			}
		}
		const sheet = await browser.newPage({ viewport: { width: 1400, height: 600 }, deviceScaleFactor: 1 });
		await sheet.setContent(`<body style="margin:0;padding:12px;background:#1d2230;font:13px system-ui;color:#ccd">
			<div style="display:grid;grid-template-columns:repeat(${size === "small" ? 4 : 2},auto);gap:10px">${tiles
				.map((t) => `<figure style="margin:0;text-align:center"><img src="${t.src}" style="display:block;outline:1px dashed #556"><figcaption>${t.label}</figcaption></figure>`)
				.join("")}</div></body>`);
		await sheet.screenshot({ path: path.join(out, `open-${size}-${state}.png`), fullPage: true });
		await sheet.close();
	}
}
await browser.close();
console.log(`saved to ${out}`);
