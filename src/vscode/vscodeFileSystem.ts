import * as vscode from "vscode";
import { WorkspaceFileSystem } from "../core/fileSystem";

/**
 * vscode.workspace.fs keeps the extension working in remote and virtual
 * workspaces, where a plain node:fs call would read the wrong machine.
 */
export class VscodeFileSystem implements WorkspaceFileSystem {
	async readFile(Path: string): Promise<string | undefined> {
		try {
			const Bytes = await vscode.workspace.fs.readFile(vscode.Uri.file(Path));
			return new TextDecoder().decode(Bytes);
		} catch {
			return undefined;
		}
	}

	async isFile(Path: string): Promise<boolean> {
		return (await this.statType(Path)) === vscode.FileType.File;
	}

	async isDirectory(Path: string): Promise<boolean> {
		return (await this.statType(Path)) === vscode.FileType.Directory;
	}

	async readDirectory(Path: string): Promise<string[] | undefined> {
		try {
			const Entries = await vscode.workspace.fs.readDirectory(vscode.Uri.file(Path));
			return Entries.map(([Name]) => Name);
		} catch {
			return undefined;
		}
	}

	private async statType(Path: string): Promise<vscode.FileType | undefined> {
		try {
			return (await vscode.workspace.fs.stat(vscode.Uri.file(Path))).type;
		} catch {
			return undefined;
		}
	}
}
