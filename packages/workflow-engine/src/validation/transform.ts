import type { JsonNode } from "../reader/nodes.js";
import { isPathSegment, validPath } from "./fields.js";

export function validTransform(fields: ReadonlyMap<string, JsonNode>): boolean {
	const mapping = fields.get("mapping");
	return (
		fields.size === 1 &&
		mapping?.kind === "object" &&
		mapping.members.length >= 1 &&
		mapping.members.length <= 50 &&
		mapping.members.every(({ name, value }) => {
			if (
				name === "__proto__" ||
				!isPathSegment(name) ||
				value.kind !== "object"
			)
				return false;
			const field = value.members[0];
			return (
				value.members.length === 1 &&
				field !== undefined &&
				(field.name === "value" ||
					(field.name === "path" && validPath(field.value)))
			);
		})
	);
}
