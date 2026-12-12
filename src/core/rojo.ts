import JSON5 from "json5";
import { WorkspaceFileSystem } from "./fileSystem";
import { InstanceNode } from "./instanceTree";
import { findChildFile } from "./moduleResolver";
import { dirname, joinPath } from "./paths";

const INIT_SCRIPTS = [
	"init.server.lua",
	"init.client.lua",
	"init.module.lua",
	"init.lua",
	"init.server.luau",
	"init.client.luau",
	"init.module.luau",
	"init.luau",
];

const META_FILE = /\.meta\.json$/i;
const MODEL_FILE = /^(.*)\.model\.json$/i;
const SCRIPT_FILE = /^(.*)\.(server|client|module)\.(lua|luau)$/i;
const PLAIN_SCRIPT_FILE = /^(.*)\.(lua|luau)$/i;
const PROJECT_FILE = /\.project\.json5?$/i;
const SCRIPT_EXTENSION = /\.(lua|luau)$/i;

export interface RojoOptions {
	WorkspaceRoot: string;
	/** Explicit setting; empty means auto-detect. */
	ProjectFile: string;
	/** From the darklua config's `rojo_sourcemap`, already absolute. */
	Sourcemap?: string;
}

type ProjectNode = Record<string, unknown>;

function isInitScript(Entry: string): boolean {
	return INIT_SCRIPTS.includes(Entry.toLowerCase());
}

async function findInitScript(FileSystem: WorkspaceFileSystem, Directory: string): Promise<string | undefined> {
	for (const Name of INIT_SCRIPTS) {
		const Found = await findChildFile(FileSystem, Directory, Name);
		if (Found !== undefined) {
			return Found;
		}
	}
	return undefined;
}

interface DirectoryExpansion {
	File?: string;
	Children: InstanceNode[];
}

async function expandDirectory(FileSystem: WorkspaceFileSystem, Directory: string): Promise<DirectoryExpansion> {
	const File = await findInitScript(FileSystem, Directory);
	const Children: InstanceNode[] = [];
	const Entries = (await FileSystem.readDirectory(Directory)) ?? [];

	for (const Entry of [...Entries].sort()) {
		if (isInitScript(Entry) || META_FILE.test(Entry)) {
			continue;
		}
		const Path = joinPath(Directory, Entry);
		if (await FileSystem.isDirectory(Path)) {
			const Sub = await expandDirectory(FileSystem, Path);
			Children.push({ Name: Entry, File: Sub.File, Children: Sub.Children });
			continue;
		}
		const Model = MODEL_FILE.exec(Entry);
		if (Model !== null) {
			Children.push({ Name: Model[1]!, Children: [] });
			continue;
		}
		const Script = SCRIPT_FILE.exec(Entry);
		if (Script !== null) {
			Children.push({ Name: Script[1]!, File: Path, Children: [] });
			continue;
		}
		const Plain = PLAIN_SCRIPT_FILE.exec(Entry);
		if (Plain !== null) {
			Children.push({ Name: Plain[1]!, File: Path, Children: [] });
		}
	}

	return File === undefined ? { Children } : { File, Children };
}

function mergeChildren(FilesystemChildren: InstanceNode[], Declared: InstanceNode[]): InstanceNode[] {
	const Merged = [...FilesystemChildren];
	for (const Child of Declared) {
		const Index = Merged.findIndex((Candidate) => Candidate.Name === Child.Name);
		if (Index === -1) {
			Merged.push(Child);
			continue;
		}
		const Existing = Merged[Index]!;
		const Nested = mergeChildren(Existing.Children, Child.Children);
		Merged[Index] = {
			Name: Child.Name,
			File: Child.File ?? Existing.File,
			Children: Nested,
		};
	}
	return Merged;
}

async function readProjectTree(FileSystem: WorkspaceFileSystem, ProjectPath: string): Promise<ProjectNode | undefined> {
	const Text = await FileSystem.readFile(ProjectPath);
	if (Text === undefined) {
		return undefined;
	}
	let Parsed: unknown;
	try {
		Parsed = JSON5.parse(Text);
	} catch {
		return undefined;
	}
	if (!Parsed || typeof Parsed !== "object") {
		return undefined;
	}
	const Tree = (Parsed as Record<string, unknown>)["tree"];
	return Tree && typeof Tree === "object" ? (Tree as ProjectNode) : undefined;
}

async function buildNode(
	FileSystem: WorkspaceFileSystem,
	Name: string,
	Spec: ProjectNode,
	ProjectDirectory: string,
	SeenProjects: Set<string>,
): Promise<InstanceNode> {
	const PathValue = typeof Spec["$path"] === "string" ? (Spec["$path"] as string) : undefined;
	const IgnoreUnknown = Spec["$ignoreUnknownInstances"] === true;

	let InstancePath = PathValue === undefined ? undefined : joinPath(ProjectDirectory, PathValue);
	let File: string | undefined;
	let Children: InstanceNode[] = [];

	if (InstancePath !== undefined) {
		if (await FileSystem.isDirectory(InstancePath)) {
			File = await findInitScript(FileSystem, InstancePath);
			if (!IgnoreUnknown) {
				Children = (await expandDirectory(FileSystem, InstancePath)).Children;
			}
		} else if (await FileSystem.isFile(InstancePath)) {
			if (PROJECT_FILE.test(InstancePath)) {
				const Key = InstancePath.toLowerCase();
				const NestedTree = SeenProjects.has(Key)
					? undefined
					: await readProjectTree(FileSystem, InstancePath);
				if (NestedTree !== undefined) {
					SeenProjects.add(Key);
					const Nested = await buildNode(FileSystem, Name, NestedTree, dirname(InstancePath), SeenProjects);
					File = Nested.File;
					Children = Nested.Children;
				}
			} else if (SCRIPT_EXTENSION.test(InstancePath)) {
				File = InstancePath;
			}
		}
	}

	const Declared: InstanceNode[] = [];
	for (const [Key, Value] of Object.entries(Spec)) {
		if (Key.startsWith("$") || !Value || typeof Value !== "object") {
			continue;
		}
		Declared.push(await buildNode(FileSystem, Key, Value as ProjectNode, ProjectDirectory, SeenProjects));
	}
	Children = mergeChildren(Children, Declared);

	return File === undefined ? { Name, Children } : { Name, File, Children };
}

/** Builds an instance tree out of a Rojo `*.project.json`. */
export async function buildFromProject(
	FileSystem: WorkspaceFileSystem,
	ProjectPath: string,
	SeenProjects: Set<string> = new Set(),
): Promise<InstanceNode | undefined> {
	const Tree = await readProjectTree(FileSystem, ProjectPath);
	if (Tree === undefined) {
		return undefined;
	}
	SeenProjects.add(ProjectPath.toLowerCase());
	return buildNode(FileSystem, "Game", Tree, dirname(ProjectPath), SeenProjects);
}

function convertSourcemapNode(Value: unknown, FallbackName: string, Directory: string): InstanceNode | undefined {
	if (!Value || typeof Value !== "object") {
		return undefined;
	}
	const Record = Value as Record<string, unknown>;
	const Name = typeof Record["name"] === "string" ? Record["name"] : FallbackName;
	if (Name === "") {
		return undefined;
	}
	const FilePaths = Array.isArray(Record["filePaths"])
		? Record["filePaths"].filter((Entry): Entry is string => typeof Entry === "string")
		: [];
	const File = FilePaths.map((Entry) => joinPath(Directory, Entry)).find((Entry) => SCRIPT_EXTENSION.test(Entry));
	const Children: InstanceNode[] = [];
	if (Array.isArray(Record["children"])) {
		for (const Child of Record["children"]) {
			const Converted = convertSourcemapNode(Child, "", Directory);
			if (Converted !== undefined) {
				Children.push(Converted);
			}
		}
	}
	return File === undefined ? { Name, Children } : { Name, File, Children };
}

/** Builds an instance tree out of a `rojo sourcemap` document. */
export async function buildFromSourcemap(
	FileSystem: WorkspaceFileSystem,
	SourcemapPath: string,
): Promise<InstanceNode | undefined> {
	const Text = await FileSystem.readFile(SourcemapPath);
	if (Text === undefined) {
		return undefined;
	}
	let Parsed: unknown;
	try {
		Parsed = JSON5.parse(Text);
	} catch {
		return undefined;
	}
	return convertSourcemapNode(Parsed, "Game", dirname(SourcemapPath));
}

async function detectProjectFile(FileSystem: WorkspaceFileSystem, WorkspaceRoot: string): Promise<string | undefined> {
	const Entries = (await FileSystem.readDirectory(WorkspaceRoot)) ?? [];
	const Projects = Entries.filter((Entry) => PROJECT_FILE.test(Entry)).sort();
	const Preferred = Projects.find((Entry) => Entry.toLowerCase() === "default.project.json");
	if (Preferred !== undefined) {
		return joinPath(WorkspaceRoot, Preferred);
	}
	return Projects.length === 1 ? joinPath(WorkspaceRoot, Projects[0]!) : undefined;
}

/**
 * Loads the DataModel layout the project declares: an explicit project file,
 * a darklua `rojo_sourcemap`, or a project file at the workspace root.
 */
export async function loadRojoTree(
	FileSystem: WorkspaceFileSystem,
	Options: RojoOptions,
): Promise<InstanceNode | undefined> {
	const Candidates: string[] = [];
	if (Options.Sourcemap !== undefined) {
		Candidates.push(Options.Sourcemap);
	}
	if (Options.ProjectFile.trim() !== "") {
		Candidates.push(joinPath(Options.WorkspaceRoot, Options.ProjectFile.trim()));
	} else {
		const Detected = await detectProjectFile(FileSystem, Options.WorkspaceRoot);
		if (Detected !== undefined) {
			Candidates.push(Detected);
		}
	}

	for (const Candidate of Candidates) {
		if (!(await FileSystem.isFile(Candidate))) {
			continue;
		}
		const Project = await buildFromProject(FileSystem, Candidate);
		if (Project !== undefined) {
			return Project;
		}
		const Sourcemap = await buildFromSourcemap(FileSystem, Candidate);
		if (Sourcemap !== undefined) {
			return Sourcemap;
		}
	}
	return undefined;
}
