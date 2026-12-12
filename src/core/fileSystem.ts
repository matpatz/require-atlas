/**
 * Minimal asynchronous filesystem surface the resolver needs. The VS Code
 * adapter maps it onto vscode.workspace.fs so remote and virtual workspaces
 * keep working; tests map it onto an in-memory tree.
 */
export interface WorkspaceFileSystem {
	readFile(Path: string): Promise<string | undefined>;
	isFile(Path: string): Promise<boolean>;
	isDirectory(Path: string): Promise<boolean>;
	readDirectory(Path: string): Promise<string[] | undefined>;
}
