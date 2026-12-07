import { port } from "./thread-data.js";

// Aloca memória aos poucos, em blocos de 64 KB, até cerca de 512 MB, e depois
// responde com sucesso. Com o limite de 128 MB, a thread cai antes de responder.
// Sem o limite, o teste reprova pela resposta, sem esgotar a máquina.
const CHUNK_NUMBERS = 8_192;
const TARGET_BYTES = 512 * 1024 * 1024;

const chunks: number[][] = [];
for (let bytes = 0; bytes < TARGET_BYTES; bytes += CHUNK_NUMBERS * 8) {
	const chunk = new Array<number>(CHUNK_NUMBERS);
	for (let index = 0; index < CHUNK_NUMBERS; index++)
		chunk[index] = index + 0.5;
	chunks.push(chunk);
}
port().postMessage({ status: "succeeded", output: { chunks: chunks.length } });
