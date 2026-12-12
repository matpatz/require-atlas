import * as vscode from "vscode";
import { analyzeDocument, ResolvedLink } from "../core/analyze";
import { dirname, toPosixPath } from "../core/paths";
import { createProjectContext, ProjectSettings } from "../core/project";
import { CachedFileSystem } from "./cachedFileSystem";

interface NavigationSettings {
	Enabled: boolean;
	InstanceRequires: boolean;
	Project: ProjectSettings;
}

/** Beyond this a file is more likely generated than hand-edited. */
const MAX_DOCUMENT_LENGTH = 4_000_000;

function readSettings(): NavigationSettings {
	const Configuration = vscode.workspace.getConfiguration("requireAtlas");
	return {
		Enabled: Configuration.get<boolean>("enabled", true),
		InstanceRequires: Configuration.get<boolean>("instanceRequires", true),
		Project: {
			SourceRoot: Configuration.get<string>("sourceRoot", "src"),
			ConfigFile: Configuration.get<string>("configFile", ""),
			ProjectFile: Configuration.get<string>("projectFile", ""),
			Aliases: Configuration.get<Record<string, string>>("aliases", {}),
			BundleDirectories: Configuration.get<string[]>("bundleDirectories", [".bundle", "bundle"]),
		},
	};
}

function isNavigable(Document: vscode.TextDocument): boolean {
	const Scheme = Document.uri.scheme;
	return Scheme === "file" || Scheme.startsWith("vscode-remote");
}

export class RequireNavigationProvider implements vscode.DocumentLinkProvider, vscode.DefinitionProvider {
	constructor(private readonly FileSystem: CachedFileSystem) {}

	async provideDocumentLinks(
		Document: vscode.TextDocument,
		Token: vscode.CancellationToken,
	): Promise<vscode.DocumentLink[]> {
		const Links = await this.computeLinks(Document, Token);
		return Links.map((Link) => {
			const Target = vscode.Uri.file(Link.Target);
			const DocumentLink = new vscode.DocumentLink(
				new vscode.Range(Document.positionAt(Link.Start), Document.positionAt(Link.End)),
				Target,
			);
			DocumentLink.tooltip = vscode.workspace.asRelativePath(Target, false);
			return DocumentLink;
		});
	}

	async provideDefinition(
		Document: vscode.TextDocument,
		Position: vscode.Position,
		Token: vscode.CancellationToken,
	): Promise<vscode.Location | undefined> {
		const Links = await this.computeLinks(Document, Token);
		const Offset = Document.offsetAt(Position);
		for (const Link of Links) {
			if (Offset >= Link.Start && Offset <= Link.End) {
				return new vscode.Location(vscode.Uri.file(Link.Target), new vscode.Position(0, 0));
			}
		}
		return undefined;
	}

	private async computeLinks(Document: vscode.TextDocument, Token: vscode.CancellationToken): Promise<ResolvedLink[]> {
		if (!isNavigable(Document)) {
			return [];
		}
		const Settings = readSettings();
		if (!Settings.Enabled) {
			return [];
		}
		const Text = Document.getText();
		if (Text.length > MAX_DOCUMENT_LENGTH) {
			return [];
		}

		const DocumentPath = toPosixPath(Document.uri.fsPath);
		const Folder = vscode.workspace.getWorkspaceFolder(Document.uri);
		const WorkspaceRoot = Folder === undefined ? dirname(DocumentPath) : toPosixPath(Folder.uri.fsPath);

		const Project = await createProjectContext(this.FileSystem, DocumentPath, WorkspaceRoot, Settings.Project);
		if (Token.isCancellationRequested) {
			return [];
		}

		const Links = await analyzeDocument(Text, DocumentPath, {
			FileSystem: this.FileSystem,
			Project,
			InstanceRequires: Settings.InstanceRequires,
		});
		return Token.isCancellationRequested ? [] : Links;
	}
}
