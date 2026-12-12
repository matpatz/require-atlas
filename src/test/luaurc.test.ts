import assert from "node:assert/strict";
import { test } from "node:test";
import { createMemoryFileSystem } from "./memoryFileSystem";
import { analyzeText } from "./harness";

const LUAURC_FILES = {
	"C:/ws/.luaurc": '{ "aliases": { "@app": "./src/app" } }',
	"C:/ws/src/app/Foo.module.lua": "",
	"C:/ws/src/app/Nested/Bar.module.lua": "",
	"C:/ws/src/app/widgets/.luaurc": '{ "aliases": { "@local": "./lib" } }',
	"C:/ws/src/app/widgets/Baz.module.lua": "",
	"C:/ws/src/app/widgets/lib/Button.module.lua": "",
};

async function target(Text: string, FilePath: string, Files: Record<string, string> = LUAURC_FILES) {
	const { Links } = await analyzeText(Text, FilePath, { FileSystem: createMemoryFileSystem(Files) });
	return Links[0]?.Target;
}

test("resolves aliases declared in the nearest .luaurc", async () => {
	assert.equal(await target('require("@app/Foo")', "C:/ws/src/app/Nested/Bar.module.lua"), "C:/ws/src/app/Foo.module.lua");
});

test("uses the nearest .luaurc and resolves values relative to it", async () => {
	assert.equal(
		await target('require("@local/Button")', "C:/ws/src/app/widgets/Baz.module.lua"),
		"C:/ws/src/app/widgets/lib/Button.module.lua",
	);
	// The nested file shadows the root configuration, so @app is unknown there.
	assert.equal(await target('require("@app/Foo")', "C:/ws/src/app/widgets/Baz.module.lua"), undefined);
});

test("honours use_luau_configuration: false", async () => {
	const Files = {
		...LUAURC_FILES,
		"C:/ws/.darklua.json5": "{ bundle: { require_mode: { name: \"luau\", use_luau_configuration: false } } }",
	};
	assert.equal(await target('require("@app/Foo")', "C:/ws/src/app/Nested/Bar.module.lua", Files), undefined);
});

test("falls back to the darklua config alias when .luaurc does not define it", async () => {
	const Files = {
		...LUAURC_FILES,
		"C:/ws/.darklua.json5": '{ bundle: { require_mode: { name: "luau", aliases: { "@cfg": "./src/app" } } } }',
	};
	assert.equal(await target('require("@cfg/Foo")', "C:/ws/src/app/Nested/Bar.module.lua", Files), "C:/ws/src/app/Foo.module.lua");
});
