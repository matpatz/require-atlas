import assert from "node:assert/strict";
import { test } from "node:test";
import { createMemoryFileSystem } from "./memoryFileSystem";
import { analyzeText } from "./harness";

const MAIN = "C:/ws/src/app/Main.lua";

const PATH_MODE_FILES = {
	"C:/ws/.darklua.json5": `{
		bundle: {
			require_mode: {
				name: "path",
				module_folder_name: "index",
				sources: {
					"@pkg": "./vendor",
					images: "./assets/image-links.json",
				},
			},
		},
	}`,
	"C:/ws/vendor/Tool/index.lua": "",
	"C:/ws/vendor/Plain.lua": "",
	"C:/ws/assets/image-links.json": "{}",
	"C:/ws/src/app/Data.json": "{}",
	"C:/ws/src/app/Main.lua": "",
};

async function target(Text: string, Files: Record<string, string> = PATH_MODE_FILES) {
	const { Links } = await analyzeText(Text, MAIN, { FileSystem: createMemoryFileSystem(Files) });
	return Links[0]?.Target;
}

test("resolves path-mode sources", async () => {
	assert.equal(await target('require("@pkg/Plain")'), "C:/ws/vendor/Plain.lua");
});

test("uses the configured module_folder_name", async () => {
	assert.equal(await target('require("@pkg/Tool")'), "C:/ws/vendor/Tool/index.lua");
});

test("resolves sources that point at a data file", async () => {
	assert.equal(await target('require("images")'), "C:/ws/assets/image-links.json");
});

test("resolves literal data file paths", async () => {
	assert.equal(await target('require("./Data.json")'), "C:/ws/src/app/Data.json");
});

test("resolves absolute module paths", async () => {
	assert.equal(await target('require("/ws/src/app/Data.json")'), "C:/ws/src/app/Data.json");
});

test("reads aliases from a convert_require rule", async () => {
	const Files = {
		"C:/ws/.darklua.json5": `{
			rules: [
				{
					rule: "convert_require",
					current: { name: "luau", aliases: { "@pkg": "./Packages" } },
					target: "roblox",
				},
			],
		}`,
		"C:/ws/Packages/Promise.module.lua": "",
		"C:/ws/src/app/Main.lua": "",
	};
	assert.equal(await target('require("@pkg/Promise")', Files), "C:/ws/Packages/Promise.module.lua");
});
