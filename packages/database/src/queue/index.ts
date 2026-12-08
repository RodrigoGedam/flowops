// Subcaminho `@flowops/database/queue`: captura, heartbeat e gravação do resultado da
// etapa. O `withLease` e o `failStepTerminally` ficam internos ao pacote: toda gravação
// em nome de um worker passa pelas operações exportadas aqui.
export { captureJob } from "./capture.js";
export { renewLease } from "./lease.js";
export { recordStepResult } from "./record-result.js";
export type {
	CapturedJob,
	CaptureJobResult,
	Lease,
	LeaseLost,
	RecordStepResultOptions,
	RecordStepResultResult,
	RenewLeaseResult,
	StepResult,
} from "./results.js";
