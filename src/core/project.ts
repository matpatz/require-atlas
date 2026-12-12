import { WorkspaceFileSystem } from "./fileSystem";
import { loadDarkluaConfig } from "./darkluaConfig";
import { indexInstanceTree, InstanceIndex } from "./instanceTree";
import { loadLuaurcAliases } from "./luaurc";
import { joinPath, normalizePath, relativePath } from "./paths";
import { loadRojoTree } from "./rojo";

export interface ProjectAlias {
	Name: string;
	/** Candidate locations, most source-like first. A base may be a data file. */
	BaseDirectories: string[];
}

export interface ProjectContext {
	SourceRoot: string;
	WorkspaceRoot: string;
	Aliases: ProjectAlias[];
	ModuleFolderNames: string[];
	/** DataModel layout from a Rojo project or sourcemap, when the project has one. */
	Rojo?: InstanceIndex;
}

export interface ProjectSettings {
	SourceRoot: string;
	ConfigFile: string;
	ProjectFile: string;
	Aliases: Record<string, string>;
	BundleDirectories: string[];
}

interface AliasEntry {
	Name: string;
	Target: string;
	BaseDirectory: string;
}

const DRIVE_OR_ROOT = /^([A-Za-z]:\/|\/)/;

/** Maps `<base>/.bundle/<rest>` onto `<sourceRoot>/<rest>`. */
function remapBundleTarget(
	AbsoluteTarget: string,
	RemapBase: string,
	SourceRoot: string,
	BundleDirectories: string[],
): string | undefined {
	const Relative = relativePath(RemapBase, AbsoluteTarget);
	if (Relative === undefined) {
		return undefined;
	}
	const Segments = Relative.split("/").filter((Segment) => Segment !== "");
	const First = Segments[0];
	if (First === undefined) {
		return undefined;
	}
	if (!BundleDirectories.some((Directory) => Directory.toLowerCase() === First.toLowerCase())) {
		return undefined;
	}
	return Segments.length === 1 ? normalizePath(SourceRoot) : joinPath(SourceRoot, ...Segments.slice(1));
}

export function aliasBaseDirectories(
	Target: string,
	BaseDirectory: string,
	WorkspaceRoot: string,
	SourceRoot: string,
	BundleDirectories: string[],
): string[] {
	const Raw = Target.trim();
	if (Raw === "") {
		return [];
	}
	const AbsoluteCandidates = DRIVE_OR_ROOT.test(normalizePath(Raw))
		? [normalizePath(Raw)]
		: [joinPath(BaseDirectory, Raw)];

	const Bases: string[] = [];
	for (const Absolute of AbsoluteCandidates) {
		for (const RemapBase of [BaseDirectory, WorkspaceRoot]) {
			const Remapped = remapBundleTarget(Absolute, RemapBase, SourceRoot, BundleDirectories);
			if (Remapped !== undefined) {
				Bases.push(Remapped);
			}
		}
		Bases.push(Absolute);
	}

	const Seen = new Set<string>();
	return Bases.filter((Base) => {
		const Key = Base.toLowerCase();
		if (Seen.has(Key)) {
			return false;
		}
		Seen.add(Key);
		return true;
	});
}

export function buildAliases(
	Entries: AliasEntry[],
	WorkspaceRoot: string,
	SourceRoot: string,
	BundleDirectories: string[],
): ProjectAlias[] {
	const ByName = new Map<string, ProjectAlias>();
	for (const Entry of Entries) {
		if (ByName.has(Entry.Name)) {
			continue;
		}
		const BaseDirectories = aliasBaseDirectories(
			Entry.Target,
			Entry.BaseDirectory,
			WorkspaceRoot,
			SourceRoot,
			BundleDirectories,
		);
		if (BaseDirectories.length > 0) {
			ByName.set(Entry.Name, { Name: Entry.Name, BaseDirectories });
		}
	}
	return [...ByName.values()].sort((Left, Right) => Right.Name.length - Left.Name.length);
}

/**
 * Builds everything a document needs to resolve its requires: the source tree
 * root, the alias table (settings, `.luaurc`, darklua config), the folder module
 * names, and the DataModel layout when the project describes one.
 */
export async function createProjectContext(
	FileSystem: WorkspaceFileSystem,
	DocumentPath: string,
	WorkspaceRoot: string,
	Settings: ProjectSettings,
): Promise<ProjectContext> {
	const Config = await loadDarkluaConfig(FileSystem, DocumentPath, WorkspaceRoot, Settings.ConfigFile);
	const Mode = Config.RequireMode;

	const ConfiguredRoot = Settings.SourceRoot.trim() === "" ? "src" : Settings.SourceRoot.trim();
	const ConfiguredSourceRoot = normalizePath(joinPath(WorkspaceRoot, ConfiguredRoot));
	const SourceRoot = (await FileSystem.isDirectory(ConfiguredSourceRoot))
		? ConfiguredSourceRoot
		: normalizePath(WorkspaceRoot);

	const Entries: AliasEntry[] = [];
	for (const [Name, Target] of Object.entries(Settings.Aliases)) {
		Entries.push({ Name, Target, BaseDirectory: WorkspaceRoot });
	}
	if (Mode?.UseLuauConfiguration !== false) {
		const Luaurc = await loadLuaurcAliases(FileSystem, DocumentPath, WorkspaceRoot);
		if (Luaurc !== undefined) {
			for (const [Name, Target] of Object.entries(Luaurc.Aliases)) {
				Entries.push({ Name, Target, BaseDirectory: Luaurc.Directory });
			}
		}
	}
	if (Mode !== undefined) {
		for (const [Name, Target] of Object.entries(Mode.Aliases)) {
			Entries.push({ Name, Target, BaseDirectory: Config.ConfigDirectory });
		}
	}

	const Aliases = buildAliases(Entries, WorkspaceRoot, SourceRoot, Settings.BundleDirectories);

	const FolderName = Mode?.ModuleFolderName ?? "init";
	const ModuleFolderNames = FolderName.toLowerCase() === "init" ? ["init"] : [FolderName, "init"];

	const RojoRoot = await loadRojoTree(FileSystem, {
		WorkspaceRoot,
		ProjectFile: Settings.ProjectFile,
		Sourcemap: Mode?.RojoSourcemap,
	});

	return {
		SourceRoot,
		WorkspaceRoot: normalizePath(WorkspaceRoot),
		Aliases,
		ModuleFolderNames,
		Rojo: RojoRoot === undefined ? undefined : indexInstanceTree(RojoRoot),
	};
}