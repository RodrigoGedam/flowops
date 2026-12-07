// Subcaminho `@flowops/database/queue`: captura e heartbeat. O `withLease` e o
// `failStepTerminally` ficam internos ao pacote: a 2.5b, que grava a conclusão e a
// retentativa, também é em `packages/database`.
export { captureJob } from "./capture.js";
export { renewLease } from "./lease.js";
export type {
	CapturedJob,
	CaptureJobResult,
	Lease,
	LeaseLost,
	RenewLeaseResult,
} from "./results.js";
