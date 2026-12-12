export function toPosixPath(FileSystemPath: string): string {
	return FileSystemPath.replace(/\\/g, "/");
}

function isDriveSegment(Segment: string | undefined): boolean {
	return Segment !== undefined && /^[A-Za-z]:$/.test(Segment);
}

/**
 * Collapses separators, "." and ".." without touching the filesystem. Keeps a
 * leading slash and a Windows drive letter so results stay absolute.
 */
export function normalizePath(Path: string): string {
	const Posix = toPosixPath(Path);
	const Segments = Posix.split("/");
	const IsRooted = Posix.startsWith("/");
	const Prefix = isDriveSegment(Segments[0]) ? Segments.shift()!.toUpperCase() : "";
	const Output: string[] = [];

	for (const Segment of Segments) {
		if (Segment === "" || Segment === ".") {
			continue;
		}
		if (Segment === "..") {
			const Last = Output[Output.length - 1];
			if (Last !== undefined && Last !== "..") {
				Output.pop();
			} else if (!IsRooted && Prefix === "") {
				Output.push("..");
			}
			continue;
		}
		Output.push(Segment);
	}

	const Joined = Output.join("/");
	if (Prefix !== "") {
		return Prefix + "/" + Joined;
	}
	if (IsRooted) {
		return "/" + Joined;
	}
	return Joined;
}

export function joinPath(...Segments: string[]): string {
	let Combined = "";
	for (const Segment of Segments) {
		if (!Segment) {
			continue;
		}
		const Posix = toPosixPath(Segment);
		const IsAbsolute = Posix.startsWith("/") || /^[A-Za-z]:(\/|$)/.test(Posix);
		if (Combined === "" || IsAbsolute) {
			Combined = Posix;
		} else {
			Combined = Combined.endsWith("/") ? Combined + Posix : Combined + "/" + Posix;
		}
	}
	return normalizePath(Combined);
}

export function dirname(Path: string): string {
	const Normalized = normalizePath(Path);
	const Index = Normalized.lastIndexOf("/");
	if (Index === -1) {
		return "";
	}
	const Parent = Normalized.slice(0, Index);
	if (Parent === "") {
		return "/";
	}
	return isDriveSegment(Parent) ? Parent + "/" : Parent;
}

export function basename(Path: string): string {
	const Normalized = normalizePath(Path);
	const Index = Normalized.lastIndexOf("/");
	return Index === -1 ? Normalized : Normalized.slice(Index + 1);
}

function comparablePath(Path: string): string {
	return normalizePath(Path).toLowerCase();
}

/** True when Child sits inside Parent (Parent itself does not count). */
export function isWithin(Parent: string, Child: string): boolean {
	const ParentKey = comparablePath(Parent).replace(/\/+$/, "");
	const ChildKey = comparablePath(Child);
	return ChildKey.startsWith(ParentKey + "/");
}

/** Path of Child relative to Parent, or undefined when it is not contained. */
export function relativePath(Parent: string, Child: string): string | undefined {
	if (!isWithin(Parent, Child)) {
		return undefined;
	}
	const Normalized = normalizePath(Child);
	const ParentLength = normalizePath(Parent).replace(/\/+$/, "").length;
	return Normalized.slice(ParentLength + 1);
}
