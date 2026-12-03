// Decides what the eyes show. Activity comes from the engine and hotkeys; moods and the
// cleared look are short transients; sleep comes from inactivity.
//
// Motion budget (SPEC §4). Battery saver: continuous loops and idle blinks/glances run only while
// the bar is showing; with the bar hidden or the eyes asleep everything is still, so the resting
// pill costs nothing. Lively (the default) also runs the idle blink, glance and a rare
// micro-emotion on the resting pill, follows the pointer and glances at the caret. All of it
// is one-off timers, never loops, and off while asleep, hidden, under a fullscreen app or with
// reduced motion. One-off reactions (noted, yawn, wipe) always play because they mark events.
import { untrack } from "svelte";
import type { Mood } from "../../../../../engine/src/protocol.ts";
import { gazeToward } from "./gaze.ts";
import { afterReply, type EyeState, HeartsGate, type MoodLook, moodLook } from "./look.ts";

export type Activity = "idle" | "listening" | "thinking" | "speaking" | "drawing" | "error";
type Transient = MoodLook | "cleared" | "squint";
/** A point in window px. */
export type Point = { x: number; y: number };

interface EyeHandle {
	blink(): void;
	glance(): void;
	noted(): void;
	yawn(): void;
	wipe(): void;
	giggle(): void;
	/** Two quick blinks, for the idle micro-emotion. */
	doubleBlink(): void;
	/** Centre of the eyes in window px and the eye size, to aim the caret glance from. */
	centre(): { x: number; y: number; size: number } | null;
}

/** The parts of Settings > Eyes the controller reads. */
export interface EffectSettings {
	effects: "lively" | "saver";
	followPointer: boolean;
	lookAtTyping: boolean;
	hidden: boolean;
}

const SLEEP_AFTER_MS = 10 * 60_000;
/** Tickles this close together add up; the third in a row is hearts. */
const TICKLE_STREAK_MS = 20_000;

/** How long each mood shows after a reply, in ms. */
const MOOD_MS: Record<MoodLook, number> = {
	happy: 2000,
	hearts: 2600,
	sad: 2400,
	surprised: 1600,
	pondering: 2000,
	curious: 2200,
	confused: 2400,
	proud: 2200,
	excited: 2000,
	annoyed: 2200,
	embarrassed: 2400,
	bored: 2600,
	wink: 1500,
};

/** Idle micro-emotions, about once a minute: a curious tilt, a tiny squint or a double blink. */
const MICRO = ["curious", "squint", "double"] as const;
const MICRO_MS = { curious: 1300, squint: 900 };
/** How long the eyes keep looking at the caret, in ms. */
const CARET_GLANCE_MS = 2500;

export class EyeController {
	activity: Activity = $state("idle");
	transient: Transient | null = $state(null);
	sleeping = $state(false);
	barVisible = $state(false);
	reduceMotion = $state(false);
	/** Gaze offset in eye-size units while glancing at the caret. */
	gaze: [number, number] = $state([0, 0]);

	#effects: "lively" | "saver" = $state("lively");
	#hidden = $state(false);
	#fullscreen = $state(false);
	#followPointer = $state(true);
	#lookAtTyping = true;

	readonly state: EyeState = $derived(this.sleeping ? "sleeping" : (this.transient ?? this.activity));
	/** Continuous loops allowed right now. */
	readonly animate: boolean = $derived(this.barVisible && !this.sleeping && !this.reduceMotion);
	/** Files are being dragged over Winku. */
	dragging = $state(false);
	/** Lively effects allowed right now: the setting, eyes shown, no fullscreen app. */
	readonly lively: boolean = $derived(this.#effects === "lively" && !this.#hidden && !this.#fullscreen);
	/**
	 * The eyes may follow the pointer: Lively with "Follow the pointer" on, awake, at rest or
	 * listening, motion allowed, and not glancing at the caret.
	 */
	readonly follows: boolean = $derived(
		this.lively &&
			this.#followPointer &&
			!this.sleeping &&
			!this.reduceMotion &&
			!this.dragging &&
			this.gaze[0] === 0 &&
			this.gaze[1] === 0 &&
			(this.state === "idle" || this.state === "listening"),
	);
	/** The eyes can react at all (not asleep, motion allowed): what the shell is told before it polls. */
	readonly awake: boolean = $derived(!this.sleeping && !this.reduceMotion);

	#handle: EyeHandle | undefined;
	#transientTimer: ReturnType<typeof setTimeout> | undefined;
	#sleepTimer: ReturnType<typeof setTimeout> | undefined;
	#idleTimer: ReturnType<typeof setTimeout> | undefined;
	#microTimer: ReturnType<typeof setTimeout> | undefined;
	#gazeTimer: ReturnType<typeof setTimeout> | undefined;
	#errorTimer: ReturnType<typeof setTimeout> | undefined;
	readonly #hearts = new HeartsGate();
	#tickles: number[] = [];

	constructor() {
		const query = window.matchMedia("(prefers-reduced-motion: reduce)");
		this.reduceMotion = query.matches;
		query.addEventListener("change", (e) => {
			this.reduceMotion = e.matches;
			if (e.matches) this.#resetGaze();
			this.#rearm();
		});
		this.touch();
		this.#rearm();
	}

	attach(handle: EyeHandle | undefined) {
		this.#handle = handle;
	}

	/** Any user interaction: wakes the eyes and restarts the sleep timer. */
	touch() {
		const wasAsleep = this.sleeping;
		this.sleeping = false;
		if (wasAsleep) this.#rearm();
		clearTimeout(this.#sleepTimer);
		this.#sleepTimer = setTimeout(() => {
			if (this.activity === "idle") {
				this.sleeping = true;
				this.#resetGaze();
			}
		}, SLEEP_AFTER_MS);
	}

	setBarVisible(visible: boolean) {
		this.barVisible = visible;
		this.#scheduleIdle();
	}

	/** Applies Settings > Eyes. */
	configure(fx: EffectSettings) {
		// A command, not a reading: callers may run it inside effects, and it reads and writes the
		// eyes' own state, so none of that may subscribe the caller.
		untrack(() => {
			this.#effects = fx.effects;
			this.#hidden = fx.hidden;
			this.#followPointer = fx.followPointer;
			this.#lookAtTyping = fx.lookAtTyping;
			if (!this.lively || !fx.lookAtTyping) this.#resetGaze();
			this.#rearm();
		});
	}

	/** A fullscreen app took or gave back focus (the shell hides the pill then). */
	setFullscreen(on: boolean) {
		this.#fullscreen = on;
		if (on) this.#resetGaze();
		this.#rearm();
	}

	/** The text caret of the app being typed in: a brief glance at it. */
	caretAt(at: Point) {
		if (!this.lively || !this.#lookAtTyping || !this.awake) return;
		this.#aim(at, CARET_GLANCE_MS);
	}

	setActivity(activity: Activity) {
		if (activity !== "idle") this.touch();
		if (activity !== "error") clearTimeout(this.#errorTimer);
		this.activity = activity;
		if (activity !== "idle") this.#clearTransient();
		this.#scheduleIdle();
	}

	/** Errors are shown for a while, then the eyes recover on their own. */
	error() {
		this.setActivity("error");
		this.#errorTimer = setTimeout(() => {
			if (this.activity === "error") this.setActivity("idle");
		}, 6000);
	}

	/**
	 * A reply finished. The mood tag decides the look; without one, the fallback rules are a
	 * short happy look, or hearts when the user said thanks (SPEC §4). `neutral` shows nothing.
	 */
	replyFinished(mood: Mood | undefined, userSaidThanks: boolean, now = Date.now()) {
		this.setActivity("idle");
		const look = afterReply(moodLook(mood, userSaidThanks), this.#hearts, now);
		if (look) this.#flash(look, MOOD_MS[look]);
	}

	cleared() {
		this.touch();
		this.#handle?.wipe();
		this.#flash("cleared", 1600);
	}

	noted() {
		this.#handle?.noted();
	}

	/** Winku sets off toward the pointer: wide eyes for the trip. */
	travelling() {
		this.touch();
		if (this.activity === "idle") this.#flash("surprised", 700);
	}

	/** It got there: a short pleased look. */
	arrived() {
		if (this.activity === "idle") this.#flash("happy", 1100);
	}

	yawn() {
		this.#handle?.yawn();
	}

	/**
	 * A quick rub back and forth over the eyes. Asleep, they wake with a start; at rest they
	 * giggle into happy arcs, and the third tickle in a row is hearts. Busy, they only giggle.
	 */
	tickled(now = Date.now()) {
		const wasAsleep = this.sleeping;
		this.touch();
		this.#handle?.giggle();
		if (wasAsleep) return this.#flash("surprised", 900);
		if (this.activity !== "idle") return;
		this.#tickles = [...this.#tickles.filter((t) => now - t < TICKLE_STREAK_MS), now];
		if (this.#tickles.length >= 3) {
			this.#tickles = [];
			this.#flash("hearts", 2000);
		} else this.#flash("happy", 1400);
	}

	/** Files came over Winku (true) or left or landed (false): wide eyes while they hover. */
	setDragging(over: boolean) {
		if (over === this.dragging) return;
		this.dragging = over;
		if (over) {
			this.touch();
			if (this.activity === "idle") {
				clearTimeout(this.#transientTimer);
				this.transient = "surprised";
			}
		} else if (this.transient === "surprised") this.#clearTransient();
	}

	/** Files landed and were attached: a pleased look. */
	dropped() {
		if (this.activity === "idle") this.#flash("happy", 1200);
	}

	#flash(transient: Transient, ms: number) {
		clearTimeout(this.#transientTimer);
		this.transient = transient;
		this.#transientTimer = setTimeout(() => {
			this.transient = null;
		}, ms);
	}

	#clearTransient() {
		clearTimeout(this.#transientTimer);
		this.transient = null;
	}

	#aim(at: Point, holdMs: number) {
		const c = this.#handle?.centre();
		if (!c) return;
		this.gaze = gazeToward(at.x - c.x, at.y - c.y, c.size);
		clearTimeout(this.#gazeTimer);
		this.#gazeTimer = setTimeout(() => this.#resetGaze(), holdMs);
	}

	#resetGaze() {
		clearTimeout(this.#gazeTimer);
		if (this.gaze[0] !== 0 || this.gaze[1] !== 0) this.gaze = [0, 0];
	}

	/** Re-arms the timers after a change of settings, sleep or fullscreen. */
	#rearm() {
		this.#scheduleIdle();
		this.#scheduleMicro();
	}

	/** Idle blinks and glances are allowed: Lively anywhere, Battery saver only with the bar showing. */
	get #idleAllowed(): boolean {
		return !this.sleeping && !this.reduceMotion && (this.lively || this.barVisible);
	}

	/** Occasional blink or glance while idle. One-off timers, no loops; stops when not allowed. */
	#scheduleIdle() {
		clearTimeout(this.#idleTimer);
		if (!this.#idleAllowed) return;
		this.#idleTimer = setTimeout(
			() => {
				if (this.#idleAllowed && this.state === "idle") {
					if (Math.random() < 0.75) this.#handle?.blink();
					else this.#handle?.glance();
				}
				this.#scheduleIdle();
			},
			5000 + Math.random() * 7000,
		);
	}

	/** Lively: about once a minute a small face. */
	#scheduleMicro() {
		clearTimeout(this.#microTimer);
		if (!this.lively || this.sleeping || this.reduceMotion) return;
		this.#microTimer = setTimeout(
			() => {
				if (this.lively && !this.sleeping && !this.reduceMotion && this.state === "idle") {
					const pick = MICRO[Math.floor(Math.random() * MICRO.length)] ?? "double";
					if (pick === "double") this.#handle?.doubleBlink();
					else this.#flash(pick, MICRO_MS[pick]);
				}
				this.#scheduleMicro();
			},
			45_000 + Math.random() * 30_000,
		);
	}
}
