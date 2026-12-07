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
