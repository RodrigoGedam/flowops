import { port, testInput } from "./thread-data.js";

// Responde e depois lança uma exceção: a resposta, que veio primeiro, deve valer.
port().postMessage(testInput<unknown>());
throw new Error("FICTITIOUS-LATE-MARKER");
