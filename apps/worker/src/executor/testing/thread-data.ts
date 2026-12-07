import { parentPort, workerData } from "node:worker_threads";
import type { ExecuteStepContext, JsonValue } from "@flowops/workflow-engine";

// Apoio das threads de teste. O startStep envia o ExecuteStepContext como workerData;
// as threads de teste leem as instruções do campo `input`.
export function testInput<T = JsonValue>(): T {
	return (workerData as ExecuteStepContext).input as T;
}

export function port(): NonNullable<typeof parentPort> {
	if (parentPort === null)
		throw new Error("test thread must run inside a worker thread");
	return parentPort;
}

// Ocupa a thread num laço síncrono, sem devolver o controle ao event loop dela.
export function busyWait(ms: number): void {
	const until = performance.now() + ms;
	while (performance.now() < until) {
		// laço síncrono de propósito
	}
}
