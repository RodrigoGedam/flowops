# FlowOps — Backlog das etapas 1 a 4

Subetapa 0.4 · Data: 27/11/2026 · Estado: aprovado pelo Rodrigo em 27/11/2026 (revisões 1 a 5 do Codex; os 3 achados da 5ª, na ordem 1.1, foram aplicados sem nova revisão e ficam cobertos pela inspeção da 1.1). As mudanças da seção 5 foram incorporadas ao plano v0.5, e este backlog é a fonte oficial das etapas 1 a 4.

Base: [plano §9 a §11](../../plano%20Flow.txt) (v0.4.1), [PRD](../../PRODUCT.md), [especificação do motor](engine.md), [ADRs](../adr/README.md) e [C4](../architecture/c4.md). Nada disto está implementado.

## 1. Como ler

- As mudanças em relação ao plano estão na seção 5. Elas só valem depois da aprovação; o tech lead as aplica no plano.
- Quando o plano ou o `engine.md` citam uma subetapa dividida (ex.: 2.6), o aceite dela fecha na última parte (2.6b).
- Subetapas são sequenciais, na ordem deste documento. "Depende de" é a dependência mínima; nenhuma está marcada como paralelizável.
- Regras ENG: IDs sem o prefixo `ENG-`; `V01–V18` inclui os extremos. A seção 4 diz quem implementa e quem testa.
- Estimativa relativa de uma sessão de worker: **P** (folgada), **M** (típica), **G** (no limite; commits verdes intermediários obrigatórios).
- Entregas: caminhos e nomes de pacote são previstos e a ordem de trabalho os confirma. Fora da contagem ficam as entregas comuns do [plano §10.3](../../plano%20Flow.txt): documento técnico, índice, comentários didáticos e handoff.
- Roteamento: `worker -> revisor`, conforme o [plano §10.2](../../plano%20Flow.txt). É ponto de partida; o tech lead confirma com `/claudex-route` no início de cada subetapa.

### Comandos de prova previstos

Os nomes nascem nas subetapas indicadas. "Base" significa todas as verificações já existentes (commit verde, plano §10.1).

| Desde | Base                                                                    |
| ----- | ----------------------------------------------------------------------- |
| 1.1   | `pnpm install --frozen-lockfile` e `pnpm format:check`                  |
| 1.2   | mais `pnpm lint`, `pnpm typecheck`, `pnpm test` e `pnpm build`          |
| 1.3   | mais o workflow do CI verde no PR (exige repositório remoto autorizado) |
| 1.4   | mais `pnpm test:integration` (PostgreSQL real, exige Docker)            |
| 4.4   | mais `pnpm test:e2e`                                                    |

## 2. Visão geral

| Ordem | ID   | Subetapa                             | Est. | Roteamento                   |
| ----- | ---- | ------------------------------------ | ---- | ---------------------------- |
| 1     | 1.1  | Repositório e padrões                | M    | Sol medium -> Sonnet medium  |
| 2     | 1.2  | TypeScript, lint e testes            | P    | Sol medium -> Sonnet medium  |
| 3     | 1.3  | CI inicial                           | P    | Luna medium -> Sonnet medium |
| 4     | 1.4  | Banco local e migrations             | M    | Sonnet medium -> Sol medium  |
| 5     | 1.5  | Esqueleto de API e worker            | G    | Sonnet medium -> Sol medium  |
| 6     | 2.1a | Leitor iterativo de JSON             | M    | Sol high -> Sonnet high      |
| 7     | 2.1b | Tipos e validação estrutural         | G    | Sol high -> Sonnet high      |
| 8     | 2.1c | Topologia e referências              | M    | Sol high -> Sonnet high      |
| 9     | 2.2a | Execução das etapas                  | G    | Sol high -> Sonnet high      |
| 10    | 2.2b | Estados e planejamento               | M    | Sol high -> Sonnet high      |
| 11    | 2.3a | Schema e constraints                 | M    | Sonnet high -> Sol high      |
| 12    | 2.3b | Publicação e arquivamento            | M    | Sonnet high -> Sol high      |
| 13    | 2.4a | Disparo transacional                 | M    | Sonnet high -> Sol high      |
| 14    | 2.4b | Captura, lease e fencing             | G    | Sonnet high -> Astra high    |
| 15    | 2.5a | Executor em `worker_thread`          | M    | Sonnet high -> Sol high      |
| 16    | 2.5b | Persistência de resultados           | M    | Sonnet high -> Sol high      |
| 17    | 2.5c | Worker e histórico                   | G    | Sonnet high -> Sol high      |
| 18    | 2.6a | API: admissão, publicação e disparo  | G    | Sol high -> Sonnet high      |
| 19    | 2.6b | API: consulta e roteiro local        | M    | Sol medium -> Sonnet medium  |
| 20    | 3.1a | Spike de autenticação                | M    | Sonnet medium -> Sol medium  |
| 21    | 3.1b | Autenticação e sessão                | G    | Sonnet high -> Sol high      |
| 22    | 3.2  | Organização e autorização            | G    | Opus high -> Astra high      |
| 23    | 3.3  | Concorrência entre workers           | M    | Opus high -> Astra high      |
| 24    | 3.4a | Prova de retentativas e timeout      | M    | Sonnet high -> Sol high      |
| 25    | 3.4b | Reprocessamento                      | M    | Sonnet high -> Sol high      |
| 26    | 3.5a | Retenção                             | M    | Sonnet high -> Sol high      |
| 27    | 3.5b | Recuperação, limites, logs e runbook | M    | Sonnet medium -> Sol medium  |
| 28    | 3.6a | API de rascunhos                     | M    | Sol medium -> Sonnet high    |
| 29    | 3.6b | API de workflows                     | M    | Sol medium -> Sonnet high    |
| 30    | 4.1  | Base do frontend                     | M    | Sonnet medium -> Sol medium  |
| 31    | 4.2a | Lista e canvas                       | G    | Sonnet high -> Sol medium    |
| 32    | 4.2b | Configuração e publicação            | G    | Sonnet high -> Sol medium    |
| 33    | 4.3  | Disparo e histórico                  | G    | Sonnet medium -> Sol medium  |
| 34    | 4.4  | E2E do roteiro MVP                   | M    | Sol medium -> Sonnet medium  |

Modelos: Sonnet 5.5, Opus 5.5, GPT-6.2 Sol, GPT-6.2 Astra e GPT-6 Luna. Astra `xhigh` ou Opus `xhigh` só para dúvida que continue aberta após uma rodada. Enquanto o Codex for dono de `packages/workflow-engine` (2.1a a 2.2b), o Claude não edita o pacote.

## 3. Subetapas

### Etapa 1 — Fundação mínima reproduzível

#### 1.1 — Repositório e padrões · M

- Objetivo: criar o repositório local, fixar versões e tornar a formatação verificável.
- Depende de: 0.4 aprovada e autorização do Rodrigo para implementar.
- Entregas: ver a [ordem de trabalho](../work-orders/1.1.md).
- Regras ENG: nenhuma.
- Aceite: em checkout limpo, `pnpm install --frozen-lockfile` e `pnpm format:check` passam; um `.ts` ou `.md` novo abre com tab de largura 4. A publicação no GitHub, com secret scanning e push protection, só com autorização explícita.
- Roteamento: GPT-6.2 Sol medium -> Sonnet 5.5 medium.

#### 1.2 — TypeScript, lint e testes · P

- Objetivo: criar as verificações de código na raiz.
- Depende de: 1.1.
- Entregas: `tsconfig.base.json`, configuração do ESLint, configuração do Vitest, scripts na raiz e um teste mínimo.
- Regras ENG: nenhuma.
- Aceite: `pnpm lint`, `pnpm typecheck`, `pnpm test` e `pnpm build` passam e cada um falha com um erro proposital, depois revertido.
- Roteamento: GPT-6.2 Sol medium -> Sonnet 5.5 medium.

#### 1.3 — CI inicial · P

- Objetivo: repetir a base no GitHub Actions.
- Depende de: 1.2 e repositório remoto autorizado na 1.1 (sem ele, a subetapa fica bloqueada).
- Entregas: `.github/workflows/ci.yml` (Node do `.nvmrc`, pnpm do `packageManager`, instalação pelo lockfile).
- Regras ENG: nenhuma.
- Aceite: execução verde no PR e vermelha com formatação errada (`gh pr checks`).
- Roteamento: GPT-6 Luna medium -> Sonnet 5.5 medium.

#### 1.4 — Banco local e migrations · M

- Objetivo: PostgreSQL local, migrations e teste de integração.
- Depende de: 1.3.
- Entregas: `docker-compose.yml` (sem Redis); `packages/database` com Drizzle, primeira migration mínima e helper de Testcontainers; scripts `db:migrate` e `test:integration`; job no CI.
- Regras ENG: nenhuma.
- Aceite: `docker compose up -d`, `pnpm db:migrate` em banco vazio e `pnpm test:integration` passam localmente e no CI.
- Roteamento: Sonnet 5.5 medium -> GPT-6.2 Sol medium.

#### 1.5 — Esqueleto de API e worker · G

- Objetivo: dois processos que sobem e encerram de forma limpa.
- Depende de: 1.4.
- Entregas: `apps/api` (NestJS com Fastify, health check, validação de ambiente, filtro RFC 9457); `apps/worker` (processo separado); logger pino compartilhado; setup no `README.md`.
- Regras ENG: nenhuma.
- Aceite: ambos sobem e encerram com SIGTERM sem erro (no Windows, o teste define como enviar o sinal); health check testado; setup reproduzido em checkout limpo; base verde.
- Roteamento: Sonnet 5.5 medium -> GPT-6.2 Sol medium.

### Etapa 2 — Motor e primeira fatia assíncrona local

#### 2.1a — Leitor iterativo de JSON · M

- Objetivo: leitor de tokens sem recursão, com profundidade, membro repetido e texto dos números ([ADR 0006](../adr/0006-leitor-de-json-proprio-e-armazenamento.md)).
- Depende de: 1.5.
- Entregas: `packages/workflow-engine/src/reader/` (tokenizador, leitor, erros) e testes.
- Regras ENG: L01–L04, P14 e P20.
- Aceite: `{"n":}` é rejeitado; membro repetido com escape é detectado; 200.000 níveis são recusados sem estouro de pilha; limites 32 e 38 testados nos dois lados; token numérico preservado. Prova: `pnpm --filter @flowops/workflow-engine test` e base.
- Roteamento: GPT-6.2 Sol high -> Sonnet 5.5 high.

#### 2.1b — Tipos e validação estrutural · G

- Objetivo: tipos do grafo, limites, formato dos erros e fases 1 a 3 da validação; checagens puras de conteúdo do input.
- Depende de: 2.1a.
- Entregas: `src/graph/` (tipos, limites), `src/validation/` (documento, nós e conexões, configurações, literais) e testes por regra.
- Regras ENG: G01–G07, L04, E01, E02, V01–V18, V27–V29, C01, C16, P05, P08, P10, P11.
- Aceite: cada exemplo de V01–V18 e V27–V29 vira teste com a lista de `errors[]` exata (os exemplos que dependem das fases 4 e 5 fecham na 2.1c); `layout` ou `position` dentro do grafo é recusado. Prova: testes do pacote e base.
- Roteamento: GPT-6.2 Sol high -> Sonnet 5.5 high.

#### 2.1c — Topologia e referências · M

- Objetivo: fases 4 e 5 (conexões por saída, raiz, junção, ciclo, alcance e `$steps`).
- Depende de: 2.1b.
- Entregas: `src/validation/topology.ts`, `src/validation/references.ts`, ponto de entrada do validador e testes com todos os grafos da especificação.
- Regras ENG: G08, G09, E02, V19–V26, C04, X05.
- Aceite: todos os exemplos válidos e inválidos das seções 1 e 2 passam; grafo circular é rejeitado com erro que aponta nó e conexão; ordem dos erros conferida; algoritmos iterativos ou com profundidade limitada pelos limites de nós. Prova: testes do pacote e base.
- Roteamento: GPT-6.2 Sol high -> Sonnet 5.5 high.

#### 2.2a — Execução das etapas · G

- Objetivo: executar um nó, sem I/O: caminhos, condição, transformação, checagens de saída e `fault_injection`.
- Depende de: 2.1c.
- Entregas: `src/execution/` (caminho, condição, transformação, saída, `fault_injection`, `execute-step`) e testes.
- Regras ENG: G04, C01–C15, C17, T01–T09, F02, F07, J15, V29.
- Aceite: tabelas das seções 3 e 4 como testes; 50001 gera saída prioritária e 50000 não; falha nas `n` primeiras tentativas; flag desligada, passada por configuração, retorna `fault_injection_disabled`; limites de 64 KB e 32 níveis nos dois lados, com checagem iterativa. Prova: testes do pacote e base.
- Roteamento: GPT-6.2 Sol high -> Sonnet 5.5 high.

#### 2.2b — Estados e planejamento · M

- Objetivo: máquina de estados, sucessor, `skipped`, término e decisão de retentativa, como funções puras.
- Depende de: 2.2a.
- Entregas: `src/state/` (transições, planejamento, retentativa com fonte aleatória injetada) e simulação em teste.
- Regras ENG: G05, G08, G09, C17, S01–S02, S05–S12, S14, J09–J11, J15, F08, X01–X02.
- Aceite: transições inválidas retornam `invalid_transition`; ramo não escolhido é `skipped`; esperas exatas de 2, 4 e 8 s com fator 1,0 e janelas de ±20%; X01 e X02 simulados. Prova: testes do pacote e base.
- Roteamento: GPT-6.2 Sol high -> Sonnet 5.5 high.

#### 2.3a — Schema e constraints · M

- Objetivo: tabelas de organização (mínima), workflow, versão, execução, etapa e tentativa, com invariantes no banco.
- Depende de: 2.2b.
- Entregas: `packages/database/src/schema/`, migration e testes de constraints. Chaves UUIDv7; `organization_id` com FKs no escopo do tenant; `graph` e `layout` do rascunho em `text`; versão em `jsonb`, única por (workflow, número) e sem alteração nem exclusão.
- Regras ENG: P02, P08.
- Aceite: migration em banco vazio; banco recusa alterar ou excluir versão e repetir número; texto do rascunho volta idêntico. Prova: `pnpm db:migrate`, `pnpm test:integration` e base.
- Roteamento: Sonnet 5.5 high -> GPT-6.2 Sol high.

#### 2.3b — Publicação e arquivamento · M

- Objetivo: publicar (direta, seed e rascunho) e arquivar, com a trava do workflow e a ordem dos comandos SQL.
- Depende de: 2.3a.
- Entregas: `packages/database/src/operations/` (trava do workflow, publicar, arquivar), seed fictício e testes de integração. A organização entra como parâmetro.
- Regras ENG: L01, P01–P03, P05, P15, P17, P21, F04, V15.
- Aceite: grafo inválido ou com `fault_injection` (flag desligada) não grava versão; arquivado → `workflow-archived`; a leitura do rascunho acontece em comando posterior ao `SELECT ... FOR UPDATE` (teste com duas conexões, gravando o rascunho sob a mesma trava por fixture; o salvamento real é testado na 3.6b); editar o rascunho não altera versões. Prova: `pnpm test:integration` e base.
- Roteamento: Sonnet 5.5 high -> GPT-6.2 Sol high.

#### 2.4a — Disparo transacional · M

- Objetivo: gravar execução, etapas e primeiro job na mesma transação, sem janela entre banco e fila.
- Depende de: 2.3b e [ADR 0002](../adr/0002-fila-de-jobs-no-postgresql.md).
- Entregas: schema e migration de `jobs` (único por execução e nó); operação de disparo (`FOR SHARE` em comando próprio, última versão no comando seguinte, verificações na ordem de P12) e testes.
- Regras ENG: J01, J02, J08, S01, S02, S15, P04, P06, P07, P09–P12, P15, P16, F05.
- Aceite: falha forçada ao inserir o job não deixa execução nem etapa; cenários (a), (b) e (c) de P15 com duas conexões; job duplicado viola a constraint. Prova: `pnpm test:integration` e base.
- Roteamento: Sonnet 5.5 high -> GPT-6.2 Sol high.

#### 2.4b — Captura, lease e fencing · G

- Objetivo: captura com `SKIP LOCKED`, lease, heartbeat, fencing, recaptura e falha terminal transacional.
- Depende de: 2.4a.
- Entregas: `packages/database/src/queue/` (captura, heartbeat, transação protegida por fencing e operação de falha terminal) e testes. A falha terminal é uma única operação completa, parametrizada pelo estado final da tentativa e pelo `error_code`: tentativa encerrada, job e etapa `failed`, descendentes `skipped` (`upstream_failed`, com o planejamento da 2.2b) e execução `failed` com `finished_at`. A 2.5b e a 3.4a a reutilizam.
- Regras ENG: J03–J06, J13, J14, S03, S04, S07, S08, S10, S12, S15.
- Aceite: dois consumidores e um job → uma captura; `run_at` futuro não é capturado; token novo por captura; a validação lê `clock_timestamp()` depois da trava; recaptura de lease expirado marca a tentativa anterior `abandoned`; recaptura com a quarta tentativa expirada grava, na mesma transação, a tentativa `abandoned`, job e etapa `failed` (`step_attempts_exhausted`), descendentes `skipped` e execução `failed` com `finished_at`, sem etapa nem job não terminal (S15) e sem quinta tentativa; erro forçado no meio dessa operação não grava nada. Prova: `pnpm test:integration` e base.
- Roteamento: Sonnet 5.5 high -> GPT-6.2 Astra high.

#### 2.5a — Executor em `worker_thread` · M

- Objetivo: rodar a etapa fora do loop principal, com prazo de 10 s e `terminate`.
- Depende de: 2.4b.
- Entregas: `apps/worker/src/executor/` (protocolo de mensagens, thread, executor com relógio injetado), ajuste de build e testes. Sem banco.
- Regras ENG: J12, J16, T09.
- Aceite: resultado aos 9.999 ms é aceito; aos 10.000 ms a thread é encerrada e o resultado é `step_timeout`; laço síncrono não bloqueia o loop principal; exceção inesperada vira `step_internal_error`; a checagem de profundidade roda dentro da thread. Prova: testes do worker (também no código compilado) e base.
- Roteamento: Sonnet 5.5 high -> GPT-6.2 Sol high.

#### 2.5b — Persistência de resultados · M

- Objetivo: gravar, com fencing, todo resultado de uma etapa: sucesso, erro com retentativa e falha terminal.
- Depende de: 2.4b (e do planejamento da 2.2b).
- Entregas: operações em `packages/database` para conclusão (saída, estados, `skipped`, sucessor ou término), reagendamento com backoff e falha sem retentativa ou na 4ª tentativa (reutiliza a falha terminal da 2.4b); testes de integração, sem worker.
- Regras ENG: J01, J07, J09–J11, S05, S06, S08–S12, S15, T04.
- Aceite: cada resultado é uma transação sob o fencing da 2.4b; token obsoleto não grava nada; falha ao inserir o sucessor não grava nada; erro com retentativa deixa a tentativa `failed` com seu `error_code` e o mesmo job e a etapa `queued`, com `run_at` de 2, 4 e 8 s para fator 1,0; falha sem retentativa ou na 4ª tentativa termina job, etapa e execução. Nenhum resultado entregue pelo executor marca a tentativa `abandoned`: esse estado é só da recaptura após a perda efetiva do lease. Prova: `pnpm test:integration` e base.
- Roteamento: Sonnet 5.5 high -> GPT-6.2 Sol high.

#### 2.5c — Worker e histórico · G

- Objetivo: consumir um job por etapa, tratar todos os resultados do executor e expor o histórico no banco.
- Depende de: 2.5a e 2.5b.
- Entregas: `apps/worker/src/` (loop com concorrência limitada, heartbeat de 5 s, leitura da flag, ligação do executor às operações da 2.5b); consulta do histórico em `packages/database`; testes de integração.
- Regras ENG: J05, J07, J09, J12, J13, J16, J17, T09, F01, F03, F07, F08, G09, P03, P04, P09, X01–X04, X06, X07.
- Aceite: execução completa consultável por etapa; input de 100 KB com 50001 termina `succeeded`, sem cópia pelo gatilho; `n = 2` termina `succeeded` e `n = 5` falha na 4ª tentativa, sem nenhuma tentativa `abandoned`; `step_timeout` é registrado e reagendado com o lease válido; flag desligada falha a etapa `fault_injection` na hora e ramo `skipped` termina `succeeded`; se a gravação falhar, o worker para o heartbeat e, só depois de o lease expirar, a recaptura marca `abandoned` e conclui; editar o rascunho não muda a execução. Prova: `pnpm test:integration` e base.
- Roteamento: Sonnet 5.5 high -> GPT-6.2 Sol high.

#### 2.6a — API: admissão, publicação e disparo · G

- Objetivo: expor publicação direta e disparo, com o transporte e o leitor antes de qualquer consulta.
- Depende de: 2.5c.
- Entregas: `packages/contracts`; em `apps/api`, `bodyLimit` de 512 KB, parser próprio no lugar do padrão, mapeamento RFC 9457, módulos de publicação e disparo, trava de inicialização para o ambiente local; testes HTTP. Organização local fixa do seed.
- Regras ENG: L01–L03, E01, P01, P07, P10–P14, P17, P20, P22, F01, F04, F05, X05.
- Aceite: linhas de disparo e publicação direta da tabela de P22 (ID próprio e inexistente; outra organização na 3.2); ordem de P12; grafo circular retorna 422 sem criar versão; flag desligada → 409 no disparo. API restrita ao ambiente local: com configuração fora do ambiente isolado (ambiente que não seja de desenvolvimento ou teste, ou escuta fora do loopback), a inicialização falha com código diferente de zero e erro claro, provado em teste; a ordem de trabalho fixa as variáveis. O modo local sem sessão sai na 3.2; a restrição de ambiente continua depois dela, até a abertura a terceiros descrita na 3.5a. Prova: `pnpm test:integration` e base.
- Roteamento: GPT-6.2 Sol high -> Sonnet 5.5 high.

#### 2.6b — API: consulta e roteiro local · M

- Objetivo: consultar versão, execução, etapas e tentativas e fechar a primeira fatia.
- Depende de: 2.6a.
- Entregas: endpoints de consulta, OpenAPI inicial, publicação a partir de seed e roteiro local (script e instruções).
- Regras ENG: X01, X02, X06.
- Aceite: o roteiro reproduz 50000 e 50001 pela API com API e worker em execução; contratos e OpenAPI validados em teste; os endpoints novos ficam sob a restrição local da 2.6a. Prova: script do roteiro, `pnpm test:integration` e base.
- Roteamento: GPT-6.2 Sol medium -> Sonnet 5.5 medium.

### Etapa 3 — Isolamento, concorrência e resiliência

#### 3.1a — Spike de autenticação · M

- Objetivo: provar Better Auth com NestJS e Fastify ou adotar o plano B ([ADR 0004](../adr/0004-autenticacao-com-better-auth.md)).
- Depende de: 2.6b.
- Entregas: branch descartável e nota curta no ADR 0004, com a decisão e a estratégia de provisionamento da 3.2.
- Regras ENG: nenhuma.
- Aceite: cadastro, login, cookie e leitura da sessão em um guard demonstrados em uma sessão; o spike verifica se há um gancho de criação que grave organização e membership na mesma transação da identidade e, se não houver, indica o provisionamento idempotente para a 3.2; o Rodrigo aprova a decisão; o código não é mesclado.
- Roteamento: Sonnet 5.5 medium -> GPT-6.2 Sol medium.

#### 3.1b — Autenticação e sessão · G

- Objetivo: cadastro, login, sessão, logout, cookies seguros e CSRF.
- Depende de: 3.1a aprovada.
- Entregas: `apps/api/src/auth/`, migration, contratos e testes. Se a decisão for o plano B, o tech lead reavalia o tamanho antes de despachar.
- Regras ENG: nenhuma.
- Aceite: login e logout funcionam; rota protegida sem sessão é recusada; CSRF testado; nenhum segredo no repositório. Prova: `pnpm test:integration` e base.
- Roteamento: Sonnet 5.5 high -> GPT-6.2 Sol high.

#### 3.2 — Organização e autorização · G

- Objetivo: organização no cadastro, membership e autorização em toda operação, derivada da sessão ([ADR 0005](../adr/0005-multi-tenancy-do-mvp.md)).
- Depende de: 3.1b.
- Entregas: migration de memberships, provisionamento de organização e membership `owner`, guard, ligação das rotas existentes, remoção do modo local sem sessão da 2.6a, seed da segunda organização e testes negativos.
- Regras ENG: P22.
- Aceite: B não lê, publica nem dispara recursos de A; 404 igual ao de ID inexistente depois da admissão; corpos recusados recebem respostas iguais para os três IDs; identidade, organização e membership `owner` são atômicas ou recuperáveis, conforme o resultado da 3.1a: de preferência, um gancho de criação do Better Auth na mesma transação (no plano B, a própria transação do cadastro); sem isso, provisionamento idempotente no primeiro acesso, com a unicidade garantida no banco. Um teste força uma falha intermediária e retoma, terminando com exatamente uma organização e uma membership `owner`; com o provisionamento incompleto, as rotas de dados ficam bloqueadas. O modo local sem sessão deixa de existir, com teste de que toda rota de dados exige sessão e autorização por organização; os testes autenticados rodam só em ambiente isolado, e a trava de ambiente da 2.6a continua (a abertura a terceiros é tratada na 3.5a). Prova: `pnpm test:integration` e base.
- Roteamento: Opus 5.5 high -> GPT-6.2 Astra high.

#### 3.3 — Concorrência entre workers · M

- Objetivo: provar o fencing e as transições sob disputa, corrigindo o que falhar.
- Depende de: 3.2.
- Entregas: testes adversariais com duas conexões e correções em `queue/` ou no worker. Um dono para schema, migrations e contratos.
- Regras ENG: J03, J06, J08, J13, J14, S07, S15, X09.
- Aceite: os três testes do plano (A pausa e B conclui; lease expira sem recaptura; transação aberta antes e validada depois do vencimento), X09 e invariante S15. Prova: `pnpm test:integration` e base.
- Roteamento: Opus 5.5 high -> GPT-6.2 Astra high.

#### 3.4a — Prova de retentativas e timeout · M

- Objetivo: cumprir o aceite de retry, timeout e falha terminal do plano sob tempo real e falhas de processo, corrigindo o que falhar.
- Depende de: 3.3.
- Entregas: testes de resiliência (contagem e esperas por `run_at` com o jitter real, etapa de 31 s, processo suspenso, flag desligada), conferência da falha terminal consultável e correções. Reutiliza a persistência da 2.5b e a operação de falha terminal da 2.4b.
- Regras ENG: J01, J09–J12, J16, J17, S06, S08, S10, S12, S15, F03, F07, X03, X04.
- Aceite: 1 tentativa + 3 retentativas, falha na 4ª, esperas conferidas por `run_at`; `n = 2` termina `succeeded`; etapa síncrona de 31 s gera `step_timeout` sem perder o lease; processo suspenso não grava. Prova: `pnpm test:integration` e base.
- Roteamento: Sonnet 5.5 high -> GPT-6.2 Sol high.

#### 3.4b — Reprocessamento · M

- Objetivo: listar execuções (inclui as `failed`) e reprocessar como nova execução ligada à original.
- Depende de: 3.4a.
- Entregas: operação de reprocessamento (trava do workflow e depois origem com `FOR KEY SHARE`), endpoint, listagem paginada por organização, contratos, OpenAPI e testes de integração e HTTP.
- Regras ENG: R01–R05, R07, R08, P15, P22, F06, X07, X08.
- Aceite: ordem de R01; original inalterada; outra organização e ID inexistente dão o mesmo 404, inclusive com a flag desligada; cenário completo da flag (X07 com disparo e reprocessamento 409); listagem só da organização da sessão. Uma segunda conexão, como fixture, apaga a origem entre os dois comandos do reprocessamento: a resposta é o mesmo 404 e nada é criado (as duas ordens com a retenção real ficam na 3.5a). Testes HTTP da consulta: execução manual (`trigger_kind = manual`, `reprocessed_from` nulo) e reprocessada com a origem presente (`reprocess` e o ID da origem). Prova: `pnpm test:integration` e base.
- Roteamento: Sonnet 5.5 high -> GPT-6.2 Sol high.

#### 3.5a — Retenção · M

- Objetivo: apagar execuções terminais vencidas, sem corrida com o reprocessamento.
- Depende de: 3.4b.
- Entregas: operação de retenção, agendamento no worker, prazo configurável (padrão de 30 dias), testes com datas simuladas e teste HTTP da consulta.
- Regras ENG: S13, R06, R08.
- Aceite: só terminais vencidas são apagadas, com jobs, etapas e tentativas; ativas antigas ficam; teste HTTP depois do expurgo retorna `trigger_kind = reprocess` e `reprocessed_from` nulo; cenários (a) e (b) de R08, nas duas ordens, com a retenção real. Abertura a terceiros (expor a API fora do ambiente local): depende do aceite desta subetapa **e** de autorização explícita do Rodrigo; o aceite sozinho não retira a trava da 2.6a. Prova: `pnpm test:integration` e base.
- Roteamento: Sonnet 5.5 high -> GPT-6.2 Sol high.

#### 3.5b — Recuperação, limites, logs e runbook · M

- Objetivo: demonstrar a retomada após worker desligado e fechar limites e logs.
- Depende de: 3.5a.
- Entregas: teste que encerra o worker de verdade, testes de limite pela API, teste de logs sem payload e `docs/runbooks/recuperacao.md`.
- Regras ENG: J13, P07 e T06 (prova de ponta a ponta; nada novo é implementado).
- Aceite: execução aceita não se perde; input acima de 256 KB e saída acima de 64 KB falham com erro claro; logs só com IDs e estados; o runbook é reproduzido. Prova: `pnpm test:integration`, roteiro do runbook e base.
- Roteamento: Sonnet 5.5 medium -> GPT-6.2 Sol medium.

#### 3.6a — API de rascunhos · M

- Objetivo: criar workflow e salvar e ler o rascunho (`graph` e `layout`).
- Depende de: 3.2.
- Entregas: contrato do rascunho (inclui o formato do `layout`), operações de criar, salvar e ler, endpoints e testes.
- Regras ENG: L01, L02, P08, P13, P15, P18–P20, P22, V02, V14, V28, V29.
- Aceite: texto devolvido como recebido; recusas de P19 com `errors[]` exato; rascunho anterior inalterado na recusa; arquivado → 409; linhas de rascunho da tabela de P22 com os três IDs. Prova: `pnpm test:integration` e base.
- Roteamento: GPT-6.2 Sol medium -> Sonnet 5.5 high.

#### 3.6b — API de workflows · M

- Objetivo: listar, arquivar e publicar a partir do rascunho.
- Depende de: 3.6a.
- Entregas: endpoints, informação de leitura sobre a flag de `fault_injection` (usada pela paleta na 4.2a), OpenAPI e testes.
- Regras ENG: P01, P02, P09, P15, P21, P22.
- Aceite: coleção só da organização, vazia quando não há workflows; 404 indistinguível em ler, arquivar e publicar; um rascunho admitido com ciclo, ao ser publicado, recebe 422 com o erro do grafo e a contagem de versões não muda; cenários concorrentes de P21 nas duas ordens; `1e-20000` salvo e publicado como `0`. Prova: `pnpm test:integration` e base.
- Roteamento: GPT-6.2 Sol medium -> Sonnet 5.5 high.

### Etapa 4 — Interface e demonstração MVP

Regras ENG da interface: nenhuma é implementada no navegador (a 4.3 só prova duas delas pela interface); o servidor continua sendo a autoridade. A interface é em pt-BR.

#### 4.1 — Base do frontend · M

- Objetivo: aplicação web autenticada.
- Depende de: 3.2.
- Entregas: `apps/web` (Vite, Tailwind, roteamento, cliente da API, cadastro, login, logout e organização atual) e testes.
- Regras ENG: nenhuma.
- Aceite: navegação autenticada; sessão expirada volta ao login; uso por teclado. Prova: base e roteiro manual.
- Roteamento: Sonnet 5.5 medium -> GPT-6.2 Sol medium.

#### 4.2a — Lista e canvas · G

- Objetivo: listar, criar e arquivar workflows; montar o grafo no canvas e salvar o rascunho.
- Depende de: 4.1 e 3.6b.
- Entregas: `apps/web/src/workflows/` (lista, editor com React Flow, paleta, conversão canvas ↔ rascunho) e testes. Não muda a API.
- Regras ENG: nenhuma.
- Aceite: criar, montar, salvar e reabrir sem perder nós nem conexões; `fault_injection` só aparece com a flag ligada. Prova: base e roteiro manual.
- Roteamento: Sonnet 5.5 high -> GPT-6.2 Sol medium.

#### 4.2b — Configuração e publicação · G

- Objetivo: configurar nós e publicar, mostrando erros no canvas.
- Depende de: 4.2a.
- Entregas: formulários (React Hook Form e Zod), publicação, destaque de erro RFC 9457, aviso de dados fictícios e testes de componente.
- Regras ENG: nenhuma.
- Aceite: fluxo válido publicado; grafo inválido destaca o nó ou a conexão. Prova: base e roteiro manual.
- Roteamento: Sonnet 5.5 high -> GPT-6.2 Sol medium.

#### 4.3 — Disparo e histórico · G

- Objetivo: disparar, acompanhar por polling e reprocessar.
- Depende de: 4.2b e 3.5b.
- Entregas: `apps/web/src/executions/` (disparo com aviso de dados fictícios e envio do texto digitado, lista, detalhe por etapa e tentativa, reprocessar; estados de carga, vazio e erro) e testes.
- Regras ENG: L03 e P11 (prova pela interface; nada é implementado no navegador).
- Aceite: pedidos dos dois lados do limiar com versão, etapas e resultado; reprocessamento ligado à original; teste de componente distingue manual, reprocessamento com original e "original removida pela retenção". O formulário envia ao endpoint o texto JSON original digitado, sem `parse` nem `stringify` (também no cliente da API); uma checagem local no navegador é opcional e não substitui esse envio. Teste de componente confere que o corpo enviado é o texto digitado; caso de interface com a API real, em ambiente isolado: um número decimal fora do limite (`{"n":9007199254740991.1}`) e um membro repetido (`{"n":1,"n":2}`) mostram o erro da API e não criam execução. Prova: base, `pnpm test:integration` e roteiro manual.
- Roteamento: Sonnet 5.5 medium -> GPT-6.2 Sol medium.

#### 4.4 — E2E do roteiro MVP · M

- Objetivo: provar o MVP de ponta a ponta com dados sintéticos.
- Depende de: 4.3.
- Entregas: `tests/e2e/` (Playwright), seed, script `test:e2e` e job no CI.
- Regras ENG: X01–X04, X08.
- Aceite: 50000, 50001, retry, falha terminal, reprocessamento e isolamento passam localmente e no CI. Pelo menos um roteiro percorre a jornada inteira sem seed: cadastro novo, organização criada, montar, salvar e publicar no editor, disparar e acompanhar no histórico. Prova: `pnpm test:e2e` e base. Marco: MVP local utilizável.
- Roteamento: GPT-6.2 Sol medium -> Sonnet 5.5 medium.

## 4. Matriz de rastreabilidade

Cada regra aparece em uma única linha. "Implementa" lista onde o comportamento nasce; "Testa", onde há teste que o prova. São 149 IDs (140 regras e 9 exemplos `X`); regras sem dono: **0**.

### G — formato do grafo

| Regras  | Implementa | Testa            |
| ------- | ---------- | ---------------- |
| G01–G03 | 2.1b       | 2.1b             |
| G04     | 2.1b, 2.2a | 2.1b, 2.2a       |
| G05     | 2.1b, 2.2b | 2.1b, 2.2b       |
| G06–G07 | 2.1b       | 2.1b             |
| G08     | 2.1c, 2.2b | 2.1c, 2.2b       |
| G09     | 2.1c, 2.2b | 2.1c, 2.2b, 2.5c |

### L — leitor de JSON

| Regras | Implementa             | Testa                  |
| ------ | ---------------------- | ---------------------- |
| L01    | 2.1a, 2.3b, 2.6a, 3.6a | 2.1a, 2.3b, 2.6a, 3.6a |
| L02    | 2.1a, 2.6a, 3.6a       | 2.1a, 2.6a, 3.6a       |
| L03    | 2.1a, 2.6a             | 2.1a, 2.6a, 4.3        |
| L04    | 2.1a, 2.1b             | 2.1a, 2.1b             |

### E — resposta e fases da validação

| Regras | Implementa | Testa      |
| ------ | ---------- | ---------- |
| E01    | 2.1b, 2.6a | 2.1b, 2.6a |
| E02    | 2.1b, 2.1c | 2.1b, 2.1c |

### V — validação do grafo

| Regras  | Implementa | Testa            |
| ------- | ---------- | ---------------- |
| V01     | 2.1b       | 2.1b             |
| V02     | 2.1b, 3.6a | 2.1b, 3.6a       |
| V03–V13 | 2.1b       | 2.1b             |
| V14     | 2.1b, 3.6a | 2.1b, 3.6a       |
| V15     | 2.1b, 2.3b | 2.1b, 2.3b       |
| V16–V18 | 2.1b       | 2.1b             |
| V19–V26 | 2.1c       | 2.1c             |
| V27     | 2.1b       | 2.1b             |
| V28     | 2.1b, 3.6a | 2.1b, 3.6a       |
| V29     | 2.1b, 3.6a | 2.1b, 2.2a, 3.6a |

### C — condição

| Regras  | Implementa | Testa      |
| ------- | ---------- | ---------- |
| C01     | 2.1b, 2.2a | 2.1b, 2.2a |
| C02–C03 | 2.2a       | 2.2a       |
| C04     | 2.1c, 2.2a | 2.1c, 2.2a |
| C05–C15 | 2.2a       | 2.2a       |
| C16     | 2.1b       | 2.1b       |
| C17     | 2.2a, 2.2b | 2.2a, 2.2b |

### T — transformação

| Regras  | Implementa | Testa            |
| ------- | ---------- | ---------------- |
| T01–T03 | 2.2a       | 2.2a             |
| T04     | 2.2a, 2.5b | 2.2a, 2.5b       |
| T05     | 2.2a       | 2.2a             |
| T06     | 2.2a       | 2.2a, 3.5b       |
| T07–T08 | 2.2a       | 2.2a             |
| T09     | 2.2a, 2.5a | 2.2a, 2.5a, 2.5c |

### S — estados

| Regras  | Implementa       | Testa                       |
| ------- | ---------------- | --------------------------- |
| S01–S02 | 2.2b, 2.4a       | 2.2b, 2.4a                  |
| S03–S04 | 2.4b             | 2.4b                        |
| S05     | 2.2b, 2.5b       | 2.2b, 2.5b                  |
| S06     | 2.2b, 2.5b       | 2.2b, 2.5b, 3.4a            |
| S07     | 2.2b, 2.4b       | 2.2b, 2.4b, 3.3             |
| S08     | 2.2b, 2.4b, 2.5b | 2.2b, 2.4b, 2.5b, 3.4a      |
| S09     | 2.2b, 2.5b       | 2.2b, 2.5b                  |
| S10     | 2.2b, 2.4b, 2.5b | 2.2b, 2.4b, 2.5b, 3.4a      |
| S11     | 2.2b, 2.5b       | 2.2b, 2.5b                  |
| S12     | 2.2b, 2.4b, 2.5b | 2.2b, 2.4b, 2.5b, 3.4a      |
| S13     | 3.5a             | 3.5a                        |
| S14     | 2.2b             | 2.2b                        |
| S15     | 2.4a, 2.4b, 2.5b | 2.4a, 2.4b, 2.5b, 3.3, 3.4a |

### J — jobs

| Regras  | Implementa       | Testa                  |
| ------- | ---------------- | ---------------------- |
| J01     | 2.4a, 2.5b       | 2.4a, 2.5b, 3.4a       |
| J02     | 2.4a             | 2.4a                   |
| J03     | 2.4b             | 2.4b, 3.3              |
| J04     | 2.4b             | 2.4b                   |
| J05     | 2.4b, 2.5c       | 2.4b, 2.5c             |
| J06     | 2.4b             | 2.4b, 3.3              |
| J07     | 2.5b             | 2.5b, 2.5c             |
| J08     | 2.4a             | 2.4a, 3.3              |
| J09     | 2.2b, 2.5b, 2.5c | 2.2b, 2.5b, 2.5c, 3.4a |
| J10–J11 | 2.2b, 2.5b       | 2.2b, 2.5b, 3.4a       |
| J12     | 2.5a, 2.5c       | 2.5a, 2.5c, 3.4a       |
| J13     | 2.4b             | 2.4b, 2.5c, 3.3, 3.5b  |
| J14     | 2.4b             | 2.4b, 3.3              |
| J15     | 2.2a, 2.2b       | 2.2a, 2.2b             |
| J16     | 2.5a, 2.5c       | 2.5a, 2.5c, 3.4a       |
| J17     | 2.5c             | 2.5c, 3.4a             |

### F — `fault_injection`

| Regras | Implementa | Testa            |
| ------ | ---------- | ---------------- |
| F01    | 2.5c, 2.6a | 2.5c, 2.6a       |
| F02    | 2.2a       | 2.2a             |
| F03    | 2.5c       | 2.5c, 3.4a       |
| F04    | 2.3b       | 2.3b, 2.6a       |
| F05    | 2.4a, 2.6a | 2.4a, 2.6a       |
| F06    | 3.4b       | 3.4b             |
| F07    | 2.2a, 2.5c | 2.2a, 2.5c, 3.4a |
| F08    | 2.2b, 2.5c | 2.2b, 2.5c       |

### P — versões, disparo e rascunho

| Regras  | Implementa                  | Testa                        |
| ------- | --------------------------- | ---------------------------- |
| P01     | 2.3b                        | 2.3b, 2.6a, 3.6b             |
| P02     | 2.3a, 2.3b                  | 2.3a, 2.3b, 3.6b             |
| P03     | 2.3b                        | 2.3b, 2.5c                   |
| P04     | 2.4a, 2.5c                  | 2.4a, 2.5c                   |
| P05     | 2.1b, 2.3b                  | 2.1b, 2.3b                   |
| P06     | 2.4a                        | 2.4a                         |
| P07     | 2.4a, 2.6a                  | 2.4a, 2.6a, 3.5b             |
| P08     | 2.1b, 2.3a, 3.6a            | 2.1b, 2.3a, 3.6a             |
| P09     | 2.4a                        | 2.4a, 2.5c, 3.6b             |
| P10     | 2.1b, 2.4a                  | 2.1b, 2.4a, 2.6a             |
| P11     | 2.1b, 2.4a                  | 2.1b, 2.4a, 2.6a, 4.3        |
| P12     | 2.4a, 2.6a                  | 2.4a, 2.6a                   |
| P13     | 2.6a, 3.6a                  | 2.6a, 3.6a                   |
| P14     | 2.1a, 2.6a                  | 2.1a, 2.6a                   |
| P15     | 2.3b, 2.4a, 3.4b, 3.6a      | 2.3b, 2.4a, 3.4b, 3.6a, 3.6b |
| P16     | 2.4a                        | 2.4a                         |
| P17     | 2.3b                        | 2.3b, 2.6a                   |
| P18–P19 | 3.6a                        | 3.6a                         |
| P20     | 2.1a, 2.6a, 3.6a            | 2.1a, 2.6a, 3.6a             |
| P21     | 2.3b                        | 2.3b, 3.6b                   |
| P22     | 2.6a, 3.2, 3.4b, 3.6a, 3.6b | 2.6a, 3.2, 3.4b, 3.6a, 3.6b  |

### R — reprocessamento e retenção

| Regras  | Implementa | Testa                                                                                                                        |
| ------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------- |
| R01–R05 | 3.4b       | 3.4b                                                                                                                         |
| R06     | 3.5a       | 3.5a                                                                                                                         |
| R07     | 3.4b       | 3.4b                                                                                                                         |
| R08     | 3.4b, 3.5a | 3.4b (lado do reprocessamento, com fixture que apaga a origem entre os comandos), 3.5a (as duas ordens, com a retenção real) |

### X — exemplos de ponta a ponta

| Regras  | Implementa | Testa                 |
| ------- | ---------- | --------------------- |
| X01–X02 | 2.2b, 2.5c | 2.2b, 2.5c, 2.6b, 4.4 |
| X03–X04 | 2.5c       | 2.5c, 3.4a, 4.4       |
| X05     | 2.1c       | 2.1c, 2.6a            |
| X06     | 2.5c       | 2.5c, 2.6b            |
| X07     | 2.5c, 3.4b | 2.5c, 3.4b            |
| X08     | 3.4b       | 3.4b, 4.4             |
| X09     | 3.3        | 3.3                   |

## 5. Mudanças incorporadas ao plano (v0.5)

São ajustes de divisão, roteamento e distribuição, sem reabrir decisões aprovadas; o item 1 dos ajustes registra também uma decisão nova do Rodrigo. O plano passa de 23 para 34 subetapas entre 1.1 e 4.4, com uma revisão cruzada a mais por divisão.

### Divisões

| Plano | Proposta         | Motivo                                                                                                                                                                             |
| ----- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2.1   | 2.1a, 2.1b, 2.1c | A 0.2 acrescentou o leitor de tokens (L01–L04) e a validação tem 29 regras: três módulos coesos, cada um grande o bastante para uma sessão.                                        |
| 2.2   | 2.2a, 2.2b       | Semântica das etapas (C, T, F) e máquina de estados (S, J) são módulos separados, com muitos casos de teste.                                                                       |
| 2.3   | 2.3a, 2.3b       | Schema com dois formatos de armazenamento separado das operações com trava e ordem de SQL (P15, P21).                                                                              |
| 2.4   | 2.4a, 2.4b       | Disparo transacional e protocolo de lease têm cenários de concorrência próprios.                                                                                                   |
| 2.5   | 2.5a, 2.5b, 2.5c | O executor em `worker_thread` é testável sem banco; a persistência de todos os resultados (agora com retentativa) e o loop do worker são módulos distintos, grandes demais juntos. |
| 2.6   | 2.6a, 2.6b       | Admissão HTTP (parser próprio, ordem de erros, P22) é sensível; consulta, OpenAPI e roteiro formam outro PR.                                                                       |
| 3.4   | 3.4a, 3.4b       | A persistência de retentativa sobe para a 2.5b e a 2.5c; a 3.4a prova o comportamento sob tempo real e falhas, e o reprocessamento (API, isolamento e travas) fica na 3.4b.        |
| 3.5   | 3.5a, 3.5b       | A retenção ganhou protocolo concorrente (R08), distinto de recuperação, logs e runbook.                                                                                            |
| 3.6   | 3.6a, 3.6b       | As regras do rascunho (P18–P20, texto preservado) somadas a CRUD, publicação e isolamento passam de uma sessão.                                                                    |

1.1 a 1.5, 3.1a a 3.3 e 4.1 a 4.4 mantêm a divisão. As subetapas **G** (1.5, 2.1b, 2.2a, 2.4b, 2.5c, 2.6a, 3.1b, 3.2, 4.2a, 4.2b e 4.3) estão no limite: se a ordem de trabalho estimar um módulo a mais ou bem mais que 10 arquivos, o tech lead divide antes de despachar (plano §10.1).

### Ajustes de escopo e distribuição

1. 1.1: `.gitignore` e `.gitattributes` entram no primeiro commit, junto dos itens da §10.1; `README.md` mínimo (a §9 recomenda nele as extensões). Por decisão do Rodrigo (27/11/2026), `.claude/skills/` fica fora do repositório (a §10.1 e a §7 as incluem) e o autor dos commits usa o endereço `noreply` do GitHub, configurado só no repositório.
2. 1.1: Prettier sem formatar blocos de código embutidos em Markdown, para não alterar exemplos aprovados.
3. 1.3: depende explicitamente do repositório remoto autorizado.
4. 2.3a: tabela mínima de organizações e `organization_id` desde o primeiro schema, porque P15 filtra a trava pela organização; memberships continuam na 3.2.
5. Retentativas e timeout: o mecanismo (J12, J16) sai na 2.5a; a persistência de erro, reagendamento e falha terminal, que o plano põe na 3.4, passa para a 2.5b e a 2.5c, antes da primeira fatia exposta pela API; a 3.4a fica com a prova. `abandoned` é só da recaptura após a perda efetiva do lease.
6. Fencing e falha terminal: implementados na 2.4b e reutilizados na 2.5b, na 2.5c e na 3.4a; a 3.3 concentra a prova adversarial.
7. 2.6b: inclui a consulta de versão, necessária aos testes negativos da 3.2.
8. 3.4b: inclui a listagem de execuções da organização (a "dead-letter queue" da §4.4 e a base do histórico da 4.3).
9. 3.6a e 3.6b: criar e salvar ficam na 3.6a; a 3.6b informa à interface se a flag de `fault_injection` está ligada.
10. 4.1 e 4.2a: incluem o cadastro e o arquivamento na interface, que o PRD (§4 e §5) pede e o plano não cita nessas subetapas.
11. 2.6a, 3.2 e 3.5a: a restrição ao ambiente local passa a ser verificada na inicialização. A 3.2 retira só o modo local sem sessão; expor a API fora do ambiente local depende do aceite da retenção (3.5a) e de autorização explícita do Rodrigo (plano §4.8).
12. 3.4b, 3.5a, 3.6b e 4.4: aceites reforçados (corrida de remoção da origem, HTTP de `trigger_kind` e `reprocessed_from`, publicação de rascunho com ciclo e jornada E2E sem seed).
13. 3.1a e 3.2: o spike define como identidade, organização e membership `owner` ficam atômicas ou recuperáveis, e a 3.2 prova a falha intermediária com retomada.
14. 4.3: o disparo envia o texto JSON digitado, sem reserialização, para que o leitor do servidor veja números e membros repetidos.

### Ajustes de roteamento (critérios da §10.2)

| ID   | Plano                                  | Proposta                    | Motivo                                                                                                                       |
| ---- | -------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 2.4a | Sonnet high -> Astra high (como 2.4)   | Sonnet high -> Sol high     | Astra fica na parte de lease e fencing (2.4b), poupando cota.                                                                |
| 2.6a | Sol medium -> Sonnet medium (como 2.6) | Sol high -> Sonnet high     | Segurança na admissão do corpo e na restrição local. Revisão cruzada: o Codex implementa e o Claude revisa, ambos em `high`. |
| 2.6b | Sol medium -> Sonnet medium (como 2.6) | Sol medium -> Sonnet medium | Sem mudança: consulta e roteiro com contrato claro. Revisão cruzada: o Codex implementa e o Claude revisa.                   |
| 3.5a | Sonnet medium -> Sol medium (como 3.5) | Sonnet high -> Sol high     | Concorrência entre retenção e reprocessamento.                                                                               |

As demais partes herdam o roteamento da subetapa de origem.
