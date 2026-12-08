// Entradas e resultados das operações da fila. Uma recusa esperada (lease perdido,
// fila vazia) volta como valor; estado inconsistente e falha do banco são exceção.
import type { ExecuteStepResult } from "@flowops/workflow-engine";

// O que o worker guarda da captura para gravar depois em nome do job (ENG-J06).
export type Lease = { jobId: string; leaseToken: string };

export type LeaseLost = { ok: false; code: "lease_lost" };

export type RenewLeaseResult = { ok: true; lockedUntil: string } | LeaseLost;

// O job como o fencing o encontrou, já travado e com o lease conferido. Interno ao
// pacote: é o que o `withLease` entrega a quem grava.
export type LeasedJob = {
	organizationId: string;
	jobId: string;
	executionId: string;
	nodeId: string;
	// Número da tentativa em andamento: o `attempt_count` do job.
	attempt: number;
};

// O job capturado. O `lockedUntil` é só informativo: o relógio do worker pode
// divergir do relógio do banco, e quem decide se o lease vale é o banco (ENG-J06).
// Como o `ts` das operações, ele é texto, com os microssegundos do banco.
export type CapturedJob = {
	organizationId: string;
	jobId: string;
	executionId: string;
	stepId: string;
	nodeId: string;
	attempt: number;
	leaseToken: string;
	lockedUntil: string;
};

export type CaptureJobResult =
	| { kind: "empty" }
	| { kind: "captured"; job: CapturedJob }
	// A 4ª tentativa perdeu o lease, e a captura aplicou a falha terminal (ENG-J14).
	| {
			kind: "exhausted";
			organizationId: string;
			jobId: string;
			executionId: string;
			nodeId: string;
	  };

// O resultado de uma etapa, como o worker o entrega para gravar (2.5b): o que o motor
// devolveu, ou uma das duas falhas que só o loop do worker conhece, o prazo de 10 s
// (ENG-J12) e uma exceção inesperada na thread. O `canceled` do executor não entra:
// ninguém grava `canceled` no MVP.
export type StepResult =
	| ExecuteStepResult
	| { status: "failed"; code: "step_timeout" }
	| { status: "failed"; code: "step_internal_error" };

export type RecordStepResultOptions = {
	// Fonte do sorteio da espera da retentativa (ENG-J10), em [0, 1). Padrão:
	// `Math.random`. Os testes a fixam para conferir a espera exata.
	random?: () => number;
};

export type RecordStepResultResult =
	// Sucesso com sucessor: o job dele entrou na fila.
	| { ok: true; outcome: "advanced"; nextNodeId: string }
	// Sucesso sem sucessor: a execução terminou `succeeded`.
	| { ok: true; outcome: "completed" }
	// Falha com retentativa: o mesmo job volta à fila em `runAt` (texto, como o
	// `lockedUntil` da captura).
	| { ok: true; outcome: "retry_scheduled"; runAt: string }
	// Falha definitiva: etapa e execução `failed`.
	| { ok: true; outcome: "failed" }
	| LeaseLost;
