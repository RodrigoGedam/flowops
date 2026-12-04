interface Span {
	start: number;
	end: number;
}

export type JsonScalar = Span &
	(
		| { kind: "string"; value: string }
		| { kind: "number"; text: string; value: number }
		| { kind: "boolean"; value: boolean }
		| { kind: "null"; value: null }
	);

export type JsonObject = Span & {
	kind: "object";
	members: { name: string; value: JsonNode }[];
};

export type JsonArray = Span & { kind: "array"; items: JsonNode[] };

export type JsonNode = JsonScalar | JsonObject | JsonArray;
