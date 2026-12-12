import assert from "node:assert/strict";
import { test } from "node:test";
import { ProjectSettings } from "../core/project";
import { createMemoryFileSystem } from "./memoryFileSystem";
import { analyzeText } from "./harness";

const PROJECT_FILES = {
	"C:/ws/default.project.json": `{
		"name": "Game",
		"tree": {
			"$className": "DataModel",
			"ServerScriptService": { "$path": "src/server" },
			"ReplicatedStorage": { "$path": "src/shared" },
			"Workspace": { "$className": "Workspace" }
		}
	}`,
	"C:/ws/src/server/Main.server.lua": "",
	"C:/ws/src/server/Util.module.lua": "",
	"C:/ws/src/server/Services/Service.module.lua": "",
	"C:/ws/src/shared/Module.module.lua": "",
	"C:/ws/src/shared/Other.module.lua": "",
	"C:/ws/src/shared/init.module.lua": "",
};

async function target(
	Text: string,
	FilePath: string,
	Files: Record<string, string> = PROJECT_FILES,
	Settings: Partial<ProjectSettings> = {},
) {
	const { Links } = await analyzeText(Text, FilePath, {
		FileSystem: createMemoryFileSystem(Files),
		Settings,
	});
	return Links[0]?.Target;
}

test("maps script.Parent through the project's own folder layout", async () => {
	// `src/ServerScriptService` does not exist, so only the project mapping can
	// resolve this.
	assert.equal(await target("require(script.Parent.Util)", "C:/ws/src/server/Main.server.lua"), "C:/ws/src/server/Util.module.lua");
});

test("maps services declared by the project", async () => {
	assert.equal(
		await target("require(game.ReplicatedStorage.Module)", "C:/ws/src/server/Main.server.lua"),
		"C:/ws/src/shared/Module.module.lua",
	);
	assert.equal(
		await target("require(script.Parent.Module)", "C:/ws/src/shared/Other.module.lua"),
		"C:/ws/src/shared/Module.module.lua",
	);
});

test("resolves the folder module of a mapped directory", async () => {
	assert.equal(await target("require(script.Parent)", "C:/ws/src/shared/Other.module.lua"), "C:/ws/src/shared/init.module.lua");
});

test("honours an explicit project file", async () => {
	const Files = {
		"C:/ws/custom.project.json": `{
			"name": "Game",
			"tree": {
				"$className": "DataModel",
				"ReplicatedStorage": { "$path": "src/elsewhere" }
			}
		}`,
		"C:/ws/src/elsewhere/Thing.module.lua": "",
		"C:/ws/src/elsewhere/Site.module.lua": "",
	};
	assert.equal(
		await target("require(game.ReplicatedStorage.Thing)", "C:/ws/src/elsewhere/Site.module.lua", Files, {
			ProjectFile: "custom.project.json",
		}),
		"C:/ws/src/elsewhere/Thing.module.lua",
	);
});

test("respects $ignoreUnknownInstances", async () => {
	const Files = {
		"C:/ws/default.project.json": `{
			"name": "Game",
			"tree": {
				"$className": "DataModel",
				"ServerScriptService": {
					"$path": "src/server",
					"$ignoreUnknownInstances": true,
					"Main": { "$path": "src/server/Main.server.lua" },
					"Util": { "$path": "src/server/Util.module.lua" }
				}
			}
		}`,
		"C:/ws/src/server/Main.server.lua": "",
		"C:/ws/src/server/Util.module.lua": "",
		"C:/ws/src/server/Hidden.module.lua": "",
	};
	assert.equal(
		await target("require(script.Parent.Util)", "C:/ws/src/server/Main.server.lua", Files),
		"C:/ws/src/server/Util.module.lua",
	);
	assert.equal(await target("require(script.Parent.Hidden)", "C:/ws/src/server/Main.server.lua", Files), undefined);
});

test("reads a rojo sourcemap", async () => {
	const Files = {
		"C:/ws/map.json": `{
			"name": "Game",
			"className": "DataModel",
			"children": [
				{
					"name": "ServerScriptService",
					"className": "ServerScriptService",
					"children": [
						{ "name": "Alpha", "className": "ModuleScript", "filePaths": ["src/alpha/Alpha.luau"] },
						{
							"name": "Group",
							"className": "Folder",
							"filePaths": ["src/alpha/Group/init.meta.json"],
							"children": [
								{ "name": "Beta", "className": "ModuleScript", "filePaths": ["src/alpha/Group/Beta.luau"] }
							]
						}
					]
				}
			]
		}`,
		"C:/ws/src/alpha/Alpha.luau": "",
		"C:/ws/src/alpha/Group/Beta.luau": "",
		"C:/ws/src/alpha/Site.luau": "",
	};
	assert.equal(
		await target("require(game.ServerScriptService.Alpha)", "C:/ws/src/alpha/Site.luau", Files, {
			ProjectFile: "map.json",
		}),
		"C:/ws/src/alpha/Alpha.luau",
	);
	assert.equal(
		await target("require(game.ServerScriptService.Group.Beta)", "C:/ws/src/alpha/Site.luau", Files, {
			ProjectFile: "map.json",
		}),
		"C:/ws/src/alpha/Group/Beta.luau",
	);
});
