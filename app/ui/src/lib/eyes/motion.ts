// How each eye motion is tuned: a switch and multipliers on the built-in behaviour (1 = unchanged).
// Not a setting (SPEC §4: the eyes react to what you do, nothing to switch); the controller and the
// eyes read these so the tuning sits in one place and tests can vary it.

export interface Tune {
	on: boolean;
	/** 0–2: how far or how much. */
	intensity: number;
	/** 0.5–2: higher is faster. */
	speed: number;
	/** 0.25–3: higher is more often. */
	frequency: number;
}

export const MOTIONS = ["blink", "glance", "micro", "pointer", "caret", "hover", "saccade", "highlight", "confusion", "held"] as const;
export type MotionName = (typeof MOTIONS)[number];
export type Motion = Record<MotionName, Tune>;

export const defaultTune = (): Tune => ({ on: true, intensity: 1, speed: 1, frequency: 1 });
export const defaultMotion = (): Motion => Object.fromEntries(MOTIONS.map((m) => [m, defaultTune()])) as Motion;
