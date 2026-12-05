import { describe, expect, it, vi } from "vitest";
import {
	evaluateCondition,
	resolvePath,
	type ConditionClause,
	type ConditionOperator,
	type JsonScalarValue,
	type JsonValue,
} from "../index.js";

const input = {
	order: {
		id: "ord_001",
		total_cents: 50001,
		coupon: null,
		items: [{ sku: "A1" }],
	},
	customer: { tags: ["vip", "br"], name: "Cliente Teste", code: "50001" },
};

const context = { input, stepOutputs: new Map<string, JsonValue>() };
const aboveThreshold = {
	path: "order.total_cents",
	operator: ">",
	value: 50000,
} satisfies ConditionClause;
const missingTag = {
	path: "customer.tags",
	operator: "contains",
	value: "x",
} satisfies ConditionClause;

describe("evaluateCondition", () => {
	it.each<[string, ConditionOperator, JsonScalarValue, boolean]>([
		["order.total_cents", "==", 50001, true],
		["customer.code", "==", 50001, false],
		["order.coupon", "==", null, true],
		["order.items", "==", null, false],
		["customer.code", "!=", 50001, true],
		["order.coupon", "!=", null, false],
		["order.items", "!=", "x", true],
		["customer.code", ">", 0, false],
		["order.coupon", ">", -1, false],
		["order.total_cents", ">=", 50001, true],
		["customer.code", ">=", 0, false],
		["order.total_cents", "<", 50001, false],
		["order.coupon", "<", 1, false],
		["order.total_cents", "<=", 50001, true],
		["customer.tags", "<=", 9, false],
		["customer.name", "contains", "Teste", true],
		["customer.name", "contains", "teste", false],
		["customer.tags", "contains", "vip", true],
		["customer.tags", "contains", "vi", false],
		["customer.code", "contains", 5, false],
		["order", "contains", "id", false],
		["order.coupon", "exists", true, true],
		["order.discount", "exists", true, false],
		["order.discount", "exists", false, true],
		["order.discount", "!=", 10, false],
		["order.discount", "==", null, false],
		["order.discount", "<", 1, false],
		["order.total_cents", ">=", 50002, false],
		["order.total_cents", "<", 50002, true],
		["order.total_cents", "<=", 50000, false],
		["order.coupon", "exists", false, false],
		["customer.name", "contains", "", true],
	])("%s %s %j gives %s", (path, operator, value, result) => {
		expect(evaluateCondition({ path, operator, value }, context)).toEqual({
			result,
		});
	});

	describe.each<[ConditionOperator, number]>([
		[">", -1],
		[">=", 0],
		["<", 6],
		["<=", 5],
	])("numeric comparison %s", (operator, value) => {
		it.each<[JsonValue]>([[null], ["5"], [true], [[1]], [{}]])(
			"rejects %j",
			(left) => {
				expect(
					evaluateCondition(
						{ path: "left", operator, value },
						{ ...context, input: { left } },
					),
				).toEqual({ result: false });
			},
		);
	});

	it.each([">", ">=", "<="] as const)(
		"returns false for %s on an absent path",
		(operator) => {
			expect(
				evaluateCondition(
					{ path: "order.discount", operator, value: 1 },
					context,
				),
			).toEqual({ result: false });
		},
	);

	it("returns false for contains on an absent path", () => {
		expect(
			evaluateCondition(
				{ path: "order.discount", operator: "contains", value: "" },
				context,
			),
		).toEqual({ result: false });
	});

	it.each<[JsonValue, ConditionOperator, JsonScalarValue, boolean]>([
		[0, "==", -0, true],
		[true, "==", true, true],
		[true, "==", 1, false],
		[true, ">", 0, false],
		[{}, "<", 1, false],
		[[1], "contains", "1", false],
		[[null], "contains", null, true],
		[[{}], "contains", "[object Object]", false],
		[[[]], "contains", "", false],
	])("compares %j %s %j as %s", (left, operator, value, result) => {
		expect(
			evaluateCondition(
				{ path: "left", operator, value },
				{
					...context,
					input: { left },
				},
			),
		).toEqual({ result });
	});

	it.each<[number, boolean]>([
		[50001, true],
		[50000, false],
	])(
		"returns the G1 condition output for %s cents",
		(total_cents, result) => {
			expect(
				evaluateCondition(aboveThreshold, {
					...context,
					input: { ...input, order: { ...input.order, total_cents } },
				}),
			).toEqual({ result });
		},
	);

	it("stores the condition result as a JSON step output", () => {
		const stepOutputs = new Map<string, JsonValue>();
		stepOutputs.set("c", evaluateCondition(aboveThreshold, context));
		expect(resolvePath("$steps.c.result", { input, stepOutputs })).toEqual({
			present: true,
			value: true,
		});
	});

	it("reads previous step outputs", () => {
		expect(
			evaluateCondition(
				{ path: "$steps.c.result", operator: "==", value: true },
				{ ...context, stepOutputs: new Map([["c", { result: true }]]) },
			),
		).toEqual({ result: true });
	});

	it("returns false for all when one clause is false", () => {
		expect(
			evaluateCondition({ all: [aboveThreshold, missingTag] }, context),
		).toEqual({ result: false });
	});

	it("returns true for any when one clause is true", () => {
		expect(
			evaluateCondition({ any: [aboveThreshold, missingTag] }, context),
		).toEqual({ result: true });
	});

	it.each([1, 20])("evaluates all with %s clauses", (length) => {
		const all: ConditionClause[] = Array.from(
			{ length },
			() => aboveThreshold,
		);
		expect(evaluateCondition({ all }, context)).toEqual({ result: true });
		all[length - 1] = missingTag;
		expect(evaluateCondition({ all }, context)).toEqual({ result: false });
	});

	it.each([1, 20])("evaluates any with %s clauses", (length) => {
		const any: ConditionClause[] = Array.from({ length }, () => missingTag);
		expect(evaluateCondition({ any }, context)).toEqual({ result: false });
		any[length - 1] = aboveThreshold;
		expect(evaluateCondition({ any }, context)).toEqual({ result: true });
	});

	it.each([
		{ group: "all", first: missingTag, result: false },
		{ group: "any", first: aboveThreshold, result: true },
	] as const)(
		"stops $group after a decisive clause",
		({ group, first, result }) => {
			const stepOutputs = new Map<string, JsonValue>();
			const lookup = vi.spyOn(stepOutputs, "get");
			const clauses = [
				first,
				{ path: "$steps.c.result", operator: "exists", value: true },
			] satisfies ConditionClause[];
			const config =
				group === "all" ? { all: clauses } : { any: clauses };
			expect(evaluateCondition(config, { input, stepOutputs })).toEqual({
				result,
			});
			expect(lookup).not.toHaveBeenCalled();
		},
	);
});
