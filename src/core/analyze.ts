import { WorkspaceFileSystem } from "./fileSystem";
import { resolveInstanceReference } from "./instanceResolver";
import { resolveModulePath } from "./moduleResolver";
import { dirname } from "./paths";
import type { ProjectContext } from "./project";
import { scanRequires } from "./requireScanner";

export interface ResolvedLink {
	Start: number;
	End: number;
	Target: string;
}

export interface AnalyzeOptions {
	FileSystem: WorkspaceFileSystem;
	Project: ProjectContext;
	InstanceRequires: boolean;
}

type ProjectAliases = ProjectContext["Aliases"];

function matchAlias(Specifier: string, Aliases: ProjectAliases): ProjectAliases[number] | undefined {
	for (const Alias of Aliases) {
		if (Specifier === Alias.Name || Specifier.startsWith(Alias.Name + "/")) {
			return Alias;
		}
	}
	return undefined;
}

async function resolveStringReference(
	Specifier: string,
	FilePath: string,
	Options: AnalyzeOptions,
): Promise<string | undefined> {
	const Trimmed = Specifier.trim();
	if (Trimmed === "") {
		return undefined;
	}

	const FileSystem = Options.FileSystem;
	const Project = Options.Project;
	const FolderNames = Project.ModuleFolderNames;
	const DocumentDirectory = dirname(FilePath);

	const Alias = matchAlias(Trimmed, Project.Aliases);
	if (Alias !== undefined) {
		const Rest = Trimmed.slice(Alias.Name.length).replace(/^\/+/, "");
		for (const Base of Alias.BaseDirectories) {
			// A source or alias may point straight at a data file.
			if (await FileSystem.isFile(Base)) {
				if (Rest === "") {
					return Base;
				}
				continue;
			}
			const Found = await resolveModulePath(FileSystem, Base, Rest, FolderNames);
			if (Found !== undefined) {
				return Found;
			}
		}
		return undefined;
	}

	if (Trimmed === "@self" || Trimmed.startsWith("@self/")) {
		return resolveModulePath(FileSystem, DocumentDirectory, Trimmed.slice("@self".length).replace(/^\/+/, ""), FolderNames);
	}

	if (Trimmed.startsWith("/")) {
		const Drive = /^([A-Za-z]):/.exec(Project.WorkspaceRoot)?.[1];
		if (Drive === undefined) {
			return undefined;
		}
		return resolveModulePath(FileSystem, Drive + ":", Trimmed, FolderNames);
	}

	// Relative ("./x", "../x") and bare ("x/y") specifiers both resolve against
	// the requiring file, matching darklua's require modes.
	if (!Trimmed.startsWith("@")) {
		return resolveModulePath(FileSystem, DocumentDirectory, Trimmed, FolderNames);
	}

	return undefined;
}

function finalize(Links: ResolvedLink[]): ResolvedLink[] {
	const Ordered = [...Links].sort((Left, Right) => Left.Start - Right.Start || Right.End - Left.End);
	const Result: ResolvedLink[] = [];
	for (const Link of Ordered) {
		const Previous = Result[Result.length - 1];
		if (Previous !== undefined && Link.Start < Previous.End) {
			continue;
		}
		Result.push(Link);
	}
	return Result;
}

export async function analyzeDocument(
	Text: string,
	FilePath: string,
	Options: AnalyzeOptions,
): Promise<ResolvedLink[]> {
	const References = scanRequires(Text);

	const Resolved = await Promise.all(
		References.map(async (Reference): Promise<ResolvedLink | undefined> => {
			if (Reference.Kind === "string") {
				const Target = await resolveStringReference(Reference.Specifier, FilePath, Options);
				return Target ? { Start: Reference.Start, End: Reference.End, Target } : undefined;
			}

			if (!Options.InstanceRequires) {
				return undefined;
			}
			const Target = await resolveInstanceReference(
				Options.FileSystem,
				Options.Project,
				FilePath,
				Reference.Root,
				Reference.Operations,
			);
			return Target ? { Start: Reference.Start, End: Reference.End, Target } : undefined;
		}),
	);

	return finalize(Resolved.filter((Link): Link is ResolvedLink => Link !== undefined));
}