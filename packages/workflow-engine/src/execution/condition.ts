import type { ConditionClause, ConditionConfig } from "../graph/types.js";
import { resolvePath, type PathContext } from "./path.js";

export type ConditionResult = { result: boolean };

function evaluateClause(
	clause: ConditionClause,
	context: PathContext,
): boolean {
	const { path, operator, value } = clause;
	const resolved = resolvePath(path, context);
	// Um null presente satisfaz exists: true. A ausência faz até o != dar false.
	if (operator === "exists") return resolved.present === value;
	if (!resolved.present) return false;

	const left = resolved.value;
	// Com conversão de tipos, o texto "50001" seria igual ao número 50001
	// e a condição poderia escolher outro ramo sem aviso.
	switch (operator) {
		case "==":
			return left === value;
		case "!=":
			return left !== value;
		case ">":
			return (
				typeof left === "number" &&
				typeof value === "number" &&
				left > value
			);
		case ">=":
			return (
				typeof left === "number" &&
				typeof value === "number" &&
				left >= value
			);
		case "<":
			return (
				typeof left === "number" &&
				typeof value === "number" &&
				left < value
			);
		case "<=":
			return (
				typeof left === "number" &&
				typeof value === "number" &&
				left <= value
			);
		case "contains":
			if (typeof left === "string")
				return typeof value === "string" && left.includes(value);
			return Array.isArray(left) && left.some((item) => item === value);
	}
}

export function evaluateCondition(
	config: ConditionConfig,
	context: PathContext,
): ConditionResult {
	if ("all" in config)
		return {
			result: config.all.every((clause) =>
				evaluateClause(clause, context),
			),
		};
	if ("any" in config)
		return {
			result: config.any.some((clause) =>
				evaluateClause(clause, context),
			),
		};
	return { result: evaluateClause(config, context) };
}
