import type { ValidationErrors } from "./errors.js";
import type { Structure, StructureEdge, StructureNode } from "./structure.js";

export interface Vertex {
	node: StructureNode;
	incoming: StructureEdge[];
	targets: Vertex[];
}

export function linkGraph({ nodes, edges }: Structure): Map<string, Vertex> {
	// O Map preserva a ordem de nodes, e as entradas de cada vértice seguem a ordem de edges.
	const vertices = new Map<string, Vertex>(
		nodes.map((node) => [node.id, { node, incoming: [], targets: [] }]),
	);
	for (const edge of edges) {
		const source = vertices.get(edge.source);
		const target = vertices.get(edge.target);
		// A fase 4 só roda sem V07 e V10: os IDs são únicos e os dois extremos existem.
		if (!source || !target) continue;
		source.targets.push(target);
		target.incoming.push(edge);
	}
	return vertices;
}

export function isTrigger({ node }: Vertex): boolean {
	// Um nó de tipo desconhecido (V09) participa da topologia como nó comum.
	return node.failedRule === undefined && node.type === "manual_trigger";
}

function validateOutputs(
	edges: readonly StructureEdge[],
	errors: ValidationErrors,
): void {
	// A chave é o par como veio no texto, e a saída ausente é um valor próprio. Um transform
	// com uma conexão sem sourceOutput e outra com "true" não repete o par: não há V19, mas
	// o grafo já é recusado pela V18.
	const used = new Map<string, Set<string | undefined>>();
	for (const { id: edgeId, source, sourceOutput, index } of edges) {
		let outputs = used.get(source);
		if (!outputs) used.set(source, (outputs = new Set()));
		if (outputs.has(sourceOutput))
			errors.add("ENG-V19", { nodeId: source, edgeId }, index);
		outputs.add(sourceOutput);
	}
}

function validateRoots(
	vertices: readonly Vertex[],
	triggers: readonly Vertex[],
	errors: ValidationErrors,
): void {
	const roots = vertices.filter(({ incoming }) => incoming.length === 0);
	const only = triggers.length === 1 ? triggers[0] : undefined;
	if (roots.length === 0) {
		const entry = only?.incoming[0];
		if (only && entry)
			errors.add(
				"ENG-V20",
				{ nodeId: only.node.id, edgeId: entry.id },
				only.node.index,
			);
		else errors.add("ENG-V20", { pointer: "/nodes" });
	} else if (triggers.length === 0 || (only && only.incoming.length > 0)) {
		for (const { node } of roots)
			errors.add("ENG-V21", { nodeId: node.id }, node.index);
	}
	for (const { node } of triggers.slice(1))
		errors.add("ENG-V22", { nodeId: node.id }, node.index);
}

function validateJoins(
	vertices: readonly Vertex[],
	errors: ValidationErrors,
): void {
	for (const { node, incoming } of vertices) {
		const second = incoming[1];
		if (second)
			errors.add(
				"ENG-V23",
				{ nodeId: node.id, edgeId: second.id },
				node.index,
			);
	}
}

interface Mark {
	order: number;
	low: number;
}

// Algoritmo de Tarjan: devolve, para cada vértice, o representante do seu componente
// fortemente conexo (o conjunto de nós que alcançam uns aos outros).
function findComponents(vertices: readonly Vertex[]): Map<Vertex, Vertex> {
	const components = new Map<Vertex, Vertex>();
	const marks = new Map<Vertex, Mark>();
	const open: Vertex[] = [];
	// A pilha explícita faz o papel da pilha de chamadas da versão recursiva: cada quadro
	// guarda o vértice e a próxima saída a visitar. Assim, um caminho longo não a estoura.
	const frames: { vertex: Vertex; mark: Mark; next: number }[] = [];
	const enter = (vertex: Vertex) => {
		const mark = { order: marks.size, low: marks.size };
		marks.set(vertex, mark);
		open.push(vertex);
		frames.push({ vertex, mark, next: 0 });
	};
	for (const start of vertices) {
		if (marks.has(start)) continue;
		enter(start);
		for (let frame = frames.at(-1); frame; frame = frames.at(-1)) {
			const target = frame.vertex.targets[frame.next++];
			if (target) {
				const seen = marks.get(target);
				if (!seen) enter(target);
				// Visitado e ainda sem componente significa que continua em open.
				else if (!components.has(target))
					frame.mark.low = Math.min(frame.mark.low, seen.order);
				continue;
			}
			// Sem mais saídas: é o retorno da chamada recursiva, que propaga low ao pai.
			frames.pop();
			const parent = frames.at(-1)?.mark;
			if (parent) parent.low = Math.min(parent.low, frame.mark.low);
			if (frame.mark.low !== frame.mark.order) continue;
			for (let member = open.pop(); member; member = open.pop()) {
				components.set(member, frame.vertex);
				if (member === frame.vertex) break;
			}
		}
	}
	return components;
}

function validateCycles(
	vertices: ReadonlyMap<string, Vertex>,
	edges: readonly StructureEdge[],
	errors: ValidationErrors,
): Set<Vertex> {
	const components = findComponents([...vertices.values()]);
	// Só há conexão interna num componente com 2 ou mais nós ou com laço, ou seja, num
	// ciclo. Cada escrita substitui a anterior, e sobra a última conexão interna de edges:
	// a especificação a considera a conexão que fecha o ciclo, com um erro por componente.
	const closing = new Map<Vertex, StructureEdge>();
	for (const edge of edges) {
		const source = vertices.get(edge.source);
		const target = vertices.get(edge.target);
		if (!source || !target) continue;
		const component = components.get(source);
		if (component && component === components.get(target))
			closing.set(component, edge);
	}
	for (const { id: edgeId, target, index } of closing.values())
		errors.add("ENG-V24", { nodeId: target, edgeId }, index);

	const cyclic = new Set<Vertex>();
	for (const [vertex, component] of components)
		if (closing.has(component)) cyclic.add(vertex);
	return cyclic;
}

function validateReachability(
	trigger: Vertex,
	vertices: readonly Vertex[],
	cyclic: ReadonlySet<Vertex>,
	errors: ValidationErrors,
): void {
	// O for de um Set visita também o que é inserido durante o laço: é uma busca em largura.
	const reached = new Set([trigger]);
	for (const { targets } of reached)
		for (const target of targets) reached.add(target);
	for (const vertex of vertices) {
		// O nó em ciclo já foi apontado pela V24 do seu componente. Um ciclo solto do
		// gatilho é inalcançável por causa dele mesmo, então a V25 só repetiria o problema.
		if (reached.has(vertex) || cyclic.has(vertex)) continue;
		const { id: nodeId, index } = vertex.node;
		errors.add("ENG-V25", { nodeId }, index);
	}
}

export function validateTopology(
	structure: Structure,
	errors: ValidationErrors,
): void {
	const linked = linkGraph(structure);
	const vertices = [...linked.values()];
	const triggers = vertices.filter(isTrigger);

	validateOutputs(structure.edges, errors);
	validateRoots(vertices, triggers, errors);
	validateJoins(vertices, errors);
	const cyclic = validateCycles(linked, structure.edges, errors);
	// A alcançabilidade só tem sentido a partir de um único gatilho que seja raiz.
	const [trigger] = triggers;
	if (triggers.length === 1 && trigger && trigger.incoming.length === 0)
		validateReachability(trigger, vertices, cyclic, errors);
}
