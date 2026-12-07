import type {
	ExecuteStepResult,
	StepErrorCode,
} from "@flowops/workflow-engine";

// Desfecho de uma tentativa visto pelo loop principal. Além do resultado do motor,
// existem os erros que só o executor conhece (prazo e falha da thread) e o
// cancelamento, que nunca é gravado.
export type StepRunResult =
	| ExecuteStepResult
	| { status: "failed"; code: "step_timeout" }
	| { status: "failed"; code: "step_internal_error" }
	| { status: "canceled" };

// O `satisfies` obriga a lista a ter exatamente os códigos do motor: um código novo
// no StepErrorCode sem entrada aqui (ou uma entrada a mais) é erro de compilação.
const ENGINE_ERROR_CODES = {
	fault_injected: true,
	fault_injection_disabled: true,
	output_too_deep: true,
	output_too_large: true,
	output_unicode_invalid: true,
	transform_path_missing: true,
} as const satisfies Record<StepErrorCode, true>;

function isEngineErrorCode(code: unknown): code is StepErrorCode {
	return typeof code === "string" && Object.hasOwn(ENGINE_ERROR_CODES, code);
}

// Confere a forma da única mensagem que a thread envia. O conteúdo do `output` não é
// percorrido de novo: a thread só roda código nosso, e o checkOutput do motor já o
// validou e copiou (T09, T06 e T08) antes de a mensagem sair.
export function isStepResultMessage(
	value: unknown,
): value is ExecuteStepResult {
	if (typeof value !== "object" || value === null || Array.isArray(value))
		return false;
	const message = value as Record<string, unknown>;
	if (message.status === "succeeded")
		return Object.hasOwn(message, "output") && message.output !== undefined;
	if (message.status !== "failed" || !isEngineErrorCode(message.code))
		return false;
	// T04: o erro precisa dizer qual campo e qual caminho faltaram.
	if (message.code === "transform_path_missing")
		return (
			typeof message.field === "string" &&
			typeof message.path === "string"
		);
	return true;
}
