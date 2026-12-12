/**
 * A resolved DataModel subtree: every instance that a project file describes,
 * with the Lua file that backs it when there is one.
 */
export interface InstanceNode {
	Name: string;
	File?: string;
	Children: InstanceNode[];
}

export interface InstanceIndex {
	Root: InstanceNode;
	/** Lowercased file path to the instance path of the script in that file. */
	ByFilePath: Map<string, string[]>;
}

export function findInstanceChild(Node: InstanceNode, Name: string): InstanceNode | undefined {
	const Exact = Node.Children.find((Child) => Child.Name === Name);
	if (Exact !== undefined) {
		return Exact;
	}
	const Key = Name.toLowerCase();
	return Node.Children.find((Child) => Child.Name.toLowerCase() === Key);
}

export function resolveTreePath(Root: InstanceNode, Names: string[]): InstanceNode | undefined {
	let Current = Root;
	for (const Name of Names) {
		const Next = findInstanceChild(Current, Name);
		if (Next === undefined) {
			return undefined;
		}
		Current = Next;
	}
	return Current;
}

export function indexInstanceTree(Root: InstanceNode): InstanceIndex {
	const ByFilePath = new Map<string, string[]>();

	const Visit = (Node: InstanceNode, Path: string[], IsRoot: boolean): void => {
		const NodePath = IsRoot ? [] : [...Path, Node.Name];
		if (Node.File !== undefined) {
			const Key = Node.File.toLowerCase();
			if (!ByFilePath.has(Key)) {
				ByFilePath.set(Key, NodePath);
			}
		}
		for (const Child of Node.Children) {
			Visit(Child, NodePath, false);
		}
	};

	Visit(Root, [], true);
	return { Root, ByFilePath };
}
