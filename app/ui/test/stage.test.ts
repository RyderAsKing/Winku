import { expect, test } from "bun:test";
import { AUTO_FOLD_MS, BUBBLE_RADIUS, barWidth, bubbleLinger, CHIP_H, collapseAfter, dimsFor, GAP, hairNotch, mayCollapse, NO_HAIR, SIZES, STRIP, shapesFor, stageSize, wideReasons } from "../src/main/stage.ts";
import { hairReach } from "../src/lib/eyes/addons.ts";

const small = SIZES.small;
const rightBelow = { alignRight: true, above: false };

test("the stage fits the strip, the widened bar and the tallest bubble", () => {
	expect(stageSize(small)).toEqual({ w: 640, h: STRIP + 56 + GAP + 360 });
});

test("the widened bar is at most half the monitor, and never narrower than the bar", () => {
	expect(dimsFor("small", 1920).wideW).toBe(640);
	expect(dimsFor("medium", 1366).wideW).toBe(683);
	expect(dimsFor("large", 800).wideW).toBe(560);
});

test("a resting pill on the right sits in the stage's top-right corner, under the strip", () => {
	expect(shapesFor(small, rightBelow, { headW: small.pillW, headH: small.pillH, bubbleH: 0 })).toEqual([{ x: 548, y: STRIP, w: 92, h: 56, r: 28 }]);
});

test("the bubble hangs under the bar, or over it low on the screen", () => {
	const below = shapesFor(small, { alignRight: false, above: false }, { headW: small.barW, headH: small.pillH, bubbleH: 120 });
	expect(below).toEqual([
		{ x: 0, y: STRIP, w: 400, h: 56, r: 28 },
		{ x: 0, y: STRIP + 56 + GAP, w: 400, h: 120, r: BUBBLE_RADIUS },
	]);
	const above = shapesFor(small, { alignRight: true, above: true }, { headW: small.pillW, headH: small.pillH, bubbleH: 120 });
	const stage = stageSize(small);
	expect(above[0]).toEqual({ x: 548, y: stage.h - STRIP - 56, w: 92, h: 56, r: 28 });
	expect(above[1]).toEqual({ x: 240, y: stage.h - STRIP - 56 - GAP - 120, w: 400, h: 120, r: BUBBLE_RADIUS });
});

test("scrolled back, the bubble is the wide width, still growing from the eyes' side", () => {
	const right = shapesFor(small, rightBelow, { headW: small.wideW, headH: small.pillH, bubbleH: 300, bubbleW: small.wideW });
	expect(right[1]).toEqual({ x: 0, y: STRIP + 56 + GAP, w: 640, h: 300, r: BUBBLE_RADIUS });
});

test("the floating meter sits in the strip on the pill's far side, at the eyes' end", () => {
	const top = shapesFor(small, rightBelow, { headW: small.barW, headH: small.pillH, bubbleH: 0, stripW: 150 });
	expect(top[1]).toEqual({ x: 640 - 150, y: 0, w: 150, h: CHIP_H, r: CHIP_H / 2 });
	const low = shapesFor(small, { alignRight: false, above: true }, { headW: small.barW, headH: small.pillH, bubbleH: 0, stripW: 150 });
	expect(low[1]).toEqual({ x: 0, y: stageSize(small).h - CHIP_H, w: 150, h: CHIP_H, r: CHIP_H / 2 });
});

test("a long bubble is capped at the stage, where it scrolls", () => {
	const [, bubble] = shapesFor(small, rightBelow, { headW: small.barW, headH: small.pillH, bubbleH: 2000 });
	expect(bubble?.h).toBe(small.bubbleMax);
});

test("a bubble under the resting pill lingers longer for longer replies, within limits", () => {
	const plain = { visual: false };
	expect(bubbleLinger("", plain)).toBe(8000);
	expect(bubbleLinger("one two three", plain)).toBe(8360);
	expect(bubbleLinger("word ".repeat(1000), plain)).toBe(30_000);
});

test("the bar and bubble are Wide only while there is a reason", () => {
	const d = dimsFor("medium", 1920);
	expect(wideReasons({ browsing: false, visual: false })).toEqual([]);
	expect(barWidth(d, wideReasons({ browsing: false, visual: false }))).toBe(d.barW);
	expect(wideReasons({ browsing: true, visual: false })).toEqual(["browsing"]);
	expect(barWidth(d, wideReasons({ browsing: true, visual: false }))).toBe(d.wideW);
});

test("a bubble holding a visual makes the bar and bubble Wide", () => {
	const d = dimsFor("small", 1920);
	expect(wideReasons({ browsing: false, visual: true })).toEqual(["visual"]);
	expect(barWidth(d, wideReasons({ browsing: false, visual: true }))).toBe(640);
	expect(wideReasons({ browsing: true, visual: true })).toEqual(["browsing", "visual"]);
});

test("the transcript holding a visual makes the bar and bubble Wide", () => {
	const d = dimsFor("small", 1920);
	expect(wideReasons({ browsing: false, visual: false, transcriptVisual: true })).toEqual(["transcript"]);
	expect(barWidth(d, wideReasons({ browsing: false, visual: false, transcriptVisual: true }))).toBe(640);
	expect(barWidth(d, wideReasons({ browsing: false, visual: false, transcriptVisual: false }))).toBe(d.barW);
});

test("a bubble holding a visual doesn't time out", () => {
	expect(bubbleLinger("Here is the chart.", { visual: true })).toBeNull();
	expect(bubbleLinger("Here is the chart.", { visual: false })).toBe(8480);
});

test("a visual's wide bubble opens under the resting pill, growing from the eyes' side, and stays until dismissed", () => {
	const d = dimsFor("small", 1920);
	// The pill stays pill-sized (a scheduled run doesn't open the bar); only the bubble is Wide.
	const reasons = wideReasons({ browsing: false, visual: true });
	const [pill, bubble] = shapesFor(d, rightBelow, { headW: d.pillW, headH: d.pillH, bubbleH: 200, bubbleW: barWidth(d, reasons) });
	expect(pill).toEqual({ x: 640 - 92, y: STRIP, w: 92, h: 56, r: 28 });
	expect(bubble).toEqual({ x: 0, y: STRIP + 56 + GAP, w: 640, h: 200, r: BUBBLE_RADIUS });
	expect(bubbleLinger("Your build finished.", { visual: true })).toBeNull();
});

test("auto-collapse waits the set seconds, 30 by default, and never when off", () => {
	expect(collapseAfter(undefined)).toBe(30_000);
	expect(collapseAfter({ autoCollapse: true, collapseSeconds: 180 })).toBe(180_000);
	expect(collapseAfter({ autoCollapse: true, collapseSeconds: 5 })).toBe(5_000);
	expect(collapseAfter({ autoCollapse: true, collapseSeconds: 1800 })).toBe(1_800_000);
	expect(collapseAfter({ autoCollapse: false, collapseSeconds: 30 })).toBeNull();
	// Out of range or missing reads as the default.
	for (const s of [0, 4, 1801, 2.5, Number.NaN]) expect(collapseAfter({ autoCollapse: true, collapseSeconds: s })).toBe(30_000);
	expect(collapseAfter({})).toBe(30_000);
});

test("auto-collapse never folds mid-reply, while talking or speaking, or with unsent text", () => {
	const quiet = { busy: false, speaking: false, listening: false, needsConnect: false, bubbleHeld: false, draft: false };
	expect(mayCollapse(quiet)).toBe(true);
	for (const hold of Object.keys(quiet) as (keyof typeof quiet)[]) expect(mayCollapse({ ...quiet, [hold]: true })).toBe(false);
});

test("the auto-collapse fold is slower than closing the bar by hand", () => {
	expect(AUTO_FOLD_MS).toBeGreaterThan(240);
});

test("low on the screen, the hair over the eyes covers the corner of the bubble above by the eyes", () => {
	const room = hairReach("bun", small.pillW);
	expect(room.above).toBeGreaterThan(GAP);
	// Past the gap, as far up as the hair rises; the eyes' box and the hair past its inner side.
	expect(hairNotch({ above: true, alignRight: true }, room, small, small.pillH)).toEqual({ w: small.pillW + room.left, h: room.above - GAP });
	expect(hairNotch({ above: true, alignRight: false }, room, small, small.pillH)).toEqual({ w: small.pillW + room.right, h: room.above - GAP });
});

test("the hair's corner shrinks as the bar grows taller, and is none under the bar or with no hair", () => {
	const room = hairReach("bun", small.pillW);
	const low = { above: true, alignRight: true };
	expect(hairNotch(low, room, small, small.pillH + 10).h).toBe(room.above - GAP - 10);
	expect(hairNotch(low, room, small, small.pillH + room.above)).toEqual({ w: 0, h: 0 });
	expect(hairNotch({ above: false, alignRight: true }, room, small, small.pillH)).toEqual({ w: 0, h: 0 });
	expect(hairNotch(low, NO_HAIR, small, small.pillH)).toEqual({ w: 0, h: 0 });
});

test("low on the screen, the bubble above keeps its usual gap to the bar while hair is on", () => {
	const room = hairReach("bun", small.pillW);
	const low = { alignRight: true, above: true };
	const bare = shapesFor(small, low, { headW: small.barW, headH: small.pillH, bubbleH: 120, hairRoom: room }).at(-1);
	const [head, , bubble] = shapesFor(small, low, { headW: small.barW, headH: small.pillH, bubbleH: 120, hair: room, hairRoom: room });
	expect(bubble).toEqual(bare);
	expect(head.y - (bubble.y + bubble.h)).toBe(GAP);
});
