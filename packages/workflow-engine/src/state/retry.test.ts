import { expect, it } from "vitest";
import {
	decideRetry,
	isRetryableStepError,
	type StepFailureCode,
} from "../index.js";

const expectedRetryable = {
	fault_injected: true,
	step_timeout: true,
	step_internal_error: true,
	fault_injection_disabled: false,
	transform_path_missing: false,
	output_too_large: false,
	output_unicode_invalid: false,
	output_too_deep: false,
	step_attempts_exhausted: false,
} satisfies Record<StepFailureCode, boolean>;
const failureCodes = Object.keys(expectedRetryable) as StepFailureCode[];
const unexpectedRandom = () => {
	throw new Error("A terminal failure must not read random");
};

it.each([
	{ sample: 0.5, delays: [2000, 4000, 8000] },
	{ sample: 0, delays: [1600, 3200, 6400] },
	{ sample: 1 - 2 ** -53, delays: [2400, 4800, 9600] },
])("J10 uses the exact rounded delays with u=$sample", ({ sample, delays }) => {
	for (const [index, delayMs] of delays.entries()) {
		expect(
			decideRetry({
				code: "fault_injected",
				attempt: index + 1,
				random: () => sample,
			}),
		).toStrictEqual({ kind: "retry", delayMs });
	}
});

it("J11 fails the fourth attempt without reading random", () => {
	expect(
		decideRetry({
			code: "fault_injected",
			attempt: 4,
			random: unexpectedRandom,
		}),
	).toStrictEqual({ kind: "fail" });
});

it.each(failureCodes)("J09/J14 classifies %s on the first attempt", (code) => {
	const retryable = expectedRetryable[code];
	expect(
		decideRetry({
			code,
			attempt: 1,
			random: retryable ? () => 0.5 : unexpectedRandom,
		}),
	).toStrictEqual(
		retryable ? { kind: "retry", delayMs: 2000 } : { kind: "fail" },
	);
});

it.each([0, 5, 1.5])("rejects an invalid attempt %s", (attempt) => {
	expect(() =>
		decideRetry({
			code: "fault_injected",
			attempt,
			random: unexpectedRandom,
		}),
	).toThrow(RangeError);
});

it.each([-0.1, 1, NaN, Infinity])(
	"rejects an invalid random sample %s",
	(sample) => {
		expect(() =>
			decideRetry({
				code: "fault_injected",
				attempt: 1,
				random: () => sample,
			}),
		).toThrow(RangeError);
	},
);

it("agrees with isRetryableStepError for every executeStep code", () => {
	for (const code of failureCodes) {
		if (
			code === "step_timeout" ||
			code === "step_internal_error" ||
			code === "step_attempts_exhausted"
		)
			continue;
		const decision = decideRetry({ code, attempt: 1, random: () => 0.5 });
		expect(decision.kind === "retry", code).toBe(
			isRetryableStepError(code),
		);
	}
});
