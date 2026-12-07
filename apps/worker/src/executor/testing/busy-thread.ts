import { busyWait, port, testInput } from "./thread-data.js";

// Opcionalmente responde e depois ocupa a thread num laço síncrono por `busyMs`.
// Com `ready`, avisa pela memória compartilhada, imediatamente antes de entrar no
// laço, que já está nele. O aviso não pode ser uma mensagem: ela seria o primeiro
// desfecho da tentativa.
const { busyMs, reply, ready } = testInput<{
	busyMs: number;
	reply?: unknown;
	ready?: Int32Array;
}>();
if (reply !== undefined) port().postMessage(reply);
if (ready !== undefined) {
	Atomics.store(ready, 0, 1);
	Atomics.notify(ready, 0);
}
busyWait(busyMs);
