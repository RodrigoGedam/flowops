// Laço ocioso do worker. Ainda não há fila (2.4b): o worker só precisa ficar vivo
// até pedirem para encerrar.
//
// Um processo Node sai sozinho quando não resta nada ativo no event loop. Sem canal
// IPC e sem servidor, nada o seguraria. Por isso há um temporizador ATIVO, sem
// unref(): é ele que mantém o processo vivo. O stop() o cancela, e o processo
// termina naturalmente. Na 2.4b, o laço passa a buscar jobs a cada volta.
const TICK_MS = 30_000;

export interface IdleLoop {
	stop(): void;
}

export function startIdleLoop(onTick: () => void = () => undefined): IdleLoop {
	const timer = setInterval(onTick, TICK_MS);
	return { stop: () => clearInterval(timer) };
}
