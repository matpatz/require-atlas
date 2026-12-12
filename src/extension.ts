import * as vscode from "vscode";
import { CachedFileSystem } from "./vscode/cachedFileSystem";
import { RequireNavigationProvider } from "./vscode/requireNavigationProvider";
import { VscodeFileSystem } from "./vscode/vscodeFileSystem";

const SELECTOR: vscode.DocumentSelector = [
	{ language: "lua" },
	{ language: "luau" },
	{ pattern: "**/*.lua" },
	{ pattern: "**/*.luau" },
];

const WATCHED_FILES = "**/*.{lua,luau,json,json5}";

export function activate(Context: vscode.ExtensionContext): void {
	const FileSystem = new CachedFileSystem(new VscodeFileSystem());
	const Provider = new RequireNavigationProvider(FileSystem);

	Context.subscriptions.push(
		vscode.languages.registerDocumentLinkProvider(SELECTOR, Provider),
		vscode.languages.registerDefinitionProvider(SELECTOR, Provider),
	);

	const Invalidate = (): void => FileSystem.clear();

	Context.subscriptions.push(
		vscode.workspace.onDidChangeConfiguration((Event) => {
			if (Event.affectsConfiguration("requireAtlas")) {
				Invalidate();
			}
		}),
		vscode.workspace.onDidSaveTextDocument(Invalidate),
		vscode.workspace.onDidCreateFiles(Invalidate),
		vscode.workspace.onDidDeleteFiles(Invalidate),
		vscode.workspace.onDidRenameFiles(Invalidate),
		vscode.workspace.onDidChangeWorkspaceFolders(Invalidate),
	);

	const Watcher = vscode.workspace.createFileSystemWatcher(WATCHED_FILES);
	Context.subscriptions.push(
		Watcher,
		Watcher.onDidCreate(Invalidate),
		Watcher.onDidChange(Invalidate),
		Watcher.onDidDelete(Invalidate),
	);
}

export function deactivate(): void {
	// Nothing to dispose: every listener is registered on the extension context.
}
