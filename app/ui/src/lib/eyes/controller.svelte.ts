// Decides what the eyes show. Activity comes from the engine and hotkeys; moods and the
// cleared look are short transients; sleep comes from inactivity.
//
// Motion budget (SPEC §4): continuous loops and idle blinks/glances run only while the bar
// is showing. With the bar hidden or the eyes asleep everything is still, so the resting pill
// costs nothing. One-off reactions (noted, yawn, wipe) still play because they mark events.
import type { Mood } from "../../../../../engine/src/protocol.ts";
import { afterReply, type EyeState, HeartsGate, type MoodLook, moodLook } from "./look.ts";

export type Activity = "idle" | "listening" | "thinking" | "speaking" | "drawing" | "error";
type Transient = MoodLook | "cleared";

interface EyeHandle {
	blink(): void;
	glance(): void;
	noted(): void;
	yawn(): void;
	wipe(): void;
	giggle(): void;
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
};

export class EyeController {
	activity: Activity = $state("idle");
	transient: Transient | null = $state(null);
	sleeping = $state(false);
	barVisible = $state(false);
	reduceMotion = $state(false);

	readonly state: EyeState = $derived(this.sleeping ? "sleeping" : (this.transient ?? this.activity));
	/** Continuous loops allowed right now. */
	readonly animate: boolean = $derived(this.barVisible && !this.sleeping && !this.reduceMotion);
	/** Files are being dragged over Winku. */
	dragging = $state(false);
	/** The eyes may follow the pointer: awake, at rest or listening, and motion allowed. */
	readonly follows: boolean = $derived(
		!this.sleeping && !this.reduceMotion && !this.dragging && (this.state === "idle" || this.state === "listening"),
	);

	#handle: EyeHandle | undefined;
	#transientTimer: ReturnType<typeof setTimeout> | undefined;
	#sleepTimer: ReturnType<typeof setTimeout> | undefined;
	#idleTimer: ReturnType<typeof setTimeout> | undefined;
	#errorTimer: ReturnType<typeof setTimeout> | undefined;
	readonly #hearts = new HeartsGate();
	#tickles: number[] = [];

	constructor() {
		const query = window.matchMedia("(prefers-reduced-motion: reduce)");
		this.reduceMotion = query.matches;
		query.addEventListener("change", (e) => {
			this.reduceMotion = e.matches;
		});
		this.touch();
	}

	attach(handle: EyeHandle | undefined) {
		this.#handle = handle;
	}

	/** Any user interaction: wakes the eyes and restarts the sleep timer. */
	touch() {
		this.sleeping = false;
		clearTimeout(this.#sleepTimer);
		this.#sleepTimer = setTimeout(() => {
			if (this.activity === "idle") this.sleeping = true;
		}, SLEEP_AFTER_MS);
	}

	setBarVisible(visible: boolean) {
		this.barVisible = visible;
		this.#scheduleIdle();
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

	/** Occasional slow blink or glance while idle with the bar showing. One-off timers, no loops. */
	#scheduleIdle() {
		clearTimeout(this.#idleTimer);
		if (!this.barVisible || this.sleeping || this.reduceMotion || this.state !== "idle") return;
		this.#idleTimer = setTimeout(
			() => {
				if (Math.random() < 0.75) this.#handle?.blink();
				else this.#handle?.glance();
				this.#scheduleIdle();
			},
			5000 + Math.random() * 7000,
		);
	}
}
