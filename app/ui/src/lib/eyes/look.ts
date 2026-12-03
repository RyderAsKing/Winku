// What the eyes look like in each state. Design reference: docs/research/eyes-prototype.js.
import type { Mood, ThinkingLevel } from "../../../../../engine/src/protocol.ts";
import { SPIN_AT, STEAM_AT, UNEVEN_AT } from "./pressure.ts";

export type EyeState =
	| "idle"
	| "listening"
	| "thinking"
	| "speaking"
	| "happy"
	| "hearts"
	| "sad"
	| "surprised"
	| "pondering"
	| "curious"
	| "confused"
	| "proud"
	| "excited"
	| "annoyed"
	| "embarrassed"
	| "bored"
	| "wink"
	| "angry"
	| "scared"
	| "disgusted"
	| "sorry"
	| "grateful"
	| "calm"
	| "laughing"
	| "amazed"
	| "determined"
	| "nervous"
	| "sympathetic"
	| "disappointed"
	| "frustrated"
	| "dizzy"
	| "sleepy"
	| "squint"
	| "error"
	| "cleared"
	| "sleeping"
	| "drawing"
	/** The pointer rests on the pill (Settings > Eyes > Motion > Hover). */
	| "hover"
	/** Shaking the mouse, pressure 0.15–0.4 (Confusion): startled, jiggling side to side. */
	| "rattled"
	/** Pressure 0.4–0.7: lids squeezed with effort, inner brows up, the gaze circling. */
	| "reeling"
	/** Pressure over 0.7: spiral eyes, and steam in the dot field. */
	| "overloaded"
	/** Just after the puff from a big build-up: the spirals slow and fade for about a second. */
	| "dazed"
	/** The pressure was let off: a relieved, half-closed look. */
	| "relieved"
	/** Relieved after a big build-up: also a sweat drop that gets wiped away. */
	| "relievedSweat";

/** The shake stages, in order: both eyes always the same size and moving together. */
export const SHAKE_STATES = ["rattled", "reeling", "overloaded", "dazed", "relieved", "relievedSweat"] as const satisfies readonly EyeState[];

/** Short looks shown after a reply finishes. */
export type MoodLook =
	| "happy"
	| "hearts"
	| "sad"
	| "surprised"
	| "pondering"
	| "curious"
	| "confused"
	| "proud"
	| "excited"
	| "annoyed"
	| "embarrassed"
	| "bored"
	| "wink"
	| "angry"
	| "scared"
	| "disgusted"
	| "sorry"
	| "grateful"
	| "calm"
	| "laughing"
	| "amazed"
	| "determined"
	| "nervous"
	| "sympathetic"
	| "disappointed"
	| "frustrated"
	| "dizzy"
	| "sleepy";

/** Every mood look, for tests and the gallery. */
export const MOOD_LOOKS: readonly MoodLook[] = ["happy", "hearts", "sad", "surprised", "pondering", "curious", "confused", "proud", "excited", "annoyed", "embarrassed", "bored", "wink", "angry", "scared", "disgusted", "sorry", "grateful", "calm", "laughing", "amazed", "determined", "nervous", "sympathetic", "disappointed", "frustrated", "dizzy", "sleepy"];

export type EyeShape = "rect" | "arc" | "heart" | "crescent" | "spiral";

/** Resting tint by thinking level (SPEC §4). State colours take over during activity. */
export const TINTS: Record<ThinkingLevel, string> = {
	off: "#C4FFE8",
	minimal: "#A8FBEA",
	low: "#86F3F2",
	medium: "#5EF6F0",
	high: "#3CC6FF",
	xhigh: "#5A9CFF",
	max: "#7C7CFF",
};

const STATE_COLOURS: Partial<Record<EyeState, string>> = {
	listening: "#4CFFE3",
	thinking: "#FFD56A",
	speaking: "#C9B8FF",
	error: "#FF8B82",
	cleared: "#E7FFFB",
	sleeping: "#8ED8D3",
	drawing: "#C8F27A",
	// A few feelings have a colour of their own; the rest keep the resting tint.
	angry: "#FF6F61",
	disgusted: "#B5DC6A",
	calm: "#A9F0D6",
	dizzy: "#D9B8FF",
	overloaded: "#D9B8FF",
	dazed: "#D9B8FF",
};


export interface Look {
	colour: string;
	shape: EyeShape;
	/** Per-eye shape, [left, right], when the eyes differ (a wink); else `shape` for both. */
	shapes?: [EyeShape, EyeShape];
	/** Eye scale relative to the resting size. */
	scale: number;
	/** Per-eye scale, [left, right], when the eyes differ (Drawing's magnifier); else `scale` for both. */
	scales?: [number, number];
	/** Whole-pair rotation in degrees. */
	tilt: number;
	/** Per-eye rotation in degrees: [left, right]. */
	slant: [number, number];
	/** Gaze offset in eye-size units. */
	gaze: [number, number];
	/** Fraction of the eye height kept visible (error squints). */
	open: number;
	blush: boolean;
	ring: boolean;
	tear: boolean;
	/** A bead of sweat beside one eye (scared, nervous, frustrated, relieved after a hard shake). */
	sweat: boolean;
	/** Opacity of the glow behind the eye body. */
	glow: number;
	/** Continuous loop, only while the bar is showing and motion is allowed. */
	loop: "none" | "pulse" | "bounce" | "plot";
}

/** `hover` scales the hover look (Settings > Eyes > Motion > Hover intensity, 1 = as designed). */
export function lookFor(state: EyeState, tint: string, hover = 1): Look {
	const base: Look = {
		colour: STATE_COLOURS[state] ?? tint,
		shape: "rect",
		scale: 1,
		tilt: 0,
		slant: [0, 0],
		gaze: [0, 0],
		open: 1,
		blush: false,
		ring: false,
		tear: false,
		sweat: false,
		glow: 0.9,
		loop: "none",
	};
	switch (state) {
		case "listening":
			return { ...base, scale: 1.12, ring: true, loop: "pulse" };
		case "thinking":
			return { ...base, tilt: -13, slant: [-4, 6], gaze: [0.12, -0.13] };
		case "speaking":
			return { ...base, loop: "bounce" };
		case "happy":
			return { ...base, shape: "arc", blush: true };
		case "hearts":
			return { ...base, shape: "heart", blush: true };
		case "sad":
			// Outer corners droop: the opposite slant to the error frown, no colour change.
			return { ...base, slant: [12, -12], gaze: [0, 0.1], open: 0.82 };
		case "surprised":
			return { ...base, scale: 1.16, gaze: [0, -0.06] };
		case "pondering":
			// The thinking pose in the resting tint, for a reply that ends on an open question.
			return { ...base, tilt: -9, gaze: [0.1, -0.11] };
		case "curious":
			// A head tilt with a slightly bigger eye on the side it leans toward.
			return { ...base, tilt: 9, scales: [1.03, 1.14], gaze: [0.14, -0.1] };
		case "confused":
			return { ...base, tilt: -6, scales: [0.92, 1.14], slant: [8, -5], gaze: [-0.08, -0.04] };
		case "proud":
			return { ...base, open: 0.62, slant: [-4, 4], gaze: [0, -0.12], blush: true };
		case "excited":
			return { ...base, scale: 1.18, gaze: [0, -0.08], blush: true, loop: "bounce" };
		case "annoyed":
			return { ...base, open: 0.5, slant: [-12, 12], gaze: [0.14, 0.02] };
		case "embarrassed":
			return { ...base, open: 0.7, slant: [6, -6], gaze: [-0.13, 0.12], blush: true };
		case "bored":
			return { ...base, open: 0.45, gaze: [0.06, 0.1] };
		case "wink":
			return { ...base, shapes: ["rect", "arc"], blush: true, gaze: [0, -0.02] };
		case "angry":
			// Stronger than annoyed: lids pressed low, steep inward slant, glaring dead ahead, red.
			return { ...base, scale: 1.04, open: 0.42, slant: [-20, 20], gaze: [0, 0.03], glow: 1 };
		case "scared":
			// Wide eyes, brows up, a glance up and away, a bead of sweat; a ring of alarm.
			return { ...base, scale: 1.2, slant: [10, -10], gaze: [-0.06, -0.12], ring: true, sweat: true };
		case "disgusted":
			// A wrinkled nose: one eye squashed, one half shut, the pair turned away; green.
			return { ...base, tilt: 7, scales: [0.88, 1.02], open: 0.58, slant: [-10, 8], gaze: [-0.14, 0.06] };
		case "sorry":
			// Apologetic: brows up in the middle, eyes lowered, a tear and a glance down.
			return { ...base, scale: 0.97, tilt: 4, open: 0.74, slant: [15, -15], gaze: [0, 0.15], tear: true };
		case "grateful":
			// Soft closed arcs, a gentle bow of the head, blush and a warm ring.
			return { ...base, shape: "arc", scale: 1.04, tilt: -7, gaze: [0, 0.04], blush: true, ring: true };
		case "calm":
			// Peaceful: a soft closed-eye smile (arcs), faint blush, dim and green-teal; not Sleeping's flat lines.
			return { ...base, shape: "arc", scale: 1.06, gaze: [0, 0.02], blush: true, glow: 0.7 };
		case "laughing":
			// Squeezed-shut arcs, tilted back, bouncing.
			return { ...base, shape: "arc", scale: 1.14, tilt: 6, gaze: [0, -0.04], blush: true, loop: "bounce" };
		case "amazed":
			// Awe: huge eyes, gaze up, a ring, extra glow.
			return { ...base, scale: 1.26, gaze: [0, -0.14], ring: true, glow: 1 };
		case "determined":
			// Set jaw: firm angled brows, eyes wide open, gaze straight ahead, a little bigger and bright.
			return { ...base, scale: 1.06, open: 0.85, slant: [-15, 15], gaze: [0, 0], glow: 1 };
		case "nervous":
			// Smaller eyes, brows up, glancing aside, a bead of sweat.
			return { ...base, scale: 0.95, tilt: 3, open: 0.9, slant: [8, -8], gaze: [-0.15, -0.04], sweat: true };
		case "sympathetic":
			// Caring: brows up and in, a soft head tilt toward you, blush.
			return { ...base, scale: 1.04, tilt: 8, open: 0.88, slant: [10, -10], gaze: [0.05, 0.05], blush: true };
		case "disappointed":
			// A long look down and a clear droop at the outer corners, lids only slightly lowered.
			return { ...base, scale: 0.97, open: 0.72, slant: [15, -15], gaze: [0.02, 0.19] };
		case "frustrated":
			// Annoyed and worn out: low lids, the pair tilted, a bead of sweat; both eyes the same size
			// (it plays when the loop guard stops a run, next to the shake looks).
			return { ...base, tilt: 5, open: 0.5, slant: [-15, 15], gaze: [-0.1, 0.1], sweat: true };
		case "dizzy":
			// Spirals for eyes, the pair reeling.
			return { ...base, shape: "spiral", tilt: -8, gaze: [0, 0] };
		case "sleepy":
			// Drowsy but awake: lids sagging, outer corners down, gaze low, glow dimmed.
			return { ...base, open: 0.4, tilt: 3, slant: [5, -5], gaze: [0, 0.1], glow: 0.75 };
		case "squint":
			// An idle micro-emotion: a tiny contented squint.
			return { ...base, open: 0.55, blush: true };
		case "error":
			return { ...base, slant: [-16, 16], gaze: [0, 0.06], open: 0.78, tear: true };
		case "cleared":
			return { ...base, scale: 1.12 };
		case "hover":
			// A touch wider, gaze up, lower lids lifted a little, the glow brighter: a softer happy.
			return { ...base, scale: 1 + 0.08 * hover, gaze: [0, -0.06 * hover], open: 1 - 0.09 * hover, glow: Math.min(1, 0.9 + 0.1 * hover), blush: hover > 0.4 };
		case "rattled":
			// Startled by the jostling: both eyes a little wider, level, jiggling together (Eyes).
			return { ...base, scale: 1.1, gaze: [0, -0.03] };
		case "reeling":
			// Holding on: lids squeezed with effort, inner brows lifted (a worried slant), the gaze
			// circling (Eyes spins both eyes together).
			return { ...base, scale: 1.04, open: 0.74, slant: [11, -11] };
		case "overloaded":
			// Too much: spirals spinning while the pressure holds, steam above (Dots).
			return { ...base, shape: "spiral", scale: 1.06 };
		case "dazed":
			// After the puff: the spirals slow to a stop and fade.
			return { ...base, shape: "spiral", scale: 1.02, glow: 0.6 };
		case "relieved":
			// After the puff: lids half down, a soft smile in the cheeks.
			return { ...base, open: 0.55, slant: [-3, 3], gaze: [0, 0.05], blush: true };
		case "relievedSweat":
			// The relieved look plus a bead of sweat, wiped away a moment later (Eyes.mop).
			return { ...base, open: 0.55, slant: [-3, 3], gaze: [0, 0.05], blush: true, sweat: true };
		case "sleeping":
			return { ...base, shape: "crescent" };
		case "drawing":
			// Writing a visual: one eye grows like a magnifier and the pair follows the point it
			// plots (the plot loop), in lime.
			return { ...base, gaze: [0.06, 0.06], slant: [0, -4], scales: [0.9, 1.2], loop: "plot" };
		default:
			return base;
	}
}

/** The transient look for a finished reply, before the hearts cooldown. */
export function moodLook(mood: Mood | undefined, userSaidThanks: boolean): MoodLook | null {
	switch (mood) {
		case undefined:
			return userSaidThanks ? "hearts" : "happy";
		case "neutral":
			return null;
		case "thinking":
			return "pondering";
		default:
			return mood;
	}
}

/** Hearts are kept rare (SPEC §4): at most once in this long. */
export const HEARTS_COOLDOWN_MS = 15 * 60_000;

export class HeartsGate {
	#last = Number.NEGATIVE_INFINITY;

	/** True if hearts may show now; records the showing. */
	take(now: number): boolean {
		if (now - this.#last < HEARTS_COOLDOWN_MS) return false;
		this.#last = now;
		return true;
	}
}

/** The look after a reply once the hearts cooldown applies: hearts too soon become happy. */
export function afterReply(look: MoodLook | null, hearts: HeartsGate, now: number, tooSoon: MoodLook = "happy"): MoodLook | null {
	if (look === "hearts" && !hearts.take(now)) return tooSoon;
	return look;
}

/**
 * Fallback rules for a reply without a mood tag, from what was said: the user is down (sympathetic)
 * or the reply opens with an apology (sorry). Thanks is handled by `saysThanks`.
 */
export function fallbackLook(userText: string, replyText: string): MoodLook | null {
	if (/^\W*(sorry|apologi[sz]e|i apologi[sz]e|my (mistake|bad|apologies)|oops)\b/i.test(replyText)) return "sorry";
	if (/\b(i['’]?m|i am|feeling|feel)\s+(so |really |very |pretty )?(sad|down|upset|depressed|lonely|anxious|stressed|exhausted|hopeless)\b|\b(bad|rough|awful|terrible) day\b|\bi (failed|got fired|lost my)\b|\bpassed away\b/i.test(userText)) return "sympathetic";
	return null;
}

/** The fallback rule for hearts: the user said thanks. */
export function saysThanks(text: string): boolean {
	return /\b(thanks|thank you|thx|ty|cheers|much appreciated)\b/i.test(text);
}

/** Lids lower gradually once context passes 20%, up to 30% closed at the limit (SPEC §4). */
export function lidFor(contextPercent: number | null): number {
	if (contextPercent === null) return 0;
	return 0.3 * Math.min(1, Math.max(0, (contextPercent - 20) / 80)) ** 1.3;
}

/** The shake stage for a Confusion pressure level (SPEC §4), or null below `UNEVEN_AT`. */
export function shakeLook(pressure: number): "rattled" | "reeling" | "overloaded" | null {
	if (pressure > STEAM_AT) return "overloaded";
	if (pressure >= SPIN_AT) return "reeling";
	if (pressure > UNEVEN_AT) return "rattled";
	return null;
}

/** A long session: this long since the eyes last woke or were left alone for a while. */
export const LONG_SESSION_MS = 3 * 60 * 60_000;

/** Late at night (23:00–05:00 local) or a long session: the eyes get sleepy now and then. */
export function isTired(hour: number, sessionMs: number): boolean {
	return hour >= 23 || hour < 5 || sessionMs >= LONG_SESSION_MS;
}
