import type {
	GraphNodeType,
	JsonValue,
	StructuralGraph,
} from "../graph/types.js";

interface PlannedNode {
	readonly type: GraphNodeType;
	readonly successors: ReadonlyMap<string | undefined, string>;
}

export interface ExecutionPlan {
	readonly root: string;
	readonly nodes: ReadonlyMap<string, PlannedNode>;
}

export type SkipReason = "branch_not_taken" | "upstream_failed";
export interface SkippedStep<Reason extends SkipReason = SkipReason> {
	nodeId: string;
	reason: Reason;
}

export interface StepSuccessPlan {
	next: string | null;
	skipped: SkippedStep<"branch_not_taken">[];
	execution: "running" | "succeeded";
}

export interface TerminalFailurePlan {
	skipped: SkippedStep<"upstream_failed">[];
	execution: "failed";
}

export function createExecutionPlan({
	nodes,
	edges,
}: StructuralGraph): ExecutionPlan {
	const planned = new Map<
		string,
		{ type: GraphNodeType; successors: Map<string | undefined, string> }
	>();
	for (const { id, type } of nodes) {
		if (planned.has(id))
			throw new Error("Duplicate node in execution plan");
		planned.set(id, { type, successors: new Map() });
	}

	const roots = new Set(planned.keys());
	const edgeIds = new Set<string>();
	for (const { id, source, target, sourceOutput } of edges) {
		const from = planned.get(source);
		const to = planned.get(target);
		if (!from || !to)
			throw new Error("Unknown edge endpoint in execution plan");
		if (edgeIds.has(id) || from.successors.has(sourceOutput))
			throw new Error("Duplicate connection in execution plan");
		if ((from.type === "condition") !== (sourceOutput !== undefined))
			throw new Error("Invalid connection output in execution plan");
		// roots.delete retorna false se o destino já recebeu uma entrada.
		if (!roots.delete(target) || to.type === "manual_trigger")
			throw new Error("Unexpected incoming edge in execution plan");
		edgeIds.add(id);
		from.successors.set(sourceOutput, target);
	}

	const [root] = roots;
	if (
		roots.size !== 1 ||
		root === undefined ||
		planned.get(root)?.type !== "manual_trigger"
	)
		throw new Error(
			"Expected a single manual trigger root in execution plan",
		);
	const plan = { root, nodes: planned };
	const reached = new Set([root]);
	// Um ciclo isolado pode deixar uma única raiz e ainda conter nós fora da execução.
	for (const id of reached)
		for (const child of nodeIn(plan, id).successors.values())
			reached.add(child);
	if (reached.size !== planned.size)
		throw new Error("Unreachable node in execution plan");
	return plan;
}

function nodeIn(plan: ExecutionPlan, nodeId: string): PlannedNode {
	const node = plan.nodes.get(nodeId);
	if (!node) throw new Error("Unknown node in execution plan");
	return node;
}

function skippedIds(plan: ExecutionPlan, children: Iterable<string>): string[] {
	// Na árvore validada, cada descendente só tem uma entrada. Se o ramo for
	// descartado ou o ancestral falhar, a subárvore fica sem outro caminho de execução.
	const visited = new Set(children);
	// O laço sobre o Set também visita os nós acrescentados ao fim da fila.
	for (const id of visited) {
		for (const child of nodeIn(plan, id).successors.values()) {
			if (visited.has(child))
				throw new Error("Repeated descendant in execution plan");
			visited.add(child);
		}
	}
	// Ordenar por unidade de código mantém o resultado estável ao reordenar as conexões (G09).
	return [...visited].sort();
}

export function planStepSuccess(
	plan: ExecutionPlan,
	nodeId: string,
	output: JsonValue,
): StepSuccessPlan {
	const node = nodeIn(plan, nodeId);
	let next = node.successors.get(undefined) ?? null;
	let skipped: StepSuccessPlan["skipped"] = [];
	if (node.type === "condition") {
		if (
			output === null ||
			typeof output !== "object" ||
			Array.isArray(output) ||
			!Object.hasOwn(output, "result") ||
			typeof output.result !== "boolean"
		)
			throw new Error("Expected a boolean result from a condition");
		next = node.successors.get(String(output.result)) ?? null;
		const other = node.successors.get(String(!output.result));
		if (other !== undefined) {
			skipped = skippedIds(plan, [other]).map((nodeId) => ({
				nodeId,
				reason: "branch_not_taken",
			}));
		}
	}
	return {
		next,
		skipped,
		execution: next === null ? "succeeded" : "running",
	};
}

export function planTerminalFailure(
	plan: ExecutionPlan,
	nodeId: string,
): TerminalFailurePlan {
	return {
		skipped: skippedIds(plan, nodeIn(plan, nodeId).successors.values()).map(
			(nodeId) => ({
				nodeId,
				reason: "upstream_failed",
			}),
		),
		execution: "failed",
	};
}
