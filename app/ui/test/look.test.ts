import { describe, expect, test } from "bun:test";
import { afterReply, HEARTS_COOLDOWN_MS, HeartsGate, lidFor, lookFor, MOOD_LOOKS, moodLook, saysThanks, TINTS, type EyeState } from "../src/lib/eyes/look.ts";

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
