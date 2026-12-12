import { WorkspaceFileSystem } from "./fileSystem";
import { resolveTreePath } from "./instanceTree";
import { findChildDirectory, resolveLeaf } from "./moduleResolver";
import { normalizePath, relativePath } from "./paths";
import type { ProjectContext } from "./project";
import { InstanceOperation, InstanceRoot } from "./requireScanner";

/**
 * Instance path of the document itself, starting at the service. Prefers the
 * project's own DataModel layout; falls back to the `src/<Service>` convention.
 */
export function documentInstanceNames(FilePath: string, Project: ProjectContext): string[] | undefined {
	if (Project.Rojo !== undefined) {
		const Found = Project.Rojo.ByFilePath.get(normalizePath(FilePath).toLowerCase());
		if (Found !== undefined) {
			return Found;
		}
	}
	return filesystemInstanceNames(FilePath, Project.SourceRoot);
}

function filesystemInstanceNames(FilePath: string, SourceRoot: string): string[] | undefined {
	const Relative = relativePath(SourceRoot, FilePath);
	if (Relative === undefined) {
		return undefined;
	}
	const Segments = Relative.split("/").filter((Segment) => Segment !== "");
	if (Segments.length === 0) {
		return undefined;
	}

	const FileName = Segments.pop()!;
	const Dotted = /^(.*)\.(module|server|client)\.(lua|luau)$/i.exec(FileName);
	const Plain = Dotted === null ? /^(.*)\.(lua|luau)$/i.exec(FileName) : null;
	const BaseName = Dotted !== null ? Dotted[1]! : Plain !== null ? Plain[1]! : undefined;
	if (BaseName === undefined || BaseName === "") {
		return undefined;
	}

	if (BaseName.toLowerCase() === "init") {
		return Segments.length === 0 ? undefined : Segments;
	}

	return [...Segments, BaseName];
}

export async function resolveInstancePath(
	FileSystem: WorkspaceFileSystem,
	Project: ProjectContext,
	Names: string[],
): Promise<string | undefined> {
	if (Names.length === 0) {
		return undefined;
	}

	if (Project.Rojo !== undefined) {
		const Node = resolveTreePath(Project.Rojo.Root, Names);
		if (Node !== undefined) {
			return Node.File;
		}
	}

	let Directory = normalizePath(Project.SourceRoot);
	for (let Index = 0; Index < Names.length - 1; Index++) {
		const Next = await findChildDirectory(FileSystem, Directory, Names[Index]!);
		if (!Next) {
			return undefined;
		}
		Directory = Next;
	}
	return resolveLeaf(FileSystem, Directory, Names[Names.length - 1]!, Project.ModuleFolderNames);
}

/**
 * Walks `script.Parent.Foo` / `game.ServerScriptService.Foo` style chains over
 * the DataModel. `script` is anchored at the document, `workspace` at the
 * Workspace service, `game` at the DataModel root.
 */
export async function resolveInstanceReference(
	FileSystem: WorkspaceFileSystem,
	Project: ProjectContext,
	DocumentPath: string,
	Root: InstanceRoot,
	Operations: InstanceOperation[],
): Promise<string | undefined> {
	let Names: string[] | undefined;
	if (Root === "script") {
		Names = documentInstanceNames(DocumentPath, Project);
	} else if (Root === "workspace") {
		Names = ["Workspace"];
	} else {
		Names = [];
	}
	if (Names === undefined) {
		return undefined;
	}

	for (const Operation of Operations) {
		if (Operation.Kind === "child") {
			Names = [...Names, Operation.Name];
			continue;
		}
		if (Operation.Kind === "parent") {
			if (Names.length === 0) {
				return undefined;
			}
			Names = Names.slice(0, -1);
			continue;
		}
		// GetService only means something on the DataModel itself.
		if (Names.length !== 0) {
			return undefined;
		}
		Names = [Operation.Name];
	}

	return resolveInstancePath(FileSystem, Project, Names);
}