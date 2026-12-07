import { port, testInput } from "./thread-data.js";

// Responde com o próprio input, como recebido. Serve para respostas válidas e para
// respostas fora do formato.
port().postMessage(testInput<unknown>());
