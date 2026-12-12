import assert from "node:assert/strict";
import { test } from "node:test";
import { basename, dirname, isWithin, joinPath, normalizePath, relativePath } from "../core/paths";

test("normalizePath collapses separators and dot segments", () => {
	assert.equal(normalizePath("C:\\ws\\src\\..\\Ast\\"), "C:/ws/Ast");
	assert.equal(normalizePath("C:/ws//src/./Ast"), "C:/ws/src/Ast");
	assert.equal(normalizePath("/a/../../b"), "/b");
	assert.equal(normalizePath("a/../../b"), "../b");
});

test("joinPath keeps drives and honours absolute segments", () => {
	assert.equal(joinPath("C:/ws", "./src", "a/b"), "C:/ws/src/a/b");
	assert.equal(joinPath("C:/ws", "C:/other"), "C:/other");
	assert.equal(joinPath("C:/ws", "../lib"), "C:/lib");
});

test("dirname and basename", () => {
	assert.equal(dirname("C:/ws/a/b.lua"), "C:/ws/a");
	assert.equal(dirname("C:/ws"), "C:/");
	assert.equal(basename("C:/ws/a/b.lua"), "b.lua");
	assert.equal(basename("b.lua"), "b.lua");
});

test("isWithin respects path boundaries", () => {
	assert.equal(isWithin("C:/ws/src", "C:/ws/src/a.lua"), true);
	assert.equal(isWithin("C:/ws/src", "C:/ws/src2/a.lua"), false);
	assert.equal(isWithin("C:/ws/src", "C:/ws/src"), false);
});

test("relativePath returns the remainder only when contained", () => {
	assert.equal(relativePath("C:/ws", "C:/ws/src/a.lua"), "src/a.lua");
	assert.equal(relativePath("C:/ws", "C:/other/a.lua"), undefined);
});
