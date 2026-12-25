import assert from "node:assert/strict";
import { test } from "node:test";
import { scanRequires } from "../core/requireScanner";

test("finds string and instance requires with their exact ranges", () => {
	const Text = [
		'local Builder = require("@self/Ast/Builder")',
		"local Walker = require(script.Parent.Walk)",
		'local Loader = require(game:GetService("ReplicatedStorage").Shared.Loader)',
	].join("\n");

	const References = scanRequires(Text);
	assert.equal(References.length, 3);

	assert.deepEqual(
		References.map((Reference) => Text.slice(Reference.Start, Reference.End)),
		['"@self/Ast/Builder"', "script.Parent.Walk", 'game:GetService("ReplicatedStorage").Shared.Loader'],
	);

	const Instance = References[1]!;
	assert.equal(Instance.Kind, "instance");
	if (Instance.Kind === "instance") {
		assert.equal(Instance.Root, "script");
		assert.deepEqual(Instance.Operations, [
			{ Kind: "parent" },
			{ Kind: "child", Name: "Walk" },
		]);
	}
});

test("reads WaitForChild, FindFirstChild and bracket children", () => {
	const Text = [
		'require(script:WaitForChild("Walk"))',
		'require(script.Parent:FindFirstChild("Walk", 5))',
		'require(script.Parent["Walk"])',
	].join("\n");

	const References = scanRequires(Text);
	assert.equal(References.length, 3);
	for (const Reference of References) {
		assert.equal(Reference.Kind, "instance");
	}
	if (References[0]!.Kind === "instance") {
		assert.deepEqual(References[0]!.Operations, [{ Kind: "child", Name: "Walk" }]);
	}
	if (References[2]!.Kind === "instance") {
		assert.deepEqual(References[2]!.Operations, [
			{ Kind: "parent" },
			{ Kind: "child", Name: "Walk" },
		]);
	}
});

test("ignores requires in comments, strings, member calls and variables", () => {
	const Text = [
		'-- require("@server/Commented")',
		'local Text = "require(\'@server/Stringed\')"',
		'local Member = object.require("@server/Member")',
		"local Variable = require(Dynamic)",
		"function require() end",
		"local require = 5",
	].join("\n");

	assert.deepEqual(scanRequires(Text), []);
});

test("finds require shorthand with string and long-bracket arguments", () => {
	const Text = ['local Thing = require "@server/Ast"', "local Other = require[[./Other]]"].join("\n");

	const References = scanRequires(Text);
	assert.equal(References.length, 2);
	for (const Reference of References) {
		assert.equal(Reference.Kind, "string");
		if (Reference.Kind === "string") {
			assert.ok(Reference.Specifier);
		}
	}
	if (References[0]!.Kind === "string") {
		assert.equal(References[0]!.Specifier, "@server/Ast");
	}
	if (References[1]!.Kind === "string") {
		assert.equal(References[1]!.Specifier, "./Other");
	}
});

test("finds bare instance requires", () => {
	const References = scanRequires("require(script)");
	assert.equal(References.length, 1);
	const Reference = References[0]!;
	assert.equal(Reference.Kind, "instance");
	if (Reference.Kind === "instance") {
		assert.equal(Reference.Root, "script");
		assert.deepEqual(Reference.Operations, []);
	}
});

test("ignores require shorthand with non-string arguments", () => {
	assert.deepEqual(scanRequires("local Thing = require Dynamic"), []);
});

test("reads bracket member access on instance chains", () => {
	const References = scanRequires([
		'require(script["Parent"]["Builder"])',
		'require(script["Parent"]:WaitForChild("Builder"))',
	].join("\n"));
	assert.equal(References.length, 2);
	for (const Reference of References) {
		assert.equal(Reference.Kind, "instance");
		if (Reference.Kind === "instance") {
			assert.deepEqual(Reference.Operations, [
				{ Kind: "parent" },
				{ Kind: "child", Name: "Builder" },
			]);
		}
	}
});
