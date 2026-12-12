import { significantTokens, Token } from "./lexer";

export type InstanceRoot = "script" | "game" | "workspace";

export type InstanceOperation =
	| { Kind: "child"; Name: string }
	| { Kind: "parent" }
	| { Kind: "service"; Name: string };

export interface StringRequireReference {
	Kind: "string";
	Start: number;
	End: number;
	Specifier: string;
}

export interface InstanceRequireReference {
	Kind: "instance";
	Start: number;
	End: number;
	Root: InstanceRoot;
	Operations: InstanceOperation[];
}

export type RequireReference = StringRequireReference | InstanceRequireReference;

const INSTANCE_ROOTS: ReadonlySet<string> = new Set(["script", "game", "workspace"]);
const INSTANCE_METHODS: ReadonlySet<string> = new Set(["WaitForChild", "FindFirstChild", "GetService"]);

interface CallEnd {
	Index: number;
	End: number;
}

function findCallEnd(Tokens: Token[], OpenIndex: number): CallEnd | undefined {
	let Depth = 0;
	for (let Index = OpenIndex; Index < Tokens.length; Index++) {
		const Token = Tokens[Index]!;
		if (Token.Kind !== "punct") {
			continue;
		}
		if (Token.Value === "(") {
			Depth++;
			continue;
		}
		if (Token.Value === ")") {
			Depth--;
			if (Depth === 0) {
				return { Index, End: Token.End };
			}
		}
	}
	return undefined;
}

interface ParsedChain {
	Root: InstanceRoot;
	Operations: InstanceOperation[];
	End: number;
}

function parseInstanceChain(Tokens: Token[], StartIndex: number): ParsedChain | undefined {
	const Base = Tokens[StartIndex];
	if (!Base || Base.Kind !== "name" || !INSTANCE_ROOTS.has(Base.Value)) {
		return undefined;
	}

	const Operations: InstanceOperation[] = [];
	let End = Base.End;
	let Index = StartIndex + 1;

	while (Index < Tokens.length) {
		const Token = Tokens[Index]!;

		if (Token.Kind === "punct" && Token.Value === ".") {
			const Member = Tokens[Index + 1];
			if (!Member || Member.Kind !== "name") {
				break;
			}
			Operations.push(Member.Value === "Parent" ? { Kind: "parent" } : { Kind: "child", Name: Member.Value });
			End = Member.End;
			Index += 2;
			continue;
		}

		if (Token.Kind === "punct" && Token.Value === "[") {
			const Name = Tokens[Index + 1];
			const Close = Tokens[Index + 2];
			if (!Name || Name.Kind !== "string" || Name.Interpolated || !Close || Close.Kind !== "punct" || Close.Value !== "]") {
				break;
			}
			Operations.push({ Kind: "child", Name: Name.Value });
			End = Close.End;
			Index += 3;
			continue;
		}

		if (Token.Kind === "punct" && Token.Value === ":") {
			const Method = Tokens[Index + 1];
			if (!Method || Method.Kind !== "name" || !INSTANCE_METHODS.has(Method.Value)) {
				break;
			}
			const Open = Tokens[Index + 2];
			const Argument = Tokens[Index + 3];
			if (!Open || Open.Kind !== "punct" || Open.Value !== "(") {
				break;
			}
			if (!Argument || Argument.Kind !== "string" || Argument.Interpolated) {
				break;
			}
			const Closed = findCallEnd(Tokens, Index + 2);
			if (!Closed) {
				break;
			}
			Operations.push(Method.Value === "GetService" ? { Kind: "service", Name: Argument.Value } : { Kind: "child", Name: Argument.Value });
			End = Closed.End;
			Index = Closed.Index + 1;
			continue;
		}

		break;
	}

	return { Root: Base.Value as InstanceRoot, Operations, End };
}

/**
 * Finds every `require` call whose single argument is either a string literal
 * or a Roblox instance chain. Requires inside comments, strings, member calls
 * (`object.require(...)`) and interpolated strings are skipped because they
 * cannot be resolved.
 */
export function scanRequires(Text: string): RequireReference[] {
	const Tokens = significantTokens(Text);
	const References: RequireReference[] = [];

	for (let Index = 0; Index < Tokens.length; Index++) {
		const Token = Tokens[Index]!;
		if (Token.Kind !== "name" || Token.Value !== "require") {
			continue;
		}

		const Previous = Tokens[Index - 1];
		if (Previous && Previous.Kind === "punct" && (Previous.Value === "." || Previous.Value === ":")) {
			continue;
		}
		if (Previous && Previous.Kind === "name" && Previous.Value === "function") {
			continue;
		}

		const Open = Tokens[Index + 1];
		if (!Open || Open.Kind !== "punct" || Open.Value !== "(") {
			continue;
		}

		const Argument = Tokens[Index + 2];
		if (!Argument) {
			continue;
		}

		if (Argument.Kind === "string") {
			if (Argument.Interpolated) {
				continue;
			}
			References.push({ Kind: "string", Start: Argument.Start, End: Argument.End, Specifier: Argument.Value });
			continue;
		}

		const Chain = parseInstanceChain(Tokens, Index + 2);
		if (Chain && Chain.Operations.length > 0) {
			References.push({
				Kind: "instance",
				Start: Argument.Start,
				End: Chain.End,
				Root: Chain.Root,
				Operations: Chain.Operations,
			});
		}
	}

	return References;
}
