import { analyzeDocument, ResolvedLink } from "../core/analyze";
import { WorkspaceFileSystem } from "../core/fileSystem";
import { createProjectContext, ProjectContext, ProjectSettings } from "../core/project";
import { createRepoFileSystem, WORKSPACE_ROOT } from "../test/fixtures";

export const DEFAULT_SETTINGS: ProjectSettings = {
	SourceRoot: "src",
	ConfigFile: "",
	ProjectFile: "",
	Aliases: {},
	BundleDirectories: [".bundle", "bundle"],
};

export interface AnalyzeFixture {
	FileSystem: WorkspaceFileSystem;
	Project: ProjectContext;
	Links: ResolvedLink[];
}

export async function analyzeText(
	Text: string,
	FilePath: string,
	Options: {
		InstanceRequires?: boolean;
		Settings?: Partial<ProjectSettings>;
		FileSystem?: WorkspaceFileSystem;
	} = {},
): Promise<AnalyzeFixture> {
	const FileSystem = Options.FileSystem ?? createRepoFileSystem();
	const Project = await createProjectContext(FileSystem, FilePath, WORKSPACE_ROOT, {
		...DEFAULT_SETTINGS,
		...Options.Settings,
	});
	const Links = await analyzeDocument(Text, FilePath, {
		FileSystem,
		Project,
		InstanceRequires: Options.InstanceRequires ?? true,
	});
	return { FileSystem, Project, Links };
}

export function sliceOf(Text: string, Link: ResolvedLink): string {
	return Text.slice(Link.Start, Link.End);
}
