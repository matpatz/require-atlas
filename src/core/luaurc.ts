import JSON5 from "json5";
import { WorkspaceFileSystem } from "./fileSystem";
import { dirname, joinPath, normalizePath } from "./paths";

export const LUAURC_FILE = ".luaurc";

export interface LuaurcConfiguration {
	Directory: string;
	Aliases: Record<string, string>;
}

export function parseLuaurcAliases(Text: string): Record<string, string> {
	let Parsed: unknown;
	try {
		Parsed = JSON5.parse(Text);
	} catch {
		return {};
	}
	if (!Parsed || typeof Parsed !== "object") {
		return {};
	}
	const Source = (Parsed as Record<string, unknown>)["aliases"];
	if (!Source || typeof Source !== "object") {
		return {};
	}
	const Aliases: Record<string, string> = {};
	for (const [Name, Value] of Object.entries(Source as Record<string, unknown>)) {
		if (typeof Value === "string" && Value.trim() !== "") {
			Aliases[Name] = Value;
		}
	}
	return Aliases;
}

/**
 * Luau resolves `aliases` from the nearest `.luaurc`, with values relative to
 * that file. darklua mirrors this unless `use_luau_configuration` is false.
 */
export async function loadLuaurcAliases(
	FileSystem: WorkspaceFileSystem,
	DocumentPath: string,
	WorkspaceRoot: string,
): Promise<LuaurcConfiguration | undefined> {
	const Stop = normalizePath(WorkspaceRoot).toLowerCase();
	let Directory = normalizePath(dirname(DocumentPath));

	for (;;) {
		const Candidate = joinPath(Directory, LUAURC_FILE);
		if (await FileSystem.isFile(Candidate)) {
			const Text = (await FileSystem.readFile(Candidate)) ?? "";
			return { Directory, Aliases: parseLuaurcAliases(Text) };
		}
		const Parent = dirname(Directory);
		if (Parent === Directory || Parent === "" || Directory.toLowerCase() === Stop) {
			return undefined;
		}
		Directory = Parent;
	}
}
