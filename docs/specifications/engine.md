# FlowOps — Especificação do motor de workflows

Subetapa 0.2 · Data: 27/11/2026 · Estado: aprovado pelo Rodrigo em 27/11/2026 (revisão do Codex aprovada na 4ª rodada)

Base: `plano Flow.txt` v0.4.1 ("plano") e `PRODUCT.md` aprovado ("PRD"). Este documento detalha o motor e não repete as decisões: cada seção aponta a origem.

## Como ler

- Cada regra tem um ID `ENG-*`, um exemplo e um resultado verificável por teste.
- A seção 10 registra as decisões fechadas durante esta especificação.
- O motor é puro (plano §6): recebe da aplicação a configuração `faultInjectionEnabled` e os limites. Exemplos usam `faultInjectionEnabled = true` e os limites padrão, salvo indicação.
- Nomes como `trigger_kind`, `run_at` e `error_code` são conceituais; schema e contrato de API ficam para a 2.3 e a 2.6.
- 1 KB = 1.024 bytes. Tamanho de um valor JSON = bytes UTF-8 da serialização compacta (`JSON.stringify`, sem espaços).
- Todo JSON externo passa primeiro por um leitor iterativo de tokens (ENG-L01 a L04), que limita a profundidade, recusa membros repetidos e preserva o texto dos números antes de existir objeto.
- Profundidade de um valor JSON = máximo de objetos e arrays aninhados: escalar = 0, `[]` = 1, `[[1]]` = 2. O limite é 32 para input, saída e `layout`; literal de transformação vai até 31, e o grafo recebido (rascunho ou publicação direta), até 38 (ENG-L02, ENG-V29 e ENG-T09).

## 1. Formato do grafo

Base: plano §4.2 e §4.3; PRD §4.

Notação do schema (descreve o JSON; não é código do projeto):

```ts
type Graph = { schemaVersion: 1; nodes: Node[]; edges: Edge[] };

type Node =
	| { id: Id; type: "manual_trigger"; config: {} }
	| { id: Id; type: "condition"; config: Clause | { all: Clause[] } | { any: Clause[] } }
	| { id: Id; type: "transform"; config: { mapping: { [field: Field]: { path: Path } | { value: Json } } } }
	| { id: Id; type: "fault_injection"; config: { fail_first_n_attempts: number } };

type Clause = { path: Path; operator: Operator; value: Scalar };
type Operator = "==" | "!=" | ">" | ">=" | "<" | "<=" | "exists" | "contains";
type Scalar = string | number | boolean | null;

type Edge = { id: Id; source: Id; target: Id; sourceOutput?: "true" | "false" };
```

| Tipo              | Restrições da configuração                                                                                                                    | Saídas de conexão       | Saída da etapa          |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ----------------------- |
| `manual_trigger`  | exatamente `{}`                                                                                                                               | uma, sem `sourceOutput` | `{}`                    |
| `condition`       | uma cláusula, ou `all`, ou `any` com 1 a 20 cláusulas, sem aninhar; tipo de `value` por operador (seção 3)                                    | `"true"` e `"false"`    | `{ "result": boolean }` |
| `transform`       | `mapping` com 1 a 50 campos; `Field` segue o formato de segmento (ENG-C01) e não pode ser `__proto__`; cada campo tem só `path` ou só `value` | uma, sem `sourceOutput` | objeto mapeado          |
| `fault_injection` | inteiro de 0 a 100                                                                                                                            | uma, sem `sourceOutput` | `{}`                    |

Grafo **G1** (fluxo de prioridade, PRD §5):

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "is_priority", "type": "condition", "config": { "path": "order.total_cents", "operator": ">", "value": 50000 } },
		{ "id": "set_priority", "type": "transform", "config": { "mapping": { "orderId": { "path": "order.id" }, "priority": { "value": "high" } } } }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "is_priority" },
		{ "id": "e2", "source": "is_priority", "target": "set_priority", "sourceOutput": "true" }
	]
}
```

Grafo **G2** (falha controlada; os exemplos variam `n`, aqui 2):

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "flaky", "type": "fault_injection", "config": { "fail_first_n_attempts": 2 } },
		{ "id": "after", "type": "transform", "config": { "mapping": { "status": { "value": "ok" } } } }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "flaky" },
		{ "id": "e2", "source": "flaky", "target": "after" }
	]
}
```

Grafo **G3** (dois ramos, `any` e referência a etapa anterior):

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "c", "type": "condition", "config": { "any": [
			{ "path": "order.total_cents", "operator": ">", "value": 50000 },
			{ "path": "customer.tags", "operator": "contains", "value": "vip" }
		] } },
		{ "id": "high", "type": "transform", "config": { "mapping": { "orderId": { "path": "order.id" } } } },
		{ "id": "normal", "type": "transform", "config": { "mapping": { "priority": { "value": "normal" } } } },
		{ "id": "summary", "type": "transform", "config": { "mapping": { "ref": { "path": "$steps.high.orderId" }, "matched": { "path": "$steps.c.result" } } } }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "c" },
		{ "id": "e2", "source": "c", "target": "high", "sourceOutput": "true" },
		{ "id": "e3", "source": "c", "target": "normal", "sourceOutput": "false" },
		{ "id": "e4", "source": "high", "target": "summary" }
	]
}
```

| ID      | Regra                                                                                                                                                                          | Exemplo → resultado esperado                                                                                |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| ENG-G01 | O grafo tem exatamente `schemaVersion` (o token `1`), `nodes` e `edges`.                                                                                                       | G1 publicado → aceito, sem erros.                                                                           |
| ENG-G02 | Nó tem exatamente `id`, `type` e `config` (objeto). IDs de nó e de conexão seguem `^[A-Za-z0-9_-]{1,64}$` e são únicos na sua lista; nó e conexão podem repetir o ID entre si. | G1 com a conexão `e1` renomeada para `t` → aceito.                                                          |
| ENG-G03 | Conexão tem `id`, `source`, `target` e, só quando a origem é `condition`, `sourceOutput`.                                                                                      | G3 → aceito; `e2` é seguida com `result = true` e `e3` com `false`.                                         |
| ENG-G04 | `manual_trigger` não tem configuração e não copia o input.                                                                                                                     | Executar G1 → etapa `t` com saída `{}`.                                                                     |
| ENG-G05 | `condition` tem uma cláusula ou 1 a 20 cláusulas em `all` ou `any`, e aceita ramo sem conexão.                                                                                 | G1 (sem ramo `false`) → aceito; 20 cláusulas → aceito; 0 ou 21 → ENG-V12.                                   |
| ENG-G06 | `transform` tem 1 a 50 campos, nenhum chamado `__proto__`, e cada um declara a origem pela chave `path` ou `value`.                                                            | 50 campos → aceito; 0 campos, 51 ou um campo `__proto__` → ENG-V13.                                         |
| ENG-G07 | `fault_injection` tem só `fail_first_n_attempts`, inteiro de 0 a 100 escrito sem fração nem expoente.                                                                          | 0 e 100 → aceitos; -1, 1.5, 2.0 e 101 → ENG-V14.                                                            |
| ENG-G08 | Cada saída tem no máximo uma conexão: em cada execução há um único caminho, sem paralelismo.                                                                                   | G3 → aceito; uma segunda conexão saindo de `t` para um nó novo → ENG-V19.                                   |
| ENG-G09 | A ordem de `nodes` e `edges` não muda a execução (só a ordem dos erros). Um grafo só com o gatilho é válido.                                                                   | G1 com as listas invertidas → mesmos resultados; `{ t }` sem conexões → execução `succeeded` com uma etapa. |

### Leitura do JSON externo

| ID      | Regra                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Exemplo → resultado esperado                                                                                                                    |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| ENG-L01 | Leitor único: input do disparo, corpo do rascunho, corpo da publicação direta, grafo de seed e texto do rascunho lido na publicação passam pelo mesmo leitor iterativo de tokens, sem recursão, antes de virar objeto; a validação não usa `JSON.parse` com reviver. Só JSON estrito (RFC 8259) em UTF-8 é aceito; senão, 400 `urn:flowops:problem:malformed-json`. Precedência: transporte (ENG-P13), leitor (profundidade e duplicados), demais validações. O leitor para na primeira violação em ordem de leitura e devolve um único erro; profundidade e duplicados dão 422 com o `type` da rota (`input-invalid`, `draft-invalid` ou `invalid-graph`), igual, como o 400, para workflow existente, inexistente ou de outra organização (ENG-P22). | `{"n":}` → 400. Input com 33 níveis para workflow inexistente → 422 `input_too_deep`, não 404.                                                  |
| ENG-L02 | O limite de profundidade vale para o documento inteiro, inclusive campos malformados: 32 no input (ENG-P14), 38 no grafo do rascunho e da publicação direta (ENG-P20) e 32 no `layout` (ENG-P19), contados da raiz de cada valor. Todo membro do corpo fora desses valores (envelope dos contratos da 2.6 e da 3.6) segue o limite e o código principal da rota: 32 e `input_too_deep` no disparo, 38 e `graph_too_deep` nas rotas de grafo. A leitura para no primeiro array ou objeto que excede o limite.                                                                                                                                                                                                                                           | Publicação direta com 200.000 arrays aninhados em `sourceOutput` → 422 `graph_too_deep`, sem estouro de pilha.                                  |
| ENG-L03 | Membro repetido no mesmo objeto, com os nomes comparados depois de resolver os escapes: 422 `duplicate_member`, com o `pointer` do membro repetido, relativo à raiz do valor (no rascunho, prefixado por `/graph` ou `/layout`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `{"n":9007199254740992,"n":0}` → 422, `pointer` `/n`. `{"a":1,"\u0061":2}` → 422, `/a`. `{"a":{"n":1},"b":{"n":2}}` → aceito.                   |
| ENG-L04 | O leitor guarda o texto exato de todo token numérico. ENG-V02, V14, V28 e P11 decidem sobre esse texto, nunca sobre o `Number` convertido. Frações dentro do limite são convertidas para IEEE 754 e podem arredondar; valores monetários são centavos inteiros.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `schemaVersion` `1.0000000000000001`, que viraria `1` → ENG-V02. Condição `== 50000.000000000000001` é publicada e se comporta como `== 50000`. |

Resposta para o input `{"n":9007199254740992,"n":0}` (a repetição é recusada antes de ENG-P11):

```json
{ "type": "urn:flowops:problem:input-invalid", "title": "Input inválido", "status": 422, "detail": "O input contém valores não aceitos.",
	"errors": [{ "ruleId": "ENG-L03", "code": "duplicate_member", "pointer": "/n" }] }
```

Publicação direta com `value` repetido:

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1, "value": 2 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-L03", "code": "duplicate_member", "pointer": "/nodes/1/config/mapping/k/value" }] }
```

Publicação direta com 200.000 arrays em `sourceOutput`:

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-P20", "code": "graph_too_deep", "pointer": "" }] }
```

## 2. Validação na publicação

Base: plano §4.2, §4.3 e §5 (RFC 9457); PRD §6.

| ID      | Regra                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Exemplo → resultado esperado                                                                                                                |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| ENG-E01 | Grafo inválido → resposta 422 com `type = urn:flowops:problem:invalid-graph`, `title`, `status`, `detail` e `errors[]`. Cada item tem `ruleId`, `code`, `detail` e o que apontar: `nodeId`, `edgeId` e/ou `pointer` (JSON Pointer). Erros sem nó nem conexão usam só `pointer`. Testes não comparam o `detail` dos itens (omitido abaixo).                                                                                                                                                                                                                                                                                                                                                                              | Qualquer exemplo desta seção.                                                                                                               |
| ENG-E02 | As fases só rodam sobre documento aceito pelo leitor (ENG-L01). Fases: (1) V01–V02; (2) V03–V04; (3) V05–V18 e V27–V29; (4) V19–V25; (5) V26. Erro nas fases 1 ou 2 encerra a validação. Na fase 3, erro em V05–V08 ou V10 impede as fases 4 e 5. A fase 5 só roda sem nenhum erro anterior. Nó reprovado em V05 ou V09 não tem a configuração validada. V29 é a primeira checagem de cada configuração: nó reprovado nela não passa por V11–V14, V16, V27 nem V28. `errors[]` é ordenado por `ruleId` e depois pelo índice, no próprio array, da entidade principal da regra: a conexão em V04, V06, V08, V10, V17, V18, V19 e V24 (a que fecha o ciclo); o nó nas demais, inclusive V23, que também informa `edgeId`. | Gatilho `t` e um nó `x` de tipo `http` sem conexões → `[V09 x, V25 x]`. Acrescentar a conexão `e1: t → ghost` → `[V09 x, V10 e1]`, sem V25. |

Nos exemplos, o resultado esperado é a resposta completa, sem os `detail` dos itens, e a lista `errors` é exata.

Ordenação por entidade principal (ENG-E02): em V23, o nó `a` (índice 2) vem antes de `b` (índice 3), embora a segunda entrada de `b` (`e4`) venha antes da de `a` (`e5`).

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "c", "type": "condition", "config": { "path": "a", "operator": "exists", "value": true } },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } },
		{ "id": "b", "type": "transform", "config": { "mapping": { "k": { "value": 2 } } } }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "c" },
		{ "id": "e2", "source": "c", "target": "a", "sourceOutput": "true" },
		{ "id": "e3", "source": "c", "target": "b", "sourceOutput": "false" },
		{ "id": "e4", "source": "a", "target": "b" },
		{ "id": "e5", "source": "b", "target": "a" }
	]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [
		{ "ruleId": "ENG-V23", "code": "join_not_allowed", "nodeId": "a", "edgeId": "e5" },
		{ "ruleId": "ENG-V23", "code": "join_not_allowed", "nodeId": "b", "edgeId": "e4" },
		{ "ruleId": "ENG-V24", "code": "graph_cycle", "nodeId": "a", "edgeId": "e5" }
	] }
```

#### ENG-V01 · `graph_schema_invalid`

Raiz não é objeto, falta `schemaVersion`, `nodes` ou `edges`, tipo errado nesses campos ou propriedade extra.

```json
{ "schemaVersion": 1, "nodes": [{ "id": "t", "type": "manual_trigger", "config": {} }] }
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V01", "code": "graph_schema_invalid", "pointer": "/edges" }] }
```

#### ENG-V02 · `schema_version_unsupported`

`schemaVersion` numérico cujo token não é exatamente `1` (ENG-L04).

```json
{ "schemaVersion": 1.0000000000000001, "nodes": [{ "id": "t", "type": "manual_trigger", "config": {} }], "edges": [] }
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V02", "code": "schema_version_unsupported", "pointer": "/schemaVersion" }] }
```

Variantes: `2`, `1.0` e `1e0` → o mesmo erro; `1` → aceito; a string `"1"` → ENG-V01.

#### ENG-V03 · `too_many_nodes`

No máximo `maxNodes` nós (padrão 50). Aponta o primeiro nó excedente. Com o padrão: 50 aceitos, 51 recusados. Exemplo com `maxNodes = 2`:

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } },
		{ "id": "b", "type": "transform", "config": { "mapping": { "k": { "value": 2 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }, { "id": "e2", "source": "a", "target": "b" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V03", "code": "too_many_nodes", "nodeId": "b" }] }
```

#### ENG-V04 · `too_many_edges`

No máximo `maxEdges` conexões (padrão 100). Aponta a primeira excedente. Exemplo com `maxEdges = 1`:

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } },
		{ "id": "b", "type": "transform", "config": { "mapping": { "k": { "value": 2 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }, { "id": "e2", "source": "a", "target": "b" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V04", "code": "too_many_edges", "edgeId": "e2" }] }
```

#### ENG-V05 · `node_invalid`

Nó fora do formato de ENG-G02 (campo ausente, extra, tipo errado ou ID inválido). Sem `id` utilizável, usa só `pointer`.

```json
{
	"schemaVersion": 1,
	"nodes": [{ "id": "t", "type": "manual_trigger", "config": {} }, { "id": "a", "type": "transform" }],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V05", "code": "node_invalid", "nodeId": "a", "pointer": "/nodes/1" }] }
```

#### ENG-V06 · `edge_invalid`

Conexão com campo ausente, extra, tipo errado ou ID inválido. O valor de `sourceOutput` é tratado em V17 e V18.

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a", "label": "x" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V06", "code": "edge_invalid", "edgeId": "e1", "pointer": "/edges/0" }] }
```

#### ENG-V07 · `duplicate_node_id`

Um erro por repetição a partir da segunda.

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 2 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V07", "code": "duplicate_node_id", "nodeId": "a", "pointer": "/nodes/2" }] }
```

#### ENG-V08 · `duplicate_edge_id`

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } },
		{ "id": "b", "type": "transform", "config": { "mapping": { "k": { "value": 2 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }, { "id": "e1", "source": "a", "target": "b" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V08", "code": "duplicate_edge_id", "edgeId": "e1", "pointer": "/edges/1" }] }
```

#### ENG-V09 · `unknown_node_type`

```json
{
	"schemaVersion": 1,
	"nodes": [{ "id": "t", "type": "manual_trigger", "config": {} }, { "id": "x", "type": "http", "config": {} }],
	"edges": [{ "id": "e1", "source": "t", "target": "x" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V09", "code": "unknown_node_type", "nodeId": "x" }] }
```

#### ENG-V10 · `edge_node_not_found`

`source` ou `target` não corresponde a nenhum nó.

```json
{
	"schemaVersion": 1,
	"nodes": [{ "id": "t", "type": "manual_trigger", "config": {} }],
	"edges": [{ "id": "e1", "source": "t", "target": "ghost" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V10", "code": "edge_node_not_found", "edgeId": "e1" }] }
```

#### ENG-V11 · `trigger_config_invalid`

```json
{ "schemaVersion": 1, "nodes": [{ "id": "t", "type": "manual_trigger", "config": { "cron": "* * * * *" } }], "edges": [] }
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V11", "code": "trigger_config_invalid", "nodeId": "t" }] }
```

#### ENG-V12 · `condition_config_invalid`

Forma fora da seção 1, caminho com sintaxe inválida, operador desconhecido, `value` ausente ou de tipo não aceito, `all`/`any` vazio, com mais de 20 cláusulas ou aninhado.

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "c", "type": "condition", "config": { "path": "order.total_cents", "operator": ">", "value": "500" } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "c" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V12", "code": "condition_config_invalid", "nodeId": "c" }] }
```

#### ENG-V13 · `transform_config_invalid`

Forma fora da seção 1, inclusive texto solto no lugar de `{ "path" }` ou `{ "value" }`, campo com os dois, caminho ou nome de campo inválido.

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "orderId": "order.id" } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V13", "code": "transform_config_invalid", "nodeId": "a" }] }
```

#### ENG-V14 · `fault_injection_config_invalid`

`config` com algo além de `fail_first_n_attempts`, ou valor cujo token não seja um inteiro de 0 a 100 sem fração nem expoente: o texto deve casar `^(0|[1-9][0-9]?|100)$`, o que recusa também `-0` (ENG-L04).

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "f", "type": "fault_injection", "config": { "fail_first_n_attempts": 100.0000000000000001 } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "f" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V14", "code": "fault_injection_config_invalid", "nodeId": "f" }] }
```

Variantes: `-1`, `-0`, `1.5`, `2.0`, `2e0` e `101` → o mesmo erro; `0` e `100` → aceitos.

#### ENG-V15 · `fault_injection_disabled`

Com `faultInjectionEnabled = false`, um erro por nó `fault_injection`, em qualquer ramo.

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "f", "type": "fault_injection", "config": { "fail_first_n_attempts": 2 } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "f" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V15", "code": "fault_injection_disabled", "nodeId": "f" }] }
```

#### ENG-V16 · `node_config_too_large`

`config` com no máximo `maxNodeConfigBytes` (padrão 8 KB: 8.192 aceitos, 8.193 recusados). Exemplo com `maxNodeConfigBytes = 32` (a configuração de `a` tem 41 bytes):

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "priority": { "value": "high" } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V16", "code": "node_config_too_large", "nodeId": "a" }] }
```

#### ENG-V17 · `condition_output_invalid`

Conexão que sai de `condition` sem `sourceOutput` ou com valor diferente das strings `"true"` e `"false"`.

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "c", "type": "condition", "config": { "path": "a", "operator": "exists", "value": true } },
		{ "id": "x", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "c" }, { "id": "e2", "source": "c", "target": "x", "sourceOutput": "yes" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V17", "code": "condition_output_invalid", "edgeId": "e2" }] }
```

#### ENG-V18 · `unexpected_source_output`

`sourceOutput` em conexão cuja origem não é `condition`.

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a", "sourceOutput": "true" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V18", "code": "unexpected_source_output", "edgeId": "e1" }] }
```

#### ENG-V19 · `output_already_connected`

Segunda conexão (ou posterior) com o mesmo par `source` e `sourceOutput`.

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } },
		{ "id": "b", "type": "transform", "config": { "mapping": { "k": { "value": 2 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }, { "id": "e2", "source": "t", "target": "b" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V19", "code": "output_already_connected", "nodeId": "t", "edgeId": "e2" }] }
```

**Raiz** (V20–V22): raiz é um nó sem conexão de entrada; a única válida é um `manual_trigger`.

#### ENG-V20 · `root_missing`

Nenhum nó sem entrada. Havendo exatamente um gatilho, aponta o gatilho e a primeira conexão que entra nele; senão (inclusive `nodes: []`), usa `pointer: "/nodes"`.

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }, { "id": "e2", "source": "a", "target": "t" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [
		{ "ruleId": "ENG-V20", "code": "root_missing", "nodeId": "t", "edgeId": "e2" },
		{ "ruleId": "ENG-V24", "code": "graph_cycle", "nodeId": "t", "edgeId": "e2" }
	] }
```

Variante: `{ "schemaVersion": 1, "nodes": [], "edges": [] }` → um único erro `{ "ruleId": "ENG-V20", "code": "root_missing", "pointer": "/nodes" }`.

#### ENG-V21 · `root_not_manual_trigger`

Há raiz, mas não há gatilho ou o único gatilho tem entrada. Um erro por raiz.

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "c", "type": "condition", "config": { "path": "a", "operator": "exists", "value": true } },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } }
	],
	"edges": [{ "id": "e1", "source": "c", "target": "a", "sourceOutput": "true" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V21", "code": "root_not_manual_trigger", "nodeId": "c" }] }
```

#### ENG-V22 · `multiple_roots`

Mais de um `manual_trigger`; um erro a partir do segundo. Um nó sem entrada que não é gatilho, havendo um gatilho válido, é reportado só como V25.

```json
{
	"schemaVersion": 1,
	"nodes": [{ "id": "t", "type": "manual_trigger", "config": {} }, { "id": "t2", "type": "manual_trigger", "config": {} }],
	"edges": []
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V22", "code": "multiple_roots", "nodeId": "t2" }] }
```

#### ENG-V23 · `join_not_allowed`

Nó com mais de uma entrada. Um erro por nó; `edgeId` é a segunda entrada.

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "c", "type": "condition", "config": { "path": "a", "operator": "exists", "value": true } },
		{ "id": "x", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "c" },
		{ "id": "e2", "source": "c", "target": "x", "sourceOutput": "true" },
		{ "id": "e3", "source": "c", "target": "x", "sourceOutput": "false" }
	]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V23", "code": "join_not_allowed", "nodeId": "x", "edgeId": "e3" }] }
```

#### ENG-V24 · `graph_cycle`

Um erro por componente fortemente conexo com 2 ou mais nós, ou com laço no próprio nó. `edgeId` é a conexão interna ao ciclo que aparece por último em `edges`; `nodeId` é o destino dela.

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } },
		{ "id": "b", "type": "transform", "config": { "mapping": { "k": { "value": 2 } } } }
	],
	"edges": [{ "id": "e1", "source": "a", "target": "b" }, { "id": "e2", "source": "b", "target": "a" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V24", "code": "graph_cycle", "nodeId": "a", "edgeId": "e2" }] }
```

#### ENG-V25 · `unreachable_node`

Havendo exatamente um gatilho, e sem entrada, todo nó deve ser alcançável a partir dele. Nós que fazem parte de um ciclo não repetem o erro aqui.

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } }
	],
	"edges": []
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V25", "code": "unreachable_node", "nodeId": "a" }] }
```

#### ENG-V26 · `step_reference_invalid`

`$steps.<id>` só pode apontar um ancestral do nó (nunca ele mesmo, outro ramo ou um ID inexistente). Um erro por nó que contém referência inválida.

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "c", "type": "condition", "config": { "path": "a", "operator": "exists", "value": true } },
		{ "id": "x", "type": "transform", "config": { "mapping": { "k": { "path": "$steps.y.k" } } } },
		{ "id": "y", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "c" },
		{ "id": "e2", "source": "c", "target": "x", "sourceOutput": "true" },
		{ "id": "e3", "source": "c", "target": "y", "sourceOutput": "false" }
	]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V26", "code": "step_reference_invalid", "nodeId": "x" }] }
```

#### ENG-V27 · `literal_unicode_invalid`

Literal (`value` de condição ou de campo de transformação) com U+0000 ou surrogate isolado em qualquer string ou chave, em qualquer profundidade. Um erro por nó. São aceitos um par de surrogates válido (`"\ud83d\ude00"`) e o texto de seis caracteres escrito como `"\\u0000"`.

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": "x\u0000y" } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V27", "code": "literal_unicode_invalid", "nodeId": "a" }] }
```

Variante: trocar o literal por `"\ud800"` → mesmo erro.

#### ENG-V28 · `literal_integer_unsafe`

Literal com número cujo valor decimal exato tem módulo maior que 2^53 − 1 (9007199254740991), inteiro ou não, em qualquer profundidade. Decide sobre o token guardado pelo leitor (ENG-L04), **antes** da conversão para `Number`: comparar o `Number` convertido não basta, porque `9007199254740991.1` vira `9007199254740991`. A comparação é exata e não expande expoentes grandes em memória. Um erro por nó. Também vale ao salvar o rascunho (ENG-P19).

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "c", "type": "condition", "config": { "path": "order.total_cents", "operator": ">", "value": 9007199254740991.1 } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "c" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V28", "code": "literal_integer_unsafe", "nodeId": "c" }] }
```

Variantes do mesmo grafo, trocando o texto de `value`:

- `9007199254740991` e `-9007199254740991` → aceitos;
- `9007199254740991.1`, `9.007199254740992e15`, `-9007199254740992` e `1e400` → o erro acima.

#### ENG-V29 · `node_config_too_deep`

Literal acima do limite de profundidade: 31 no `value` de campo de transformação; 32 no `value` de cláusula. Um erro por nó. Roda depois do leitor, que já limitou o grafo inteiro a 38 níveis (ENG-L02), de modo que nenhuma `config` passa de 35. Com o limite de 31, um campo literal não leva a saída acima de 32. Também vale ao salvar o rascunho (ENG-P19). No exemplo, o literal de transformação tem 32 arrays aninhados:

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": [[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]] } } } }
	],
	"edges": [{ "id": "e1", "source": "t", "target": "a" }]
}
```

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [{ "ruleId": "ENG-V29", "code": "node_config_too_deep", "nodeId": "a" }] }
```

Variantes:

- o mesmo literal com 31 arrays (`[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]`) → publicação aceita e execução `succeeded`, com saída de profundidade 32;
- o mesmo literal com 33 arrays leva o grafo a 39 níveis: o leitor recusa (ENG-P20), sem chegar à V29;
- condição de cláusula única com `value` de 33 arrays → V29; com 32 → V12, porque o valor não é escalar (dentro de `all` ou `any`, 33 arrays já passam de 38 níveis → ENG-P20);
- gatilho com `config` `{ "x": A }`: `A` com 34 arrays (grafo com 38 níveis) → V11; com 35 (39) → ENG-P20.

## 3. Semântica da condição

Base: plano §4.3 e §4.4 (leitura e saída das etapas).

Input dos exemplos, salvo indicação:

```json
{
	"order": { "id": "ord_001", "total_cents": 50001, "coupon": null, "items": [{ "sku": "A1" }] },
	"customer": { "tags": ["vip", "br"], "name": "Cliente Teste", "code": "50001" }
}
```

### Caminhos

| ID      | Regra                                                                                                                                                                                    | Exemplo → resultado esperado                                                                                                                                   |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ENG-C01 | Caminho sem prefixo resolve contra o input original: segmentos `[A-Za-z0-9_-]+` separados por `.`. Chaves com ponto, espaço ou acento não são endereçáveis.                              | `order.total_cents` → 50001; `order..id`, `order.items[0]` e `$.order` → ENG-V12 (ou V13).                                                                     |
| ENG-C02 | Em objeto, o segmento lê só propriedade própria. Em array, só índice decimal sem zero à esquerda. Qualquer outro caso é **ausente**.                                                     | `order.items.0.sku` → `"A1"`; `order.constructor`, `order.items.length`, `order.items.01`, `order.id.x` e `order.items.5` → ausente.                           |
| ENG-C03 | `null` é um valor presente, diferente de ausente.                                                                                                                                        | `order.coupon` → presente (`null`); `order.discount` → ausente.                                                                                                |
| ENG-C04 | Saída de etapa anterior usa `$steps.<nodeId>[.segmentos]`. O `$` não é válido em segmento, então não colide com chaves do input. Só ancestrais (V26). Vale em `condition` e `transform`. | Após a condição `c` verdadeira, `$steps.c.result` → `true`; `$steps.t` → `{}`; `$steps.t.x` → ausente; `steps.c.result` lê a chave `steps` do input → ausente. |

### Operadores

Não há conversão de tipos, e a avaliação nunca falha em execução. Tipos: string, número, booleano, null, array e objeto.

| ID      | Operador e `value` aceito | Resultado com caminho presente                                                                                                                | Exemplos → resultado                                                                                                                                                                              |
| ------- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ENG-C05 | `==`; escalar             | `true` só com o mesmo tipo e o mesmo valor; array e objeto nunca são iguais a um escalar.                                                     | `order.total_cents == 50001` → `true`; `customer.code == 50001` → `false`; `order.coupon == null` → `true`; `order.items == null` → `false`.                                                      |
| ENG-C06 | `!=`; escalar             | Negação de `==`; tipos diferentes dão `true`.                                                                                                 | `customer.code != 50001` → `true`; `order.coupon != null` → `false`; `order.items != "x"` → `true`.                                                                                               |
| ENG-C07 | `>`; número               | `true` só se o valor lido é número e maior.                                                                                                   | `order.total_cents > 50000` → `true`; com 50000 → `false`; `customer.code > 0` → `false`; `order.coupon > -1` → `false`.                                                                          |
| ENG-C08 | `>=`; número              | Idem, maior ou igual.                                                                                                                         | `order.total_cents >= 50001` → `true`; `customer.code >= 0` → `false`.                                                                                                                            |
| ENG-C09 | `<`; número               | Idem, menor.                                                                                                                                  | `order.total_cents < 50001` → `false`; `order.coupon < 1` → `false`.                                                                                                                              |
| ENG-C10 | `<=`; número              | Idem, menor ou igual.                                                                                                                         | `order.total_cents <= 50001` → `true`; `customer.tags <= 9` → `false`.                                                                                                                            |
| ENG-C11 | `contains`; escalar       | String: `value` string é substring (diferencia maiúsculas; `""` está contida). Array: algum elemento é `==` a `value`. Outros casos: `false`. | `customer.name contains "Teste"` → `true`; `"teste"` → `false`; `customer.tags contains "vip"` → `true`; `"vi"` → `false`; `customer.code contains 5` → `false`; `order contains "id"` → `false`. |
| ENG-C12 | `exists`; booleano        | `result = (presente == value)`.                                                                                                               | `order.coupon exists true` → `true`; `order.discount exists true` → `false`; `order.discount exists false` → `true`.                                                                              |
| ENG-C13 | Caminho ausente           | Todo operador dá `false`, inclusive `!=`; única exceção: `exists` com `value: false`.                                                         | `order.discount != 10` → `false`; `order.discount == null` → `false`; `order.discount < 1` → `false`.                                                                                             |

### Combinação e resultado

| ID      | Regra                                                                                                                 | Exemplo → resultado esperado                                                          |
| ------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| ENG-C14 | `all` é `true` só se todas as cláusulas são `true`.                                                                   | `{ "all": [total_cents > 50000, tags contains "x"] }` → `false`.                      |
| ENG-C15 | `any` é `true` se ao menos uma cláusula é `true`.                                                                     | `{ "any": [total_cents > 50000, tags contains "x"] }` → `true`.                       |
| ENG-C16 | Só um nível: cláusulas não contêm `all` nem `any`, e a configuração não combina os dois.                              | `{ "all": [{ "any": [] }] }` → ENG-V12.                                               |
| ENG-C17 | A etapa termina `succeeded` com saída `{ "result": boolean }`, também quando é `false`; segue a conexão do resultado. | G1 com 50000 → `{ "result": false }`, `set_priority` `skipped`, execução `succeeded`. |

## 4. Semântica da transformação

Base: plano §4.3 e §4.4; PRD §5. Usa o input da seção 3.

| ID      | Regra                                                                                                                                                                                                                                                                                                                                                                              | Exemplo → resultado esperado                                                                                                                                                                                                                                                              |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ENG-T01 | A chave decide: `{ "path": p }` é caminho (ENG-C01 a C04); `{ "value": v }` é literal.                                                                                                                                                                                                                                                                                             | `{ "a": { "path": "order.id" }, "b": { "value": "order.id" } }` → `{ "a": "ord_001", "b": "order.id" }`.                                                                                                                                                                                  |
| ENG-T02 | Literal é qualquer JSON, copiado como está, sem interpolação nem avaliação interna.                                                                                                                                                                                                                                                                                                | `{ "a": { "value": { "path": "order.id" } } }` → `{ "a": { "path": "order.id" } }`.                                                                                                                                                                                                       |
| ENG-T03 | `path` copia o valor inteiro, preservando o tipo, inclusive `null`, array e objeto.                                                                                                                                                                                                                                                                                                | `{ "i": { "path": "order.items" }, "c": { "path": "order.coupon" } }` → `{ "i": [{ "sku": "A1" }], "c": null }`.                                                                                                                                                                          |
| ENG-T04 | Caminho ausente falha a etapa com `transform_path_missing`, sem retentativa e sem saída parcial; o erro informa campo e caminho, nunca valores do input.                                                                                                                                                                                                                           | `{ "a": { "path": "order.id" }, "d": { "path": "order.discount" } }` → etapa `failed`, 1 tentativa, saída `null`, execução `failed`.                                                                                                                                                      |
| ENG-T05 | A saída contém só os campos do mapeamento; o input não é mesclado. Chaves de saída são planas.                                                                                                                                                                                                                                                                                     | `{ "orderId": { "path": "order.id" } }` → exatamente `{ "orderId": "ord_001" }`.                                                                                                                                                                                                          |
| ENG-T06 | Saída de até 64 KB (65.536 bytes). Acima disso: `output_too_large`, sem retentativa, nada da saída é gravado.                                                                                                                                                                                                                                                                      | Mapeamento `{ "blob": { "path": "blob" } }`: input `blob` com 65.525 letras `a` → 65.536 bytes, `succeeded`; com 65.526 → 65.537, etapa e execução `failed`.                                                                                                                              |
| ENG-T07 | O limite conta bytes, não caracteres.                                                                                                                                                                                                                                                                                                                                              | Mesmo mapeamento, `blob` com 32.763 letras `é` → 65.537 bytes → `output_too_large`.                                                                                                                                                                                                       |
| ENG-T08 | Antes de gravar, a saída é verificada: U+0000 ou surrogate isolado em string ou chave falha a etapa com `output_unicode_invalid`, sem retentativa, nada gravado. É uma defesa além de ENG-V27 e ENG-P10. A ordem das checagens da saída é T09, T06 e esta, parando na primeira falha.                                                                                              | Teste do motor puro (sem a API): mapeamento `{ "k": { "path": "note" } }` com input `{ "note": "x\u0000y" }` → `output_unicode_invalid`, saída `null`.                                                                                                                                    |
| ENG-T09 | Saída com profundidade maior que 32 falha a etapa com `output_too_deep`, sem retentativa, nada gravado. É a primeira checagem da saída: iterativa, dentro da thread da etapa (ENG-J16), antes de serializar ou devolver o resultado. Só a cópia de uma saída inteira (`$steps.<nodeId>` sem segmentos) pode passar do limite; ela é aceita na publicação e controlada apenas aqui. | Transformações `a` e `b` em sequência: `a` com `{ "k": { "value": L } }`, `L` com 31 arrays aninhados → saída com profundidade 32, `succeeded`; `b` com `{ "k": { "path": "$steps.a" } }` → saída com profundidade 33, etapa `b` e execução `failed` com `output_too_deep` e 1 tentativa. |

## 5. Estados da execução e da etapa

Base: plano §4.3, §4.4 e §5.11.

- Execução: `queued`, `running`, `succeeded`, `failed`.
- Etapa: os mesmos, mais `skipped`.
- `canceled` é reservado: nenhum ator grava esse estado no MVP.
- Terminais: `succeeded`, `failed` e, na etapa, `skipped`.
- Atores: **API** (disparo e reprocessamento), **worker** e **retenção** (rotina agendada no processo do worker).

| ID      | Entidade e transição                                                                                     | Ator       | Condição                                                                                                  | Exemplo → resultado esperado                                                                                            |
| ------- | -------------------------------------------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| ENG-S01 | execução: nova → `queued`                                                                                | API        | disparo ou reprocessamento aceito                                                                         | Disparar G1 sem worker ativo → execução `queued`.                                                                       |
| ENG-S02 | etapa: nova → `queued`                                                                                   | API        | uma etapa por nó, na mesma transação de S01                                                               | Idem → 3 etapas `queued` e 1 job (`t`).                                                                                 |
| ENG-S03 | execução: `queued` → `running`                                                                           | worker     | primeira captura                                                                                          | Capturar o job de `t` → `running`.                                                                                      |
| ENG-S04 | etapa: `queued` → `running`                                                                              | worker     | captura do job                                                                                            | Idem → etapa `t` `running`, tentativa 1.                                                                                |
| ENG-S05 | etapa: `running` → `succeeded`                                                                           | worker     | conclusão válida (ENG-J06)                                                                                | `t` conclui → `succeeded`, saída `{}`.                                                                                  |
| ENG-S06 | etapa: `running` → `queued`                                                                              | worker     | erro com retentativa e tentativa menor que 4                                                              | `flaky`, tentativa 1 com `n = 2` → `queued`, `run_at` futuro; execução segue `running`.                                 |
| ENG-S07 | etapa: `running` → `running`                                                                             | worker     | recaptura após lease expirado (ENG-J13)                                                                   | Tentativa 1 `abandoned`, tentativa 2 `running`.                                                                         |
| ENG-S08 | etapa: `running` → `failed`                                                                              | worker     | erro sem retentativa, falha da 4ª tentativa ou tentativas esgotadas                                       | `n = 5`, tentativa 4 → `failed`, `fault_injected`.                                                                      |
| ENG-S09 | etapa: `queued` → `skipped` (`branch_not_taken`)                                                         | worker     | a condição conclui: toda a subárvore das saídas não escolhidas, na mesma transação, sem job nem tentativa | G3 com resultado `false` → `high` e `summary` `skipped`; `normal` segue.                                                |
| ENG-S10 | etapa: `queued` → `skipped` (`upstream_failed`)                                                          | worker     | falha terminal de um ancestral, na mesma transação                                                        | G2 com `n = 5` → `after` `skipped`.                                                                                     |
| ENG-S11 | execução: `running` → `succeeded`                                                                        | worker     | etapa concluída sem sucessor; nenhuma etapa não terminal                                                  | G1 com 50000 → `succeeded` na conclusão da condição, `finished_at` preenchido.                                          |
| ENG-S12 | execução: `running` → `failed`                                                                           | worker     | qualquer etapa passa a `failed`                                                                           | G2 com `n = 5` → `failed`, `finished_at` preenchido.                                                                    |
| ENG-S13 | execução terminal → removida (com jobs, etapas e tentativas)                                             | retenção   | `finished_at` anterior ao prazo e linha não travada (ENG-R08)                                             | Prazo de 30 dias: `succeeded` há 31 dias é removida; `running` há 31 dias permanece.                                    |
| ENG-S14 | Qualquer outra transição é rejeitada pelo motor com `invalid_transition`.                                | motor      | estado terminal, atalho ou `canceled`                                                                     | `succeeded → running`, `queued → succeeded`, `skipped → queued` e `running → canceled` → rejeitadas, estado inalterado. |
| ENG-S15 | Execução terminal não tem etapa nem job não terminal; execução ativa tem exatamente um job não terminal. | invariante | após cada transação confirmada                                                                            | Verificar depois de cada passo de G2: ativa → 1 job `queued` ou `running`; terminal → 0.                                |

## 6. Jobs

Base: plano §4.4, §6 e §8.

Job (conceitual): execução, nó, `status` (`queued`, `running`, `succeeded`, `failed`), `run_at`, `attempt_count`, `lease_token`, `locked_until`. Tentativa: número, `status` (`running`, `succeeded`, `failed`, `abandoned`), `error_code`, início e fim.

Consulta de captura (referência):

```sql
SELECT id FROM jobs
WHERE (status = 'queued' AND run_at <= clock_timestamp())
	OR (status = 'running' AND locked_until <= clock_timestamp())
ORDER BY run_at, id
FOR UPDATE SKIP LOCKED
LIMIT 1;
```

| ID      | Regra                                                                                                                                                                                                                                                                                                               | Exemplo → resultado esperado                                                                                                                                                                                                                                                                     |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ENG-J01 | Um job por etapa executada, com unicidade (execução, nó). Retentativas reutilizam o job. Etapa `skipped` não tem job.                                                                                                                                                                                               | G2 com `n = 2` → 3 jobs; o de `flaky` termina com `attempt_count = 3`.                                                                                                                                                                                                                           |
| ENG-J02 | Execução, etapas e o primeiro job (o do gatilho) são gravados na mesma transação.                                                                                                                                                                                                                                   | Forçar erro ao inserir o job → nenhuma execução nem etapa persiste.                                                                                                                                                                                                                              |
| ENG-J03 | É capturável o job `queued` com `run_at` vencido ou `running` com `locked_until <= clock_timestamp()`. Linhas travadas são puladas.                                                                                                                                                                                 | Job com `run_at` daqui a 2 s não é capturado; dois workers e um job → só um o captura.                                                                                                                                                                                                           |
| ENG-J04 | A captura, numa transação, gera `lease_token` novo, define `locked_until = clock_timestamp() + 30 s`, incrementa `attempt_count`, cria a tentativa e aplica S03, S04 ou S07. A etapa executa fora dessa transação.                                                                                                  | Capturar duas vezes (após expirar) → tokens diferentes, `attempt_count = 2`.                                                                                                                                                                                                                     |
| ENG-J05 | Enquanto a etapa executa, o loop principal do worker (ENG-J16) faz heartbeat a cada 5 s, que renova `locked_until` para o relógio lido na transação + 30 s, sob ENG-J06. Heartbeat rejeitado faz o worker abandonar o resultado.                                                                                    | Heartbeat com `ts` lido → `locked_until = ts + 30 s`; `attempt_count` não muda.                                                                                                                                                                                                                  |
| ENG-J06 | Fencing: heartbeat, conclusão, retentativa e falha só têm efeito se, numa transação que trava o job (`SELECT ... FOR UPDATE`) e **depois** lê `clock_timestamp()`, o job estiver `running`, com o mesmo `lease_token` e `locked_until` estritamente maior. Senão, nada é gravado.                                   | (a) A pausa, lease expira, B conclui, A tenta → sem efeito. (b) Expira sem recaptura, A tenta renovar ou concluir → sem efeito; job capturável. (c) A transação abre antes do vencimento e valida depois → sem efeito.                                                                           |
| ENG-J07 | A conclusão com sucesso grava, numa só transação: tentativa, job, saída e estado da etapa, `skipped` (S09), job sucessor ou término da execução. O sucessor tem `run_at` imediato e `attempt_count = 0`.                                                                                                            | Forçar erro ao inserir o sucessor → etapa continua `running`, sem saída; após o lease, é retomada.                                                                                                                                                                                               |
| ENG-J08 | Sucessores são únicos por (execução, nó); a duplicata é recusada pela constraint.                                                                                                                                                                                                                                   | Inserir um segundo job para o mesmo nó da execução → violação de unicidade; contagem inalterada.                                                                                                                                                                                                 |
| ENG-J09 | Erros com retentativa: `fault_injected`, `step_timeout`, `step_internal_error` (exceção inesperada). Sem retentativa: `fault_injection_disabled`, `transform_path_missing`, `output_too_large`, `output_unicode_invalid`, `output_too_deep`.                                                                        | `output_too_large` na tentativa 1 → `failed` imediato; `step_internal_error` na tentativa 1 → `queued`.                                                                                                                                                                                          |
| ENG-J10 | Após falha com retentativa na tentativa `k` (1 a 3), `run_at = ts + 2^k s × j`, com `j` uniforme em [0,8; 1,2] e `ts` o relógio lido na transação (também grava o fim da tentativa).                                                                                                                                | Janelas: k=1 → 1,6–2,4 s; k=2 → 3,2–4,8 s; k=3 → 6,4–9,6 s. Fonte aleatória fixa em 1,0 → exatamente 2, 4 e 8 s.                                                                                                                                                                                 |
| ENG-J11 | No máximo 4 tentativas (1 inicial + 3 retentativas). Falha na 4ª é terminal: job, etapa e execução `failed` (S08, S10, S12) na mesma transação.                                                                                                                                                                     | `n = 5` → 4 tentativas, nenhuma 5ª; esperas nominais somam 14 s (janela 11,2–16,8 s).                                                                                                                                                                                                            |
| ENG-J12 | Timeout de 10 s por tentativa, medido pelo loop principal desde o envio da etapa à thread. Atingidos 10.000 ms sem resultado, o loop encerra a thread (`terminate`) e registra `step_timeout` sob ENG-J06, com o lease ainda válido (10 s < 30 s). Resultado processado com 10.000 ms ou mais é descartado.         | Executor de teste e relógio injetado, tentativa 1: resultado aos 9.999 ms → aceito; sem resultado aos 10.000 ms → thread encerrada, `step_timeout`, sem saída, `run_at` 1,6–2,4 s à frente.                                                                                                      |
| ENG-J13 | Retomada: ao recapturar um job `running` expirado, a tentativa anterior vira `abandoned` (`lease_expired`) e uma nova começa, sem backoff adicional. Tentativas abandonadas contam no limite de 4.                                                                                                                  | Matar o worker na tentativa 1 → após o lease, tentativa 2 conclui; histórico: `abandoned`, `succeeded`.                                                                                                                                                                                          |
| ENG-J14 | Se o job expirado já tem `attempt_count = 4`, a captura não executa, não incrementa o contador nem cria tentativa: com a linha travada, a própria transação de captura marca a 4ª `abandoned` e aplica a falha terminal com `step_attempts_exhausted`.                                                              | Matar o worker na 4ª tentativa → após o lease, execução `failed`, 4 tentativas, executor não chamado.                                                                                                                                                                                            |
| ENG-J15 | A execução da etapa é idempotente: função da versão, do input, das saídas dos ancestrais, do número da tentativa e da configuração do motor, sem efeitos externos. Só a transação de J07 publica resultado. Não há promessa de exactly-once.                                                                        | Executar duas vezes a mesma etapa com os mesmos argumentos → saídas idênticas e nenhuma escrita pelo motor.                                                                                                                                                                                      |
| ENG-J16 | Cada etapa executa em um `worker_thread` do Node, separado do loop principal, que cuida do heartbeat, do prazo e da gravação no banco. Código síncrono na etapa não atrasa o heartbeat nem o timeout.                                                                                                               | Etapa de teste síncrona que ocupa 31 s: heartbeat aos 5 s renova o lease; aos 10 s a thread é encerrada e a tentativa fica `failed` com `step_timeout` (não `abandoned`), sem perda do lease; o job volta a `queued`; não há outra captura enquanto estava `running`, e nada é gravado aos 31 s. |
| ENG-J17 | Se o lease já estiver perdido quando o loop principal tentar registrar o resultado ou o `step_timeout` (processo suspenso, banco indisponível), o fencing prevalece: nada é gravado, a thread é encerrada se ainda existir e a tentativa segue `running` até a recaptura, que a marca `abandoned` (J13; J14 na 4ª). | Suspender o processo inteiro logo após a captura, por 31 s: ao voltar, o registro de `step_timeout` não grava nada; a recaptura marca a tentativa 1 `abandoned` (`lease_expired`) e inicia a 2. O mesmo na tentativa 4 → execução `failed` com `step_attempts_exhausted`.                        |

## 7. `fault_injection`

Base: plano §4.2; PRD §6.

| ID      | Regra                                                                                                                                                                                                                                               | Exemplo → resultado esperado                                                                                                                    |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| ENG-F01 | A flag só está ligada quando `FLOWOPS_ENABLE_FAULT_INJECTION` é exatamente `true`. API e worker leem cada um o próprio ambiente.                                                                                                                    | Ausente, `1`, `TRUE` ou `false` → desligada; `true` → ligada.                                                                                   |
| ENG-F02 | Com a flag ligada, a tentativa `k` (o `attempt_count` persistido) falha com `fault_injected` se `k <= n`; senão tem sucesso, com saída `{}`.                                                                                                        | `n = 0` → sucesso na 1ª; `n = 2` → falha, falha, sucesso; `n = 3` → sucesso na 4ª; `n >= 4` → falha terminal.                                   |
| ENG-F03 | O contador não depende de memória do worker; tentativas abandonadas também contam; cada execução nova começa em 1.                                                                                                                                  | `n = 1`, worker morre na tentativa 1 → a tentativa 2, em outro worker, tem sucesso. Reprocessar o caso `n = 5` → falha de novo em 4 tentativas. |
| ENG-F04 | Flag desligada na publicação: recusa (ENG-V15), sem criar versão.                                                                                                                                                                                   | Publicar G2 → 422, contagem de versões inalterada.                                                                                              |
| ENG-F05 | Flag desligada no disparo de versão que contém o nó (em qualquer ramo), em workflow não arquivado: 409, nada gravado (ordem em ENG-P12).                                                                                                            | Ver resposta abaixo.                                                                                                                            |
| ENG-F06 | Flag desligada no reprocessamento de execução `failed` da própria organização, em workflow não arquivado, cuja versão contém o nó: mesmo 409. Outra organização ou ID inexistente → 404 (ordem em ENG-R01).                                         | Reprocessar o caso `n = 5` → 409; o mesmo ID visto por outra organização → 404.                                                                 |
| ENG-F07 | O worker só consulta a flag ao consumir etapa `fault_injection`. Desligada: a tentativa falha na hora com `fault_injection_disabled`, sem retentativa, quaisquer que sejam `n` e o número da tentativa; execução `failed`. ENG-J14 tem precedência. | `n = 0`, job pendente, flag desligada → `flaky` `failed` na 1ª tentativa; `after` `skipped`.                                                    |
| ENG-F08 | Outros tipos rodam normalmente com a flag desligada; ramo `fault_injection` `skipped` não falha a execução.                                                                                                                                         | ENG-X07, parte B → `succeeded`.                                                                                                                 |

Resposta de ENG-F05 e ENG-F06 para G2:

```json
{ "type": "urn:flowops:problem:fault-injection-disabled", "title": "Injeção de falhas desligada", "status": 409, "detail": "A versão contém nós fault_injection.",
	"errors": [{ "code": "fault_injection_disabled", "nodeId": "flaky" }] }
```

## 8. Versões, disparo, reprocessamento e retenção

Base: plano §4.2, §4.4 e §5; PRD §6 e §7. Isolamento entre organizações segue o plano (subetapas 3.2, 3.4 e 3.6) e ENG-P22.

| ID      | Regra                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Exemplo → resultado esperado                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ENG-P01 | Publicar valida o grafo (seção 2). Inválido: nenhuma versão gravada.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Publicar o grafo de ENG-V24 → 422; contagem de versões inalterada.                                                                                                                                                                                                                                                                                                                                                                                                             |
| ENG-P02 | Publicar grafo válido cria uma versão imutável, numerada em sequência por workflow. Em toda publicação (rascunho, seed ou JSON direto; a seed segue as regras da publicação direta), o `jsonb` da versão recebe o valor normalizado que sai do leitor depois de validados os tokens, com os números já convertidos para `Number` (L04). O texto original nunca é gravado na versão. Não há edição nem exclusão de versão.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Publicar G1 duas vezes → versões 1 e 2; tentar alterar a 1 → recusado pelo banco. Rascunho com uma transformação de `mapping` `{ "k": { "value": 1e-20000 } }`: relido, traz `1e-20000`; publicado, a versão guarda `0` nesse `value`.                                                                                                                                                                                                                                         |
| ENG-P03 | Editar o rascunho não altera versões nem execuções.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Disparar a v1, mudar o limiar do rascunho para 90000 e concluir com 50001 → saída de prioridade.                                                                                                                                                                                                                                                                                                                                                                               |
| ENG-P04 | A execução fixa a versão na criação; o worker lê o grafo só dela.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Publicar a v2 com a execução da v1 `queued` → ela roda a v1.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ENG-P05 | Um `schemaVersion` novo não reescreve versões publicadas; o motor continua lendo todos os que já publicou.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Versão com `schemaVersion: 1` continua executável após qualquer publicação; no MVP, publicar `2` → ENG-V02.                                                                                                                                                                                                                                                                                                                                                                    |
| ENG-P06 | O disparo manual usa a versão publicada mais recente e grava `trigger_kind = manual` e `reprocessed_from = null`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Com v1 e v2, disparar → execução da v2 com esses valores.                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ENG-P07 | Input é qualquer valor JSON de até 256 KB (262.144 bytes) em JSON compacto, medido depois do leitor (L01); vale além do teto de transporte (P13). Acima: 413 `urn:flowops:problem:input-too-large`, nada gravado.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `{ "padding": "..." }` com 262.130 letras `a` → aceito; com 262.131 → 413, zero execuções e jobs novos.                                                                                                                                                                                                                                                                                                                                                                        |
| ENG-P08 | O rascunho guarda o desenho do canvas no campo `layout`, separado do grafo. O motor não recebe, valida nem executa `layout`; o formato dele fica para o contrato de rascunho (3.6).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Dois rascunhos com o grafo G1 e `layout` diferentes → mesmo resultado de validação e versões com grafo igual a G1. `layout` dentro do grafo → ENG-V01; `position` em um nó → ENG-V05.                                                                                                                                                                                                                                                                                          |
| ENG-P09 | Disparo de workflow arquivado: 409 `urn:flowops:problem:workflow-archived`, nada gravado. Execuções já criadas continuam (não há cancelamento no MVP, plano §5.11).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Arquivar um workflow com uma execução `queued` e disparar → 409, contagem de execuções e jobs inalterada; a execução `queued` ainda é processada até o fim.                                                                                                                                                                                                                                                                                                                    |
| ENG-P10 | Input com U+0000 ou surrogate isolado em string ou chave, em qualquer profundidade: 422 `urn:flowops:problem:input-invalid` (`input_unicode_invalid`), nada gravado.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `{ "note": "x\u0000y" }` ou `{ "note": "\ud800" }` → 422, `pointer` `/note`; `{ "note": "\ud83d\ude00" }` e `{ "note": "\\u0000" }` → aceitos.                                                                                                                                                                                                                                                                                                                                 |
| ENG-P11 | Input com número cujo valor decimal exato tem módulo maior que 9007199254740991 (2^53 − 1), inteiro ou não, em qualquer profundidade: 422 `urn:flowops:problem:input-invalid` (`input_integer_unsafe`), nada gravado. A checagem é sobre o token guardado pelo leitor (L04), como em ENG-V28.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `{ "n": 9007199254740991 }` e `{ "n": -9007199254740991 }` → aceitos; `{ "n": 9007199254740991.1 }`, `{ "n": 9.007199254740992e15 }`, `{ "n": -9007199254740992 }` e `{ "n": 1e400 }` → 422, `pointer` `/n`.                                                                                                                                                                                                                                                                   |
| ENG-P12 | Em requisição admitida pelo transporte (P13) e pelo leitor (L01 a L03, P14), o disparo verifica, nesta ordem, e para na primeira falha: workflow existe na organização da sessão (senão 404); não está arquivado (P09); tem versão publicada (P16); flag, se a versão pede (F05); tamanho do input (P07); conteúdo (P10 e P11, avaliadas juntas).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Com versão que contém `fault_injection`: arquivado, flag desligada e input acima de 256 KB → 409 `workflow-archived`. Não arquivado, flag desligada e input com U+0000 → 409 `fault-injection-disabled`. Arquivado e input com 33 níveis → 422 `input_too_deep`. Flag ligada e input acima de 256 KB com U+0000 → 413 `input-too-large`.                                                                                                                                       |
| ENG-P13 | O transporte HTTP aceita no máximo 512 KB (524.288 bytes) de corpo bruto (`bodyLimit`). O teto é aplicado antes da rota, a qualquer requisição: 413 `urn:flowops:problem:payload-too-large`, nada gravado. É a primeira checagem; nas rotas com JSON externo, vem depois o leitor (L01). A precedência de P12, P17, P19 e R01 vale só para requisições admitidas por essa camada.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `{}` precedido de 600 KB (614.400) de espaços → 413 `payload-too-large`, mesmo com workflow inexistente. `{}` precedido de 524.286 espaços → admitido; de 524.287 → 413.                                                                                                                                                                                                                                                                                                       |
| ENG-P14 | Input com profundidade maior que 32: 422 `urn:flowops:problem:input-invalid` (`input_too_deep`), nada gravado. É o leitor que recusa, durante a leitura (L02): antes de existir objeto e antes de 404, arquivamento, flag, tamanho e conteúdo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 32 arrays aninhados → aceito; 33 → 422; 200.000 (400.000 bytes) → 422 `input_too_deep`, sem estouro de pilha.                                                                                                                                                                                                                                                                                                                                                                  |
| ENG-P15 | Disparo, reprocessamento, salvamento de rascunho, publicação e arquivamento adquirem primeiro a trava na linha do workflow, filtrada pela organização (sem linha → 404), em um comando SQL próprio: `SELECT ... FOR SHARE` no disparo e no reprocessamento; `SELECT ... FOR UPDATE`, a mesma trava, ao salvar rascunho, publicar e arquivar. A última versão, no disparo e na publicação, é lida só em um comando SQL seguinte, na mesma transação: em `READ COMMITTED`, o snapshot desse comando já inclui a versão confirmada durante a espera. A trava dura até o commit, que no disparo e no reprocessamento inclui execução, etapas e primeiro job (J02).                                                                                                                                                                                                                                                                                         | Duas conexões: (a) o arquivamento confirma primeiro → o disparo, que esperava, recebe 409 `workflow-archived`, sem execução; (b) o disparo trava primeiro → o arquivamento espera, e quando o workflow aparece arquivado a execução já existe, com etapas e job; (c) a publicação da primeira versão segura `FOR UPDATE`, o disparo espera no `FOR SHARE`, a publicação confirma → o comando seguinte do disparo lê a v1 e cria a execução dela, sem `workflow-not-published`. |
| ENG-P16 | Disparo de workflow sem versão publicada: 409 `urn:flowops:problem:workflow-not-published`, nada gravado.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Workflow só com rascunho → 409 `workflow-not-published`; o mesmo workflow arquivado → 409 `workflow-archived`.                                                                                                                                                                                                                                                                                                                                                                 |
| ENG-P17 | Publicar workflow arquivado: 409 `urn:flowops:problem:workflow-archived`, nenhuma versão criada, verificado depois do leitor e do 404, antes de validar o grafo. O arquivamento é definitivo no MVP: não há operação para desarquivar.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Arquivar e publicar o grafo de ENG-V24 → 409, não 422; contagem de versões inalterada. Publicar nele um grafo com membro repetido → 422 `duplicate_member`.                                                                                                                                                                                                                                                                                                                    |
| ENG-P18 | Salvar rascunho com U+0000 ou surrogate isolado em string ou chave do grafo ou do `layout`: 422 `urn:flowops:problem:draft-invalid` (`draft_unicode_invalid`), rascunho anterior inalterado.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Salvar G1 com `layout` `{ "t": { "label": "x\u0000y" } }` → 422; reler o rascunho devolve o conteúdo anterior.                                                                                                                                                                                                                                                                                                                                                                 |
| ENG-P19 | Salvar o rascunho: depois do transporte (P13), do leitor (L01 a L03; `layout` com mais de 32 níveis → `layout_too_deep`) e da trava do workflow (P15; sem linha → 404), recusa workflow arquivado com 409 `workflow-archived`, sem gravar (decisão do tech lead em 27/11/2026: o arquivamento é definitivo, ver Q19), e só então valida a parte numérica de V02 (`schemaVersion` numérico) e de V14 (`fail_first_n_attempts` numérico, em nó `fault_injection` aprovado em V05), V29 e V28 nos nós aprovados em V05 e V09, e P18. Falha: 422 `urn:flowops:problem:draft-invalid`, rascunho anterior inalterado. As demais regras da seção 2 não impedem salvar. `graph` e `layout` são gravados e devolvidos com o texto recebido, sem normalizar valores; publicar a partir do rascunho passa esse texto pelo mesmo leitor (P21) e grava na versão o valor normalizado (P02). O `layout` é checado pela API de rascunhos; o motor não o recebe (P08). | G1 com `value` `9007199254740991.1` na condição → 422 ENG-V28; G1 com `schemaVersion` `1.0000000000000001` → ENG-V02; G2 com `fail_first_n_attempts` `100.0000000000000001` → ENG-V14. Literal de transformação com 32 arrays → ENG-V29; com 31 → salvo. `layout` com 32 níveis → salvo; com 33 → 422. Grafo incompleto com `value` `1.50` → salvo e relido como `1.50`.                                                                                                       |
| ENG-P20 | Grafo com profundidade maior que 38, no rascunho ou na publicação direta, contando partes malformadas: o leitor recusa com 422 `graph_too_deep`, nada gravado (`type` `draft-invalid` com `pointer` `/graph`, ou `invalid-graph` com `pointer` `""`). O `layout` não entra na contagem (P19).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Publicação direta com 200.000 arrays em `sourceOutput` → 422, sem estouro de pilha. Rascunho: nó com a propriedade extra `x` contendo 35 arrays aninhados (38 níveis) → salvo; com 36 (39) → 422. Gatilho com `config` `{ "x": A }`, `A` com 35 arrays → um único erro, ENG-P20.                                                                                                                                                                                               |
| ENG-P21 | Publicação pelo rascunho, em uma transação e nesta ordem: trava `FOR UPDATE` do workflow (P15; sem linha → 404); arquivamento (P17); leitura do texto do rascunho em comando SQL seguinte; leitor (L01); validação (P01); gravação da versão (P02). Texto lido antes da trava não é usado. O salvamento (P19) grava o rascunho sob a mesma trava.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Rascunho A é G1 (limiar 50000); B é G1 com limiar 90000. Duas conexões: (a) o salvamento de B trava primeiro → a publicação espera e publica B (90000); (b) a publicação de A trava primeiro → o salvamento de B espera; a versão publicada é A (50000) e o rascunho passa a ser B.                                                                                                                                                                                            |
| ENG-P22 | Nas operações por ID, recurso de outra organização e ID inexistente respondem o mesmo 404 depois que o corpo foi admitido pelo transporte (P13) e pelo leitor (L01). Corpo recusado antes disso recebe a mesma resposta (413, 400 ou 422) com ID próprio, inexistente ou de outra organização, porque a recusa não consulta o recurso. As validações do conteúdo admitido (P07, P10, P11, P19 e seção 2) vêm depois do 404.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Salvar G1 com `value` `9007199254740991.1` na condição, admitido pelo leitor: ID próprio → 422 ENG-V28; inexistente ou de outra organização → o mesmo 404. Corpos recusados: tabela abaixo.                                                                                                                                                                                                                                                                                    |
| ENG-R01 | Em requisição admitida por P13 e sob as travas de R08 e P15, o reprocessamento verifica, nesta ordem, e para na primeira falha: execução existe na organização da sessão (senão 404); está `failed` (senão 422 `urn:flowops:problem:execution-not-reprocessable`); workflow não arquivado (senão 409, R07); flag, se a versão pede (senão 409, F06).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `succeeded`, arquivado, flag desligada → 422. `failed`, arquivado, flag desligada → 409 `workflow-archived`. `failed`, não arquivado, flag desligada, versão com `fault_injection` → 409 `fault-injection-disabled`. Outra organização → 404, igual a ID inexistente.                                                                                                                                                                                                          |
| ENG-R02 | Cria execução com a mesma versão e o mesmo input, `trigger_kind = reprocess` e `reprocessed_from` = ID da origem, pela transação de ENG-J02.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Com v2 já publicada, reprocessar execução da v1 → nova execução da v1, input igual.                                                                                                                                                                                                                                                                                                                                                                                            |
| ENG-R03 | A original não muda.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Comparar execução, etapas, tentativas e jobs antes e depois → idênticos.                                                                                                                                                                                                                                                                                                                                                                                                       |
| ENG-R04 | A nova execução recomeça no gatilho, sem reaproveitar saídas ou contadores.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Reprocessar ENG-X04 → `t` executa de novo e `flaky` recomeça na tentativa 1.                                                                                                                                                                                                                                                                                                                                                                                                   |
| ENG-R05 | Reprocessar um reprocessamento liga à origem imediata. `trigger_kind` nunca muda.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | A (falhou) → B (falhou) → C: `C.reprocessed_from = B`.                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ENG-R06 | A retenção segue o plano §4.4 (só terminais, a partir de `finished_at`, uma transação, `ON DELETE SET NULL`, rascunhos e versões preservados).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | A vencida e B recente com origem A → A removida; B com `reprocessed_from = null` e `trigger_kind = reprocess`; a versão continua.                                                                                                                                                                                                                                                                                                                                              |
| ENG-R07 | Reprocessar execução `failed` de workflow arquivado: 409 `urn:flowops:problem:workflow-archived`, nada gravado.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Arquivar o workflow de ENG-X04 e reprocessar a execução → 409; nenhuma execução nova e a original inalterada.                                                                                                                                                                                                                                                                                                                                                                  |
| ENG-R08 | O reprocessamento primeiro trava o workflow (P15), localizando-o pela execução de origem filtrada pela organização, sem travá-la; em comando seguinte, na mesma transação que cria a nova execução, lê e trava a origem com `FOR KEY SHARE`. Se um dos comandos não achar linha, vale o 404 de R01. A retenção trava as candidatas com `FOR UPDATE SKIP LOCKED` e pula as travadas, que ficam para a próxima rodada. Ambos em `READ COMMITTED`; nenhuma ordem produz erro de banco nem ciclo de espera.                                                                                                                                                                                                                                                                                                                                                                                                                                                | Origem A vencida, duas conexões: (a) a retenção trava A primeiro → o reprocessamento espera em A e, confirmada a remoção, responde o 404 de R01, sem execução nova; (b) o reprocessamento trava A primeiro → a rodada pula A, B é confirmada com `reprocessed_from = A`, e a rodada seguinte remove A: B fica com `null` e `trigger_kind = reprocess`.                                                                                                                         |

Casos de ENG-P22. Em cada linha, repetir a requisição com ID próprio, ID inexistente e ID de outra organização dá três respostas iguais, e nada é gravado:

| Rota              | Corpo recusado                     | Resposta                |
| ----------------- | ---------------------------------- | ----------------------- |
| Disparo           | `{}` precedido de 524.287 espaços  | 413 `payload-too-large` |
| Disparo           | `{"n":}`                           | 400 `malformed-json`    |
| Disparo           | 33 arrays aninhados                | 422 `input_too_deep`    |
| Disparo           | `{"n":1,"n":2}`                    | 422 `duplicate_member`  |
| Publicação direta | `{`                                | 400 `malformed-json`    |
| Publicação direta | grafo com `schemaVersion` repetido | 422 `duplicate_member`  |
| Salvar rascunho   | corpo com mais de 512 KB           | 413 `payload-too-large` |
| Salvar rascunho   | grafo com 39 níveis                | 422 `graph_too_deep`    |

Resposta de ENG-P13:

```json
{ "type": "urn:flowops:problem:payload-too-large", "title": "Corpo grande demais", "status": 413, "detail": "O corpo excede 512 KB.",
	"errors": [] }
```

Resposta de ENG-P14:

```json
{ "type": "urn:flowops:problem:input-invalid", "title": "Input inválido", "status": 422, "detail": "O input contém valores não aceitos.",
	"errors": [{ "ruleId": "ENG-P14", "code": "input_too_deep", "pointer": "" }] }
```

Em ENG-P19, o leitor devolve um único erro (o do `layout` usa `ruleId` ENG-P19 e `pointer` `/layout`). Depois dele, `errors[]` lista todas as violações, na ordem de ENG-E02, cada uma com `ruleId`, `code` e `nodeId` (V14, V28, V29), `pointer` `/graph/schemaVersion` (V02) ou só os dois primeiros (P18); nó reprovado em V29 não passa por V28. Resposta para G1 com `value` `9007199254740991.1` na condição:

```json
{ "type": "urn:flowops:problem:draft-invalid", "title": "Rascunho inválido", "status": 422, "detail": "O rascunho não foi salvo.",
	"errors": [{ "ruleId": "ENG-V28", "code": "literal_integer_unsafe", "nodeId": "is_priority" }] }
```

Resposta de ENG-P09, ENG-P17 e ENG-R07:

```json
{ "type": "urn:flowops:problem:workflow-archived", "title": "Workflow arquivado", "status": 409, "detail": "O workflow está arquivado.",
	"errors": [] }
```

Em ENG-P10 e ENG-P11, `errors[]` tem um item por regra violada, apontando a primeira ocorrência em busca em profundidade; chave inválida aponta o objeto que a contém. Resposta para o input `{ "note": "x\u0000y", "n": 9007199254740992 }`:

```json
{ "type": "urn:flowops:problem:input-invalid", "title": "Input inválido", "status": 422, "detail": "O input contém valores não aceitos.",
	"errors": [
		{ "ruleId": "ENG-P10", "code": "input_unicode_invalid", "pointer": "/note" },
		{ "ruleId": "ENG-P11", "code": "input_integer_unsafe", "pointer": "/n" }
	] }
```

## 9. Exemplos de ponta a ponta

Esperas são verificadas por `run_at` menos o fim da tentativa anterior, não pelo horário em que o worker captura. `output: null` significa sem saída.

### ENG-X01 · `total_cents` 50000

G1 com `{ "order": { "id": "ord_001", "total_cents": 50000 } }`.

```json
{
	"execution": { "status": "succeeded", "trigger_kind": "manual", "reprocessed_from": null },
	"steps": {
		"t": { "status": "succeeded", "attempts": 1, "output": {} },
		"is_priority": { "status": "succeeded", "attempts": 1, "output": { "result": false } },
		"set_priority": { "status": "skipped", "skip_reason": "branch_not_taken", "attempts": 0, "output": null }
	},
	"jobs": 2
}
```

### ENG-X02 · `total_cents` 50001

G1 com `{ "order": { "id": "ord_001", "total_cents": 50001 } }`.

```json
{
	"execution": { "status": "succeeded", "trigger_kind": "manual", "reprocessed_from": null },
	"steps": {
		"t": { "status": "succeeded", "attempts": 1, "output": {} },
		"is_priority": { "status": "succeeded", "attempts": 1, "output": { "result": true } },
		"set_priority": { "status": "succeeded", "attempts": 1, "output": { "orderId": "ord_001", "priority": "high" } }
	},
	"jobs": 3
}
```

### ENG-X03 · `fault_injection` com `n = 2`

G2, input `{}`. Esperas: 1,6–2,4 s e depois 3,2–4,8 s.

```json
{
	"execution": { "status": "succeeded" },
	"steps": {
		"t": { "status": "succeeded", "attempts": 1, "output": {} },
		"flaky": { "status": "succeeded", "attempts": 3, "output": {} },
		"after": { "status": "succeeded", "attempts": 1, "output": { "status": "ok" } }
	},
	"flaky_attempts": [
		{ "number": 1, "status": "failed", "error_code": "fault_injected" },
		{ "number": 2, "status": "failed", "error_code": "fault_injected" },
		{ "number": 3, "status": "succeeded", "error_code": null }
	],
	"jobs": 3
}
```

### ENG-X04 · `fault_injection` com `n = 5`

G2 com `fail_first_n_attempts: 5`, input `{}`. Esperas: 1,6–2,4 s, 3,2–4,8 s e 6,4–9,6 s.

```json
{
	"execution": { "status": "failed" },
	"steps": {
		"t": { "status": "succeeded", "attempts": 1, "output": {} },
		"flaky": { "status": "failed", "attempts": 4, "output": null, "error_code": "fault_injected" },
		"after": { "status": "skipped", "skip_reason": "upstream_failed", "attempts": 0, "output": null }
	},
	"flaky_attempts": [
		{ "number": 1, "status": "failed", "error_code": "fault_injected" },
		{ "number": 2, "status": "failed", "error_code": "fault_injected" },
		{ "number": 3, "status": "failed", "error_code": "fault_injected" },
		{ "number": 4, "status": "failed", "error_code": "fault_injected" }
	],
	"jobs": 2
}
```

### ENG-X05 · Grafo com ciclo alcançável

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "a", "type": "transform", "config": { "mapping": { "k": { "value": 1 } } } },
		{ "id": "b", "type": "transform", "config": { "mapping": { "k": { "value": 2 } } } }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "a" },
		{ "id": "e2", "source": "a", "target": "b" },
		{ "id": "e3", "source": "b", "target": "a" }
	]
}
```

Resultado: a resposta abaixo, nenhuma versão, execução ou job criado. Um ciclo alcançável que não passa pelo gatilho implica também uma junção.

```json
{ "type": "urn:flowops:problem:invalid-graph", "title": "Grafo inválido", "status": 422, "detail": "A publicação foi recusada.",
	"errors": [
		{ "ruleId": "ENG-V23", "code": "join_not_allowed", "nodeId": "a", "edgeId": "e3" },
		{ "ruleId": "ENG-V24", "code": "graph_cycle", "nodeId": "a", "edgeId": "e3" }
	] }
```

### ENG-X06 · Input de 100 KB

G1. Input: `{"order":{"id":"ord_001","total_cents":50001},"padding":P}`, em que `P` é uma string de 102.341 letras `a`; total compacto de 102.400 bytes.

Resultado: o mesmo de ENG-X02. Além disso, a saída de `t` é `{}` e nenhuma saída de etapa contém `padding`.

### ENG-X07 · Flag desligada depois da publicação

Parte A: publicar e disparar G2 com a flag ligada, sem worker; iniciar o worker com a flag desligada.

```json
{
	"execution": { "status": "failed" },
	"steps": {
		"t": { "status": "succeeded", "attempts": 1, "output": {} },
		"flaky": { "status": "failed", "attempts": 1, "output": null, "error_code": "fault_injection_disabled" },
		"after": { "status": "skipped", "skip_reason": "upstream_failed", "attempts": 0, "output": null }
	},
	"jobs": 2
}
```

Parte B: mesmo procedimento com o grafo abaixo e input `{}` (a condição é falsa):

```json
{
	"schemaVersion": 1,
	"nodes": [
		{ "id": "t", "type": "manual_trigger", "config": {} },
		{ "id": "c", "type": "condition", "config": { "path": "use_fault", "operator": "==", "value": true } },
		{ "id": "flaky", "type": "fault_injection", "config": { "fail_first_n_attempts": 1 } }
	],
	"edges": [
		{ "id": "e1", "source": "t", "target": "c" },
		{ "id": "e2", "source": "c", "target": "flaky", "sourceOutput": "true" }
	]
}
```

```json
{
	"execution": { "status": "succeeded" },
	"steps": {
		"t": { "status": "succeeded", "attempts": 1, "output": {} },
		"c": { "status": "succeeded", "attempts": 1, "output": { "result": false } },
		"flaky": { "status": "skipped", "skip_reason": "branch_not_taken", "attempts": 0, "output": null }
	},
	"jobs": 2
}
```

Nas duas partes, um novo disparo com a flag desligada na API → 409 (ENG-F05).

### ENG-X08 · Reprocessamento

Reprocessar a execução `A` de ENG-X04 com a flag ligada → execução `B` com a mesma versão e input, `trigger_kind = reprocess`, `reprocessed_from = A`, estado final igual ao de X04 e `A` inalterada.

### ENG-X09 · Worker obsoleto

G1, input de X02. O worker A captura `set_priority` e pausa; o lease expira; B recaptura e conclui; A tenta concluir.

Resultado: execução `succeeded`; `set_priority` com 2 tentativas (`abandoned`, `succeeded`) e a saída gravada por B; 3 jobs; a transação de A não grava nada.

## 10. Decisões fechadas

| ID  | Decisão                                                                                                                                                            | Quem decidiu          | Data       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------- | ---------- |
| Q01 | Saídas anteriores por `$steps.<nodeId>.<campo>`, só de ancestrais (C04, V26).                                                                                      | Rodrigo               | 27/11/2026 |
| Q02 | Transformação usa `{ "path" }` ou `{ "value" }`; o `"<order.id>"` do PRD §5 é ilustração, não sintaxe (G06, T01).                                                  | Rodrigo               | 27/11/2026 |
| Q03 | Uma conexão por saída no MVP, sem paralelismo; revisar na 5.7 (G08, V19).                                                                                          | Rodrigo               | 27/11/2026 |
| Q04 | Condição sem coerção; ordenação só numérica; ausente é `false` até em `!=`; `exists` com booleano; `value` escalar (C05–C13).                                      | Rodrigo               | 27/11/2026 |
| Q05 | Caminho ausente falha a transformação (T04).                                                                                                                       | Rodrigo               | 27/11/2026 |
| Q06 | Etapas criadas no disparo; posteriores a uma falha viram `skipped` com `upstream_failed` (S02, S10).                                                               | Rodrigo               | 27/11/2026 |
| Q07 | Tentativa perdida por lease conta nas 4; esgotadas, falha sem executar (J13, J14).                                                                                 | Rodrigo               | 27/11/2026 |
| Q08 | Erro sem nó nem conexão usa só `pointer` (E01).                                                                                                                    | Rodrigo               | 27/11/2026 |
| Q09 | 50 nós, 100 conexões, 8 KB por `config`, 20 cláusulas, 50 campos, `fail_first_n_attempts` até 100; KB = 1.024 bytes em JSON compacto; input é qualquer valor JSON. | Rodrigo               | 27/11/2026 |
| Q10 | Só execução `failed` é reprocessada; demais estados → 422 (R01).                                                                                                   | Rodrigo               | 27/11/2026 |
| Q11 | 422 para grafo inválido, 413 para input grande, `type` em `urn:flowops:problem:*` (E01, P07).                                                                      | Tech lead             | 27/11/2026 |
| Q12 | Campo `layout` separado no rascunho, fora do grafo do motor (P08).                                                                                                 | Tech lead             | 27/11/2026 |
| Q13 | O disparo usa a versão publicada mais recente, sem seleção no MVP (P06).                                                                                           | Tech lead             | 27/11/2026 |
| Q14 | Disparo e reprocessamento de workflow arquivado → 409 `workflow-archived` (P09, R01, R07).                                                                         | Rodrigo               | 27/11/2026 |
| Q15 | Heartbeat a cada 5 s (J05).                                                                                                                                        | Tech lead             | 27/11/2026 |
| Q16 | U+0000 e surrogate isolado recusados com 422 em input e literais; saída verificada (V27, P10, T08).                                                                | Tech lead             | 27/11/2026 |
| Q17 | Números de módulo maior que 2^53 − 1 recusados no disparo e na publicação, checados no token (V28, P11).                                                           | Tech lead             | 27/11/2026 |
| Q18 | Disparo sem versão publicada → 409 `workflow-not-published` (P16).                                                                                                 | Tech lead             | 27/11/2026 |
| Q19 | Publicar workflow arquivado → 409 `workflow-archived`; arquivamento definitivo no MVP (P17).                                                                       | Decidido pelo Rodrigo | 27/11/2026 |
| Q20 | Salvar rascunho com U+0000 ou surrogate isolado → 422 (P18).                                                                                                       | Tech lead             | 27/11/2026 |
| Q21 | Salvar rascunho aplica as recusas de profundidade e de números, com 422, e limita `layout` a 32 níveis (P19, V28, V29).                                            | Tech lead             | 27/11/2026 |
| Q22 | Literal de transformação limitado a 31 níveis (V29).                                                                                                               | Tech lead             | 27/11/2026 |
| Q23 | Cópia de saída inteira por `$steps.<nodeId>` continua controlada só por ENG-T09, sem nova restrição (T09).                                                         | Tech lead             | 27/11/2026 |
| Q24 | Grafo do rascunho limitado a 38 níveis ao salvar, com 422 (P20).                                                                                                   | Tech lead             | 27/11/2026 |

Não há questões em aberto.
