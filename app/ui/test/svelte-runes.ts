// Test preload: compiles `*.svelte.ts` modules (runes) so bun can import them, as vite does.
import { plugin } from "bun";
import { compileModule } from "svelte/compiler";

plugin({
	name: "svelte-runes",
	setup(build) {
		build.onLoad({ filter: /\.svelte\.ts$/ }, async ({ path }) => {
			const source = new Bun.Transpiler({ loader: "ts" }).transformSync(await Bun.file(path).text());
			const { js } = compileModule(source, { filename: path, generate: "client" });
			return { contents: js.code, loader: "js" };
		});
	},
});
