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
import { defaultMotion, type Motion, type Tune } from "../settings.ts";
import { Pressure, STEAM_AT } from "./pressure.ts";
import { BIG_SACCADE, blinkGap, blinkKind, distance, gazeToward, type Vec } from "./gaze.ts";
import { afterReply, type EyeState, HeartsGate, isTired, type MoodLook, moodLook, shakeLook } from "./look.ts";

export type Activity = "idle" | "listening" | "thinking" | "speaking" | "drawing" | "error";
type Transient = MoodLook | "cleared" | "squint";
/** A point in window px. */
export type Point = { x: number; y: number };
/** What the eyes do after a puff: dazed (big build-up only), then relieved, with sweat after a big one. */
type Aftermath = "dazed" | "relieved" | "relievedSweat";
/** Winku is waiting on the user: a risky-action permission prompt. */
export type Waiting = "permission";
/** Looks flashed in the middle of a run; a change of activity within the run leaves them be. */
const RUN_LOOKS: ReadonlySet<Transient> = new Set(["determined"]);

interface EyeHandle {
	blink(kind?: "full" | "half"): void;
	glance(): void;
	noted(): void;
	yawn(): void;
	wipe(): void;
	giggle(): void;
	/** Two quick blinks, for the idle micro-emotion. */
	doubleBlink(natural?: boolean): void;
	/** Centre of the eyes in window px and the eye size, to aim the caret glance from. */
	centre(): { x: number; y: number; size: number } | null;
	/** A squash and an exhale, for letting off pressure. */
	exhale(): void;
	/** Wipes the sweat drop away with a small shake of the head (after a big puff). */
	mop?(): void;
	/** A quick blink with a shake of the head, shaking off a big build-up. */
	shakeOff?(): void;
	/** A hop: `strength` 0…1 (a proud bounce after a long run). */
	perk?(strength: number, calm?: boolean): void;
}

/** The parts of Settings > Eyes the controller reads. */
export interface EffectSettings {
	effects: "lively" | "saver";
	motion: Motion;
	hidden: boolean;
	/** Fall asleep after `SLEEP_AFTER_MS` idle; off (or left out) keeps them awake. */
	sleepWhenIdle?: boolean;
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
	angry: 2400,
	scared: 2000,
	disgusted: 2200,
	sorry: 2600,
	grateful: 2400,
	calm: 2800,
	laughing: 2200,
	amazed: 2200,
	determined: 1800,
	nervous: 2200,
	sympathetic: 2800,
	disappointed: 2600,
	frustrated: 2400,
	dizzy: 2400,
	sleepy: 2800,
};

/** Idle micro-emotions, about once a minute: a curious tilt, a tiny squint or a double blink. */
const MICRO = ["curious", "squint", "double"] as const;
const MICRO_MS = { curious: 1300, squint: 900 };
/** How long the eyes keep looking at the caret, in ms. */
const CARET_GLANCE_MS = 2500;
/** While there is pressure it is moved on this often, ms (one-off timers that stop at 0). */
const PRESSURE_STEP_MS = 100;
/** How long the relieved look stays after the puff, ms. */
export const RELIEVED_MS = 1000;
/** After a big build-up (at the steam level) the spirals stay this long, ms, slowing and fading. */
export const DAZED_MS = 1000;
/** Then the relieved look also sweats: it lasts this long, ms, and the drop is wiped away at `MOP_AT_MS`. */
export const SWEAT_RELIEVED_MS = 2000;
export const MOP_AT_MS = 900;
/** A run this long (ms) or this many tool steps shows the determined look once, mid-run. */
export const LONG_RUN_MS = 2 * 60_000;
export const LONG_RUN_STEPS = 20;
const DETERMINED_MS = 1800;
/** A run at least this long (ms) or with this many tool steps that ends well gets a proud bounce. */
export const PROUD_RUN_MS = 60_000;
export const PROUD_RUN_STEPS = 6;
/** The error look shows this long, ms, then Winku looks sorry for `SORRY_AFTER_ERROR_MS`. */
export const ERROR_MS = 3000;
export const SORRY_AFTER_ERROR_MS = 2600;
/** Waking up: a small surprised blink this long, ms. */
export const WAKE_MS = 600;
/** Sleepy, late at night or in a long session, at most this often (in place of a micro-face). */
export const SLEEPY_EVERY_MS = 20 * 60_000;
/** A gap with no interaction this long starts a new session. */
const SESSION_GAP_MS = 30 * 60_000;
/** The pointer must rest on the pill this long before the hover look. */
const HOVER_DELAY_MS = 250;
/** Idle glance every 5-12 s, a micro-emotion every 45-75 s (÷ the motion's frequency). Blinks have
 * their own uneven gaps (`blinkGap`). */
const GLANCE_MIN_MS = 5000;
const GLANCE_SPAN_MS = 7000;
const MICRO_MIN_MS = 45_000;
const MICRO_SPAN_MS = 30_000;
/** After a big saccade the eyes blink this often, a moment later, as people do. */
const BLINK_AFTER_SACCADE = 0.3;
const SACCADE_BLINK_DELAY_MS = 60;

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
	#motion: Motion = $state(defaultMotion());
	/** Size multiplier for the micro-emotion face on screen now; 1 for every other look. */
	microScale = $state(1);

	/** The pointer has rested on the pill; it shows only while idle and awake, and yields to any look. */
	hovering = $state(false);

	/** Confusion pressure from shaking the mouse, 0…1 (SPEC §4). */
	pressure = $state(0);
	/** The look after a puff, while it plays: dazed, relieved or relieved with sweat. */
	aftermath: Aftermath | null = $state(null);
	/** The pill is being dragged: it blushes (the Held motion). */
	held = $state(false);
	/** Waiting on the user: nervous while a permission prompt is open. */
	waiting: Waiting | null = $state(null);

	/** The puff was let off a moment ago: the relieved look (with or without sweat). */
	get relieved(): boolean {
		return this.aftermath === "relieved" || this.aftermath === "relievedSweat";
	}
	/** The puff came from a big build-up: dazed, then relieved with sweat. */
	get sweaty(): boolean {
		return this.aftermath === "dazed" || this.aftermath === "relievedSweat";
	}

	// Priority (docs/EYES.md): sleep, then a one-off look (a mood, or an event flash), then waiting
	// on the user, then activity, then held, then the shake and its aftermath, then hover. A new
	// activity clears any mood (setActivity), so activity beats moods in practice; looks flashed
	// mid-run (determined) are the run's own.
	readonly state: EyeState = $derived.by(() => {
		if (this.sleeping) return "sleeping";
		if (this.transient) return this.transient;
		if (this.waiting) return "nervous";
		if (this.activity !== "idle") return this.activity;
		if (this.held && this.#motion.held.on) return "embarrassed";
		if (this.#motion.confusion.on) {
			if (this.aftermath) return this.aftermath;
			const shake = shakeLook(this.pressure);
			if (shake) return shake;
		}
		return this.hovering && this.#motion.hover.on ? "hover" : "idle";
	});
	/** The hover pose is shown without transition or ripple: Battery saver, reduced motion. */
	readonly hoverStill: boolean = $derived(this.reduceMotion || this.#effects === "saver");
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
			this.#motion.pointer.on &&
			!this.sleeping &&
			!this.reduceMotion &&
			!this.dragging &&
			this.gaze[0] === 0 &&
			this.gaze[1] === 0 &&
			(this.state === "idle" || this.state === "listening"),
	);
	/**
	 * The shell should report the pointer: to follow it, or (Lively, Confusion on, awake and at
	 * rest) to feel it being shaken.
	 */
	readonly wantsPointer: boolean = $derived(
		this.follows || (this.lively && this.#motion.confusion.on && !this.sleeping && !this.reduceMotion && !this.dragging && this.activity === "idle"),
	);
	/** The eyes can react at all (not asleep, motion allowed): what the shell is told before it polls. */
	readonly awake: boolean = $derived(!this.sleeping && !this.reduceMotion);

	#handle: EyeHandle | undefined;
	#transientTimer: ReturnType<typeof setTimeout> | undefined;
	#sleepTimer: ReturnType<typeof setTimeout> | undefined;
	#blinkTimer: ReturnType<typeof setTimeout> | undefined;
	#glanceTimer: ReturnType<typeof setTimeout> | undefined;
	#afterSaccadeTimer: ReturnType<typeof setTimeout> | undefined;
	#microTimer: ReturnType<typeof setTimeout> | undefined;
	#gazeTimer: ReturnType<typeof setTimeout> | undefined;
	#errorTimer: ReturnType<typeof setTimeout> | undefined;
	#microResetTimer: ReturnType<typeof setTimeout> | undefined;
	#hoverTimer: ReturnType<typeof setTimeout> | undefined;
	#pressureTimer: ReturnType<typeof setTimeout> | undefined;
	#sleepWhenIdle = false;
	#relievedTimer: ReturnType<typeof setTimeout> | undefined;
	#mopTimer: ReturnType<typeof setTimeout> | undefined;
	#longRunTimer: ReturnType<typeof setTimeout> | undefined;
	#steps = 0;
	#runStart: number | null = null;
	#determinedShown = false;
	#asks = 0;
	#sessionStart = Date.now();
	#lastTouch = Date.now();
	#lastSleepy = Number.NEGATIVE_INFINITY;
	readonly #pressure = new Pressure();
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
		const now = Date.now();
		if (wasAsleep || now - this.#lastTouch > SESSION_GAP_MS) this.#sessionStart = now;
		this.#lastTouch = now;
		if (wasAsleep) {
			this.#rearm();
			// Waking up: a small surprised blink.
			if (this.activity === "idle" && !this.transient) {
				this.#flash("surprised", WAKE_MS);
				this.#handle?.blink("full");
			}
		}
		clearTimeout(this.#sleepTimer);
		if (!this.#sleepWhenIdle) return;
		this.#sleepTimer = setTimeout(() => {
			if (this.activity === "idle") {
				this.sleeping = true;
				this.#resetGaze();
				this.#stopPressure();
			}
		}, SLEEP_AFTER_MS);
	}

	setBarVisible(visible: boolean) {
		this.barVisible = visible;
		this.#scheduleIdle();
	}

	/** The tuning in force, for the eyes to scale their own gestures. */
	get motion(): Motion {
		return this.#motion;
	}

	/** Applies Settings > Eyes. */
	configure(fx: EffectSettings) {
		// A command, not a reading: callers may run it inside effects, and it reads and writes the
		// eyes' own state, so none of that may subscribe the caller.
		untrack(() => {
			this.#effects = fx.effects;
			this.#hidden = fx.hidden;
			this.#motion = fx.motion;
			const sleepWas = this.#sleepWhenIdle;
			this.#sleepWhenIdle = fx.sleepWhenIdle === true;
			// Switched off while asleep: wake up; switched on: start the countdown.
			if (this.#sleepWhenIdle !== sleepWas) this.touch();
			if (!this.lively || !fx.motion.caret.on) this.#resetGaze();
			if (!fx.motion.micro.on) this.#clearMicro();
			if (!fx.motion.hover.on) this.hoverLeave();
			if (!this.lively || !fx.motion.confusion.on) this.#stopPressure();
			this.#rearm();
		});
	}

	/** The pointer came onto the pill: after a short rest the hover look shows, until it leaves. */
	hoverEnter() {
		clearTimeout(this.#hoverTimer);
		if (!this.#motion.hover.on || this.hovering) return;
		this.#hoverTimer = setTimeout(() => {
			this.hovering = this.#motion.hover.on;
		}, HOVER_DELAY_MS);
	}

	hoverLeave() {
		clearTimeout(this.#hoverTimer);
		this.hovering = false;
	}

	/** A fullscreen app took or gave back focus (the shell hides the pill then). */
	setFullscreen(on: boolean) {
		this.#fullscreen = on;
		if (on) {
			this.#resetGaze();
			this.#stopPressure();
		}
		this.#rearm();
	}

	/** The pill was picked up (true) or dropped (false) with the mouse. Dragging moves the pointer
	 * fast, so it never counts as shaking. */
	setHeld(on: boolean) {
		this.held = on;
		if (on) {
			this.hoverLeave();
			this.#stopPressure();
		}
		this.touch();
	}

	/** The pointer, in window px (the shell's `gaze` reports): shaking it builds Confusion pressure. */
	pointerAt(at: Point, now = performance.now()) {
		if (!this.lively || !this.awake || !this.#motion.confusion.on || this.activity !== "idle" || this.held) return;
		this.#pressure.sensitivity = this.#motion.confusion.intensity;
		this.#pressure.sample(at.x, at.y, now);
		this.advancePressure(now);
	}

	/** Moves the Confusion pressure on to `now`; keeps itself going on one-off timers while there is any. */
	advancePressure(now = performance.now()) {
		const r = this.#pressure.advance(now);
		this.pressure = r.level;
		if (r.release) this.#puff(r.peak);
		clearTimeout(this.#pressureTimer);
		if (this.#pressure.active) this.#pressureTimer = setTimeout(() => this.advancePressure(), PRESSURE_STEP_MS);
	}

	/**
	 * The shaking stopped with enough pressure: a puff. From a big build-up (the steam level or
	 * more): a shake-off blink, dazed spirals for a second, then relieved with a sweat drop that is
	 * wiped away, then rest. From a medium one: relieved for a moment, then rest. Public for the
	 * gallery's sequence player.
	 */
	letOff(peak: number) {
		if (!this.#motion.confusion.on) return;
		clearTimeout(this.#relievedTimer);
		clearTimeout(this.#mopTimer);
		this.#handle?.exhale();
		if (peak < STEAM_AT) {
			this.aftermath = "relieved";
			this.#relievedTimer = setTimeout(() => (this.aftermath = null), RELIEVED_MS);
			return;
		}
		this.aftermath = "dazed";
		this.#handle?.shakeOff?.();
		this.#relievedTimer = setTimeout(() => {
			this.aftermath = "relievedSweat";
			this.#mopTimer = setTimeout(() => this.#handle?.mop?.(), MOP_AT_MS);
			this.#relievedTimer = setTimeout(() => (this.aftermath = null), SWEAT_RELIEVED_MS);
		}, DAZED_MS);
	}

	#puff(peak: number) {
		this.letOff(peak);
	}

	#stopPressure() {
		clearTimeout(this.#pressureTimer);
		clearTimeout(this.#relievedTimer);
		clearTimeout(this.#mopTimer);
		this.#pressure.reset();
		this.pressure = 0;
		this.aftermath = null;
	}

	/** The text caret of the app being typed in: a brief glance at it. */
	caretAt(at: Point) {
		if (!this.lively || !this.#motion.caret.on || !this.awake) return;
		this.#aim(at, CARET_GLANCE_MS / this.#motion.caret.speed);
	}

	setActivity(activity: Activity) {
		const from = this.activity;
		if (activity !== "idle") this.touch();
		if (activity !== "error") clearTimeout(this.#errorTimer);
		this.#trackRun(activity);
		this.activity = activity;
		// The run ended: a permission prompt it was waiting on is moot.
		if ((activity === "idle" || activity === "error") && this.waiting === "permission") this.#stopWaiting();
		if (activity !== "idle") {
			const fresh = from === "idle" || from === "error";
			if (fresh || !this.transient || !RUN_LOOKS.has(this.transient)) this.#clearTransient();
			this.#stopPressure();
		}
		this.#scheduleIdle();
	}

	/** A failed task or error reply: the error look for a moment, then the eyes recover on their own, a little sorry, then rest. */
	error() {
		this.setActivity("error");
		this.#errorTimer = setTimeout(() => {
			if (this.activity !== "error") return;
			this.setActivity("idle");
			this.#flash("sorry", SORRY_AFTER_ERROR_MS);
		}, ERROR_MS);
	}

	/** A risky-action permission prompt is waiting: nervous until every open prompt is answered. */
	permissionAsked() {
		this.touch();
		this.#asks++;
		this.waiting = "permission";
	}

	/** One permission prompt was answered (allowed or declined). */
	permissionAnswered() {
		this.#asks = Math.max(0, this.#asks - 1);
		if (this.#asks === 0 && this.waiting === "permission") this.#stopWaiting();
	}

	/** The user answered whatever Winku was waiting on. */
	answered() {
		this.#stopWaiting();
	}

	#stopWaiting() {
		this.#asks = 0;
		this.waiting = null;
	}

	/** A tool step started in the agent's run: a long run shows the determined look once. */
	step() {
		this.#steps++;
		if (this.#steps >= LONG_RUN_STEPS) this.#determined();
	}

	/** Tracks one agent run (from the first activity to idle) for the determined and proud looks. */
	#trackRun(next: Activity) {
		const running = next !== "idle" && next !== "error" && next !== "listening";
		if (!running) {
			clearTimeout(this.#longRunTimer);
			this.#longRunTimer = undefined;
			this.#steps = 0;
			this.#runStart = null;
			this.#determinedShown = false;
			return;
		}
		this.#runStart ??= Date.now();
		if (this.#longRunTimer === undefined && !this.#determinedShown) this.#longRunTimer = setTimeout(() => this.#determined(), LONG_RUN_MS);
	}

	#determined() {
		if (this.#determinedShown || this.activity === "idle") return;
		this.#determinedShown = true;
		clearTimeout(this.#longRunTimer);
		this.#flash("determined", DETERMINED_MS);
	}

	/**
	 * A reply finished. The mood tag decides the look; without one, the fallback rules are a
	 * short happy look, or hearts when the user said thanks (SPEC §4). `neutral` shows nothing.
	 */
	replyFinished(mood: Mood | undefined, userSaidThanks: boolean, now = Date.now(), fallback: MoodLook | null = null) {
		const long = this.#steps >= PROUD_RUN_STEPS || (this.#runStart !== null && now - this.#runStart >= PROUD_RUN_MS);
		this.setActivity("idle");
		// Without a tag: thanks is hearts (rare) or else grateful; other rules (a sad user, an apology) next.
		let look = afterReply(moodLook(mood, userSaidThanks), this.#hearts, now, "grateful");
		if (mood === undefined && !userSaidThanks && fallback) look = fallback;
		// A long run that went well: proud, with a bounce, in place of a plain happy.
		if (long && look === "happy") {
			look = "proud";
			this.#handle?.perk?.(0.7);
		}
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
		// Never over a mood halfway through.
		if (this.activity === "idle" && (!this.transient || this.transient === "surprised")) this.#flash("surprised", 700);
	}

	/** It got there: a short pleased look. */
	arrived() {
		if (this.activity === "idle" && (!this.transient || this.transient === "surprised")) this.#flash("happy", 1100);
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
		if (transient === "sleepy") this.#handle?.yawn();
		this.#transientTimer = setTimeout(() => {
			this.transient = null;
		}, ms);
	}

	#clearTransient() {
		clearTimeout(this.#transientTimer);
		this.transient = null;
	}

	/**
	 * The gaze jumped from `from` to `to` (eye-size units): after a big saccade the eyes sometimes
	 * blink. The pill calls it for the pointer follow; the caret glance goes through `#aim`.
	 */
	saccaded(from: Vec, to: Vec) {
		if (!this.#motion.saccade.on || !this.#motion.blink.on || distance(from, to) < BIG_SACCADE || Math.random() >= BLINK_AFTER_SACCADE) return;
		clearTimeout(this.#afterSaccadeTimer);
		this.#afterSaccadeTimer = setTimeout(() => {
			if (this.#idleAllowed && this.state === "idle") this.#playBlink();
		}, SACCADE_BLINK_DELAY_MS);
	}

	#aim(at: Point, holdMs: number) {
		const c = this.#handle?.centre();
		if (!c) return;
		const next = gazeToward(at.x - c.x, at.y - c.y, c.size);
		this.saccaded(this.gaze, next);
		this.gaze = next;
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

	/** A blink as people blink: single, now and then double or half. */
	#playBlink() {
		const kind = blinkKind(Math.random());
		if (kind === "double") this.#handle?.doubleBlink(true);
		else this.#handle?.blink(kind);
	}

	/** Occasional blinks and glances while idle, each on its own timer. One-off timers, no loops; stop when not allowed. */
	#scheduleIdle() {
		this.#scheduleBlink();
		this.#scheduleGlance();
	}

	/** The next blink; re-arms only itself, so a blink never restarts the glance timer. */
	#scheduleBlink() {
		clearTimeout(this.#blinkTimer);
		const { blink } = this.#motion;
		if (!this.#idleAllowed || !blink.on) return;
		this.#blinkTimer = setTimeout(
			() => {
				if (this.#idleAllowed && this.state === "idle") this.#playBlink();
				this.#scheduleBlink();
			},
			blinkGap(Math.random(), Math.random()) / blink.frequency,
		);
	}

	#scheduleGlance() {
		clearTimeout(this.#glanceTimer);
		const { glance } = this.#motion;
		if (!this.#idleAllowed || !glance.on) return;
		this.#glanceTimer = setTimeout(
			() => {
				if (this.#idleAllowed && this.state === "idle") this.#handle?.glance();
				this.#scheduleGlance();
			},
			(GLANCE_MIN_MS + Math.random() * GLANCE_SPAN_MS) / glance.frequency,
		);
	}

	#clearMicro() {
		clearTimeout(this.#microResetTimer);
		this.microScale = 1;
	}

	/** Stops every timer (a controller made for a preview, not the app's own). */
	dispose() {
		for (const t of [this.#transientTimer, this.#sleepTimer, this.#blinkTimer, this.#glanceTimer, this.#afterSaccadeTimer, this.#microTimer, this.#gazeTimer, this.#errorTimer, this.#microResetTimer, this.#hoverTimer, this.#pressureTimer, this.#relievedTimer, this.#mopTimer, this.#longRunTimer]) clearTimeout(t);
	}

	/** Plays a blink or glance once, now (the Settings preview's buttons). */
	playBlink() {
		this.#handle?.blink("full");
	}

	playGlance() {
		this.#handle?.glance();
	}

	/** One small face now: a curious tilt, a squint or a double blink. Also the preview's button. */
	playMicro(pick: (typeof MICRO)[number] = MICRO[Math.floor(Math.random() * MICRO.length)] ?? "double") {
		if (pick === "double") {
			this.#handle?.doubleBlink();
			return;
		}
		this.microScale = this.#motion.micro.intensity;
		this.#flash(pick, MICRO_MS[pick]);
		clearTimeout(this.#microResetTimer);
		this.#microResetTimer = setTimeout(() => (this.microScale = 1), MICRO_MS[pick] + 400);
	}

	/**
	 * Late at night or in a long session, now and then (at most every `SLEEPY_EVERY_MS`) sleepy, with
	 * a yawn, in place of a micro-face. True if it showed. `now` and `hour` are for tests.
	 */
	maybeSleepy(now = Date.now(), hour = new Date(now).getHours()): boolean {
		if (!isTired(hour, now - this.#sessionStart) || now - this.#lastSleepy < SLEEPY_EVERY_MS) return false;
		this.#lastSleepy = now;
		this.#flash("sleepy", MOOD_MS.sleepy);
		return true;
	}

	/** Lively: about once a minute a small face (or, when tired, now and then sleepy). */
	#scheduleMicro() {
		clearTimeout(this.#microTimer);
		if (!this.lively || this.sleeping || this.reduceMotion || !this.#motion.micro.on) return;
		this.#microTimer = setTimeout(
			() => {
				if (this.lively && !this.sleeping && !this.reduceMotion && this.state === "idle" && !this.maybeSleepy()) this.playMicro();
				this.#scheduleMicro();
			},
			(MICRO_MIN_MS + Math.random() * MICRO_SPAN_MS) / this.#motion.micro.frequency,
		);
	}
}
