// Entradas e resultados das operações da fila. Uma recusa esperada (lease perdido,
// fila vazia) volta como valor; estado inconsistente e falha do banco são exceção.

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
