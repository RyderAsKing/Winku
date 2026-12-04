import { describe, expect, test } from "bun:test";
import { afterReply, fallbackLook, HEARTS_COOLDOWN_MS, HeartsGate, isTired, lidFor, lookFor, MOOD_LOOKS, moodLook, saysThanks, SHAKE_STATES, shakeLook, TINTS, type EyeState } from "../src/lib/eyes/look.ts";

describe("moodLook", () => {
	test("a mood tag picks the look", () => {
		expect(moodLook("happy", false)).toBe("happy");
		expect(moodLook("hearts", false)).toBe("hearts");
		expect(moodLook("sad", true)).toBe("sad");
		expect(moodLook("surprised", false)).toBe("surprised");
		expect(moodLook("thinking", false)).toBe("pondering");
	});
	test("neutral shows nothing", () => {
		expect(moodLook("neutral", true)).toBeNull();
	});
	test("without a tag: happy, or hearts after thanks", () => {
		expect(moodLook(undefined, false)).toBe("happy");
		expect(moodLook(undefined, true)).toBe("hearts");
	});
});

describe("hearts stay rare", () => {
	test("a second hearts inside the cooldown shows happy", () => {
		const gate = new HeartsGate();
		expect(afterReply("hearts", gate, 1_000)).toBe("hearts");
		expect(afterReply("hearts", gate, 1_000 + HEARTS_COOLDOWN_MS - 1)).toBe("happy");
		expect(afterReply("hearts", gate, 1_000 + HEARTS_COOLDOWN_MS)).toBe("hearts");
	});
	test("other looks don't use up the cooldown", () => {
		const gate = new HeartsGate();
		expect(afterReply("happy", gate, 0)).toBe("happy");
		expect(afterReply(null, gate, 0)).toBeNull();
		expect(afterReply("hearts", gate, 1)).toBe("hearts");
	});
});

test("saysThanks", () => {
	for (const yes of ["thanks!", "Thank you so much", "ty", "cheers mate", "thx"]) expect(saysThanks(yes)).toBe(true);
	for (const no of ["thanksgiving plans?", "they", "what's the theory", ""]) expect(saysThanks(no)).toBe(false);
});

describe("lidFor", () => {
	test("open until 20% context, about 30% closed at the limit", () => {
		expect(lidFor(null)).toBe(0);
		expect(lidFor(0)).toBe(0);
		expect(lidFor(20)).toBe(0);
		expect(lidFor(100)).toBeCloseTo(0.3);
		expect(lidFor(150)).toBeCloseTo(0.3);
	});
	test("lowers steadily", () => {
		const values = [30, 50, 70, 90].map(lidFor);
		for (let i = 1; i < values.length; i++) expect(values[i]).toBeGreaterThan(values[i - 1] as number);
	});
});

describe("lookFor", () => {
	const states: EyeState[] = ["idle", "listening", "thinking", "speaking", "happy", "hearts", "sad", "surprised", "pondering", "error", "cleared", "sleeping", "drawing"];
	test("state colours from the spec take over from the tint", () => {
		expect(lookFor("listening", TINTS.max).colour).toBe("#4CFFE3");
		expect(lookFor("thinking", TINTS.max).colour).toBe("#FFD56A");
		expect(lookFor("speaking", TINTS.max).colour).toBe("#C9B8FF");
		expect(lookFor("error", TINTS.max).colour).toBe("#FF8B82");
		expect(lookFor("drawing", TINTS.max).colour).toBe("#C8F27A");
	});
	test("idle and moods keep the resting tint", () => {
		for (const s of ["idle", "happy", "hearts", "sad", "surprised", "pondering"] as const) expect(lookFor(s, TINTS.high).colour).toBe(TINTS.high);
	});
	test("medium is the spec's cyan", () => {
		expect(TINTS.medium).toBe("#5EF6F0");
	});
	test("only listening, speaking and drawing loop", () => {
		for (const s of states) {
			const loop = lookFor(s, TINTS.medium).loop;
			expect(loop === "none").toBe(s !== "listening" && s !== "speaking" && s !== "drawing");
		}
	});
	test("drawing: one eye grows like a magnifier and the pair plots", () => {
		const look = lookFor("drawing", TINTS.medium);
		expect(look.loop).toBe("plot");
		const [left, right] = look.scales ?? [1, 1];
		expect(right).toBeGreaterThan(left);
	});
	test("every state looks different", () => {
		const keys = states.map((s) => JSON.stringify(lookFor(s, TINTS.medium)));
		expect(new Set(keys).size).toBe(states.length);
	});
});

describe("extra mood looks", () => {
	const NEW = ["curious", "confused", "proud", "excited", "annoyed", "embarrassed", "bored", "wink"] as const;
	test("every new mood tag picks its own look", () => {
		for (const mood of NEW) expect(moodLook(mood, false)).toBe(mood);
	});
	test("every mood look is distinct from rest and from each other", () => {
		const seen = new Set<string>();
		const rest = JSON.stringify(lookFor("idle", "#fff"));
		for (const mood of MOOD_LOOKS) {
			const json = JSON.stringify(lookFor(mood, "#fff"));
			if (mood !== "pondering") expect(json).not.toBe(rest);
			expect(seen.has(json)).toBe(false);
			seen.add(json);
		}
	});
	test("wink closes only the right eye", () => {
		expect(lookFor("wink", "#fff").shapes).toEqual(["rect", "arc"]);
	});
	test("looks stay within sane ranges", () => {
		for (const state of [...MOOD_LOOKS, "squint"] as const) {
			const look = lookFor(state, "#fff");
			expect(look.open).toBeGreaterThan(0.3);
			expect(look.open).toBeLessThanOrEqual(1);
			expect(Math.abs(look.gaze[0])).toBeLessThanOrEqual(0.2);
			expect(Math.abs(look.gaze[1])).toBeLessThanOrEqual(0.2);
		}
	});
});

describe("the everyday emotions", () => {
	const FEELINGS = ["angry", "scared", "disgusted", "sorry", "grateful", "calm", "laughing", "amazed", "determined", "nervous", "sympathetic", "disappointed", "frustrated", "dizzy", "sleepy"] as const;
	test("every one is a mood look, reachable by its tag", () => {
		for (const mood of FEELINGS) {
			expect(MOOD_LOOKS).toContain(mood);
			expect(moodLook(mood, false)).toBe(mood);
		}
	});
	test("angry is fiercer than annoyed; disappointed is heavier than sad; amazed is bigger than surprised", () => {
		const [angry, annoyed] = [lookFor("angry", "#fff"), lookFor("annoyed", "#fff")];
		expect(angry.open).toBeLessThan(annoyed.open);
		expect(Math.abs(angry.slant[0])).toBeGreaterThan(Math.abs(annoyed.slant[0]));
		expect(lookFor("disappointed", "#fff").open).toBeLessThan(lookFor("sad", "#fff").open);
		expect(lookFor("amazed", "#fff").scale).toBeGreaterThan(lookFor("surprised", "#fff").scale);
	});
	test("scared and nervous sweat, frustrated too; sorry has a tear; dizzy has spirals", () => {
		for (const s of ["scared", "nervous", "frustrated"] as const) expect(lookFor(s, "#fff").sweat).toBe(true);
		expect(lookFor("sorry", "#fff").tear).toBe(true);
		expect(lookFor("dizzy", "#fff").shape).toBe("spiral");
	});
	test("laughing is the only new look that loops, and calm is a closed-eye smile", () => {
		for (const s of FEELINGS) expect(lookFor(s, "#fff").loop).toBe(s === "laughing" ? "bounce" : "none");
		expect(lookFor("calm", "#fff").shape).toBe("arc");
	});
	test("close pairs stay clearly apart at pill size", () => {
		const L = (s: EyeState) => lookFor(s, "#fff");
		// Determined vs bored: more open, steeper brows, gaze forward.
		expect(L("determined").open - L("bored").open).toBeGreaterThanOrEqual(0.3);
		expect(Math.abs(L("determined").slant[0])).toBeGreaterThanOrEqual(14);
		expect(Math.abs(L("determined").gaze[1])).toBeLessThan(0.05);
		expect(L("bored").slant).toEqual([0, 0]);
		// Disappointed vs sleepy: a deeper look down, a much bigger droop, more open lids.
		expect(L("disappointed").gaze[1] - L("sleepy").gaze[1]).toBeGreaterThanOrEqual(0.07);
		expect(L("disappointed").slant[0] - L("sleepy").slant[0]).toBeGreaterThanOrEqual(8);
		expect(L("disappointed").open - L("sleepy").open).toBeGreaterThanOrEqual(0.25);
		// Calm vs sleeping: a different shape, with blush.
		expect(L("calm").shape).not.toBe(L("sleeping").shape);
		expect(L("calm").blush).toBe(true);
		expect(L("sleeping").blush).toBe(false);
		expect(L("calm").colour).not.toBe(L("sleeping").colour);
	});
	test("sleeping keeps the resting colour, so a chosen eye colour stays when it dozes off", () => {
		expect(lookFor("sleeping", "#B6FF3B").colour).toBe("#B6FF3B");
	});
	test("a few have their own colour, the rest keep the tint", () => {
		for (const s of ["angry", "disgusted", "calm", "dizzy"] as const) expect(lookFor(s, TINTS.high).colour).not.toBe(TINTS.high);
		for (const s of ["scared", "sorry", "grateful", "laughing", "amazed", "determined", "nervous", "sympathetic", "disappointed", "frustrated", "sleepy"] as const) expect(lookFor(s, TINTS.high).colour).toBe(TINTS.high);
	});
});

describe("the shake stages", () => {
	test("both eyes always the same size, level and mirror-image: no per-eye scale, shape or tilt", () => {
		for (const s of SHAKE_STATES) {
			const l = lookFor(s, TINTS.medium);
			expect(l.scales).toBeUndefined();
			expect(l.shapes).toBeUndefined();
			expect(l.tilt).toBe(0);
			expect(l.slant[0] + l.slant[1]).toBe(0);
			expect(l.gaze[0]).toBe(0);
		}
	});
	test("each stage reads differently: wider, then squeezed with a worried slant, then spirals", () => {
		const rattled = lookFor("rattled", TINTS.medium);
		const reeling = lookFor("reeling", TINTS.medium);
		const over = lookFor("overloaded", TINTS.medium);
		expect(rattled.scale).toBeGreaterThan(1);
		expect(reeling.open).toBeLessThan(1);
		expect(reeling.slant[0]).toBeGreaterThan(0);
		expect(over.shape).toBe("spiral");
		expect(lookFor("dazed", TINTS.medium).shape).toBe("spiral");
	});
	test("shakeLook follows the levels", () => {
		expect(shakeLook(0)).toBe(null);
		expect(shakeLook(0.15)).toBe(null);
		expect(shakeLook(0.2)).toBe("rattled");
		expect(shakeLook(0.4)).toBe("reeling");
		expect(shakeLook(0.7)).toBe("reeling");
		expect(shakeLook(0.71)).toBe("overloaded");
	});
	test("tired late at night or after a long session", () => {
		expect(isTired(23, 0)).toBe(true);
		expect(isTired(3, 0)).toBe(true);
		expect(isTired(5, 0)).toBe(false);
		expect(isTired(14, 0)).toBe(false);
		expect(isTired(14, 3 * 60 * 60_000)).toBe(true);
	});
});

describe("relieved after a hard shake", () => {
	test("relievedSweat is relieved plus a drop; the plain relieved has none", () => {
		const plain = lookFor("relieved", TINTS.medium);
		const wet = lookFor("relievedSweat", TINTS.medium);
		expect(plain.sweat).toBe(false);
		expect(wet.sweat).toBe(true);
		expect({ ...wet, sweat: false }).toEqual(plain);
		expect(wet.loop).toBe("none");
	});
});

describe("fallback rules", () => {
	test("an apology in the reply is sorry", () => {
		for (const text of ["Sorry, that didn't work.", "I apologize for the mix-up.", "My mistake! Fixed."]) expect(fallbackLook("do it", text)).toBe("sorry");
		expect(fallbackLook("do it", "Done. Sorry-free code.")).toBeNull();
	});
	test("a sad user is met with sympathy", () => {
		for (const text of ["I'm so sad today", "i am feeling really down", "had a rough day", "I failed my exam", "my dog passed away"]) expect(fallbackLook(text, "ok")).toBe("sympathetic");
		for (const text of ["what's the weather", "the sad song lyrics", "I'm fine"]) expect(fallbackLook(text, "ok")).toBeNull();
	});
	test("hearts too soon after thanks fall back to the given look", () => {
		const gate = new HeartsGate();
		expect(afterReply("hearts", gate, 0, "grateful")).toBe("hearts");
		expect(afterReply("hearts", gate, 10, "grateful")).toBe("grateful");
		expect(afterReply("hearts", gate, 10)).toBe("happy");
	});
});
