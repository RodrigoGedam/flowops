import { port } from "./thread-data.js";

// Devolve as chaves do ambiente e as opções de linha de comando que a thread recebeu.
port().postMessage({
	status: "succeeded",
	output: { envKeys: Object.keys(process.env), execArgv: process.execArgv },
});
