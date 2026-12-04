import type { GraphNodeType } from "../graph/types.js";
import { findContentIssues } from "../input/json-content.js";
import type { JsonNode } from "../reader/nodes.js";
import type { GraphValidationRuleId } from "./errors.js";

export function configLiterals(
	type: GraphNodeType,
	fields: ReadonlyMap<string, JsonNode>,
): JsonNode[] {
	const literals: JsonNode[] = [];
	if (type === "transform") {
		const mapping = fields.get("mapping");
		if (mapping?.kind === "object") {
			for (const { value: field } of mapping.members) {
				if (field.kind !== "object") continue;
				const literal = field.members.find(
					({ name }) => name === "value",
				);
				if (literal) literals.push(literal.value);
			}
		}
	} else if (type === "condition") {
		// Só as formas que a V12 reconhece têm literais de cláusula: a cláusula sozinha ou um
		// único grupo. O value ao lado de all/any e os grupos de uma config com os dois são
		// forma inválida, e conferir seu conteúdo somaria um erro sobre algo que não é literal.
		const all = fields.get("all");
		const any = fields.get("any");
		if (all === undefined && any === undefined) {
			const value = fields.get("value");
			if (value !== undefined) literals.push(value);
		} else if (all === undefined || any === undefined) {
			const group = all ?? any;
			if (group?.kind !== "array") return literals;
			for (const clause of group.items) {
				if (clause.kind !== "object") continue;
				const literal = clause.members.find(
					({ name }) => name === "value",
				);
				if (literal) literals.push(literal.value);
			}
		}
	}
	return literals;
}

export function exceedsLiteralDepth(root: JsonNode, limit: number): boolean {
	const pending: { node: JsonNode; parentDepth: number }[] = [
		{ node: root, parentDepth: 0 },
	];
	for (let item = pending.pop(); item !== undefined; item = pending.pop()) {
		const { node, parentDepth } = item;
		if (node.kind !== "object" && node.kind !== "array") continue;
		const depth = parentDepth + 1;
		if (depth > limit) return true;
		if (node.kind === "object") {
			for (const { value } of node.members)
				pending.push({ node: value, parentDepth: depth });
		} else {
			for (const child of node.items)
				pending.push({ node: child, parentDepth: depth });
		}
	}
	return false;
}

export function validateLiteralContents(
	literals: readonly JsonNode[],
	add: (ruleId: GraphValidationRuleId) => void,
): void {
	let invalidUnicode = false;
	let unsafeNumber = false;
	for (const literal of literals) {
		const { unicode, number } = findContentIssues(literal);
		invalidUnicode ||= unicode !== undefined;
		unsafeNumber ||= number !== undefined;
		if (invalidUnicode && unsafeNumber) break;
	}
	if (invalidUnicode) add("ENG-V27");
	if (unsafeNumber) add("ENG-V28");
}
