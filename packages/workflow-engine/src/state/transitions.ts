// canceled fica reservado para cancelamento futuro. As transições atuais sempre o recusam.
export type ExecutionStatus =
	"queued" | "running" | "succeeded" | "failed" | "canceled";
export type StepStatus = ExecutionStatus | "skipped";

export type TransitionResult =
	{ ok: true } | { ok: false; code: "invalid_transition" };

function transition(allowed: boolean): TransitionResult {
	return allowed ? { ok: true } : { ok: false, code: "invalid_transition" };
}

// Nas duas funções, from = null representa a criação do registro.
export function transitionExecution(
	from: ExecutionStatus | null,
	to: ExecutionStatus,
): TransitionResult {
	return transition(
		(from === null && to === "queued") ||
			(from === "queued" && to === "running") ||
			(from === "running" && (to === "succeeded" || to === "failed")),
	);
}

export function transitionStep(
	from: StepStatus | null,
	to: StepStatus,
): TransitionResult {
	return transition(
		(from === null && to === "queued") ||
			(from === "queued" && (to === "running" || to === "skipped")) ||
			(from === "running" &&
				(to === "succeeded" ||
					to === "queued" ||
					// A recaptura após o lease expirar mantém a etapa em running (S07).
					to === "running" ||
					to === "failed")),
	);
}
