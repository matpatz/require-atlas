import assert from "node:assert/strict";
import { test } from "node:test";
import { significantTokens, tokenize } from "../core/lexer";

test("reads quoted strings with escapes", () => {
	const Tokens = significantTokens('local A = "a\\nb"');
	const Strings = Tokens.filter((Token) => Token.Kind === "string");
	assert.equal(Strings.length, 1);
	assert.equal(Strings[0]!.Value, "a\nb");
});

test("reads long strings and long comments literally", () => {
	const Text = 'local A = [[ require("nope") ]] --[==[ require("nope") ]==]';
	const Tokens = significantTokens(Text);
	assert.equal(Tokens.filter((Token) => Token.Kind === "string").length, 1);
	assert.equal(Tokens.some((Token) => Token.Kind === "name" && Token.Value === "require"), false);
});

test("skips line comments", () => {
	const Tokens = significantTokens('-- require("@server/A")\nlocal A = 1');
	assert.equal(Tokens.some((Token) => Token.Kind === "name" && Token.Value === "require"), false);
});

test("flags interpolated backtick strings", () => {
	const Tokens = significantTokens("local A = `Hello {Name}` local B = `plain`");
	const Strings = Tokens.filter((Token) => Token.Kind === "string");
	assert.equal(Strings.length, 2);
	assert.equal(Strings[0]!.Interpolated, true);
	assert.equal(Strings[1]!.Interpolated, false);
});

test("reads \\u{...} escapes without swallowing the closing quote", () => {
	const Tokens = significantTokens('local A = "\\u{46}oo" local B = 2');
	const Strings = Tokens.filter((Token) => Token.Kind === "string");
	assert.equal(Strings.length, 1);
	assert.equal(Strings[0]!.Value, "Foo");
	assert.ok(Tokens.some((Token) => Token.Kind === "number" && Token.Value === "2"));
});

test("reads \\x escapes without swallowing the closing quote", () => {
	const Tokens = significantTokens('local A = "\\x46oo" local B = 2');
	const Strings = Tokens.filter((Token) => Token.Kind === "string");
	assert.equal(Strings.length, 1);
	assert.equal(Strings[0]!.Value, "Foo");
	assert.ok(Tokens.some((Token) => Token.Kind === "number" && Token.Value === "2"));
});

test("distinguishes concat and vararg punctuation", () => {
	const Values = tokenize("a..b...c").map((Token) => Token.Value).filter((Value) => Value === ".." || Value === "...");
	assert.deepEqual(Values, ["..", "..."]);
});

test("keeps positions stable across CRLF", () => {
	const Text = 'local A = 1\r\nlocal B = require("@self/Ast")\r\n';
	const Ref = significantTokens(Text).find((Token) => Token.Kind === "string");
	assert.ok(Ref);
	assert.equal(Text.slice(Ref.Start, Ref.End), '"@self/Ast"');
});
