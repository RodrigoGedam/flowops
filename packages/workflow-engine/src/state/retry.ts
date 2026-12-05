import type { StepErrorCode } from "../execution/execute-step.js";

export type StepFailureCode =
	| StepErrorCode
	| "step_timeout"
	| "step_internal_error"
	| "step_attempts_exhausted";

export interface RetryOptions {
	code: StepFailureCode;
	attempt: number;
	random: () => number;
}

export type RetryDecision =
	{ kind: "retry"; delayMs: number } | { kind: "fail" };

const retryable: Record<StepFailureCode, boolean> = {
	fault_injected: true,
	step_timeout: true,
	step_internal_error: true,
	// Com a flag desligada, a etapa falha imediatamente pela regra F07.
	fault_injection_disabled: false,
	// Falhas de caminho e saída são determinísticas com a mesma entrada.
	transform_path_missing: false,
	output_too_large: false,
	output_unicode_invalid: false,
	output_too_deep: false,
	// A etapa já consumiu as quatro tentativas (J14).
	step_attempts_exhausted: false,
};

export function decideRetry({
	code,
	attempt,
	random,
}: RetryOptions): RetryDecision {
	if (!Number.isInteger(attempt) || attempt < 1 || attempt > 4)
		throw new RangeError("attempt must be an integer from 1 to 4");
	if (attempt === 4 || retryable[code] !== true) return { kind: "fail" };

	// A amostra injetada torna a espera testável. O worker soma o relógio da própria transação.
	const sample = random();
	if (!Number.isFinite(sample) || sample < 0 || sample >= 1)
		throw new RangeError("random must return a number in [0, 1)");
	const delayMs = Math.round(2 ** attempt * 1000 * (0.8 + 0.4 * sample));
	return { kind: "retry", delayMs };
}
