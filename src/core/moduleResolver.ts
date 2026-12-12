import { WorkspaceFileSystem } from "./fileSystem";
import { dirname, joinPath, normalizePath } from "./paths";

/**
 * Suffixes a Roblox module can carry, most specific first. `X.module.lua` and
 * `X/init.module.lua` both describe the ModuleScript `X`; the file wins because
 * Rojo treats the pair as a duplicate either way.
 */
const MODULE_SUFFIXES = [
	".module.lua",
	".module.luau",
	".lua",
	".luau",
	".server.lua",
	".server.luau",
	".client.lua",
	".client.luau",
];

export async function findChildFile(
	FileSystem: WorkspaceFileSystem,
	Directory: string,
	Name: string,
): Promise<string | undefined> {
	const Exact = joinPath(Directory, Name);
	if (await FileSystem.isFile(Exact)) {
		return Exact;
	}
	const Entries = await FileSystem.readDirectory(Directory);
	if (!Entries) {
		return undefined;
	}
	const Key = Name.toLowerCase();
	for (const Entry of Entries) {
		if (Entry.toLowerCase() !== Key) {
			continue;
		}
		const Candidate = joinPath(Directory, Entry);
		if (await FileSystem.isFile(Candidate)) {
			return Candidate;
		}
	}
	return undefined;
}

export async function findChildDirectory(
	FileSystem: WorkspaceFileSystem,
	Directory: string,
	Name: string,
): Promise<string | undefined> {
	const Exact = joinPath(Directory, Name);
	if (await FileSystem.isDirectory(Exact)) {
		return Exact;
	}
	const Entries = await FileSystem.readDirectory(Directory);
	if (!Entries) {
		return undefined;
	}
	const Key = Name.toLowerCase();
	for (const Entry of Entries) {
		if (Entry.toLowerCase() !== Key) {
			continue;
		}
		const Candidate = joinPath(Directory, Entry);
		if (await FileSystem.isDirectory(Candidate)) {
			return Candidate;
		}
	}
	return undefined;
}

/**
 * Files that make a folder itself a module, in the order darklua tries them:
 * the configured folder name first (default `init`), then the Rojo `init.*`
 * naming this repository uses.
 */
function folderModuleCandidates(FolderName: string): string[] {
	return MODULE_SUFFIXES.map((Suffix) => FolderName + Suffix);
}

export async function resolveDirectoryModule(
	FileSystem: WorkspaceFileSystem,
	Directory: string,
	FolderNames: string[],
): Promise<string | undefined> {
	for (const FolderName of FolderNames) {
		for (const Candidate of folderModuleCandidates(FolderName)) {
			const Found = await findChildFile(FileSystem, Directory, Candidate);
			if (Found) {
				return Found;
			}
		}
	}
	return undefined;
}

/** Resolves `Name` inside `Directory` to a module file or data file. */
export async function resolveLeaf(
	FileSystem: WorkspaceFileSystem,
	Directory: string,
	Name: string,
	FolderNames: string[],
): Promise<string | undefined> {
	// darklua tries the literal path first, which is what makes `require("./x.json")`
	// and sources mapped straight at a data file work.
	const Exact = await findChildFile(FileSystem, Directory, Name);
	if (Exact !== undefined) {
		return Exact;
	}

	for (const Suffix of MODULE_SUFFIXES) {
		const Found = await findChildFile(FileSystem, Directory, Name + Suffix);
		if (Found) {
			return Found;
		}
	}

	const Subdirectory = await findChildDirectory(FileSystem, Directory, Name);
	if (Subdirectory !== undefined) {
		const Init = await resolveDirectoryModule(FileSystem, Subdirectory, FolderNames);
		if (Init !== undefined) {
			return Init;
		}
	}

	const Stem = Name.replace(/\.(lua|luau)$/i, "");
	if (Stem === Name || Stem === "") {
		return undefined;
	}
	const StemExact = await findChildFile(FileSystem, Directory, Stem);
	if (StemExact !== undefined) {
		return StemExact;
	}
	for (const Suffix of MODULE_SUFFIXES) {
		const Found = await findChildFile(FileSystem, Directory, Stem + Suffix);
		if (Found) {
			return Found;
		}
	}
	return undefined;
}

/**
 * Resolves a darklua module path (`Ast/Normalize`, `./Sibling`, `../Shared/x`)
 * against the directory the require is relative to.
 */
export async function resolveModulePath(
	FileSystem: WorkspaceFileSystem,
	BaseDirectory: string,
	RelativePath: string,
	FolderNames: string[],
): Promise<string | undefined> {
	const Segments: string[] = [];
	let Directory = normalizePath(BaseDirectory);

	for (const Raw of RelativePath.split("/")) {
		if (Raw === "" || Raw === ".") {
			continue;
		}
		if (Raw === "..") {
			if (Segments.length > 0) {
				Segments.pop();
			} else {
				Directory = dirname(Directory);
			}
			continue;
		}
		Segments.push(Raw);
	}

	if (Segments.length === 0 || RelativePath.endsWith("/")) {
		for (const Segment of Segments) {
			const Next = await findChildDirectory(FileSystem, Directory, Segment);
			if (!Next) {
				return undefined;
			}
			Directory = Next;
		}
		return resolveDirectoryModule(FileSystem, Directory, FolderNames);
	}

	const Last = Segments.pop()!;
	for (const Segment of Segments) {
		const Next = await findChildDirectory(FileSystem, Directory, Segment);
		if (!Next) {
			return undefined;
		}
		Directory = Next;
	}

	return resolveLeaf(FileSystem, Directory, Last, FolderNames);
}