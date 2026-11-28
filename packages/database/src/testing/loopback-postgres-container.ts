import { PostgreSqlContainer } from "@testcontainers/postgresql";

export const LOOPBACK_HOST = "127.0.0.1";

// Por padrão o Testcontainers publica a porta em todas as interfaces, e a rede local
// alcançaria o banco de teste. A API pública da versão 12.2.2 não deixa escolher o
// endereço, então esta subclasse reescreve o mapeamento antes de criar o contêiner.
// Risco: hostConfig e beforeContainerCreated são membros "protected" (internos, só
// para subclasses) e podem mudar sem aviso. Reveja a cada atualização da
// biblioteca; um teste de integração confere o endereço publicado.
// Com um Docker remoto não funciona: 127.0.0.1 seria o da outra máquina.
export class LoopbackPostgreSqlContainer extends PostgreSqlContainer {
	protected override beforeContainerCreated(): Promise<void> {
		this.hostConfig.PortBindings = {
			// HostPort "0": o Docker escolhe uma porta livre.
			"5432/tcp": [{ HostIp: LOOPBACK_HOST, HostPort: "0" }],
		};
		return Promise.resolve();
	}
}
