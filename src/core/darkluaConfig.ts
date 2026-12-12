import JSON5 from "json5";
import { WorkspaceFileSystem } from "./fileSystem";
import { dirname, joinPath, normalizePath } from "./paths";

/** Files darklua reads on its own; the other two cover common explicit names. */
export const CONFIG_FILE_NAMES = [".darklua.json5", ".darklua.json", "darklua.json5", "darklua.json"];

export interface RequireModeConfig {
	Name: string;
	/** `aliases` (luau mode) and `sources` (path mode), merged. */
	Aliases: Record<string, string>;
	ModuleFolderName: string;
	UseLuauConfiguration: boolean;
	RojoSourcemap?: string;
}

export interface DarkluaConfig {
	ConfigPath?: string;
	ConfigDirectory: string;
	RequireMode?: RequireModeConfig;
}

function asRecord(Value: unknown): Record<string, unknown> | undefined {
	return Value !== null && typeof Value === "object" && !Array.isArray(Value)
		? (Value as Record<string, unknown>)
		: undefined;
}

function readStringMap(Value: unknown): Record<string, string> {
	const Record = asRecord(Value);
	if (Record === undefined) {
		return {};
	}
	const Result: Record<string, string> = {};
	for (const [Name, Entry] of Object.entries(Record)) {
		if (typeof Entry === "string" && Entry.trim() !== "") {
			Result[Name] = Entry;
		}
	}
	return Result;
}

function readString(Value: unknown): string | undefined {
	return typeof Value === "string" && Value.trim() !== "" ? Value.trim() : undefined;
}

function parseRequireMode(Value: unknown): RequireModeConfig | undefined {
	const Shorthand = readString(Value);
	if (Shorthand !== undefined) {
		return { Name: Shorthand, Aliases: {}, ModuleFolderName: "init", UseLuauConfiguration: true };
	}
	const Record = asRecord(Value);
	if (Record === undefined) {
		return undefined;
	}
	return {
		Name: readString(Record["name"]) ?? "",
		Aliases: { ...readStringMap(Record["sources"]), ...readStringMap(Record["aliases"]) },
		ModuleFolderName: readString(Record["module_folder_name"]) ?? "init",
		UseLuauConfiguration: Record["use_luau_configuration"] !== false,
	};
}

export interface ParsedDarkluaConfig {
	RequireMode?: RequireModeConfig;
}

/**
 * Reads the require mode from `bundle.require_mode`, or from the
 * `convert_require` rule's source mode when the project bundles some other way.
 */
export function parseDarkluaConfig(Text: string): ParsedDarkluaConfig {
	let Parsed: unknown;
	try {
		Parsed = JSON5.parse(Text);
	} catch {
		return {};
	}
	const Root = asRecord(Parsed);
	if (Root === undefined) {
		return {};
	}

	const Bundle = asRecord(Root["bundle"]);
	const BundleModeValue = Bundle?.["require_mode"] ?? Bundle?.["requireMode"];
	let Mode = parseRequireMode(BundleModeValue);
	let Sourcemap = readString(asRecord(BundleModeValue)?.["rojo_sourcemap"]);

	const Rules = Array.isArray(Root["rules"]) ? Root["rules"] : [];
	for (const RawRule of Rules) {
		const Rule = asRecord(RawRule);
		if (Rule?.["rule"] !== "convert_require") {
			continue;
		}
		if (Mode === undefined) {
			Mode = parseRequireMode(Rule["current"]);
		}
		Sourcemap ??= readString(asRecord(Rule["target"])?.["rojo_sourcemap"]);
	}

	if (Mode === undefined) {
		return {};
	}
	return Sourcemap === undefined ? { RequireMode: Mode } : { RequireMode: { ...Mode, RojoSourcemap: Sourcemap } };
}

/** Searches from the document upwards, stopping at the workspace root. */
export async function findConfigFile(
	FileSystem: WorkspaceFileSystem,
	StartDirectory: string,
	WorkspaceRoot: string,
): Promise<string | undefined> {
	const Stop = normalizePath(WorkspaceRoot);
	let Directory = normalizePath(StartDirectory);

	for (;;) {
		for (const FileName of CONFIG_FILE_NAMES) {
			const Candidate = joinPath(Directory, FileName);
			if (await FileSystem.isFile(Candidate)) {
				return Candidate;
			}
		}
		const Parent = dirname(Directory);
		if (Directory.toLowerCase() === Stop.toLowerCase() || Parent === Directory || Parent === "") {
			return undefined;
		}
		Directory = Parent;
	}
}

export async function loadDarkluaConfig(
	FileSystem: WorkspaceFileSystem,
	DocumentPath: string,
	WorkspaceRoot: string,
	ConfiguredFile: string,
): Promise<DarkluaConfig> {
	const ConfigPath =
		ConfiguredFile.trim() === ""
			? await findConfigFile(FileSystem, dirname(DocumentPath), WorkspaceRoot)
			: joinPath(WorkspaceRoot, ConfiguredFile.trim());

	if (ConfigPath === undefined) {
		return { ConfigDirectory: WorkspaceRoot };
	}

	const ConfigDirectory = dirname(ConfigPath);
	const Text = (await FileSystem.readFile(ConfigPath)) ?? "";
	const Parsed = parseDarkluaConfig(Text);
	const Mode = Parsed.RequireMode;
	const Resolved =
		Mode?.RojoSourcemap === undefined
			? Mode
			: { ...Mode, RojoSourcemap: joinPath(ConfigDirectory, Mode.RojoSourcemap) };

	return { ConfigPath, ConfigDirectory, RequireMode: Resolved };
}