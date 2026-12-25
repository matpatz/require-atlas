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

		// Luau allows `script["Parent"]` and `script["WaitForChild"]("Foo")`
		// alongside the dot forms.
		if (Token.Kind === "punct" && Token.Value === "[") {
			const Name = Tokens[Index + 1];
			const Close = Tokens[Index + 2];
			if (!Name || Name.Kind !== "string" || Name.Interpolated || !Close || Close.Kind !== "punct" || Close.Value !== "]") {
				break;
			}
			const Member = Name.Value;
			if (Member === "Parent") {
				Operations.push({ Kind: "parent" });
				End = Close.End;
				Index += 3;
				continue;
			}
			if (INSTANCE_METHODS.has(Member)) {
				const Open = Tokens[Index + 3];
				const Argument = Tokens[Index + 4];
				if (!Open || Open.Kind !== "punct" || Open.Value !== "(" || !Argument || Argument.Kind !== "string" || Argument.Interpolated) {
					break;
				}
				const Closed = findCallEnd(Tokens, Index + 3);
				if (!Closed) {
					break;
				}
				Operations.push(Member === "GetService" ? { Kind: "service", Name: Argument.Value } : { Kind: "child", Name: Argument.Value });
				End = Closed.End;
				Index = Closed.Index + 1;
				continue;
			}
			Operations.push({ Kind: "child", Name: Member });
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
 * Finds every `require` call or shorthand (`require "x"`, `require[[x]]`)
 * whose argument is either a string literal or a Roblox instance chain.
 * Requires inside comments, strings, member calls (`object.require(...)`) and
 * interpolated strings are skipped because they cannot be resolved.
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
		if (Previous && Previous.Kind === "name" && (Previous.Value === "function" || Previous.Value === "local")) {
			continue;
		}

		const Open = Tokens[Index + 1];
		const HasCall = Open !== undefined && Open.Kind === "punct" && Open.Value === "(";
		const ArgumentIndex = HasCall ? Index + 2 : Index + 1;
		const Argument = Tokens[ArgumentIndex];
		if (!Argument) {
			continue;
		}

		if (Argument.Kind === "string") {
			if (Argument.Interpolated) {
				continue;
			}
			// Shorthand requires must sit directly after the name (allowing for
			// whitespace); anything further away is a different construct.
			if (!HasCall && Argument.Start > Token.End + 1) {
				continue;
			}
			References.push({ Kind: "string", Start: Argument.Start, End: Argument.End, Specifier: Argument.Value });
			continue;
		}

		if (!HasCall) {
			continue;
		}

		const Chain = parseInstanceChain(Tokens, ArgumentIndex);
		if (Chain) {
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
