import { WorkspaceFileSystem } from "../core/fileSystem";
import { normalizePath } from "../core/paths";

const MAX_ENTRIES = 20000;

type NodeKind = 0 | 1 | 2;

/**
 * Memoises lookups for the lifetime of a document request. The extension
 * clears it on save, file creation/deletion and configuration changes, so a
 * stale entry can never outlive the edit that made it stale.
 */
export class CachedFileSystem implements WorkspaceFileSystem {
	private readonly Contents = new Map<string, string | null>();
	private readonly Kinds = new Map<string, NodeKind>();
	private readonly Entries = new Map<string, string[] | null>();

	constructor(private readonly Inner: WorkspaceFileSystem) {}

	clear(): void {
		this.Contents.clear();
		this.Kinds.clear();
		this.Entries.clear();
	}

	async readFile(Path: string): Promise<string | undefined> {
		const Key = normalizePath(Path);
		const Cached = this.Contents.get(Key);
		if (Cached !== undefined) {
			return Cached === null ? undefined : Cached;
		}
		const Value = await this.Inner.readFile(Key);
		this.remember(this.Contents, Key, Value ?? null);
		return Value;
	}

	async isFile(Path: string): Promise<boolean> {
		return (await this.kind(Path)) === 1;
	}

	async isDirectory(Path: string): Promise<boolean> {
		return (await this.kind(Path)) === 2;
	}

	async readDirectory(Path: string): Promise<string[] | undefined> {
		const Key = normalizePath(Path);
		const Cached = this.Entries.get(Key);
		if (Cached !== undefined) {
			return Cached === null ? undefined : Cached;
		}
		const Value = await this.Inner.readDirectory(Key);
		this.remember(this.Entries, Key, Value ?? null);
		return Value;
	}

	private async kind(Path: string): Promise<NodeKind> {
		const Key = normalizePath(Path);
		const Cached = this.Kinds.get(Key);
		if (Cached !== undefined) {
			return Cached;
		}
		let Kind: NodeKind = 0;
		if (await this.Inner.isFile(Key)) {
			Kind = 1;
		} else if (await this.Inner.isDirectory(Key)) {
			Kind = 2;
		}
		this.remember(this.Kinds, Key, Kind);
		return Kind;
	}

	private remember<T>(Store: Map<string, T>, Key: string, Value: T): void {
		if (Store.size >= MAX_ENTRIES) {
			Store.clear();
		}
		Store.set(Key, Value);
	}
}
