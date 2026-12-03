// The dot field behind the pill's face: a fine grid of dots that lights up with what Winku is
// doing, brightest by the eyes and fading along the bar. At idle it is blank and nothing runs.
// Loops run while the bar shows (the motion budget, SPEC §4); bursts are one-offs that mark an
// event. Everything here is pure: a dot's brightness (0…1) from where it is and when.
//
// A dot is placed by `ax`, how far along the bar it is from the eyes' centre (negative behind
// them), and `ay`, how far above (−) or below (+) their centre, both in px.
import type { EyeState } from "./look.ts";

/** Dot spacing and size, px. */
export const PITCH = 5;
export const DOT = 2.2;

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** How far the dots light up under the message and the meter, against around the eyes. */
export const UNDER_TEXT = 0.2;
/** The most a dot shows (its opacity), and the most under text: kept low enough that muted text
 * over a lit dot still reads at 4.5:1. */
export const MAX_ALPHA = 0.64;

/**
 * How brightly a dot may show at `ax`: in full around the eyes, where there is no text, easing
 * down within a few dots to UNDER_TEXT over the rest of the bar, so the message stays easy to read.
 * `eyes` is half the pill's width: the eyes' box ends there.
 */
export function quiet(ax: number, eyes: number): number {
	const t = clamp((ax - eyes + 6) / 18);
	return 1 - (1 - UNDER_TEXT) * t * t * (3 - 2 * t);
}

/** How far from the eyes' row, px, the bar's top and bottom edges begin: the message never reaches
 * them. */
export const EDGE = 13;

/**
 * How brightly a loop's dot may show. Like `quiet`, except that Drawing's plot shines in full along
 * the bar's top and bottom edges, clear of the message: the one exception (SPEC §4, Dot field).
 */
export function quietFor(loop: DotLoop | null, ax: number, ay: number, eyes: number): number {
	if (loop === "drawing" && Math.abs(ay) > EDGE) return 1;
	return quiet(ax, eyes);
}

/** How long one loop cross-fades into the next, ms (Drawing's entry and exit, SPEC §4). */
export const LOOP_FADE_MS = 600;

/** A dot's opacity for brightness `b` (0…1). */
export function alphaFor(b: number): number {
	return 0.04 + (MAX_ALPHA - 0.04) * b;
}

export interface Field {
	/** The bar's length from the eyes' centre to its far end, px. */
	length: number;
	/** Half the face's height, px. */
	half: number;
	/** Microphone level while listening, 0…1. */
	level: number;
	/** Burst strength, 0…1 (higher thinking levels sweep further and brighter). */
	strength: number;
	/** Half the pill's width: where the eyes' box ends along the bar, px. Defaults to `half`. */
	eyes?: number;
}

export type DotLoop = "listening" | "thinking" | "speaking" | "drawing" | "steam";
export type DotBurst = "happy" | "hearts" | "surprised" | "sad" | "error" | "cleared" | "level" | "calm" | "hover" | "puff" | "laugh" | "sparkle" | "swirl";

export function dotLoopFor(state: EyeState): DotLoop | null {
	return state === "listening" || state === "thinking" || state === "speaking" || state === "drawing" ? state : null;
}

/** The burst when the eyes change to a state, if any. */
export function dotBurstFor(state: EyeState): DotBurst | null {
	switch (state) {
		case "happy":
		case "hearts":
		case "surprised":
		case "sad":
		case "error":
		case "cleared":
		case "hover":
			return state;
		// The puff: on the relieved look, or on the dazed one after a big build-up (whose relieved
		// look that follows then bursts no more).
		case "relieved":
		case "dazed":
		case "angry":
		case "frustrated":
			return "puff";
		case "sorry":
		case "disappointed":
			return "sad";
		case "scared":
		case "nervous":
			return "surprised";
		case "calm":
		case "sympathetic":
		case "sleepy":
			return "calm";
		case "laughing":
			return "laugh";
		case "amazed":
		case "grateful":
			return "sparkle";
		case "dizzy":
			return "swirl";
		default:
			return null;
	}
}

export const BURST_MS: Record<DotBurst, number> = {
	happy: 900,
	hearts: 1200,
	surprised: 520,
	sad: 1500,
	error: 700,
	cleared: 800,
	level: 760,
	calm: 900,
	hover: 1000,
	puff: 600,
	laugh: 900,
	sparkle: 1100,
	swirl: 1400,
};

/** A burst's own colour, or null for the eyes' colour. */
export function burstColour(kind: DotBurst): string | null {
	return kind === "hearts" ? "#FF8AA8" : null;
}

const smooth = (a: number, b: number, n: number) => {
	const t = clamp((n - a) / (b - a));
	return t * t * (3 - 2 * t);
};
/** Brighter by the eyes, fading toward the bar's far end. */
const falloff = (ax: number, f: Field) => clamp(1 - Math.max(0, ax) / Math.max(f.length, 1)) ** 1.4;
/** A soft ring of dots `r` px from the eyes' centre, `w` px thick. */
const ring = (d: number, r: number, w: number) => Math.exp(-(((d - r) / w) ** 2));

/** Some dots a little dimmer than their neighbours, so a lit patch reads as pixels. */
const grain = (ax: number, ay: number) => 0.55 + 0.45 * hash(Math.round(ax / PITCH), Math.round(ay / PITCH));

/** How brightly the resting grid shows while a loop runs: the matrix is on, nearest the eyes. */
export function baseField(ax: number, f: Field): number {
	return 0.5 * falloff(ax, f);
}

/** A repeatable 0…1 per grid cell, so patterns don't flicker at random. */
export function hash(x: number, y: number): number {
	const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
	return s - Math.floor(s);
}

/** Smooth value noise, 0…1. */
export function noise(x: number, y: number): number {
	const ix = Math.floor(x);
	const iy = Math.floor(y);
	const fx = x - ix;
	const fy = y - iy;
	const ux = fx * fx * (3 - 2 * fx);
	const uy = fy * fy * (3 - 2 * fy);
	const a = hash(ix, iy);
	const b = hash(ix + 1, iy);
	const c = hash(ix, iy + 1);
	const d = hash(ix + 1, iy + 1);
	return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** A loop's brightness at time `t` s. */
export function loopField(kind: DotLoop, ax: number, ay: number, t: number, f: Field): number {
	const d = Math.hypot(ax, ay);
	switch (kind) {
		// Hearing you: rings roll out from the eyes, stronger as you speak up.
		case "listening": {
			let b = 0;
			for (let k = 0; k < 3; k++) {
				const r = (t * 46 + k * 34) % 102;
				b = Math.max(b, ring(d, r + 14, 4) * (1 - r / 102));
			}
			return clamp(b * (0.35 + 0.65 * f.level) * falloff(ax, f));
		}
		// Thinking it over: specks drift away from the eyes along the bar, appearing and fading
		// like thoughts.
		case "thinking": {
			const n = noise(ax / 16 - t * 1.1, ay / 10 + t * 0.25);
			return clamp(smooth(0.55, 0.82, n) * falloff(ax, f) * grain(ax, ay));
		}
		// Talking: columns of dots rise and fall like a voice meter.
		case "speaking": {
			const col = Math.round(ax / PITCH);
			const swing = (0.5 + 0.5 * Math.sin(t * 9 + col * 0.7)) * (0.55 + 0.45 * Math.sin(t * 5.3 + col * 1.9));
			const reach = f.half * 0.85 * swing;
			// A quiet column is dark, not a dot on the centre line.
			return reach >= PITCH / 2 && Math.abs(ay) <= reach ? clamp(0.75 * falloff(ax, f) ** 1.6) : 0;
		}
		// Under pressure: steam-like streams of dots rise from above the eyes, more of them as the
		// pressure (`strength`) climbs.
		case "steam": {
			const col = Math.round(ax / PITCH);
			if (ay > -3 || Math.abs(ax) > (f.eyes ?? f.half) || hash(col, 11) > 0.25 + 0.5 * f.strength) return 0;
			const speed = 16 + 24 * hash(col, 5);
			const phase = (t * speed / (f.half * 1.9) + hash(col, 2)) % 1;
			const head = -6 - phase * f.half * 1.9;
			const tail = ay - head;
			return tail >= 0 && tail < 16 ? clamp((1 - tail / 16) * (1 - phase * 0.7) * 0.9 * (0.4 + 0.6 * f.strength)) : 0;
		}
		// Drawing a visual: bars of dots rise from the bottom one after another along the bar, like
		// a chart being plotted, hold a moment, then fade, every 3 s.
		case "drawing": {
			const p = (t % 3) / 3;
			const start = (f.eyes ?? f.half) + 8;
			const end = f.length - 8;
			if (ax < start || ax > end) return 0;
			const slot = 4 * PITCH;
			if ((ax - start) % slot > 2.2 * PITCH) return 0;
			const i = Math.floor((ax - start) / slot);
			const count = Math.max(1, Math.floor((end - start) / slot));
			const grow = clamp((p - (i / count) * 0.6) / 0.08);
			const room = 2 * f.half - 12;
			const tall = Math.min(room, (0.25 + 0.7 * (0.5 + 0.5 * Math.sin(i * 0.9 + 1) * hash(i, 4) + 0.2 * hash(i, 9))) * room);
			const top = f.half - 6 - tall * grow;
			if (grow <= 0 || ay < top || ay > f.half - 6) return 0;
			const fade = p > 0.86 ? 1 - (p - 0.86) / 0.14 : 1;
			return clamp((ay - top < PITCH ? 1 : 0.4) * fade);
		}
	}
}

/** A burst's brightness at progress `p` (0…1). Every burst is dark again at p = 1. */
export function burstField(kind: DotBurst, ax: number, ay: number, p: number, f: Field): number {
	const d = Math.hypot(ax, ay);
	const fade = 1 - p;
	const reach = Math.max(f.length, 60);
	switch (kind) {
		// Pleased: a ring of dots bursts out from the eyes.
		case "happy":
			return clamp(ring(d, p * reach * 0.7, 7) * fade * 1.1);
		// Two rings, in pink.
		case "hearts":
			return clamp(Math.max(ring(d, p * reach * 0.75, 7), ring(d, Math.max(0, p - 0.22) * reach * 0.75, 6)) * fade * 1.1);
		// Letting off the pressure: a quick burst of dots straight up from the eyes.
		case "puff": {
			const head = -(6 + p * f.half * 1.6);
			return clamp(Math.exp(-((ax / 14) ** 2)) * Math.exp(-(((ay - head) / 9) ** 2)) * (1 - p) * 1.3 * grain(ax, ay));
		}
		// Laughing: little bursts of dots hop up from above the eyes, a few at a time, in beats.
		case "laugh": {
			const col = Math.round(ax / PITCH);
			if (Math.abs(ax) > (f.eyes ?? f.half) || ay > -2 || hash(col, 17) > 0.4) return 0;
			const beat = (p * 3 + hash(col, 4) * 0.5) % 1;
			const head = -6 - Math.sin(beat * Math.PI) * f.half * 0.9;
			return Math.abs(ay - head) < PITCH * 1.2 ? clamp((1 - beat) * fade * 1.2) : 0;
		}
		// Awe and thanks: scattered dots around the eyes twinkle on and off.
		case "sparkle": {
			const cell = hash(Math.round(ax / PITCH), Math.round(ay / PITCH));
			if (cell > 0.16 || d < f.half * 0.7 || d > reach * 0.7) return 0;
			const phase = (p * 2 + cell * 6) % 1;
			return clamp(Math.sin(phase * Math.PI) * fade * 1.3);
		}
		// Dizzy: a short arc of dots circles the eyes, going round twice.
		case "swirl": {
			const radius = f.half * 1.4;
			const at = p * Math.PI * 4;
			const diff = Math.atan2(ay, ax) - at;
			const da = Math.abs(Math.atan2(Math.sin(diff), Math.cos(diff)));
			return da < 0.9 ? clamp(Math.exp(-(((d - radius) / 8) ** 2)) * (1 - da / 0.9) * fade * 1.3) : 0;
		}
		// A pointer resting on the pill: one soft ring, fainter than the happy one.
		case "hover":
			return clamp(ring(d, p * reach * 0.55, 8) * fade * 0.5 * f.strength);
		// A start: one quick, tight ring.
		case "surprised":
			return clamp(ring(d, p * 70, 4) * fade * 1.2);
		// Sad: dots drip down and fade.
		case "sad": {
			const col = Math.round(ax / PITCH);
			if (hash(col, 7) > 0.35) return 0;
			const head = -f.half + (p * 1.6 - hash(col, 3) * 0.6) * f.half * 2;
			const tail = head - ay;
			return tail >= 0 && tail < 14 ? clamp((1 - tail / 14) * fade * 0.8 * falloff(ax, f)) : 0;
		}
		// Something broke: rows of dots glitch on and off.
		case "error": {
			const row = Math.round(ay / PITCH);
			const tick = Math.floor(p * 14);
			if (hash(row, tick) > 0.45) return 0;
			const from = hash(row, tick + 9) * reach;
			const span = 20 + hash(tick, row) * 70;
			return ax >= from && ax <= from + span ? clamp(0.8 * fade) : 0;
		}
		// A clean slate: a bright line sweeps away from the eyes and leaves nothing behind.
		case "cleared": {
			const front = p * (reach + 20);
			return clamp(Math.exp(-(((ax - front) / 5) ** 2)) * (1 - p * 0.4));
		}
		// Up a thinking level: the new colour sweeps along the bar with a trail, further and
		// brighter for higher levels.
		case "level": {
			const front = p * (reach * (0.5 + 0.6 * f.strength) + 20);
			if (ax > front) return 0;
			const trail = Math.exp(-(front - ax) / (18 + 40 * f.strength));
			return clamp(trail * (0.7 + 0.5 * f.strength) * (1 - p * p) * 1.5 * grain(ax, ay));
		}
		// Back to the bottom: the dots settle, drawing in toward the eyes and going out.
		case "calm": {
			const front = (1 - p) * reach * 0.6;
			return clamp(Math.exp(-(((d - front) / 10) ** 2)) * 0.45 * Math.sin(Math.PI * p));
		}
	}
}
