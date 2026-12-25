import assert from "node:assert/strict";
import { test } from "node:test";
import { INIT_FILE } from "./fixtures";
import { analyzeText, sliceOf } from "./harness";

const APP_ROOT = "C:/ws/src/ServerScriptService/App";
const DECODER = `${APP_ROOT}/Utils/Decoder.module.lua`;

async function singleTarget(Text: string, FilePath = INIT_FILE): Promise<string | undefined> {
	const { Links } = await analyzeText(Text, FilePath);
	assert.ok(Links.length <= 1, `expected at most one link, got ${Links.length}`);
	return Links[0]?.Target;
}

test("resolves an alias onto the source tree, not the staged bundle", async () => {
	assert.equal(
		await singleTarget('require("@server/Ast/Normalize")'),
		`${APP_ROOT}/Ast/Normalize.module.lua`,
	);
});

test("resolves @self against the requiring file", async () => {
	assert.equal(await singleTarget('require("@self/Ast/Builder")'), `${APP_ROOT}/Ast/Builder.module.lua`);
	assert.equal(
		await singleTarget('require("@self/Normalize")', `${APP_ROOT}/Ast/Walk.module.lua`),
		`${APP_ROOT}/Ast/Normalize.module.lua`,
	);
});

test("resolves directory modules through their init file", async () => {
	assert.equal(await singleTarget('require("@server/Ast/Parser")'), `${APP_ROOT}/Ast/Parser/init.module.lua`);
	assert.equal(await singleTarget('require("@server/Ast/Parser/init")'), `${APP_ROOT}/Ast/Parser/init.module.lua`);
	assert.equal(await singleTarget('require("@server")'), `${APP_ROOT}/init.module.lua`);
});

test("resolves relative and bare specifiers", async () => {
	assert.equal(await singleTarget('require("./Ast/Builder")'), `${APP_ROOT}/Ast/Builder.module.lua`);
	assert.equal(await singleTarget('require("Ast/Builder")'), `${APP_ROOT}/Ast/Builder.module.lua`);
	assert.equal(
		await singleTarget('require("../Config/Defaults")', DECODER),
		`${APP_ROOT}/Config/Defaults.module.lua`,
	);
	assert.equal(await singleTarget('require(".")'), `${APP_ROOT}/init.module.lua`);
});

test("resolves other aliases", async () => {
	assert.equal(await singleTarget('require("@shared/Loader")'), "C:/ws/src/ReplicatedStorage/Shared/Loader.module.lua");
	assert.equal(await singleTarget('require("@lib/Pledge")'), "C:/ws/src/ReplicatedStorage/Lib/Pledge.module.lua");
});

test("tolerates explicit extensions and casing", async () => {
	assert.equal(await singleTarget('require("@server/Ast/Normalize.lua")'), `${APP_ROOT}/Ast/Normalize.module.lua`);
	assert.equal(await singleTarget('require("@server/ast/normalize")'), `${APP_ROOT}/Ast/Normalize.module.lua`);
});

test("links every resolvable require with its literal range", async () => {
	const Text = ['local A = require("@server/Ast/Normalize")', 'local B = require("@shared/Loader")'].join("\n");
	const { Links } = await analyzeText(Text, INIT_FILE);
	assert.deepEqual(
		Links.map((Link) => sliceOf(Text, Link)),
		['"@server/Ast/Normalize"', '"@shared/Loader"'],
	);
});

test("merges user aliases over the config file", async () => {
	const { Links } = await analyzeText('require("@custom/Pledge")', INIT_FILE, {
		Settings: { Aliases: { "@custom": "src/ReplicatedStorage/Lib" } },
	});
	assert.equal(Links[0]?.Target, "C:/ws/src/ReplicatedStorage/Lib/Pledge.module.lua");
});

test("resolves the require shorthand without parentheses", async () => {
	assert.equal(await singleTarget('require "@server/Ast/Normalize"'), `${APP_ROOT}/Ast/Normalize.module.lua`);
	assert.equal(await singleTarget('require[[./Ast/Builder]]'), `${APP_ROOT}/Ast/Builder.module.lua`);
	assert.equal(await singleTarget('local Thing = require "@shared/Loader"'), "C:/ws/src/ReplicatedStorage/Shared/Loader.module.lua");
});

test("leaves unresolvable requires unlinked", async () => {
	assert.equal(await singleTarget('require("@server/Missing/Thing")'), undefined);
	assert.equal(await singleTarget('require("@unknown/Ast")'), undefined);
});
