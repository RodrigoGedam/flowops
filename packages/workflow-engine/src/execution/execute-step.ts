import type { GraphNode } from "../graph/types.js";
import { evaluateCondition } from "./condition.js";
import { checkOutput, type OutputResult } from "./output.js";
import type { PathContext } from "./path.js";
import { executeTransform, type TransformPathMissing } from "./transform.js";

export interface ExecuteStepContext extends PathContext {
	node: GraphNode;
	attempt: number;
	faultInjectionEnabled: boolean;
}

export type ExecuteStepResult =
	| OutputResult
	| TransformPathMissing
	| { status: "failed"; code: "fault_injected" | "fault_injection_disabled" };

export type StepErrorCode = Extract<
	ExecuteStepResult,
	{ status: "failed" }
>["code"];

export function isRetryableStepError(code: StepErrorCode): boolean {
	return code === "fault_injected";
}

export function executeStep(context: ExecuteStepContext): ExecuteStepResult {
	const { node, attempt, faultInjectionEnabled } = context;
	// Um contador inválido indica erro no chamador. RangeError evita tratá-lo como falha da etapa.
	if (!Number.isSafeInteger(attempt) || attempt < 1)
		throw new RangeError("attempt must be a positive safe integer");

	switch (node.type) {
		case "manual_trigger":
			return checkOutput({});
		case "condition":
			return checkOutput(evaluateCondition(node.config, context));
		case "transform": {
			const result = executeTransform(node.config, context);
			return result.status === "failed"
				? result
				: checkOutput(result.output);
		}
		case "fault_injection":
			if (!faultInjectionEnabled)
				return { status: "failed", code: "fault_injection_disabled" };
			// O attempt persistido mantém a contagem mesmo quando outro worker assume a etapa.
			if (attempt <= node.config.fail_first_n_attempts)
				return { status: "failed", code: "fault_injected" };
			return checkOutput({});
	}
}
