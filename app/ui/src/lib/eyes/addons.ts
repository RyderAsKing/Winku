// Geometry of the Appearance parts (SPEC §4): eyelashes, eyebrows, hair, mustache and beard.
// Pure maths, so it is tested directly; Eyes.svelte, Hair.svelte and FaceParts.svelte only draw
// what comes out. Lashes and eyebrows are in one eye's 108-unit box (the left eye; the right is
// mirrored), hair is in the pill's box: x 0…HAIR_VIEW.w, y 0 at the top of the box, pill top
// edge at y = HAIR_VIEW.top. The mustache and beard are in FACE_VIEW, the pill's own box.
import type { BeardId, BrowId, HairId, LashId, MustacheId } from "../appearance.ts";
import type { EyeState } from "./look.ts";

export type Pt = [number, number];
export type LashShape = "rect" | "arc" | "heart" | "closed";

const C = 54;
const rad = (deg: number) => (deg * Math.PI) / 180;
const f = (n: number) => Math.round(n * 100) / 100;

/** A tapered lash: wide at the root, a point at the tip, sweeping smoothly by `curl` degrees. */
function lash(root: Pt, angle: number, len: number, width: number, curl: number): string {
	const d: Pt = [Math.cos(rad(angle)), Math.sin(rad(angle))];
	const n: Pt = [-d[1], d[0]];
	const ctlA = rad(angle + curl * 0.35);
	const tipA = rad(angle + curl);
	const ctl: Pt = [root[0] + Math.cos(ctlA) * len * 0.56, root[1] + Math.sin(ctlA) * len * 0.56];
	const tip: Pt = [root[0] + Math.cos(tipA) * len, root[1] + Math.sin(tipA) * len];
	const cn: Pt = [-Math.sin(ctlA), Math.cos(ctlA)];
	const p = (b: Pt, norm: Pt, k: number) => `${f(b[0] + norm[0] * k)} ${f(b[1] + norm[1] * k)}`;
	return `M ${p(root, n, width / 2)} Q ${p(ctl, cn, width * 0.22)} ${f(tip[0])} ${f(tip[1])} Q ${p(ctl, cn, -width * 0.22)} ${p(root, n, -width / 2)} Z`;
}

/** Points along the quadratic a→c→b (the top edge of the happy and closed eyes) with their outward angle. */
function onQuad(a: Pt, c: Pt, b: Pt, ts: number[]): { at: Pt; angle: number }[] {
	return ts.map((t) => {
		const u = 1 - t;
		const at: Pt = [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]];
		const tx = 2 * u * (c[0] - a[0]) + 2 * t * (b[0] - c[0]);
		const ty = 2 * u * (c[1] - a[1]) + 2 * t * (b[1] - c[1]);
		// The normal that points up (negative y).
		const angle = (Math.atan2(-tx, ty) * 180) / Math.PI;
		const up = ty < 0 ? angle : angle + 180;
		return { at, angle: ((up % 360) + 540) % 360 - 180 };
	});
}

/** Where a lash grows on the left eye: the root and outward angle of each, by shape and style. */
function roots(shape: LashShape, bodyY: number, kind: Exclude<LashId, "none">): { at: Pt; angle: number }[] {
	if (shape === "rect") {
		// Nested slightly inside the upper outer corner of the rounded rectangle (centre x 41, radius 21).
		const angles = kind === "feminine" ? [-114, -135, -156] : [-132, -154];
		const r = 20.2;
		return angles.map((a) => ({ at: [41 + r * Math.cos(rad(a)), bodyY + 21 + r * Math.sin(rad(a))] as Pt, angle: a }));
	}
	if (shape === "arc") {
		const quad: [Pt, Pt, Pt] = [[C - 37, 68], [C, 22], [C + 37, 68]];
		const ts = kind === "feminine" ? [0.1, 0.19, 0.28] : [0.09, 0.19];
		return onQuad(...quad, ts);
	}
	// Closed sleeping crescent: sweep outward from the outer corner instead of pointing straight up.
	const quad: [Pt, Pt, Pt] = [[C - 36, 64], [C, 48], [C + 36, 64]];
	const ts = kind === "feminine" ? [0.06, 0.13, 0.21] : [0.06, 0.14];
	const base = onQuad(...quad, ts);
	const angles = kind === "feminine" ? [-154, -138, -122] : [-156, -140];
	return base.map((b, i) => ({ at: b.at, angle: angles[i] ?? b.angle }));
}

/** The lashes of the left eye as SVG: tapered `fill` paths sweeping outward from the outer corner. */
export function lashParts(kind: LashId, shape: LashShape, bodyY = 20): { fills: string[]; strokes: { d: string; width: number }[] } {
	if (kind === "none" || shape === "heart") return { fills: [], strokes: [] };
	if (kind === "feminine") {
		const lens = shape === "closed" ? [10.5, 12, 10] : shape === "arc" ? [12, 13.5, 11.5] : [11.5, 14.5, 12.5];
		const widths = [3.2, 3.6, 3.3];
		const curls = [-16, -18, -20];
		return {
			fills: roots(shape, bodyY, "feminine").map((r, i) => lash(r.at, r.angle, lens[i] ?? 12, widths[i] ?? 3.3, curls[i] ?? -18)),
			strokes: [],
		};
	}
	const lens = shape === "closed" ? [8.5, 7.2] : [9.5, 8.2];
	return {
		fills: roots(shape, bodyY, "masculine").map((r, i) => lash(r.at, r.angle, lens[i] ?? 8.2, 3.0, -9)),
		strokes: [],
	};
}

/**
 * Eyebrows (SPEC §4, add-ons): drawn in the left eye's 108-unit box (mirrored for the right eye),
 * rendered above `.blinker` so they track expression, slant, and lid opening without collapsing
 * during blinks. Base shapes sit cleanly above the eye (`y ≈ 1.5…11`, centered near `y = 6`).
 */
const BROW_SHAPES: Record<Exclude<BrowId, "none">, string> = {
	soft: "M 84 7.2 C 74 2.2 42 1.2 18 8.2 C 17 9.4 18.2 10.6 19.6 10.2 C 42 5.4 72 6.0 82.8 9.8 C 84.8 10.4 85.8 8.2 84 7.2 Z",
	natural: "M 84 5.2 C 86 5.2 86.5 9.8 83.5 10.2 C 66 8.4 44 7.2 18 10.0 C 16.5 10.2 16.2 8.6 17.6 7.8 C 36 2.8 64 3.0 84 5.2 Z",
	thick: "M 83 3.2 C 87.5 3.4 87.5 11.4 82.5 11.4 C 63 10.4 40 10.2 21 11.2 C 16.5 11.4 16.5 5.4 20.8 4.8 C 40 2.6 63 2.4 83 3.2 Z",
	arched: "M 84 5.4 C 85.8 6.0 85.5 9.4 82.8 9.2 C 66 6.8 50 4.6 38 4.8 C 31 5.0 24 8.0 17.4 10.4 C 16.2 10.8 15.8 9.5 16.8 8.6 C 25 2.4 33 1.2 42 1.5 C 55 2.0 70 3.6 84 5.4 Z",
};

/** Vertical offset `dy` and tilt `angle` (deg in left-eye coords: + tilts inner down, - tilts inner up). */
export function browPose(expression: EyeState, shape: LashShape, side = 0): { dy: number; angle: number } {
	switch (expression) {
		case "error":
			return { dy: 2.5, angle: 9 };
		case "sad":
			return { dy: 1.5, angle: -9 };
		case "surprised":
			return { dy: -2.5, angle: -3 };
		case "cleared":
			return { dy: -2, angle: -2 };
		case "listening":
			return { dy: -1.5, angle: -2 };
		case "thinking":
		case "pondering":
			return side === 1 ? { dy: -1.5, angle: -3 } : { dy: 1, angle: 3 };
		case "happy":
			return { dy: 11.5, angle: -4 };
		case "sleeping":
			return { dy: 21, angle: 0 };
		case "hearts":
			return { dy: 5, angle: -4 };
		case "drawing":
			return side === 1 ? { dy: -1, angle: -3 } : { dy: 2, angle: 3 };
		default:
			return { dy: 0, angle: 0 };
	}
}

/** Eyebrow path and transform for one eye in its 108-unit box. */
export function browParts(kind: BrowId, shape: LashShape, expression: EyeState, side = 0): { d: string | null; dy: number; angle: number } {
	if (kind === "none") return { d: null, dy: 0, angle: 0 };
	const pose = browPose(expression, shape, side);
	return { d: BROW_SHAPES[kind], ...pose };
}

/**
 * Hair is drawn in its own box in pill units (the pill is 92 units wide, x 0 to 92): the pill's
 * top edge is the line y = `HAIR_VIEW.top` and its bottom edge y = `HAIR_VIEW.top + HAIR_VIEW.pill`.
 * Short styles sit on top of the pill like hair on a head, hugging its curve at the sides and
 * coming a little way onto it; bangs fall over the forehead to just above the brows, never to the
 * eyes. Long styles also fall down both sides of the pill and past its bottom edge, up to
 * `HAIR_VIEW.side` units past each side and `HAIR_VIEW.below` units below. The pill is a stadium
 * (its ends are half circles of radius 28 units). The `back` shapes are drawn behind the pill and
 * everything else in front of it, so the hair frames the face. The window grows to hold it
 * (stage.ts `stripFor`, `sideFor`).
 */
export const HAIR_VIEW = { w: 92, top: 40, pill: 56, side: 12, below: 30 } as const;

/** The whole hair box as an SVG viewBox: from `x` (past the pill's left side), `w` by `h`. */
export const HAIR_BOX = { x: -HAIR_VIEW.side, w: HAIR_VIEW.w + 2 * HAIR_VIEW.side, h: HAIR_VIEW.top + HAIR_VIEW.pill + HAIR_VIEW.below } as const;

/** How far the hair rises above the pill's top edge at most (any style), px, for a pill `pillW` px wide. */
export function hairAbove(pillW: number): number {
	return Math.ceil((pillW * HAIR_VIEW.top) / HAIR_VIEW.w);
}

/** The pill's top edge at `x` (units), as y in the hair box: flat in the middle, curving down at the ends. */
export function pillTopAt(x: number): number {
	const r = 28;
	const from = Math.min(x, HAIR_VIEW.w - x);
	if (from >= r) return HAIR_VIEW.top;
	const dx = r - Math.max(from, 0);
	return HAIR_VIEW.top + r - Math.sqrt(Math.max(r * r - dx * dx, 0));
}

export interface HairArtwork {
	/** Locks behind the main shape, in a deeper shade. */
	back: string[];
	/** The main shapes, in the hair's gradient. */
	fills: string[];
	/** Thin darker lines that show the flow of the hair. */
	strands: string[];
	/** Soft light sheen lines. */
	shines: string[];
	tie: { path: string; highlight: string } | null;
	/** More ties without a highlight (pigtails). */
	ties?: string[];
	/** False for shapes that overlap into one silhouette (curls): no edge line between them. */
	outline?: boolean;
}

const pt = (x: number, y: number) => `${f(x)} ${f(y)}`;
const EDGE_L = 8;
const EDGE_R = HAIR_VIEW.w - EDGE_L;

/** A rounded dome over the pill from `EDGE_L` to `EDGE_R`, crown at `crown` (y): the start of a
 * path that runs up the left side, over the top and down the right side; the caller closes it
 * along the hairline. */
function dome(crown: number, shoulder = 0.55): string {
	const yL = pillTopAt(EDGE_L);
	const k = HAIR_VIEW.top - crown;
	return `M ${pt(EDGE_L, yL)} C ${pt(EDGE_L - 3, yL - k * shoulder)} ${pt(20, crown)} ${pt(46, crown)} C ${pt(72, crown)} ${pt(EDGE_R + 3, yL - k * shoulder)} ${pt(EDGE_R, yL)}`;
}

/** A hairline from the right edge back to the left one, dipping `dip` units onto the pill in
 * the middle and resting on the pill's curve at the ends. */
function hairline(dip: number): string {
	const y = HAIR_VIEW.top + dip;
	return `C ${pt(76, y - 1)} ${pt(62, y)} ${pt(46, y)} C ${pt(30, y)} ${pt(16, y - 1)} ${pt(EDGE_L, pillTopAt(EDGE_L))} Z`;
}

/** A fringe of pointed locks from the right edge back to the left: `tips` are the lock points
 * (right to left), each joined to the next by a soft notch `notch` units higher. */
function fringe(tips: [number, number][], notch: number): string {
	let d = "";
	let prev: [number, number] = [EDGE_R, pillTopAt(EDGE_R)];
	for (const [x, y] of [...tips, [EDGE_L, pillTopAt(EDGE_L)] as [number, number]]) {
		const mx = (prev[0] + x) / 2;
		const my = Math.min(prev[1], y) - notch;
		// Up into the notch, then down into the tip with a slight curl.
		d += ` Q ${pt(prev[0] - (prev[0] - mx) * 0.2, my)} ${pt(mx, my)} Q ${pt(x + (mx - x) * 0.15, my + (y - my) * 0.25)} ${pt(x, y)}`;
		prev = [x, y];
	}
	return `${d} Z`;
}

/** A circle as a path (four cubic curves, so every hair path is plain coordinate pairs), for curls and the bun. */
function circle(cx: number, cy: number, r: number): string {
	const k = r * 0.5523;
	return `M ${pt(cx - r, cy)} C ${pt(cx - r, cy - k)} ${pt(cx - k, cy - r)} ${pt(cx, cy - r)} C ${pt(cx + k, cy - r)} ${pt(cx + r, cy - k)} ${pt(cx + r, cy)} C ${pt(cx + r, cy + k)} ${pt(cx + k, cy + r)} ${pt(cx, cy + r)} C ${pt(cx - k, cy + r)} ${pt(cx - r, cy + k)} ${pt(cx - r, cy)} Z`;
}

const circles = (list: [number, number, number][]) => list.map(([x, y, r]) => circle(x, y, r));

/** The same path mirrored left to right across the pill's middle. Only for paths made of
 * M, L, C and Q commands and coordinate pairs. */
function mirror(d: string): string {
	let i = 0;
	return d.replace(/-?\d+(\.\d+)?/g, (n) => (i++ % 2 === 0 ? String(f(HAIR_VIEW.w - Number(n))) : n));
}
const both = (d: string) => [d, mirror(d)];

/** Hair as SVG in the `HAIR_BOX`: back locks (behind the pill), main fills, strands, shines, and a tie. */
export function hairShapes(kind: HairId): HairArtwork {
	switch (kind) {
		case "tuft":
			// A close cap with one big cowlick curl rising from the crown and hooking over.
			return {
				back: ["M 52 29 C 54 22 60 18 66 19 C 62 21 59 25 58 29.5 Z"],
				fills: [
					`${dome(27, 0.5)} ${hairline(4)}`,
					"M 40 29 C 36 19 40 8 51 4 C 60 1 68 5 67 12 C 66 17 60 18 58 14.5 C 57 12 59 10 61 11 C 60 8 54 8 51 11 C 47 15 47 22 51 29 Z",
				],
				strands: ["M 44 28 C 42 21 44 13 50 8.5", "M 20 38 Q 30 32 40 31", "M 72 38 Q 62 32 52 31"],
				shines: ["M 44 20 C 44 14 47 9 52 7", "M 24 33 Q 32 29.5 38 29.5"],
				tie: null,
			};
		case "bangs":
			// A full rounded head of hair with a fringe of soft pointed locks over the brow.
			return {
				back: [],
				fills: [
					`${dome(10, 0.62)}${fringe(
						[
							[75, 48.6],
							[61, 50.4],
							[46, 50],
							[31, 50.4],
							[17, 48.6],
						],
						8.5,
					)}`,
				],
				strands: ["M 46 12 Q 44 26 46 42", "M 32 15 Q 27 28 30 42", "M 60 15 Q 65 28 62 42", "M 20 22 Q 15 33 16 42", "M 72 22 Q 77 33 76 42"],
				shines: ["M 22 22 C 27 15 36 12.5 44 12.5", "M 52 13 Q 58 13.5 62 15.5"],
				tie: null,
			};
		case "bun":
			// A smooth cap combed up to a round top-knot, held by a tie.
			return {
				back: [circle(46, 12.5, 11)],
				fills: [`${dome(21, 0.5)} ${hairline(3.5)}`, circle(46, 11.5, 9.5)],
				strands: ["M 16 40 Q 26 28 41 22.5", "M 76 40 Q 66 28 51 22.5", "M 30 40 Q 36 30 44 23", "M 62 40 Q 56 30 48 23", "M 40 8 Q 46 4.5 52 8", "M 39 13.5 Q 46 17 53 13.5"],
				shines: ["M 39.5 7 Q 42 3.5 47 3", "M 22 32 Q 28 26 36 23.5"],
				tie: {
					path: "M 37.5 20 Q 46 23.5 54.5 20 C 56 20.6 56 23.4 54.2 23.8 Q 46 27 37.8 23.8 C 36 23.4 36 20.6 37.5 20 Z",
					highlight: "M 41 22.4 Q 46 23.8 51 22.4",
				},
			};
		case "curly": {
			// A cloud of round curls over the head, a darker row behind for depth.
			const curl = (x: number, y: number) => `M ${pt(x - 2.4, y)} C ${pt(x - 2.4, y - 3.2)} ${pt(x + 2.4, y - 3.2)} ${pt(x + 2.4, y)} Q ${pt(x + 2.4, y + 1.6)} ${pt(x + 1.6, y + 1.6)}`;
			return {
				back: circles([
					[13, 38, 6.5],
					[20, 27, 8],
					[33, 19, 8.5],
					[46, 16, 9],
					[59, 19, 8.5],
					[72, 27, 8],
					[79, 38, 6.5],
				]),
				fills: circles([
					[14.5, 41, 6],
					[22, 31, 7.5],
					[33, 24, 8],
					[46, 21.5, 8.5],
					[59, 24, 8],
					[70, 31, 7.5],
					[77.5, 41, 6],
					[28, 38, 6.5],
					[46, 35, 7],
					[64, 38, 6.5],
					[38, 42, 4.5],
					[54, 42, 4.5],
					[39.5, 28, 7],
					[52.5, 28, 7],
					[18, 39, 6],
					[74, 39, 6],
				]),
				strands: [curl(33, 24), curl(46, 21.5), curl(59, 24), curl(22, 31), curl(70, 31), curl(46, 35)],
				shines: ["M 41 16.5 Q 45 14 50 15", "M 28 20 Q 31 17.5 35 18", "M 17 27 Q 19 25 22 25"],
				tie: null,
				outline: false,
			};
		}
		case "spiky": {
			// Short spikes standing up, tallest in the middle, on a close cap.
			const spikes: [number, number][] = [
				[13, 22],
				[23, 12],
				[34, 5],
				[46, 2],
				[58, 5],
				[69, 12],
				[79, 22],
			];
			let top = `M ${pt(EDGE_L, pillTopAt(EDGE_L))} Q ${pt(7, 33)} ${pt(10, 30)}`;
			let x0 = 10;
			for (const [x, y] of spikes) {
				const base = 29 - Math.abs(46 - x) * 0.05;
				top += ` Q ${pt((x0 + x) / 2 - 1, (base + y) / 2)} ${pt(x, y)} Q ${pt(x + 1.5, (base + y) / 2 + 2)} ${pt(Math.min(x + 5, 84), base)}`;
				x0 = x + 5;
			}
			top += ` Q ${pt(85, 33)} ${pt(EDGE_R, pillTopAt(EDGE_R))}`;
			return {
				back: [],
				fills: [`${top} ${hairline(3.5)}`],
				strands: spikes.map(([x, y]) => `M ${pt(x + 2, 29)} L ${pt(x + 0.4, y + 5)}`),
				shines: ["M 44 14 L 45.5 6", "M 33 15 L 34 9"],
				tie: null,
			};
		}
		case "swept":
			// A short side-swept quiff: volume lifts at the front left and sweeps over to the right.
			return {
				back: ["M 70 20 C 78 24 84 32 84 42 C 80 36 75 31 68 28 Z"],
				fills: [
					`M ${pt(EDGE_L, pillTopAt(EDGE_L))} C 4 34 8 20 18 12 C 26 5.5 38 2.5 50 4.5 C 64 7 77 14 82 26 C 85 33 85 40 ${pt(EDGE_R, pillTopAt(EDGE_R))} C 78 43 68 41.5 58 41.5 C 46 41.5 36 43.5 28 46.5 C 21 47.5 13 47.5 ${pt(EDGE_L, pillTopAt(EDGE_L))} Z`,
				],
				strands: ["M 16 30 C 26 16 44 11 64 15", "M 22 40 C 32 26 50 22 72 27", "M 32 44 C 44 34 60 32 78 36"],
				shines: ["M 18 20 C 25 11.5 36 7.5 47 8", "M 54 10 Q 63 11.5 70 16"],
				tie: null,
			};
		case "sidebangs":
			// A long fringe swept from a part on the right down across the forehead to the left
			// side, ending just past the pill's edge; short hair behind.
			return {
				back: ["M 46 10 C 14 10 -6 30 -6 58 C -6 70 -3 78 0 82 L 92 82 C 95 78 98 70 98 58 C 98 30 78 10 46 10 Z"],
				fills: [
					"M 64 12 C 84 14 97 34 93 60 C 91 53 87 49 81 47 C 76 45.6 71 45 66 45 C 53 46 40 48 29 50.4 C 19 52.6 11 57.6 5 65 C 1 69.5 -2.5 74 -4 78 C -7.5 64 -6 44 2 30 C 12 16 36 10 64 12 Z",
				],
				strands: ["M 62 14 C 46 22 26 36 10 58", "M 70 18 C 56 28 40 40 22 50", "M 54 14 C 36 20 18 34 4 54"],
				shines: ["M 16 26 C 26 18 40 14 54 14"],
				tie: null,
			};
		case "bob": {
			// A chin-length bob with a blunt fringe; the ends curl in just under the pill.
			return {
				back: ["M 46 10 C 15 10 -9 30 -10 62 C -11 82 -7 98 0 104 C 9 108 17 104 20 100 L 72 100 C 75 104 83 108 92 104 C 99 98 103 82 102 62 C 101 30 77 10 46 10 Z"],
				fills: [
					"M -3 70 C -7 36 13 13 46 13 C 79 13 99 36 95 70 C 93 61 89 54 83 50.2 Q 64 49 46 50.4 Q 28 49 9 50.2 C 3 54 -1 61 -3 70 Z",
					...both("M -1 56 C -9 70 -10 90 -3 101 C 1 106 8 106 12 102 C 7 97 5 90 5 82 C 5 72 7 63 12 55 Z"),
				],
				strands: ["M 46 14 L 46 49", "M 30 16 Q 24 32 22 49", "M 62 16 Q 68 32 70 49", ...both("M 2 62 Q -3 80 3 98")],
				shines: ["M 20 22 C 27 16 36 14.5 44 14.5", ...both("M -4 68 Q -5 80 -2 90")],
				tie: null,
			};
		}
		case "long": {
			// Long straight hair with a centre part, falling past the pill on both sides.
			return {
				back: ["M 46 8 C 19 8 -5 23 -7 52 L -11 118 Q -6 124 2 122 Q 9 126 16 121 L 76 121 Q 83 126 90 122 Q 98 124 103 118 L 99 52 C 97 23 73 8 46 8 Z"],
				fills: [
					"M 3 66 C -1 40 16 12 46 12 C 76 12 93 40 89 66 C 85 56 80 50 74 47.5 C 64 44 53 44.4 46 42.6 C 39 44.4 28 44 18 47.5 C 12 50 7 56 3 66 Z",
					...both("M 3 49 C -3 64 -4 84 -2 104 C -1 112 1 119 3 125 C 7 118 9 108 9 98 C 10 85 12 67 17 52 Z"),
				],
				strands: ["M 46 13 L 46 42", "M 40 14 C 30 20 22 32 18 46", "M 52 14 C 62 20 70 32 74 46", ...both("M 4 58 C 1 76 1 98 4 118")],
				shines: ["M 22 24 C 27 17 35 14 42 13.6", "M 70 24 C 65 17 57 14 50 13.6", ...both("M -1 66 C -2 80 -2 92 -1 102")],
				tie: null,
			};
		}
		case "waves": {
			// Long waves with a side part: soft S-curves down both sides and past the pill.
			return {
				back: ["M 46 8 C 18 8 -6 24 -8 52 C -12 64 -4 74 -9 86 C -12 98 -4 108 -8 120 C 3 126 15 123 22 119 L 70 119 C 77 123 89 126 100 120 C 96 108 104 98 101 86 C 96 74 104 64 100 52 C 98 24 74 8 46 8 Z"],
				fills: [
					"M 4 64 C -2 38 14 11 44 11 C 74 11 94 36 88 64 C 86 54 80 48 70 45 C 58 42 44 43 34 44.4 C 26 45.4 16 48 10 54 C 7 57 5 60 4 64 Z",
					...both("M 4 51 C -4 61 4 70 -2 80 C -8 90 2 100 -4 110 C -2 116 1 120 5 124 C 10 113 4 104 8 94 C 12 84 6 76 10 66 C 12 60 13 56 15 51 Z"),
				],
				strands: ["M 34 12 C 30 22 24 34 22 44", "M 40 12 C 52 20 64 30 74 44", ...both("M 3 58 C -2 66 4 74 0 82 C -4 92 3 100 -1 110")],
				shines: ["M 16 26 C 22 17 32 13 40 12.4", ...both("M -4 70 C -6 76 -4 80 -6 86")],
				tie: null,
			};
		}
		case "ponytail":
			// Sleek hair pulled back to a high tie, the tail falling down behind the right side.
			return {
				back: ["M 64 14 C 82 7 101 17 103 40 C 104 60 97 76 101 96 C 103 108 99 118 91 125 C 93 112 89 100 87 88 C 85 70 91 52 85 36 C 81 26 73 21 66 23 Z"],
				fills: [`${dome(16, 0.5)} ${hairline(3.5)}`],
				strands: ["M 18 40 Q 34 22 64 17", "M 30 41 Q 44 26 66 19", "M 76 40 Q 76 28 70 20", "M 92 40 C 96 58 92 78 95 100", "M 97 46 C 100 62 96 80 99 104"],
				shines: ["M 22 30 Q 34 19 52 16", "M 94 30 Q 99 40 99 52"],
				tie: {
					path: "M 62.4 13.4 C 64.4 10.6 69.6 10.2 71.6 12.8 C 73.2 15 72 19.6 69.6 21.8 C 67 23.6 63 22.4 62 19.6 C 61.4 17.4 61.4 15 62.4 13.4 Z",
					highlight: "M 64.4 13.6 Q 67 12.4 69.6 13.6",
				},
			};
		case "pigtails":
			// A centre part and two tails tied at the sides, hanging down past the pill.
			return {
				back: both("M 8 30 C -6 30 -12 46 -11 62 C -10 80 -12 96 -7 110 C -5 116 -1 119 1 116 C 3 102 -1 88 3 74 C 5 60 5 46 12 38 Z"),
				fills: [
					`${dome(17, 0.5)} C 76 43 64 44 52 43.6 C 49 43.4 47 42.8 46 41.6 C 45 42.8 43 43.4 40 43.6 C 28 44 16 43 ${pt(EDGE_L, pillTopAt(EDGE_L))} Z`,
				],
				strands: ["M 46 18 L 46 41", "M 40 19 C 30 24 20 30 12 34", "M 52 19 C 62 24 72 30 80 34", ...both("M -4 50 C -6 70 -7 90 -3 108")],
				shines: ["M 24 27 C 30 21 37 19 43 18.6", "M 68 27 C 62 21 55 19 49 18.6"],
				tie: null,
				ties: both("M 2 30.6 C 4.4 28.4 9.6 28.4 11.4 31 C 12.6 33 11.4 36.4 9 37.4 C 6.6 38.4 3 37.6 1.8 35.6 C 1 34 1 32 2 30.6 Z"),
			};
		default:
			return { back: [], fills: [], strands: [], shines: [], tie: null };
	}
}

/** Every coordinate pair of a path (all hair paths are M, L, C, Q and Z with pairs). */
export function pathPoints(d: string): [number, number][] {
	const n = (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
	return Array.from({ length: Math.floor(n.length / 2) }, (_, i) => [n[2 * i]!, n[2 * i + 1]!]);
}

/**
 * How far a style's drawing reaches past the pill, in units, from the shapes themselves: `left`
 * and `right` past the pill's sides, `above` its top edge, and `down` from its top edge (more
 * than `HAIR_VIEW.pill` for hair that falls past the bottom). A curve stays inside its control
 * points, so taking every point never undercounts.
 */
export function hairOverhang(kind: HairId): { left: number; right: number; above: number; down: number } {
	const h = hairShapes(kind);
	const points = [...h.back, ...h.fills, ...h.strands, ...h.shines, ...(h.ties ?? []), ...(h.tie ? [h.tie.path, h.tie.highlight] : [])].flatMap(pathPoints);
	if (points.length === 0) return { left: 0, right: 0, above: 0, down: 0 };
	const xs = points.map(([x]) => x);
	const ys = points.map(([, y]) => y);
	return {
		left: Math.max(0, -Math.min(...xs)),
		right: Math.max(0, Math.max(...xs) - HAIR_VIEW.w),
		above: Math.max(0, HAIR_VIEW.top - Math.min(...ys)),
		down: Math.max(0, Math.max(...ys) - HAIR_VIEW.top),
	};
}

/** `hairOverhang` in px for a pill `pillW` px wide, rounded up (with half a pixel for the edge
 * stroke), so the window and its clip always hold the whole drawing. */
export function hairReach(kind: HairId, pillW: number): { left: number; right: number; above: number; down: number } {
	const o = hairOverhang(kind);
	const px = (units: number) => (units > 0 ? Math.ceil((pillW * units) / HAIR_VIEW.w + 0.5) : 0);
	return { left: px(o.left), right: px(o.right), above: px(o.above), down: px(o.down) };
}

/**
 * The mustache and beard (Settings > Appearance > Hair) sit on the pill's end, in a box of
 * `FACE_VIEW` units as wide as the pill: the pill fills y 0 to `FACE_VIEW.pill` (the box's
 * bottom is anchored to the pill's bottom edge), and the beard may hang `BEARD_HANG` units below
 * it, less than the gap to a bubble under the pill (stage.ts GAP) or to the strip's pills.
 */
export const BEARD_HANG = 3.5;
export const FACE_VIEW = { w: 92, pill: 56, h: 56 + BEARD_HANG } as const;

/** How far the beard hangs below the pill, px. */
export function beardBelow(pillW: number): number {
	return Math.ceil((pillW * BEARD_HANG) / FACE_VIEW.w);
}

/** A point on the pill's outline below its middle line, `t` 0 to 1 from the left end (y = 28)
 * round the bottom to the right end, pushed `out` units outward. */
function lowerEdge(t: number, out: number): [number, number] {
	const r = 28;
	// Arc length: a quarter circle, the flat bottom (36 units), a quarter circle.
	const quarter = (Math.PI * r) / 2;
	const flat = FACE_VIEW.w - 2 * r;
	const s = t * (2 * quarter + flat);
	if (s <= quarter) {
		const a = s / r;
		return [r - (r + out) * Math.cos(a), r + (r + out) * Math.sin(a)];
	}
	if (s <= quarter + flat) return [r + (s - quarter), 2 * r + out];
	const a = (s - quarter - flat) / r;
	return [FACE_VIEW.w - r + (r + out) * Math.sin(a), r + (r + out) * Math.cos(a)];
}

/** Points along the lower edge from `t0` to `t1`, `out` (units outward) a function of t. */
function along(t0: number, t1: number, out: (t: number) => number, steps = 18): [number, number][] {
	return Array.from({ length: steps + 1 }, (_, i) => {
		const t = t0 + ((t1 - t0) * i) / steps;
		return lowerEdge(t, out(t));
	});
}
/** The points as a polyline, kept inside the box (the outward push can poke past its sides). */
const line = (pts: [number, number][]) => pts.map(([x, y]) => pt(Math.min(Math.max(x, 0), FACE_VIEW.w), y)).join(" L ");

export interface FaceArtwork {
	fills: string[];
	strands: string[];
	shines: string[];
	/** Drawn faint, like a shadow (stubble). */
	soft: boolean;
}

const MUSTACHE_ART: Record<Exclude<MustacheId, "none">, FaceArtwork> = {
	classic: {
		fills: ["M 46 42.2 C 42 39.6 36 39.8 31.6 42.8 C 29.4 44.6 30.2 48.2 33.4 47.8 C 37.6 47.2 42 46.4 46 45.2 C 50 46.4 54.4 47.2 58.6 47.8 C 61.8 48.2 62.6 44.6 60.4 42.8 C 56 39.8 50 39.6 46 42.2 Z"],
		strands: ["M 35 44.6 Q 39 43 43 43.6", "M 57 44.6 Q 53 43 49 43.6"],
		shines: ["M 36 42.2 Q 40 40.8 44 41.8"],
		soft: false,
	},
	handlebar: {
		fills: ["M 46 43.2 C 42 41.4 36 42.2 31.8 44.6 C 27.6 47 23.6 46 23.3 42.4 C 23.1 40.8 24.6 40.2 25.2 41.4 C 25.8 43.6 28 43.8 30.4 41.8 C 35.4 38.4 42 38.8 46 41 C 50 38.8 56.6 38.4 61.6 41.8 C 64 43.8 66.2 43.6 66.8 41.4 C 67.4 40.2 68.9 40.8 68.7 42.4 C 68.4 46 64.4 47 60.2 44.6 C 56 42.2 50 41.4 46 43.2 Z"],
		strands: ["M 33 42.4 Q 38 40.6 43 41.6", "M 59 42.4 Q 54 40.6 49 41.6"],
		shines: ["M 35 41 Q 39 39.8 43 40.4"],
		soft: false,
	},
	pencil: {
		fills: ["M 33.6 44.4 Q 46 41.4 58.4 44.4 Q 59.2 45.4 58 45.8 Q 46 43.6 34 45.8 Q 32.8 45.4 33.6 44.4 Z"],
		strands: [],
		shines: [],
		soft: false,
	},
	walrus: {
		fills: ["M 46 40.6 C 40 38.6 32 39.2 28.8 42.8 C 26.8 45.8 27 49.6 28.6 51.8 C 29.8 49.8 31 49.6 32.2 51.6 C 33.4 49.6 35 49.4 36.2 51.6 C 37.4 49.2 39.4 49 40.6 51.2 C 41.8 48.8 44 48.6 46 50.2 C 48 48.6 50.2 48.8 51.4 51.2 C 52.6 49 54.6 49.2 55.8 51.6 C 57 49.4 58.6 49.6 59.8 51.6 C 61 49.6 62.2 49.8 63.4 51.8 C 65 49.6 65.2 45.8 63.2 42.8 C 60 39.2 52 38.6 46 40.6 Z"],
		strands: ["M 33 44 L 32.2 49.6", "M 38.4 43.2 L 38 49.6", "M 46 43 L 46 48.4", "M 53.6 43.2 L 54 49.6", "M 59 44 L 59.8 49.6"],
		shines: ["M 34 42.2 Q 40 40.4 45 41.4"],
		soft: false,
	},
};

const NOTHING: FaceArtwork = { fills: [], strands: [], shines: [], soft: false };

/** The mustache as SVG in the `FACE_VIEW` box, under the eyes. */
export function mustacheShapes(kind: MustacheId): FaceArtwork {
	return kind === "none" ? NOTHING : MUSTACHE_ART[kind];
}

/** The beard as SVG in the `FACE_VIEW` box, hugging the pill's lower curve. */
export function beardShapes(kind: BeardId): FaceArtwork {
	// How far the beard grows past the pill's outline: nothing at the sideburns, `BEARD_HANG` at the chin.
	const hang = (t: number) => BEARD_HANG * Math.sin(Math.PI * t) ** 2;
	/** Cheeks and chin: the outer edge along the pill, back along an inner edge that leaves the mouth clear. */
	const cheeks = (t0: number, out: (t: number) => number, inner: string, inset: number) => {
		const outer = along(t0, 1 - t0, out);
		const [sx, sy] = outer[0]!;
		const [ex, ey] = outer[outer.length - 1]!;
		return `M ${line(outer)} L ${pt(ex - inset, ey - 1.5)} ${inner} ${pt(sx + inset, sy - 1.5)} Z`;
	};
	switch (kind) {
		case "full":
			return {
				fills: [cheeks(0.04, (t) => 0.6 + hang(t), "C 82 31 77 41 67 45.6 C 59 48.8 52 46.6 46 46.6 C 40 46.6 33 48.8 25 45.6 C 15 41 10 31", 5)],
				strands: ["M 10 38 Q 14 47 22 51.5", "M 82 38 Q 78 47 70 51.5", "M 36 52.6 Q 46 56.6 56 52.6", "M 28 50 Q 31 55 35 57.4", "M 64 50 Q 61 55 57 57.4", "M 46 49.5 L 46 54"],
				shines: ["M 8.5 38 Q 11 44 15.5 48"],
				soft: false,
			};
		case "chinstrap": {
			const outer = along(0.08, 0.92, (t) => 0.4 + hang(t) * 0.7);
			const inner = along(0.92, 0.08, () => -3.2);
			return { fills: [`M ${line(outer)} L ${line(inner)} Z`], strands: [], shines: [], soft: false };
		}
		case "goatee":
			return {
				fills: ["M 37.2 50.4 C 40.4 52.4 51.6 52.4 54.8 50.4 C 55.8 53.6 52.6 58.8 46 59.5 C 39.4 58.8 36.2 53.6 37.2 50.4 Z"],
				strands: ["M 42 53.6 Q 43.4 56.4 45 58", "M 50 53.6 Q 48.6 56.4 47 58"],
				shines: ["M 40 52.6 Q 43 53.8 46 53.8"],
				soft: false,
			};
		case "stubble":
			return {
				fills: [cheeks(0.06, (t) => 0.3 + hang(t) * 0.4, "C 82 33 77 42 67 46.4 C 59 49.4 52 48 46 48 C 40 48 33 49.4 25 46.4 C 15 42 10 33", 4)],
				strands: [],
				shines: [],
				soft: true,
			};
		default:
			return NOTHING;
	}
}
