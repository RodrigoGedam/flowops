import { expect, it } from "vitest";
import {
	createExecutionPlan,
	decideRetry,
	executeStep,
	planStepSuccess,
	planTerminalFailure,
	readJson,
	transitionExecution,
	transitionStep,
	validateGraph,
	type ExecutionStatus,
	type GraphNode,
	type JsonValue,
	type SkipReason,
	type SkippedStep,
	type StepFailureCode,
	type StepStatus,
	type StructuralGraph,
} from "../index.js";

interface Attempt {
	number: number;
	status: "succeeded" | "failed";
	code: StepFailureCode | null;
}

interface Step {
	status: StepStatus;
	output: JsonValue;
	code: StepFailureCode | null;
	skipReason: SkipReason | null;
	attempts: Attempt[];
	waits: number[];
}

interface Job {
	nodeId: string;
	status: "queued" | "running" | "succeeded" | "failed";
}

function simulate(
	graph: StructuralGraph,
	input: JsonValue,
	faultInjectionEnabled: boolean,
) {
	// A publicação ocorre com a flag ligada. Na captura, X07 muda a flag do worker.
	const read = readJson(JSON.stringify(graph), {
		mode: "document",
		maxDepth: 38,
	});
	if (!read.ok) throw new Error("Expected valid JSON");
	const published = validateGraph(read.node, { faultInjectionEnabled: true });
	if (!published.ok) throw new Error("Expected a published graph");

	const plan = createExecutionPlan(published.graph);
	const nodes = new Map(published.graph.nodes.map((node) => [node.id, node]));
	const steps = new Map<string, Step>();
	const outputs = new Map<string, JsonValue>();
	const jobs: Job[] = [{ nodeId: plan.root, status: "queued" }];
	expect(transitionExecution(null, "queued")).toStrictEqual({ ok: true });
	let execution: ExecutionStatus = "queued";
	for (const id of nodes.keys()) {
		expect(transitionStep(null, "queued")).toStrictEqual({ ok: true });
		steps.set(id, {
			status: "queued",
			output: null,
			code: null,
			skipReason: null,
			attempts: [],
			waits: [],
		});
	}

	function setExecution(to: ExecutionStatus) {
		expect(transitionExecution(execution, to)).toStrictEqual({ ok: true });
		execution = to;
	}
	function setStep(step: Step, to: StepStatus) {
		expect(transitionStep(step.status, to)).toStrictEqual({ ok: true });
		step.status = to;
	}
	function skip(entries: SkippedStep[]) {
		for (const { nodeId, reason } of entries) {
			const step = steps.get(nodeId);
			if (!step)
				throw new Error("Expected a queued step for the skipped node");
			setStep(step, "skipped");
			step.skipReason = reason;
		}
	}
	function checkS15() {
		const active = execution === "queued" || execution === "running";
		const activeJobs = jobs.filter(
			({ status }) => status === "queued" || status === "running",
		);
		expect(activeJobs).toHaveLength(active ? 1 : 0);
		if (!active) {
			expect(
				[...steps.values()].every(
					({ status }) =>
						status === "succeeded" ||
						status === "failed" ||
						status === "skipped",
				),
			).toBe(true);
		}
	}

	checkS15();
	for (
		let job = jobs.find(({ status }) => status === "queued");
		job;
		job = jobs.find(({ status }) => status === "queued")
	) {
		const { nodeId } = job;
		const node = nodes.get(nodeId);
		const step = steps.get(nodeId);
		if (!node || !step)
			throw new Error("Expected a step and node for the job");
		if (execution === "queued") setExecution("running");
		setStep(step, "running");
		job.status = "running";
		checkS15();

		const attempt = step.attempts.length + 1;
		const result = executeStep({
			node,
			input,
			stepOutputs: outputs,
			attempt,
			faultInjectionEnabled,
		});
		if (result.status === "succeeded") {
			step.attempts.push({
				number: attempt,
				status: "succeeded",
				code: null,
			});
			step.output = result.output;
			outputs.set(nodeId, result.output);
			setStep(step, "succeeded");
			job.status = "succeeded";
			const outcome = planStepSuccess(plan, nodeId, result.output);
			skip(outcome.skipped);
			if (outcome.execution === "succeeded")
				setExecution(outcome.execution);
			if (outcome.next !== null)
				jobs.push({ nodeId: outcome.next, status: "queued" });
		} else {
			step.attempts.push({
				number: attempt,
				status: "failed",
				code: result.code,
			});
			const decision = decideRetry({
				code: result.code,
				attempt,
				random: () => 0.5,
			});
			if (decision.kind === "retry") {
				step.waits.push(decision.delayMs);
				setStep(step, "queued");
				job.status = "queued";
			} else {
				step.code = result.code;
				setStep(step, "failed");
				job.status = "failed";
				const outcome = planTerminalFailure(plan, nodeId);
				skip(outcome.skipped);
				setExecution(outcome.execution);
			}
		}
		checkS15();
	}
	return { execution, steps: Object.fromEntries(steps), jobs: jobs.length };
}

const trigger: GraphNode = { id: "t", type: "manual_trigger", config: {} };
const g1: StructuralGraph = {
	schemaVersion: 1,
	nodes: [
		trigger,
		{
			id: "is_priority",
			type: "condition",
			config: { path: "order.total_cents", operator: ">", value: 50000 },
		},
		{
			id: "set_priority",
			type: "transform",
			config: {
				mapping: {
					orderId: { path: "order.id" },
					priority: { value: "high" },
				},
			},
		},
	],
	edges: [
		{ id: "e1", source: "t", target: "is_priority" },
		{
			id: "e2",
			source: "is_priority",
			target: "set_priority",
			sourceOutput: "true",
		},
	],
};

function g2(n: number): StructuralGraph {
	return {
		schemaVersion: 1,
		nodes: [
			trigger,
			{
				id: "flaky",
				type: "fault_injection",
				config: { fail_first_n_attempts: n },
			},
			{
				id: "after",
				type: "transform",
				config: { mapping: { status: { value: "ok" } } },
			},
		],
		edges: [
			{ id: "e1", source: "t", target: "flaky" },
			{ id: "e2", source: "flaky", target: "after" },
		],
	};
}

const g3: StructuralGraph = {
	schemaVersion: 1,
	nodes: [
		trigger,
		{
			id: "c",
			type: "condition",
			config: {
				any: [
					{ path: "order.total_cents", operator: ">", value: 50000 },
					{
						path: "customer.tags",
						operator: "contains",
						value: "vip",
					},
				],
			},
		},
		{
			id: "high",
			type: "transform",
			config: { mapping: { orderId: { path: "order.id" } } },
		},
		{
			id: "normal",
			type: "transform",
			config: { mapping: { priority: { value: "normal" } } },
		},
		{
			id: "summary",
			type: "transform",
			config: {
				mapping: {
					ref: { path: "$steps.high.orderId" },
					matched: { path: "$steps.c.result" },
				},
			},
		},
	],
	edges: [
		{ id: "e1", source: "t", target: "c" },
		{ id: "e2", source: "c", target: "high", sourceOutput: "true" },
		{ id: "e3", source: "c", target: "normal", sourceOutput: "false" },
		{ id: "e4", source: "high", target: "summary" },
	],
};

const x07b: StructuralGraph = {
	schemaVersion: 1,
	nodes: [
		trigger,
		{
			id: "c",
			type: "condition",
			config: { path: "use_fault", operator: "==", value: true },
		},
		{
			id: "flaky",
			type: "fault_injection",
			config: { fail_first_n_attempts: 1 },
		},
	],
	edges: [
		{ id: "e1", source: "t", target: "c" },
		{ id: "e2", source: "c", target: "flaky", sourceOutput: "true" },
	],
};

function succeeded(output: JsonValue): Step {
	return {
		status: "succeeded",
		output,
		code: null,
		skipReason: null,
		attempts: [{ number: 1, status: "succeeded", code: null }],
		waits: [],
	};
}
function skipped(skipReason: SkipReason): Step {
	return {
		status: "skipped",
		output: null,
		code: null,
		skipReason,
		attempts: [],
		waits: [],
	};
}

it.each([
	{
		example: "X01",
		totalCents: 50000,
		chosen: false,
		priority: skipped("branch_not_taken"),
		jobs: 2,
	},
	{
		example: "X02",
		totalCents: 50001,
		chosen: true,
		priority: succeeded({ orderId: "ord_001", priority: "high" }),
		jobs: 3,
	},
])(
	"$example runs G1 with total_cents=$totalCents in either graph order (G09)",
	({ totalCents, chosen, priority, jobs }) => {
		const input = { order: { id: "ord_001", total_cents: totalCents } };
		const expected = {
			execution: "succeeded",
			steps: {
				t: succeeded({}),
				is_priority: succeeded({ result: chosen }),
				set_priority: priority,
			},
			jobs,
		};
		expect(simulate(g1, input, true)).toStrictEqual(expected);
		expect(
			simulate(
				{
					...g1,
					nodes: g1.nodes.toReversed(),
					edges: g1.edges.toReversed(),
				},
				input,
				true,
			),
		).toStrictEqual(expected);
	},
);

it("X03 retries flaky twice on the same job", () => {
	expect(simulate(g2(2), {}, true)).toStrictEqual({
		execution: "succeeded",
		steps: {
			t: succeeded({}),
			flaky: {
				...succeeded({}),
				attempts: [
					{ number: 1, status: "failed", code: "fault_injected" },
					{ number: 2, status: "failed", code: "fault_injected" },
					{ number: 3, status: "succeeded", code: null },
				],
				waits: [2000, 4000],
			},
			after: succeeded({ status: "ok" }),
		},
		jobs: 3,
	});
});

it("X04 fails the fourth attempt and skips the downstream step", () => {
	expect(simulate(g2(5), {}, true)).toStrictEqual({
		execution: "failed",
		steps: {
			t: succeeded({}),
			flaky: {
				status: "failed",
				output: null,
				code: "fault_injected",
				skipReason: null,
				attempts: [
					{ number: 1, status: "failed", code: "fault_injected" },
					{ number: 2, status: "failed", code: "fault_injected" },
					{ number: 3, status: "failed", code: "fault_injected" },
					{ number: 4, status: "failed", code: "fault_injected" },
				],
				waits: [2000, 4000, 8000],
			},
			after: skipped("upstream_failed"),
		},
		jobs: 2,
	});
});

it("X07 A fails immediately when the worker disables fault injection", () => {
	expect(simulate(g2(2), {}, false)).toStrictEqual({
		execution: "failed",
		steps: {
			t: succeeded({}),
			flaky: {
				status: "failed",
				output: null,
				code: "fault_injection_disabled",
				skipReason: null,
				attempts: [
					{
						number: 1,
						status: "failed",
						code: "fault_injection_disabled",
					},
				],
				waits: [],
			},
			after: skipped("upstream_failed"),
		},
		jobs: 2,
	});
});

it("X07 B succeeds when the disabled fault is on an unchosen branch", () => {
	expect(simulate(x07b, {}, false)).toStrictEqual({
		execution: "succeeded",
		steps: {
			t: succeeded({}),
			c: succeeded({ result: false }),
			flaky: skipped("branch_not_taken"),
		},
		jobs: 2,
	});
});

it("G3 runs normal and skips the whole high subtree when the condition is false", () => {
	expect(simulate(g3, {}, true)).toStrictEqual({
		execution: "succeeded",
		steps: {
			t: succeeded({}),
			c: succeeded({ result: false }),
			high: skipped("branch_not_taken"),
			normal: succeeded({ priority: "normal" }),
			summary: skipped("branch_not_taken"),
		},
		jobs: 3,
	});
});

it("G3 runs high and summary using ancestor outputs and skips normal", () => {
	const input = { order: { id: "ord_001" }, customer: { tags: ["vip"] } };
	expect(simulate(g3, input, true)).toStrictEqual({
		execution: "succeeded",
		steps: {
			t: succeeded({}),
			c: succeeded({ result: true }),
			high: succeeded({ orderId: "ord_001" }),
			normal: skipped("branch_not_taken"),
			summary: succeeded({ ref: "ord_001", matched: true }),
		},
		jobs: 4,
	});
});

it("G09 succeeds with a single trigger, one step and one job", () => {
	expect(
		simulate({ schemaVersion: 1, nodes: [trigger], edges: [] }, {}, true),
	).toStrictEqual({
		execution: "succeeded",
		steps: { t: succeeded({}) },
		jobs: 1,
	});
});
