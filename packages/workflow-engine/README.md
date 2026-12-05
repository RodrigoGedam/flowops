# Motor de workflows do FlowOps

## Leitor de JSON

`@flowops/workflow-engine` lê JSON externo antes das validações de negócio. `readJson` recebe texto e `readJsonBytes` recebe um `Uint8Array` que o leitor decodifica como UTF-8 estrito. As duas funções devolvem um `JsonReadResult` com a árvore (`ok: true`) ou o primeiro erro (`ok: false`).

```ts
import { readJson } from "@flowops/workflow-engine";

const text = ' { "graph": { "value": 1.50 }, "layout": {} } ';
const result = readJson(text, {
	mode: "envelope",
	defaultMaxDepth: 38,
	memberLimits: new Map([["layout", 32]]),
});

if (result.ok) {
	const { start, end } = result.node;
	const original = text.slice(start, end); // Mantém o token 1.50.
}
```

- Em modo `document`, `maxDepth` vale para o documento inteiro. Um escalar tem profundidade zero. Cada objeto ou array acrescenta um nível.
- Em modo `envelope`, cada membro do objeto raiz tem a própria contagem. `memberLimits` pode definir limites por nome decodificado. `defaultMaxDepth` vale para nomes sem limite próprio e para documentos cuja raiz é um array ou escalar.
- As duas funções exigem limites inteiros seguros a partir de zero. Um limite inválido lança `RangeError` antes da leitura do documento, inclusive para membros ausentes.
- Strings e nomes preservam escapes de substitutos UTF-16 sem par e de U+0000 como unidades de código, da mesma forma que `JSON.parse`. As validações de entrada, rascunho e literais decidem quando recusá-los (ENG-P10, P18 e V27).
- Objetos guardam `members` na ordem do texto. Cada membro tem `name` decodificado e `value` como nó. Arrays guardam `items`. Um nó numérico guarda `text` com o token exato e `value` com sua conversão para `Number`.
- `start` e `end` são índices UTF-16 na string original, com `end` exclusivo. Para trabalhar com recortes, mantenha também a string passada a `readJson`.
- `malformed` pode informar `position`. `too_deep` e `duplicate_member` informam o escopo `document` ou `member`. O `pointer` de um duplicado é relativo à raiz do escopo e segue o RFC 6901.

Na raiz do workspace, execute `pnpm --filter @flowops/workflow-engine test`. A [nota técnica da 2.1a](../../docs/technical/2.1a-leitor-json.md) detalha a leitura, os erros e as verificações.

## Validação do grafo

`validateGraph(node, options)` recebe o `JsonNode` de uma leitura bem-sucedida e aplica as cinco fases, de ENG-V01 a V29: documento, limites, nós e conexões, topologia e referências `$steps`. O sucesso cobre as fases 1 a 5, e **só ele autoriza publicar.**

```ts
import { readJson, validateGraph } from "@flowops/workflow-engine";

const text = '{"schemaVersion":1,"nodes":[{"id":"t","type":"manual_trigger","config":{}}],"edges":[]}';
const parsed = readJson(text, { mode: "document", maxDepth: 38 });
if (parsed.ok) {
	const result = validateGraph(parsed.node, { faultInjectionEnabled: false });
	// result.ok discrimina graph e errors.
}
```

- `faultInjectionEnabled` é obrigatório. Os limites `maxNodes`, `maxEdges` e `maxNodeConfigBytes` têm padrão 50, 100 e 8.192, respectivamente. Cada limite exige um inteiro seguro maior ou igual a 1. Limites inválidos lançam `RangeError`.
- `{ ok: false, errors }` devolve os erros em ordem de regra e de índice, com `ruleId`, `code`, `detail` e os campos de localização aplicáveis (`nodeId`, `edgeId`, `pointer`).
- `{ ok: true, graph }` devolve um grafo novo com `config` discriminada por `type`, com os nós e as conexões na ordem recebida. Os literais viram valores JavaScript usuais, com números convertidos para `Number` após a validação exata dos tokens.
- A topologia só é verificada sem erro em ENG-V05 a V08 e V10. As referências só são verificadas num grafo sem nenhum outro erro. Por isso, corrigir uma lista de erros pode revelar outra.
- O tipo do retorno é `GraphStructureResult`.

[Nota técnica da 2.1c](../../docs/technical/2.1c-topologia-e-referencias.md) · [Nota técnica da 2.1b2](../../docs/technical/2.1b2-configuracoes-e-literais.md)

## Conteúdo do input

`checkInputContent(node)` recebe a árvore do input e aplica ENG-P10/P11. Devolve uma lista vazia para um input válido ou um item por regra violada, com `ruleId`, `code` e `pointer`, na ordem P10/P11. O ponteiro identifica a primeira ocorrência em profundidade na ordem do documento. Para uma chave inválida, identifica o objeto que a contém.

## Caminhos e condição

`resolvePath(path, context)` busca um valor no `input` ou em uma saída anterior por `$steps.<nodeId>[.segmentos]`. `PathContext` recebe o input como `JsonValue` e as saídas como `ReadonlyMap<string, JsonValue>`. `PathResolution` distingue uma ausência, `{ present: false }`, de um valor presente, inclusive `null`.

`evaluateCondition(config, context)` avalia o `ConditionConfig` do grafo validado e devolve um `ConditionResult` no formato `{ result: boolean }`. A avaliação usa igualdade estrita e interrompe `all` ou `any` assim que encontra uma cláusula decisiva.

```ts
import {
	evaluateCondition,
	resolvePath,
	type PathContext,
} from "@flowops/workflow-engine";

const context: PathContext = {
	input: { order: { total_cents: 50001, coupon: null } },
	stepOutputs: new Map(),
};

resolvePath("order.coupon", context); // { present: true, value: null }
resolvePath("order.discount", context); // { present: false }
evaluateCondition(
	{ path: "order.total_cents", operator: ">", value: 50000 },
	context,
); // { result: true }
```

Os caminhos leem propriedades próprias e índices decimais de array sem zero à esquerda. `exists` testa presença. Um caminho ausente só dá `true` com o operador `exists` e `value: false`. O operador `!=` exige um valor presente.

[Nota técnica da 2.2a1](../../docs/technical/2.2a1-caminhos-e-condicao.md)

## Execução de uma etapa

`executeStep(context)` executa um `GraphNode` com o input original e as saídas dos ancestrais. `attempt` recebe o contador persistido como inteiro seguro a partir de 1. Um valor inválido lança `RangeError`.

```ts
import { executeStep } from "@flowops/workflow-engine";

const result = executeStep({
	node: {
		id: "set_priority",
		type: "transform",
		config: {
			mapping: {
				orderId: { path: "order.id" },
				priority: { value: "high" },
			},
		},
	},
	input: { order: { id: "ord_001" } },
	stepOutputs: new Map(),
	attempt: 1,
	faultInjectionEnabled: false,
});
// { status: "succeeded", output: { orderId: "ord_001", priority: "high" } }
```

- O sucesso devolve `{ status: "succeeded", output }` com uma cópia profunda. A saída passa pelos limites de profundidade 32, tamanho compacto de 65.536 bytes UTF-8 e validade Unicode, nessa ordem.
- A falha devolve `{ status: "failed", code }`. As checagens da saída usam `output_too_deep`, `output_too_large` e `output_unicode_invalid`. A falha controlada usa `fault_injected` ou `fault_injection_disabled`. Só `transform_path_missing` inclui `field` e `path`, ambos da configuração do nó.
- `isRetryableStepError(code)` retorna `true` somente para `fault_injected`. A API também exporta os tipos `ExecuteStepContext`, `ExecuteStepResult` e `StepErrorCode`.

[Nota técnica da 2.2a2](../../docs/technical/2.2a2-transformacao-e-execucao.md)

## Estados, planejamento e retentativas

- Use `transitionExecution(from, to)` e `transitionStep(from, to)` para verificar uma transição. Na criação, use `from = null`. O retorno é `{ ok: true }` ou `{ ok: false, code: "invalid_transition" }`. O estado reservado `canceled` sempre é recusado.
- Use `createExecutionPlan(graph)` com o grafo aceito por `validateGraph`. O plano traz o ID do gatilho em `root`. Uma garantia quebrada durante a indexação, como uma conexão com nó desconhecido, gera `Error`.
- Após o sucesso, `planStepSuccess(plan, nodeId, output)` retorna `{ next, skipped, execution }`. Uma condição segue `String(output.result)`, exige um resultado booleano e descarta toda a subárvore do outro ramo. `next: null` indica execução `succeeded`. Em uma falha terminal, `planTerminalFailure(plan, nodeId)` retorna `{ skipped, execution: "failed" }` com os descendentes do nó que falhou. Ambas as listas ordenam os IDs por unidade de código.
- Após uma falha, `decideRetry({ code, attempt, random })` retorna `{ kind: "retry", delayMs }` ou `{ kind: "fail" }`. Só `fault_injected`, `step_timeout` e `step_internal_error` podem ser retentados, da 1ª à 3ª tentativa. Forneça `attempt` como inteiro de 1 a 4 e `random` como função que devolve uma amostra de `[0, 1)`. Valores inválidos geram `RangeError`. O motor só consome a amostra quando retenta. O worker calcula `run_at` somando `delayMs` ao horário da transação.

Os principais tipos públicos são `ExecutionStatus`, `StepStatus`, `TransitionResult`, `ExecutionPlan`, `StepSuccessPlan`, `TerminalFailurePlan`, `SkippedStep`, `StepFailureCode` e `RetryDecision`.

[Nota técnica da 2.2b](../../docs/technical/2.2b-estados-e-planejamento.md)
