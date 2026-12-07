import { startStep } from "../executor.js";

// Processo filho do teste de saída da thread: roda o startStep do dist/ com a
// print-thread e escreve só o resultado, numa linha com o prefixo RESULT.
const handle = startStep(
	{
		node: { id: "t", type: "manual_trigger", config: {} },
		input: null,
		stepOutputs: new Map(),
		attempt: 1,
		faultInjectionEnabled: false,
	},
	{ threadFile: new URL("./print-thread.js", import.meta.url) },
);
const result = await handle.result;
await handle.ended;
process.stdout.write(`RESULT ${JSON.stringify(result)}\n`);
