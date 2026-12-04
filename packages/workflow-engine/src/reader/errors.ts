export type JsonReadScope =
	{ kind: "document" } | { kind: "member"; name: string };

export type JsonReadError =
	| { kind: "malformed"; position?: number }
	| { kind: "too_deep"; scope: JsonReadScope }
	| { kind: "duplicate_member"; scope: JsonReadScope; pointer: string };
