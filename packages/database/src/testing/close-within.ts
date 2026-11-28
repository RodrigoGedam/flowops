// Prazo para um pool encerrar na limpeza dos testes.
const CLOSE_DEADLINE_MS = 10_000;

// pool.end() espera todas as conexões voltarem: se um teste deixar uma presa, ele
// nunca termina. Com o prazo, a limpeza falha em voz alta e segue para o resto.
export async function closeWithin(
	close: () => Promise<void>,
	milliseconds: number = CLOSE_DEADLINE_MS,
): Promise<void> {
	let timer: NodeJS.Timeout | undefined;
	const deadline = new Promise<never>((_resolve, reject) => {
		timer = setTimeout(() => {
			reject(new Error(`o pool não encerrou em ${milliseconds} ms`));
		}, milliseconds);
	});
	try {
		await Promise.race([close(), deadline]);
	} finally {
		// Sem isto, o temporizador seguraria o processo depois de um fim normal.
		clearTimeout(timer);
	}
}
