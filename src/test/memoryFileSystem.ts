import { WorkspaceFileSystem } from "../core/fileSystem";
import { basename, dirname, normalizePath } from "../core/paths";

/** In-memory tree so resolver tests never touch the disk. */
export function createMemoryFileSystem(Files: Record<string, string>): WorkspaceFileSystem {
	const Contents = new Map<string, string>();
	const Directories = new Set<string>();

	const registerDirectory = (Directory: string): void => {
		const Normalized = normalizePath(Directory);
		if (Normalized !== "") {
			Directories.add(Normalized);
		}
	};

	for (const [RawPath, Content] of Object.entries(Files)) {
		const Path = normalizePath(RawPath);
		Contents.set(Path, Content);
		let Current = dirname(Path);
		while (Current !== "" && Current !== "." && !Directories.has(Current)) {
			registerDirectory(Current);
			const Parent = dirname(Current);
			if (Parent === Current) {
				break;
			}
			Current = Parent;
		}
	}

	const entriesFor = (Directory: string): string[] => {
		const Target = normalizePath(Directory).toLowerCase();
		const Names = new Set<string>();
		for (const Path of Contents.keys()) {
			if (dirname(Path).toLowerCase() === Target) {
				Names.add(basename(Path));
			}
		}
		for (const Path of Directories) {
			if (Path.toLowerCase() === Target) {
				continue;
			}
			if (dirname(Path).toLowerCase() === Target) {
				Names.add(basename(Path));
			}
		}
		return [...Names].sort();
	};

	return {
		async readFile(Path: string): Promise<string | undefined> {
			return Contents.get(normalizePath(Path));
		},
		async isFile(Path: string): Promise<boolean> {
			return Contents.has(normalizePath(Path));
		},
		async isDirectory(Path: string): Promise<boolean> {
			return Directories.has(normalizePath(Path));
		},
		async readDirectory(Path: string): Promise<string[] | undefined> {
			const Target = normalizePath(Path);
			return Directories.has(Target) ? entriesFor(Target) : undefined;
		},
	};
}
