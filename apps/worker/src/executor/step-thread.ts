import { parentPort, workerData } from "node:worker_threads";
import { executeStep, type ExecuteStepContext } from "@flowops/workflow-engine";

// Ponto de entrada da thread de uma etapa. Roda uma única etapa e envia uma única
// mensagem, o resultado do motor. A checagem de profundidade da saída (T09) já roda
// dentro do executeStep, antes de a saída atravessar para o loop principal.
//
// Uma exceção aqui (por exemplo, o RangeError de um `attempt` inválido) não é
// capturada de propósito: ela vira o evento `error` no loop principal, que a trata
// como `step_internal_error` sem repassar a mensagem.
if (parentPort === null)
	throw new Error("step-thread must run inside a worker thread");

parentPort.postMessage(executeStep(workerData as ExecuteStepContext));
