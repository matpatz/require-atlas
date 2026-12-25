export type TokenKind = "name" | "number" | "string" | "punct" | "comment";

export interface Token {
	Kind: TokenKind;
	Value: string;
	Start: number;
	End: number;
	/** Only set for backtick strings that embed an expression. */
	Interpolated?: boolean;
}

interface LongBracket {
	ContentStart: number;
	ContentEnd: number;
	End: number;
	Level: number;
}

const PUNCTUATION = [
	"...",
	"//=",
	"..=",
	"==",
	"~=",
	"<=",
	">=",
	"+=",
	"-=",
	"*=",
	"/=",
	"%=",
	"^=",
	"::",
	"->",
	"//",
	"..",
	"+",
	"-",
	"*",
	"/",
	"%",
	"^",
	"#",
	"=",
	"<",
	">",
	"&",
	"|",
	"~",
	"(",
	")",
	"[",
	"]",
	"{",
	"}",
	",",
	";",
	":",
	".",
	"?",
	"@",
	"!",
];

function isDigit(Character: string | undefined): boolean {
	return Character !== undefined && Character >= "0" && Character <= "9";
}

function isNameStart(Character: string | undefined): boolean {
	return Character !== undefined && /[A-Za-z_]/.test(Character);
}

function isNamePart(Character: string | undefined): boolean {
	return Character !== undefined && /[A-Za-z0-9_]/.test(Character);
}

function isWhitespace(Character: string | undefined): boolean {
	return Character !== undefined && /[ \t\r\n\f\v]/.test(Character);
}

function scanLongBracket(Text: string, Start: number): LongBracket | undefined {
	if (Text[Start] !== "[") {
		return undefined;
	}
	let Index = Start + 1;
	let Level = 0;
	while (Text[Index] === "=") {
		Level++;
		Index++;
	}
	if (Text[Index] !== "[") {
		return undefined;
	}
	const ContentStart = Index + 1;
	const Closer = "]" + "=".repeat(Level) + "]";
	const CloseIndex = Text.indexOf(Closer, ContentStart);
	if (CloseIndex === -1) {
		return { ContentStart, ContentEnd: Text.length, End: Text.length, Level };
	}
	return { ContentStart, ContentEnd: CloseIndex, End: CloseIndex + Closer.length, Level };
}

/** Returns the index just past the "}" that closes the given "{". */
function skipInterpolation(Text: string, Start: number): number {
	let Index = Start + 1;
	let Depth = 1;
	while (Index < Text.length) {
		const Character = Text[Index]!;
		if (Character === "{") {
			Depth++;
			Index++;
			continue;
		}
		if (Character === "}") {
			Depth--;
			Index++;
			if (Depth === 0) {
				return Index;
			}
			continue;
		}
		if (Character === '"' || Character === "'") {
			Index = skipQuotedString(Text, Index);
			continue;
		}
		if (Character === "`") {
			Index = skipBacktickString(Text, Index);
			continue;
		}
		if (Character === "-" && Text[Index + 1] === "-") {
			const Long = scanLongBracket(Text, Index + 2);
			if (Long) {
				Index = Long.End;
				continue;
			}
			const Newline = Text.indexOf("\n", Index + 2);
			Index = Newline === -1 ? Text.length : Newline + 1;
			continue;
		}
		const Long = scanLongBracket(Text, Index);
		if (Long) {
			Index = Long.End;
			continue;
		}
		Index++;
	}
	return Text.length;
}

/** Index just past the closing quote (or the line end for unterminated strings). */
function skipQuotedString(Text: string, Start: number): number {
	const Quote = Text[Start]!;
	let Index = Start + 1;
	while (Index < Text.length) {
		const Character = Text[Index]!;
		if (Character === "\\") {
			Index += 2;
			continue;
		}
		if (Character === Quote) {
			return Index + 1;
		}
		if (Character === "\n") {
			return Index;
		}
		Index++;
	}
	return Text.length;
}

function skipBacktickString(Text: string, Start: number): number {
	let Index = Start + 1;
	while (Index < Text.length) {
		const Character = Text[Index]!;
		if (Character === "\\") {
			Index += 2;
			continue;
		}
		if (Character === "`") {
			return Index + 1;
		}
		if (Character === "{") {
			Index = skipInterpolation(Text, Index);
			continue;
		}
		Index++;
	}
	return Text.length;
}

const ESCAPE_SEQUENCES: Record<string, string> = {
	n: "\n",
	t: "\t",
	r: "\r",
	a: "\x07",
	b: "\b",
	f: "\f",
	v: "\v",
	"\\": "\\",
	'"': '"',
	"'": "'",
};

function readQuotedString(Text: string, Start: number): { Value: string; End: number } {	const Quote = Text[Start]!;
	const Pieces: string[] = [];
	let Index = Start + 1;
	while (Index < Text.length) {
		const Character = Text[Index]!;
		if (Character === "\\") {
			const Escaped = Text[Index + 1];
			if (Escaped === undefined) {
				Index++;
				break;
			}
			if (Escaped === "z") {
				Index += 2;
				while (isWhitespace(Text[Index])) {
					Index++;
				}
				continue;
			}
			if (Escaped === "x") {
				const Hex = /^[0-9A-Fa-f]{1,2}/.exec(Text.slice(Index + 2));
				if (Hex) {
					Pieces.push(String.fromCharCode(parseInt(Hex[0]!, 16)));
					Index += 2 + Hex[0].length;
					continue;
				}
			}
			if (Escaped === "u") {
				const Match = /^\{([0-9A-Fa-f]+)\}/.exec(Text.slice(Index + 2));
				if (Match) {
					Pieces.push(String.fromCodePoint(parseInt(Match[1]!, 16)));
					Index += 2 + Match[0].length;
					continue;
				}
			}
			if (isDigit(Escaped)) {
				const Digits = /^\d{1,3}/.exec(Text.slice(Index + 1));
				if (Digits) {
					Pieces.push(String.fromCharCode(parseInt(Digits[0], 10)));
					Index += 1 + Digits[0].length;
					continue;
				}
			}
			Pieces.push(ESCAPE_SEQUENCES[Escaped] ?? Escaped);
			Index += 2;
			continue;
		}
		if (Character === Quote) {
			Index++;
			break;
		}
		if (Character === "\n") {
			break;
		}
		Pieces.push(Character);
		Index++;
	}
	return { Value: Pieces.join(""), End: Index };
}

export function tokenize(Text: string): Token[] {
	const Tokens: Token[] = [];
	let Index = 0;

	while (Index < Text.length) {
		const Character = Text[Index]!;

		if (isWhitespace(Character)) {
			Index++;
			continue;
		}

		if (Character === "-" && Text[Index + 1] === "-") {
			const Start = Index;
			const Long = scanLongBracket(Text, Index + 2);
			if (Long) {
				Index = Long.End;
			} else {
				const Newline = Text.indexOf("\n", Index + 2);
				Index = Newline === -1 ? Text.length : Newline;
			}
			Tokens.push({ Kind: "comment", Value: Text.slice(Start, Index), Start, End: Index });
			continue;
		}

		if (Character === "[") {
			const Long = scanLongBracket(Text, Index);
			if (Long) {
				Tokens.push({
					Kind: "string",
					Value: Text.slice(Long.ContentStart, Long.ContentEnd),
					Start: Index,
					End: Long.End,
				});
				Index = Long.End;
				continue;
			}
		}

		if (Character === '"' || Character === "'") {
			const Start = Index;
			const { Value, End } = readQuotedString(Text, Start);
			Tokens.push({ Kind: "string", Value, Start, End });
			Index = End;
			continue;
		}

		if (Character === "`") {
			const Start = Index;
			const End = skipBacktickString(Text, Start);
			const Content = Text.slice(Start + 1, Math.max(Start + 1, End - 1));
			Tokens.push({ Kind: "string", Value: Content, Interpolated: Content.includes("{"), Start, End });
			Index = End;
			continue;
		}

		if (isDigit(Character) || (Character === "." && isDigit(Text[Index + 1]))) {
			const Start = Index;
			let Cursor = Index;
			if (Text[Cursor] === "0" && /[xX]/.test(Text[Cursor + 1] ?? "")) {
				Cursor += 2;
				while (/[0-9A-Fa-f_]/.test(Text[Cursor] ?? "")) {
					Cursor++;
				}
				if (/[pP]/.test(Text[Cursor] ?? "")) {
					Cursor++;
					if (/[+-]/.test(Text[Cursor] ?? "")) {
						Cursor++;
					}
					while (isDigit(Text[Cursor])) {
						Cursor++;
					}
				}
			} else {
				while (isDigit(Text[Cursor]) || Text[Cursor] === "_") {
					Cursor++;
				}
				if (Text[Cursor] === "." && Text[Cursor + 1] !== ".") {
					Cursor++;
					while (isDigit(Text[Cursor]) || Text[Cursor] === "_") {
						Cursor++;
					}
				}
				if (/[eE]/.test(Text[Cursor] ?? "")) {
					const AfterExponent = /^[eE][+-]?\d+/.exec(Text.slice(Cursor));
					if (AfterExponent) {
						Cursor += AfterExponent[0].length;
					}
				}
			}
			Tokens.push({ Kind: "number", Value: Text.slice(Start, Cursor), Start, End: Cursor });
			Index = Cursor;
			continue;
		}

		if (isNameStart(Character)) {
			const Start = Index;
			let Cursor = Index + 1;
			while (isNamePart(Text[Cursor])) {
				Cursor++;
			}
			Tokens.push({ Kind: "name", Value: Text.slice(Start, Cursor), Start, End: Cursor });
			Index = Cursor;
			continue;
		}

		const Operator = PUNCTUATION.find((Candidate) => Text.startsWith(Candidate, Index));
		if (Operator !== undefined) {
			Tokens.push({ Kind: "punct", Value: Operator, Start: Index, End: Index + Operator.length });
			Index += Operator.length;
			continue;
		}

		Index++;
	}

	return Tokens;
}

/** Tokens without comments; the require scanner only cares about code. */
export function significantTokens(Text: string): Token[] {
	return tokenize(Text).filter((Token) => Token.Kind !== "comment");
}
