const RULES = {
	"ENG-V01": [
		"graph_schema_invalid",
		"O documento do grafo tem formato inválido.",
	],
	"ENG-V02": [
		"schema_version_unsupported",
		"A versão do grafo não é suportada.",
	],
	"ENG-V03": ["too_many_nodes", "O grafo excede o limite de nós."],
	"ENG-V04": ["too_many_edges", "O grafo excede o limite de conexões."],
	"ENG-V05": ["node_invalid", "O nó tem formato inválido."],
	"ENG-V06": ["edge_invalid", "A conexão tem formato inválido."],
	"ENG-V07": ["duplicate_node_id", "O ID do nó está repetido."],
	"ENG-V08": ["duplicate_edge_id", "O ID da conexão está repetido."],
	"ENG-V09": ["unknown_node_type", "O tipo do nó não é suportado."],
	"ENG-V10": [
		"edge_node_not_found",
		"Um extremo da conexão aponta para um nó inexistente.",
	],
	"ENG-V12": [
		"condition_config_invalid",
		"A configuração da condição é inválida.",
	],
} as const;

export type GraphValidationRuleId = keyof typeof RULES;
export type GraphValidationCode = (typeof RULES)[GraphValidationRuleId][0];

interface ErrorLocation {
	nodeId?: string;
	edgeId?: string;
	pointer?: string;
}

export interface GraphValidationError extends ErrorLocation {
	ruleId: GraphValidationRuleId;
	code: GraphValidationCode;
	detail: string;
}

export class ValidationErrors {
	private readonly entries: {
		error: GraphValidationError;
		entityIndex: number;
	}[] = [];

	get hasErrors(): boolean {
		return this.entries.length > 0;
	}

	get blocksTopology(): boolean {
		return this.entries.some(
			({ error: { ruleId } }) =>
				ruleId === "ENG-V05" ||
				ruleId === "ENG-V06" ||
				ruleId === "ENG-V07" ||
				ruleId === "ENG-V08" ||
				ruleId === "ENG-V10",
		);
	}

	add(
		ruleId: GraphValidationRuleId,
		location: ErrorLocation,
		entityIndex = 0,
	): void {
		const [code, detail] = RULES[ruleId];
		this.entries.push({
			error: { ruleId, code, detail, ...location },
			entityIndex,
		});
	}

	ordered(): GraphValidationError[] {
		// A ordem por regra e índice da entidade principal independe de quando ela foi conferida.
		// Empates preservam a ordem de coleta, inclusive os erros de documento sem entidade.
		return this.entries
			.toSorted(
				(left, right) =>
					left.error.ruleId.localeCompare(right.error.ruleId) ||
					left.entityIndex - right.entityIndex,
			)
			.map(({ error }) => error);
	}
}
