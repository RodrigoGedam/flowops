import type { JsonNode } from "../reader/nodes.js";
import { objectFields, validPath } from "./fields.js";

function validClause(fields: ReadonlyMap<string, JsonNode>): boolean {
	const operator = fields.get("operator");
	const value = fields.get("value");
	if (
		fields.size !== 3 ||
		!validPath(fields.get("path")) ||
		operator?.kind !== "string" ||
		value === undefined
	)
		return false;

	switch (operator.value) {
		case "==":
		case "!=":
		case "contains":
			return value.kind !== "object" && value.kind !== "array";
		case ">":
		case ">=":
		case "<":
		case "<=":
			return value.kind === "number";
		case "exists":
			return value.kind === "boolean";
		default:
			return false;
	}
}

export function validCondition(fields: ReadonlyMap<string, JsonNode>): boolean {
	const group = fields.get("all") ?? fields.get("any");
	if (group === undefined) return validClause(fields);
	return (
		fields.size === 1 &&
		group.kind === "array" &&
		group.items.length >= 1 &&
		group.items.length <= 20 &&
		group.items.every((item) => {
			const clause = objectFields(item);
			return clause !== undefined && validClause(clause);
		})
	);
}
