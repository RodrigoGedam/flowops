import { busyWait, port, testInput } from "./thread-data.js";

// Opcionalmente responde e depois ocupa a thread num laço síncrono por `busyMs`.
const { busyMs, reply } = testInput<{ busyMs: number; reply?: unknown }>();
if (reply !== undefined) port().postMessage(reply);
busyWait(busyMs);
