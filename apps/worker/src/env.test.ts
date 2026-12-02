import { describe, expect, it } from "vitest";
import { EnvError, loadEnv } from "./env.js";

describe("loadEnv", () => {
	it("applies defaults", () => {
		expect(loadEnv({})).toEqual({
			NODE_ENV: "development",
			LOG_LEVEL: "info",
		});
	});

	it("rejects an invalid variable naming it but never the value", () => {
		let caught: unknown;
		try {
			loadEnv({ LOG_LEVEL: "SECRET-VALUE-1" });
		} catch (error) {
			caught = error;
		}
		expect(caught).toBeInstanceOf(EnvError);
		expect((caught as EnvError).message).toContain("LOG_LEVEL");
		expect((caught as EnvError).message).not.toContain("SECRET-VALUE-1");
	});
});
