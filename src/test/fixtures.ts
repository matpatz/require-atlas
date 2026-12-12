import { WorkspaceFileSystem } from "../core/fileSystem";
import { createMemoryFileSystem } from "./memoryFileSystem";

export const WORKSPACE_ROOT = "C:/ws";
export const INIT_FILE = "C:/ws/src/ServerScriptService/App/init.module.lua";

export const DARKLUA_CONFIG = `// Bundles the whole server tree into a single Script.
{
  bundle: {
    require_mode: {
      name: "luau",
      aliases: {
        "@server": "./.bundle/ServerScriptService/App",
        "@shared": "./.bundle/ReplicatedStorage/Shared",
        "@lib": "./.bundle/ReplicatedStorage/Lib",
      },
    },
  },
  generator: "dense",
  rules: [
    "remove_types",
    "rename_variables",
  ],
}
`;

/** Mirrors the repository layout closely enough to exercise every rule. */
export function createRepoFileSystem(Extra: Record<string, string> = {}): WorkspaceFileSystem {
	return createMemoryFileSystem({
		"C:/ws/.darklua.json5": DARKLUA_CONFIG,
		"C:/ws/src/ServerScriptService/App/init.module.lua": "",
		"C:/ws/src/ServerScriptService/App/Bootstrap.server.lua": "",
		"C:/ws/src/ServerScriptService/App/Ast/init.module.lua": "",
		"C:/ws/src/ServerScriptService/App/Ast/Builder.module.lua": "",
		"C:/ws/src/ServerScriptService/App/Ast/Normalize.module.lua": "",
		"C:/ws/src/ServerScriptService/App/Ast/Walk.module.lua": "",
		"C:/ws/src/ServerScriptService/App/Ast/Parser/init.module.lua": "",
		"C:/ws/src/ServerScriptService/App/Ast/Parser/Raw.module.lua": "",
		"C:/ws/src/ServerScriptService/App/Config/Defaults.module.lua": "",
		"C:/ws/src/ServerScriptService/App/Utils/Decoder.module.lua": "",
		"C:/ws/src/ReplicatedStorage/Shared/Loader.module.lua": "",
		"C:/ws/src/ReplicatedStorage/Lib/Pledge.module.lua": "",
		...Extra,
	});
}
