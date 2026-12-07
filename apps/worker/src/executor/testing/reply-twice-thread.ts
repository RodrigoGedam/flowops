import { port, testInput } from "./thread-data.js";

// Envia duas respostas válidas: só a primeira deve valer.
const { first, second } = testInput<{ first: unknown; second: unknown }>();
port().postMessage(first);
port().postMessage(second);
