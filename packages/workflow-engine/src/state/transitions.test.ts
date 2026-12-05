import { expect, it } from "vitest";
import {
	transitionExecution,
	transitionStep,
	type ExecutionStatus,
	type StepStatus,
} from "../index.js";

const executionStatuses: ExecutionStatus[] = [
	"queued",
	"running",
	"succeeded",
	"failed",
	"canceled",
];
const stepStatuses: StepStatus[] = [...executionStatuses, "skipped"];
const invalid = { ok: false, code: "invalid_transition" };

const executionTransitions = [
	["S01", null, "queued"],
	["S03", "queued", "running"],
	["S11", "running", "succeeded"],
	["S12", "running", "failed"],
] as const;
const stepTransitions = [
	["S02", null, "queued"],
	["S04", "queued", "running"],
	["S05", "running", "succeeded"],
	["S06", "running", "queued"],
	["S07", "running", "running"],
	["S08", "running", "failed"],
	["S09/S10", "queued", "skipped"],
] as const;

it.each(executionTransitions)(
	"%s allows execution %s to %s",
	(_id, from, to) => {
		expect(transitionExecution(from, to)).toStrictEqual({ ok: true });
	},
);

it.each(stepTransitions)("%s allows step %s to %s", (_id, from, to) => {
	expect(transitionStep(from, to)).toStrictEqual({ ok: true });
});

it("S14 rejects each example", () => {
	expect(transitionExecution("succeeded", "running")).toStrictEqual(invalid);
	expect(transitionExecution("queued", "succeeded")).toStrictEqual(invalid);
	expect(transitionStep("skipped", "queued")).toStrictEqual(invalid);
	expect(transitionStep("running", "canceled")).toStrictEqual(invalid);
});

it("accepts only the listed execution transitions for every pair", () => {
	for (const from of [null, ...executionStatuses]) {
		for (const to of executionStatuses) {
			const allowed = executionTransitions.some(
				([, origin, destination]) =>
					origin === from && destination === to,
			);
			expect(
				transitionExecution(from, to),
				`${from} -> ${to}`,
			).toStrictEqual(allowed ? { ok: true } : invalid);
		}
	}
});

it("accepts only the listed step transitions for every pair", () => {
	for (const from of [null, ...stepStatuses]) {
		for (const to of stepStatuses) {
			const allowed = stepTransitions.some(
				([, origin, destination]) =>
					origin === from && destination === to,
			);
			expect(transitionStep(from, to), `${from} -> ${to}`).toStrictEqual(
				allowed ? { ok: true } : invalid,
			);
		}
	}
});
