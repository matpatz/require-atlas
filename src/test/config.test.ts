import assert from "node:assert/strict";
import { test } from "node:test";
import { findConfigFile, parseDarkluaConfig } from "../core/darkluaConfig";
import { createProjectContext } from "../core/project";
import { DARKLUA_CONFIG, INIT_FILE, WORKSPACE_ROOT, createRepoFileSystem } from "./fixtures";

test("parses aliases out of a JSON5 darklua config", () => {
	const { RequireMode } = parseDarkluaConfig(DARKLUA_CONFIG);
	assert.equal(RequireMode?.Name, "luau");
	assert.deepEqual(RequireMode?.Aliases, {
		"@server": "./.bundle/ServerScriptService/App",
		"@shared": "./.bundle/ReplicatedStorage/Shared",
		"@lib": "./.bundle/ReplicatedStorage/Lib",
	});
	assert.equal(RequireMode?.ModuleFolderName, "init");
	assert.equal(RequireMode?.UseLuauConfiguration, true);
});

test("accepts camelCase requireMode, sources and module_folder_name", () => {
	const { RequireMode } = parseDarkluaConfig(`{
		bundle: {
			requireMode: {
				name: "path",
				module_folder_name: "index",
				sources: { "@a": "./x" },
				aliases: { "@b": "./y" },
			},
		},
	}`);
	assert.equal(RequireMode?.Name, "path");
	assert.equal(RequireMode?.ModuleFolderName, "index");
	assert.deepEqual(RequireMode?.Aliases, { "@a": "./x", "@b": "./y" });
});

test("reads the source mode of a convert_require rule", () => {
	const { RequireMode } = parseDarkluaConfig(`{
		rules: [
			{
				rule: "convert_require",
				current: { name: "luau", aliases: { "@pkg": "./Packages" } },
				target: { name: "roblox", rojo_sourcemap: "./sourcemap.json" },
			},
		],
	}`);
	assert.equal(RequireMode?.Name, "luau");
	assert.deepEqual(RequireMode?.Aliases, { "@pkg": "./Packages" });
	assert.equal(RequireMode?.RojoSourcemap, "./sourcemap.json");
});

test("returns no mode for broken configs", () => {
	assert.deepEqual(parseDarkluaConfig("{ this is not json"), {});
	assert.deepEqual(parseDarkluaConfig("[]"), {});
});

test("finds the config by walking upwards", async () => {
	const FileSystem = createRepoFileSystem();
	assert.equal(
		await findConfigFile(FileSystem, "C:/ws/src/ServerScriptService/App/Ast", WORKSPACE_ROOT),
		"C:/ws/.darklua.json5",
	);
});

test("builds a project context with bundle targets remapped onto source", async () => {
	const FileSystem = createRepoFileSystem();
	const Project = await createProjectContext(FileSystem, INIT_FILE, WORKSPACE_ROOT, {
		SourceRoot: "src",
		ConfigFile: "",
	ProjectFile: "",
		Aliases: {},
		BundleDirectories: [".bundle", "bundle"],
	});

	assert.equal(Project.SourceRoot, "C:/ws/src");
	const Server = Project.Aliases.find((Alias) => Alias.Name === "@server");
	assert.deepEqual(Server?.BaseDirectories, [
		"C:/ws/src/ServerScriptService/App",
		"C:/ws/.bundle/ServerScriptService/App",
	]);
});

test("falls back to the workspace root when the source root is missing", async () => {
	const FileSystem = createRepoFileSystem();
	const Project = await createProjectContext(FileSystem, INIT_FILE, WORKSPACE_ROOT, {
		SourceRoot: "sources",
		ConfigFile: "",
	ProjectFile: "",
		Aliases: {},
		BundleDirectories: [".bundle", "bundle"],
	});
	assert.equal(Project.SourceRoot, "C:/ws");
});

test("prefers the longest matching alias", async () => {
	const FileSystem = createRepoFileSystem();
	const Project = await createProjectContext(FileSystem, INIT_FILE, WORKSPACE_ROOT, {
		SourceRoot: "src",
		ConfigFile: "",
	ProjectFile: "",
		Aliases: { "@server/Ast": "src/ServerScriptService/App/Ast" },
		BundleDirectories: [".bundle", "bundle"],
	});
	assert.equal(Project.Aliases[0]!.Name, "@server/Ast");
});
