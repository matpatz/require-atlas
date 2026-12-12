import assert from "node:assert/strict";
import { test } from "node:test";
import { INIT_FILE } from "./fixtures";
import { analyzeText } from "./harness";

const APP_ROOT = "C:/ws/src/ServerScriptService/App";
const WALK = `${APP_ROOT}/Ast/Walk.module.lua`;
const BUILDER = `${APP_ROOT}/Ast/Builder.module.lua`;
const PARSER_INIT = `${APP_ROOT}/Ast/Parser/init.module.lua`;

async function singleTarget(Text: string, FilePath = WALK, InstanceRequires = true): Promise<string | undefined> {
	const { Links } = await analyzeText(Text, FilePath, { InstanceRequires });
	assert.ok(Links.length <= 1, `expected at most one link, got ${Links.length}`);
	return Links[0]?.Target;
}

test("resolves script.Parent children", async () => {
	assert.equal(await singleTarget("require(script.Parent.Builder)"), BUILDER);
});

test("resolves WaitForChild and FindFirstChild children", async () => {
	assert.equal(await singleTarget('require(script.Parent:WaitForChild("Builder"))'), BUILDER);
	assert.equal(await singleTarget('require(script.Parent:FindFirstChild("Builder", 5))'), BUILDER);
});

test("walks Parent chains", async () => {
	assert.equal(await singleTarget("require(script.Parent.Parent.Config.Defaults)"), `${APP_ROOT}/Config/Defaults.module.lua`);
});

test("resolves game and GetService roots", async () => {
	assert.equal(await singleTarget("require(game.ServerScriptService.App.Ast.Builder)", INIT_FILE), BUILDER);
	assert.equal(
		await singleTarget('require(game:GetService("ReplicatedStorage").Shared.Loader)', INIT_FILE),
		"C:/ws/src/ReplicatedStorage/Shared/Loader.module.lua",
	);
});

test("resolves an init file's parent folder", async () => {
	assert.equal(await singleTarget("require(script.Parent)", BUILDER), `${APP_ROOT}/Ast/init.module.lua`);
});

test("treats an init file as its folder", async () => {
	assert.equal(await singleTarget("require(script.Parent.Builder)", PARSER_INIT), BUILDER);
	assert.equal(await singleTarget("require(script.Raw)", PARSER_INIT), `${APP_ROOT}/Ast/Parser/Raw.module.lua`);
});

test("never links instance requires from outside the source root", async () => {
	assert.equal(await singleTarget("require(script.Parent.Builder)", "C:/ws/tools/build.lua"), undefined);
});

test("never links children of a plain module file", async () => {
	// A `Name.module.lua` file cannot have children; only `init.*` files map a
	// folder onto the module, so `script.Foo` has to stay unresolved there.
	assert.equal(await singleTarget('require(script.Builder)'), undefined);
});

test("leaves unresolvable chains unlinked", async () => {
	assert.equal(await singleTarget("require(game.ServerScriptService.App.Missing)"), undefined);
	assert.equal(await singleTarget("require(script.Parent.Missing)"), undefined);
});

test("can disable instance links without disabling string links", async () => {
	const Text = ['require(script.Parent.Builder)', 'require("@server/Ast/Normalize")'].join("\n");
	const { Links } = await analyzeText(Text, WALK, { InstanceRequires: false });
	assert.deepEqual(
		Links.map((Link) => Link.Target),
		[`${APP_ROOT}/Ast/Normalize.module.lua`],
	);
});
