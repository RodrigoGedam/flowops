# FlowOps — PRD

Versão: rascunho 0.4 (subetapa 0.1, após a 3ª revisão do Codex) · Data: 27/11/2026 · Estado: aprovado pelo Rodrigo em 27/11/2026

Fonte das decisões: `plano Flow.txt` (v0.4.1), refinado com /grill-me em 27/11/2026. Este documento não registra implementação; não há código nem repositório Git.

## 1. Problema e visão

Equipes técnicas pequenas automatizam tarefas repetitivas (reagir a pedidos, avisar alguém, transformar dados entre sistemas) com scripts e cron soltos. Quando algo falha, não há histórico por etapa, não se sabe o que já rodou e reprocessar exige mexer no script.

O FlowOps é uma plataforma de automação de workflows, multi-tenant, em que a pessoa monta um fluxo visual (gatilho, condições e transformações), publica uma versão imutável e acompanha cada execução etapa por etapa, com retry automático, falha terminal visível e reprocessamento controlado. O diferencial técnico é um motor de execução próprio, testável independentemente do framework web.

## 2. Público

- **Persona principal — operador técnico de pequena empresa:** dev, analista de operações ou suporte técnico. Entende JSON e caminhos como `order.total_cents`, mas não quer manter scripts soltos. Quer saber o que aconteceu em cada execução e reprocessar sem medo.
- **Público secundário — avaliador técnico:** recrutador ou dev sênior que lê o repositório, roda a demo e avalia decisões, testes e documentação.
- **Fora do público do MVP:** usuários não técnicos que precisariam de assistentes "no-code" sem JSON.

## 3. Hipótese de produto

> Equipes técnicas pequenas preferem automações auditáveis, com histórico por etapa e reprocessamento, a scripts soltos sem rastreio.

É uma hipótese registrada, **não validada**. Entrevistas e testes com usuários reais são não objetivo: o projeto é de aprendizado e portfólio.

## 4. Escopo do MVP

- Cadastro, login, sessão e logout. Cada usuário cria uma organização no cadastro e é owner dela.
- Isolamento total entre organizações em toda operação do servidor.
- Editor mínimo com React Flow: paleta, conexões, configuração por nó, salvar rascunho e publicar. Listar, criar, editar e arquivar workflows.
- Tipos de nó: gatilho manual, condição e transformação. Em dev, demo e testes existe também `fault_injection`, atrás de flag.
- Publicação de versão imutável, com validação do grafo (ciclos, nós inacessíveis, raiz única e ausência de junções).
- Disparo manual com input JSON, fila no PostgreSQL, worker e histórico por execução, etapa e tentativa.
- Retry automático, falha terminal consultável e reprocessamento como nova execução.
- Cada etapa lê o input original da execução (caminhos como `order.total_cents` resolvem contra ele) e as saídas das etapas anteriores. O gatilho não copia o input e tem saída vazia; `fault_injection`, quando tem sucesso, também. O limite de 64 KB vale para a saída de cada etapa; na prática, só condição e transformação produzem saída.
- Interface em pt-BR, com acompanhamento por polling.

## 5. Jornada principal

1. A pessoa se cadastra; a organização dela é criada e ela é owner.
2. Cria um workflow e monta no canvas: **gatilho manual → condição `order.total_cents > 50000` → transformação** (ramo verdadeiro).
3. Configura a transformação para gerar `{ "orderId": "<order.id>", "priority": "high" }`.
4. Publica. Se o grafo for inválido, o erro aponta o nó ou a conexão com problema.
5. Dispara a execução com o JSON de um pedido fictício.
6. Acompanha no histórico: estado da execução, versão usada, cada etapa (succeeded ou skipped) e o resultado.
7. Em um fluxo com `fault_injection`, vê as tentativas com backoff, a falha terminal e usa **Reprocessar**, que cria uma nova execução ligada à original.

## 6. Exemplos esperados (critérios de aceite do produto)

Valores monetários são inteiros em centavos. Input base: `{ "order": { "id": "ord_001", "total_cents": <valor> } }`.

| Caso                         | Entrada                                                                                                                                    | Resultado esperado                                                                                                                                                                                                                                                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Limite exato                 | `total_cents: 50000` (R$ 500,00)                                                                                                           | Execução `succeeded`; condição falsa; transformação `skipped`; nenhuma saída de prioridade                                                                                                                                                                                                                                              |
| Acima do limite              | `total_cents: 50001` (R$ 500,01)                                                                                                           | Execução `succeeded`; transformação gera `{ "orderId": "ord_001", "priority": "high" }`                                                                                                                                                                                                                                                 |
| Falha transitória            | `fault_injection` com `fail_first_n_attempts: 2`                                                                                           | 2 tentativas falham (espera de 2 s e depois 4 s, com ±20% de jitter); a 3ª tem sucesso; execução `succeeded`                                                                                                                                                                                                                            |
| Falha terminal               | `fault_injection` com `fail_first_n_attempts: 5`                                                                                           | 1 tentativa inicial + 3 retentativas falham; etapa e execução `failed` e consultáveis                                                                                                                                                                                                                                                   |
| Reprocessar                  | Execução `failed` do caso anterior                                                                                                         | Nova execução da mesma versão, mesmo input, `trigger_kind = reprocess` e link para a original enquanto ela existir; a original não muda                                                                                                                                                                                                 |
| Original expira              | A original do reprocessamento ultrapassa o prazo de retenção efetivo (padrão: 30 dias após `finished_at`) enquanto a nova ainda está ativa | A original é apagada com seus jobs, etapas e tentativas; a nova continua íntegra, com link nulo e `trigger_kind = reprocess`; o histórico mostra "original removida pela retenção"                                                                                                                                                      |
| Grafo inválido               | Publicar grafo com ciclo                                                                                                                   | Publicação recusada com erro RFC 9457 que aponta o nó ou a conexão; nenhuma versão criada                                                                                                                                                                                                                                               |
| Editar após publicar         | Editar o rascunho depois de disparar                                                                                                       | A execução em andamento ou concluída continua usando a versão publicada                                                                                                                                                                                                                                                                 |
| Isolamento                   | Usuário da organização B acessa, publica, dispara ou reprocessa workflow, versão ou execução da A                                          | Com o corpo admitido (ver Segurança na seção 7), resposta 404, indistinguível de um ID inexistente; nada de A é lido ou alterado                                                                                                                                                                                                        |
| Payload grande               | Input acima de 256 KB                                                                                                                      | Recusado com erro claro (RFC 9457); nada é gravado                                                                                                                                                                                                                                                                                      |
| Input grande e válido        | Input de 100 KB (abaixo de 256 KB) com `total_cents: 50001`                                                                                | Execução `succeeded`; o gatilho não copia o input e a transformação gera a saída pequena de prioridade                                                                                                                                                                                                                                  |
| Flag desligada na publicação | Publicar um grafo com `fault_injection` com `FLOWOPS_ENABLE_FAULT_INJECTION` desligada                                                     | Publicação recusada com erro claro                                                                                                                                                                                                                                                                                                      |
| Flag desligada depois        | Versão com `fault_injection` publicada e job enfileirado com a flag ligada; depois a flag é desligada                                      | Disparo e reprocessamento dessa versão recusados (409, RFC 9457). O worker checa a flag ao consumir a etapa `fault_injection`: essa etapa falha na hora, sem retentativas, com `fault_injection_disabled`, e a execução fica `failed` e consultável. Se o ramo de `fault_injection` for `skipped`, a execução pode terminar `succeeded` |

## 7. Requisitos não funcionais do MVP

- **Confiabilidade:** a execução e o primeiro job são gravados na mesma transação; um worker com lease expirado não consegue renovar, concluir nem gravar resultado, mesmo que ninguém tenha recapturado o job (fencing por `lease_token`, com a validade do lease checada no relógio corrente do banco, `clock_timestamp()`, depois de travar a linha do job); jobs sucessores são únicos por (execução, nó).
- **Limites:** input de até 256 KB; saída de até 64 KB por etapa; timeout de 10 s por etapa.
- **Retry:** 1 tentativa inicial + até 3 retentativas, com esperas de 2, 4 e 8 s e ±20% de jitter.
- **Retenção:** execuções terminais são apagadas depois do prazo de retenção, contado a partir de `finished_at` (configurável; padrão de 30 dias, usado nos exemplos), junto com seus jobs, etapas e tentativas; execuções ativas nunca são apagadas. Toda execução grava `trigger_kind` (`manual` ou `reprocess`); o link para a original é opcional e fica nulo quando ela expira.
- **Privacidade:** usar apenas dados fictícios é **condição de uso** do MVP; o servidor não tenta detectar dados pessoais ou segredos, porque não há como fazer isso de forma confiável. A interface (no formulário de disparo e na configuração de nós) e o README avisam a condição; a demo usa só seeds fictícios; a retenção (padrão de 30 dias) limita a exposição apenas dos dados de execuções terminais. Rascunhos e versões publicadas, incluindo literais na configuração de nós, não são expurgados, e a exclusão definitiva de workflows é não objetivo do MVP. Os logs não guardam payloads, só IDs e estados. O mascaramento de campos chega com credenciais (expansão 5.3).
- **Segurança:** autorização no servidor em toda operação; organização sempre derivada da sessão; recurso de outra organização responde 404, igual a um ID inexistente, depois que o corpo da requisição foi admitido (um corpo recusado antes, por tamanho, JSON malformado, profundidade ou membro repetido, recebe 413, 400 ou 422, iguais para qualquer ID); cookies seguros e CSRF conforme o modelo de sessão.
- **Reprodutibilidade:** a demo roda em checkout limpo, seguindo o README.

## 8. Não objetivos do MVP

- Usuários não técnicos, assistentes "no-code" e expressões livres ou código do usuário (JSONata, JS).
- Validação com usuários reais, entrevistas e métricas de negócio.
- Integrações reais, credenciais e agendamento: webhook (expansão 5.1), HTTP (5.2), credenciais (5.3) e agendamento (5.5). E-mail, Slack e Discord não têm subetapa no plano e ficam para um backlog futuro.
- Convites, várias organizações por usuário, papéis além de owner e workspaces.
- Junções, paralelismo, cancelamento de execuções, SSE, undo/redo e autosave.
- Cobrança, planos e quotas; internacionalização (a interface é só pt-BR).
- Dados pessoais reais ou segredos em qualquer ambiente.

## 9. Critérios de sucesso

1. **MVP concluído:** aceites das subetapas 0.1 a 4.4 do plano cumpridos e registrados em `docs/progress.md`. **Release concluído:** além disso, aceites de 6.1 a 6.3, incluindo os itens condicionais da seção 13 do plano (publicação, CD e benchmarks), entregues ou registrados como não realizados. As expansões da etapa 5 são opcionais e não entram nesses critérios.
2. Uma pessoa de fora roda a demo em checkout limpo, seguindo o README, e vê os casos da seção 6: 50000, 50001, retry, falha terminal, reprocessamento e isolamento.
3. O Rodrigo consegue explicar as decisões e os trade-offs (Definition of Done do plano).

## 10. Questões abertas

O formato do grafo foi fechado pela especificação do motor (`docs/specifications/engine.md`, aprovada em 27/11/2026).

| Questão                                                                             | Responsável | Condição de fechamento                                |
| ----------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------- |
| Nome definitivo do produto ("FlowOps" é nome de trabalho; checar conflito de marca) | Rodrigo     | Antes da 6.1                                          |
| Hospedagem da demo pública                                                          | Rodrigo     | Subetapa 6.3, com o requisito de worker sempre ligado |
