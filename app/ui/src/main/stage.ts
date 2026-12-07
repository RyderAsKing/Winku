// The main window is a fixed "stage" with the pill in one corner. The bar grows out of the pill
// and the reply bubble sits under it (or over it, low on the screen), both toward the middle of
// the monitor. The UI reports the shapes it draws; on Windows the shell clips the window to them.
import type { EyeSize } from "../lib/settings.ts";
import type { Layout, Shape } from "../lib/shell.ts";

export interface Dims {
	/** The resting pill. Keep in step with `EyeSize::pill` in app/src-tauri/src/window.rs. */
	pillW: number;
	pillH: number;
	/** Eye body size and the distance between eye centres. */
	eye: number;
	spacing: number;
	/** The open bar, and the bubble under it. */
	barW: number;
	/** Bar and bubble while scrolled back through the conversation: wider, to read it. The stage
	 * is this wide all the time, so widening only moves the clip edge. */
	wideW: number;
	/** Tallest the bubble gets before it scrolls; the transcript uses all of it. */
	bubbleMax: number;
	/** Input text size. */
	font: number;
}

export const SIZES: Record<EyeSize, Dims> = {
	small: { pillW: 92, pillH: 56, eye: 20, spacing: 27, barW: 400, wideW: 640, bubbleMax: 360, font: 14 },
	medium: { pillW: 116, pillH: 70, eye: 25, spacing: 33, barW: 480, wideW: 760, bubbleMax: 420, font: 15 },
	large: { pillW: 140, pillH: 84, eye: 30, spacing: 40, barW: 560, wideW: 880, bubbleMax: 480, font: 15 },
};

/** Space between the bar (or pill) and the bubble. */
export const GAP = 8;

/** Floating pills (attachments, and the meter and thinking level while typing) are this tall. */
export const CHIP_H = 32;

/** The strip on the pill's far side (above it, or below when the bubble goes above), where the
 * meter and thinking level float while you type: a row of pills and the gap to the bar. The
 * window keeps it on that side all the time; the shell says whether it is on screen. */
export const STRIP = CHIP_H + 6;

/** The bubble's corner radius; App.svelte's .bubble matches it. */
export const BUBBLE_RADIUS = 18;

export const DEFAULT_LAYOUT: Layout = { alignRight: true, above: false, room: true };

/** `screenW`: the monitor's width. The pill is always on the half the stage grows away from, so a
 * stage no wider than half the monitor stays on it. */
export function dimsFor(size: EyeSize | undefined, screenW = Infinity): Dims {
	const d = SIZES[size ?? "small"] ?? SIZES.small;
	return { ...d, wideW: Math.max(d.barW, Math.min(d.wideW, Math.floor(screenW / 2))) };
}

/** How far the hair reaches round the pill (Settings > Appearance), px (addons.ts `hairReach`):
 * past its `left` and `right` sides, `above` its top edge, and `down` from its top edge (past the
 * pill's height for hair that falls below it). */
export interface HairRoom {
	left: number;
	right: number;
	above: number;
	down: number;
}

export const NO_HAIR: HairRoom = { left: 0, right: 0, above: 0, down: 0 };

/** The strip on the pill's far side, px: `STRIP`, or taller while hair is on, so hair that rises
 * above the pill (or, low on the screen, hair that falls below a pill `pillH` tall) fits in the
 * window. The other way the hair has the bubble's room: below the pill it falls behind the
 * bubble, and above it, it is drawn over the bubble's corner (`hairNotch`). */
export function stripFor(layout: Pick<Layout, "above">, room: HairRoom = NO_HAIR, pillH = 0): number {
	return Math.max(STRIP, Math.ceil(layout.above ? room.down - pillH : room.above));
}

/** The corner of a bubble above the bar (low on the screen) that the hair over the eyes covers,
 * px: `w` in from the bubble's eyes-side edge (the eyes' box and the hair past its inner side),
 * `h` up from its bottom edge. The hair is drawn over that corner, so what sits next to the bar
 * keeps clear of it. Zero with the bubble below or no hair. The eyes sit at the bottom of a bar
 * `headH` tall, so a bar taller than the pill already holds that much of the hair. From the room
 * kept for the hair, drawn or not, so nothing moves when the hair shows or hides. */
export function hairNotch(layout: Pick<Layout, "above" | "alignRight">, room: HairRoom, d: Pick<Dims, "pillW" | "pillH">, headH: number): { w: number; h: number } {
	const h = layout.above ? Math.ceil(room.above - Math.max(0, headH - d.pillH) - GAP) : 0;
	if (h <= 0) return { w: 0, h: 0 };
	return { w: d.pillW + Math.ceil(layout.alignRight ? room.left : room.right), h };
}

/** The stage's room past the pill's outer side, px: what the hair needs past either side, so the
 * pill can sit against either screen edge. The inner side is the stage itself. */
export function sideFor(room: HairRoom = NO_HAIR): number {
	return Math.ceil(Math.max(room.left, room.right));
}

/** The stage: `wideW` wide plus the room past the pill's outer side, and the strip, pill, gap and
 * bubble tall. */
export function stageSize(d: Dims, strip = STRIP, side = 0): { w: number; h: number } {
	return { w: d.wideW + side, h: strip + d.pillH + GAP + d.bubbleMax };
}

/** Why the bar and bubble are Wide (GLOSSARY.md): reading back through the thread, or showing a
 * visual in the reply bubble or the transcript. */
export type WideReason = "browsing" | "visual" | "transcript";

/** The reasons the bar and bubble are Wide right now; none means their usual width.
 * `browsing`: scrolled back through the thread over the reply bubble (not the transcript).
 * `visual`: the reply bubble holds a visual.
 * `transcript`: the transcript holds a visual, so it looks the same there as in the reply bubble. */
export function wideReasons(now: { browsing: boolean; visual: boolean; transcriptVisual?: boolean }): WideReason[] {
	const reasons: WideReason[] = [];
	if (now.browsing) reasons.push("browsing");
	if (now.visual) reasons.push("visual");
	if (now.transcriptVisual) reasons.push("transcript");
	return reasons;
}

/** The bar and bubble's width: Wide for any reason, else the bar's usual width. */
export function barWidth(d: Dims, reasons: readonly WideReason[]): number {
	return reasons.length > 0 ? d.wideW : d.barW;
}

/** Lines of a message the bar grows to show before the message box scrolls. */
export const INPUT_LINES = 4;

/** Space above and below the message box in a bar that has grown past the pill's height. */
export const INPUT_PAD = 12;

/** The bar's height for message-box content `inputH` tall: the pill's, or more for a long message. */
export function headHeight(d: Dims, inputH: number): number {
	return Math.max(d.pillH, Math.ceil(inputH) + 2 * INPUT_PAD);
}

/** What is drawn besides the head. `bubbleH`: the bubble column's height, 0 when none.
 * `headRoom`: the height to outline for the head, more than `headH` while a bar that is getting
 * shorter is still drawn taller. `bubbleW`: the bubble's width, `wideW` while scrolled back.
 * `stripW`: the floating meter's width in the strip, 0 when it isn't there. */
export interface Drawn {
	headW: number;
	headH: number;
	bubbleH: number;
	headRoom?: number;
	bubbleW?: number;
	stripW?: number;
	/** How far the drawn hair reaches around the pill, px; none while it isn't drawn (Hair.svelte). */
	hair?: HairRoom;
	/** The room kept around the pill while hair is on, drawn or not (`stripFor`, `sideFor`). */
	hairRoom?: HairRoom;
	/** How far the beard hangs below the pill, 0 while it isn't drawn (FaceParts.svelte). */
	beardH?: number;
}

/** The head (pill or open bar), the floating meter in the strip and the bubble, in stage
 * coordinates. A bar taller than the pill takes its extra height from the bubble's room. */
export function shapesFor(d: Dims, layout: Layout, { headW, headH, bubbleH, headRoom = headH, bubbleW = d.barW, stripW = 0, hair = NO_HAIR, hairRoom = NO_HAIR, beardH = 0 }: Drawn): Shape[] {
	const strip = stripFor(layout, hairRoom, d.pillH);
	const side = sideFor(hairRoom);
	const stage = stageSize(d, strip, side);
	// Everything hugs the pill's corner, `side` in from the stage's outer edge.
	const x = (w: number) => (layout.alignRight ? stage.w - side - w : side);
	const top = layout.above ? stage.h - strip - headRoom : strip;
	const shapes: Shape[] = [{ x: x(headW), y: top, w: headW, h: headRoom, r: d.pillH / 2 }];
	// The hair round the eyes: the whole drawing, past both sides of the eyes' pill-sized box (over
	// the open bar on its inner side), above and down beside it. The eyes stay in the anchored
	// corner however the bar grows, at the bar's bottom when it grows upward.
	if (hair.above + hair.down > 0) {
		const eyesTop = layout.above ? stage.h - strip - d.pillH : strip;
		shapes.push(hairClip(d, x(d.pillW), eyesTop, hair));
	}
	// The beard hangs a little below the pill's end (less than the gap to the bubble).
	if (beardH > 0) shapes.push({ x: x(d.pillW), y: top + headRoom - 2, w: d.pillW, h: beardH + 2, r: 0 });
	// The strip's pills sit right by the pill, at the strip's near end.
	if (stripW > 0) shapes.push({ x: x(stripW), y: layout.above ? stage.h - CHIP_H - (strip - STRIP) : strip - STRIP, w: stripW, h: CHIP_H, r: CHIP_H / 2 });
	if (bubbleH <= 0) return shapes;
	const h = Math.min(Math.ceil(bubbleH), stage.h - strip - headH - GAP);
	const y = layout.above ? stage.h - strip - headH - GAP - h : strip + headH + GAP;
	shapes.push({ x: x(bubbleW), y, w: bubbleW, h, r: BUBBLE_RADIUS });
	return shapes;
}

/** Auto-collapse (SPEC §3): how long the open bar (or transcript) waits with nothing happening
 * before it folds back to the resting pill, or null when it never does. Seconds outside 5–1800
 * read as the default, 30. */
export function collapseAfter(eyes: { autoCollapse?: boolean; collapseSeconds?: number } | undefined): number | null {
	if (eyes?.autoCollapse === false) return null;
	const s = eyes?.collapseSeconds;
	const seconds = typeof s === "number" && Number.isInteger(s) && s >= 5 && s <= 1800 ? s : 30;
	return seconds * 1000;
}

/** What holds the open bar when its countdown runs out: the countdown starts over instead. */
export interface CollapseHolds {
	busy: boolean;
	speaking: boolean;
	listening: boolean;
	needsConnect: boolean;
	/** The pointer is resting on the bubble. */
	bubbleHeld: boolean;
	/** The message box holds text not sent yet. */
	draft: boolean;
}

export function mayCollapse(h: CollapseHolds): boolean {
	return !(h.busy || h.speaking || h.listening || h.needsConnect || h.bubbleHeld || h.draft);
}

/** How long the auto-collapse fold takes, in ms: slower than closing the bar by hand (190 ms). */
export const AUTO_FOLD_MS = 520;

/** The window region kept for the hair round the eyes' box (`eyesX`, `eyesTop`: its corner in
 * stage px): the whole drawing on both sides, whether the bar is closed or open. */
export function hairClip(d: Pick<Dims, "pillW">, eyesX: number, eyesTop: number, hair: HairRoom): Shape {
	return { x: eyesX - hair.left, y: eyesTop - hair.above, w: d.pillW + hair.left + hair.right, h: hair.above + Math.max(hair.down, 2), r: 0 };
}

/** How long a reply bubble under the resting pill stays after the reply and its speech end.
 * null: it stays until dismissed (`Esc`, or a click elsewhere with the bar open), as a bubble
 * holding a visual does. */
export function bubbleLinger(text: string, held: { visual: boolean }): number | null {
	if (held.visual) return null;
	const words = text.trim() ? text.trim().split(/\s+/).length : 0;
	return Math.min(8000 + words * 120, 30_000);
}
