// A picture dropped on Winku, made ready for the model like a screenshot (capture.rs): the
// long edge at most MAX_EDGE px, as PNG, JPEG or WebP.
import type { ImageAttachment } from "../../../../engine/src/protocol.ts";
import type { DroppedImage } from "./shell.ts";

/** The long edge the shell scales screenshots to (capture.rs MAX_EDGE). */
export const MAX_EDGE = 1568;

const SENDABLE = new Set(["image/png", "image/jpeg", "image/webp"]);

/** Size after scaling so the long edge is at most `max` (never upscaled, never 0). */
export function fit(width: number, height: number, max = MAX_EDGE): [number, number] {
	const long = Math.max(width, height);
	if (long <= max || long === 0) return [width, height];
	return [Math.max(1, Math.round((width * max) / long)), Math.max(1, Math.round((height * max) / long))];
}

/** What a scaled picture is saved as: photos stay JPEG, everything else becomes PNG. */
export function outputType(mimeType: string): "image/png" | "image/jpeg" {
	return mimeType === "image/jpeg" ? "image/jpeg" : "image/png";
}

function base64ToBytes(data: string): Uint8Array<ArrayBuffer> {
	const raw = atob(data);
	const bytes = new Uint8Array(raw.length);
	for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
	return bytes;
}

function blobToBase64(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
		reader.onerror = () => reject(reader.error ?? new Error("couldn't read the picture"));
		reader.readAsDataURL(blob);
	});
}

/** Decodes, scales and re-encodes a dropped picture. Throws if it isn't one the webview can read. */
export async function toAttachment(image: DroppedImage): Promise<ImageAttachment> {
	const blob = new Blob([base64ToBytes(image.data)], { type: image.mimeType });
	const bitmap = await createImageBitmap(blob);
	try {
		const [w, h] = fit(bitmap.width, bitmap.height);
		// Small enough and already a type the model takes: send the file as it is.
		if (w === bitmap.width && h === bitmap.height && SENDABLE.has(image.mimeType)) {
			return { data: image.data, mimeType: image.mimeType as ImageAttachment["mimeType"] };
		}
		const canvas = document.createElement("canvas");
		canvas.width = w;
		canvas.height = h;
		const ctx = canvas.getContext("2d");
		if (!ctx) throw new Error("no canvas");
		ctx.imageSmoothingQuality = "high";
		ctx.drawImage(bitmap, 0, 0, w, h);
		const type = outputType(image.mimeType);
		const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.9));
		if (!out) throw new Error("couldn't encode the picture");
		return { data: await blobToBase64(out), mimeType: type };
	} finally {
		bitmap.close();
	}
}

/** Paths as they go into the message: quoted when they have spaces, separated by spaces. */
export function pathsText(paths: string[]): string {
	return paths.map((p) => (/\s/.test(p) ? `"${p}"` : p)).join(" ");
}
