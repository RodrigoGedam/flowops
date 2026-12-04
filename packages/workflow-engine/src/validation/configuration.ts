import type { GraphStructureOptions } from "../graph/limits.js";
import type { JsonNode } from "../reader/nodes.js";
import { exceedsCompactSize } from "./compact-size.js";
import { validCondition } from "./condition.js";
import type { GraphValidationRuleId, ValidationErrors } from "./errors.js";
import type { Structure } from "./structure.js";
import { validTransform } from "./transform.js";

function validFaultInjection(fields: ReadonlyMap<string, JsonNode>): boolean {
	const attempts = fields.get("fail_first_n_attempts");
	return (
		fields.size === 1 &&
		attempts?.kind === "number" &&
		/^(0|[1-9][0-9]?|100)$/.test(attempts.text)
	);
}

const CONFIGURATION_RULES = {
	manual_trigger: [
		"ENG-V11",
		(fields: ReadonlyMap<string, JsonNode>) => fields.size === 0,
	],
	condition: ["ENG-V12", validCondition],
	transform: ["ENG-V13", validTransform],
	fault_injection: ["ENG-V14", validFaultInjection],
} as const;

export function validateConfigurations(
	{ nodes }: Structure,
	{
		maxNodeConfigBytes,
		faultInjectionEnabled,
	}: Required<GraphStructureOptions>,
	errors: ValidationErrors,
): void {
	for (const node of nodes) {
		if (node.failedRule !== undefined) continue;
		const { id: nodeId, index, config, type } = node;
		const location = { nodeId };
		const add = (ruleId: GraphValidationRuleId) =>
			errors.add(ruleId, location, index);

		if (type === "fault_injection" && !faultInjectionEnabled)
			add("ENG-V15");
		const fields = new Map(
			config.members.map(({ name, value }) => [name, value]),
		);
		const [ruleId, valid] = CONFIGURATION_RULES[type];
		if (!valid(fields)) add(ruleId);
		if (exceedsCompactSize(config, maxNodeConfigBytes)) add("ENG-V16");
	}
}
