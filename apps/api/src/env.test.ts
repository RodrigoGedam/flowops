import { describe, expect, it } from "vitest";
import { EnvError, loadEnv } from "./env.js";

describe("loadEnv", () => {
	it("applies safe defaults: loopback host and port 3000", () => {
		expect(loadEnv({})).toEqual({
			NODE_ENV: "development",
			HOST: "127.0.0.1",
			PORT: 3000,
			LOG_LEVEL: "info",
		});
	});

	it("reads valid values", () => {
		const env = loadEnv({
			NODE_ENV: "production",
			HOST: "0.0.0.0",
			PORT: "8080",
			LOG_LEVEL: "debug",
		});
		expect(env).toEqual({
			NODE_ENV: "production",
			HOST: "0.0.0.0",
			PORT: 8080,
			LOG_LEVEL: "debug",
		});
	});

	it.each(["abc", "0", "65536", "-1", "3000abc", ""])(
		"rejects PORT=%j naming the variable but never the value",
		(port) => {
			let caught: unknown;
			try {
				loadEnv({ PORT: port });
			} catch (error) {
				caught = error;
			}
			expect(caught).toBeInstanceOf(EnvError);
			const message = (caught as EnvError).message;
			expect(message).toContain("PORT");
			if (port !== "") {
				expect(message).not.toContain(port);
			}
		},
	);

	it("lists every invalid variable once and hides the values", () => {
		expect(() =>
			loadEnv({ PORT: "SECRET-1", LOG_LEVEL: "SECRET-2", NODE_ENV: "x" }),
		).toThrow(/^Invalid environment variable\(s\): (?!.*SECRET)/);
		try {
			loadEnv({ PORT: "SECRET-1", LOG_LEVEL: "SECRET-2" });
		} catch (error) {
			expect((error as EnvError).variables).toEqual([
				"PORT",
				"LOG_LEVEL",
			]);
		}
	});
});
