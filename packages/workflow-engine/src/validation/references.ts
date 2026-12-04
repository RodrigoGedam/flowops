import type { JsonNode } from "../reader/nodes.js";
import type { ValidationErrors } from "./errors.js";
import { objectFields } from "./fields.js";
import type { Structure, StructureNode } from "./structure.js";
import { isTrigger, linkGraph, type Vertex } from "./topology.js";

// Só caminhos de cláusula e de campo mapeado são referências. Um literal com o texto
// "$steps..." é dado, por isso o value não é percorrido.
function pathNodes(node: StructureNode): (JsonNode | undefined)[] {
	if (node.failedRule !== undefined) return [];
	const fields = objectFields(node.config);
	if (node.type === "condition") {
		const group = fields?.get("all") ?? fields?.get("any");
		const clauses = group?.kind === "array" ? group.items : [node.config];
		return clauses.map((clause) => objectFields(clause)?.get("path"));
	}
	const mapping = fields?.get("mapping");
	if (node.type !== "transform" || mapping?.kind !== "object") return [];
	return mapping.members.map(({ value }) => objectFields(value)?.get("path"));
}

function referencedStep(path: JsonNode | undefined): string | undefined {
	if (path?.kind !== "string") return undefined;
	const [root, id] = path.value.split(".", 2);
	return root === "$steps" ? id : undefined;
}

interface Interval {
	enter: number;
	exit: number;
}

// Percurso em profundidade com pilha explícita. A subárvore de um nó recebe os números de
// enter até antes de exit, então "é ancestral?" custa O(1), sem subir a árvore.
function numberTree(root: Vertex): Map<Vertex, Interval> {
	const intervals = new Map<Vertex, Interval>();
	const pending: { vertex: Vertex; leaving?: Interval }[] = [
		{ vertex: root },
	];
	let clock = 0;
	for (let item = pending.pop(); item; item = pending.pop()) {
		const { vertex, leaving } = item;
		if (leaving) {
			leaving.exit = clock;
			continue;
		}
		// Defesa em profundidade: o pipeline já garante uma árvore, onde ninguém é visitado
		// duas vezes. Se o bloqueio falhar, o percurso ainda termina num grafo com ciclo.
		if (intervals.has(vertex)) continue;
		const interval = { enter: clock++, exit: 0 };
		intervals.set(vertex, interval);
		// O retorno fica abaixo dos filhos na pilha: só sai depois da subárvore inteira.
		pending.push({ vertex, leaving: interval });
		for (const target of vertex.targets) pending.push({ vertex: target });
	}
	return intervals;
}

function isAncestor(
	ancestor: Interval | undefined,
	node: Interval | undefined,
): boolean {
	// A comparação estrita de enter exclui o próprio nó.
	return (
		ancestor !== undefined &&
		node !== undefined &&
		ancestor.enter < node.enter &&
		node.enter < ancestor.exit
	);
}

export function validateReferences(
	structure: Structure,
	errors: ValidationErrors,
): void {
	// A fase 5 só roda sem nenhum erro: há uma única raiz, o gatilho (V20 a V22), nenhuma
	// junção (V23), nenhum ciclo (V24) e tudo é alcançável (V25). Logo o grafo é uma árvore,
	// e os ancestrais de um nó são exatamente o caminho do gatilho até ele.
	const vertices = linkGraph(structure);
	const trigger = [...vertices.values()].find(isTrigger);
	if (!trigger) return;
	const intervals = numberTree(trigger);

	for (const vertex of vertices.values()) {
		const own = intervals.get(vertex);
		const invalid = pathNodes(vertex.node).some((path) => {
			const id = referencedStep(path);
			if (id === undefined) return false;
			const referenced = vertices.get(id);
			return !referenced || !isAncestor(intervals.get(referenced), own);
		});
		// Um erro por nó, mesmo com várias referências inválidas.
		if (invalid)
			errors.add(
				"ENG-V26",
				{ nodeId: vertex.node.id },
				vertex.node.index,
			);
	}
}
