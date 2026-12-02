import { describe, expect, it } from "vitest";
import { createLogger } from "./logger.js";

// Fluxo em memória: cada linha escrita pelo pino é um JSON.
function capture(): { lines: string[]; write: (line: string) => void } {
	const lines: string[] = [];
	return { lines, write: (line) => void lines.push(line) };
}

describe("createLogger", () => {
	it("writes JSON lines with the service and env base fields", () => {
		const sink = capture();
		const logger = createLogger({
			service: "api",
			env: "test",
			destination: sink,
		});
		logger.info({ executionId: "e-1" }, "hello");

		expect(sink.lines).toHaveLength(1);
		const entry = JSON.parse(sink.lines[0] ?? "") as Record<
			string,
			unknown
		>;
		expect(entry).toMatchObject({
			service: "api",
			env: "test",
			executionId: "e-1",
			msg: "hello",
			level: 30,
		});
	});

	it("respects the level option", () => {
		const sink = capture();
		const logger = createLogger({
			service: "worker",
			env: "test",
			level: "warn",
			destination: sink,
		});
		logger.info("ignored");
		logger.warn("kept");

		expect(sink.lines).toHaveLength(1);
	});

	it("redacts authorization and cookie headers", () => {
		const sink = capture();
		const logger = createLogger({
			service: "api",
			env: "test",
			destination: sink,
		});
		logger.info(
			{
				req: {
					method: "GET",
					headers: {
						authorization: "Bearer FAKE-TOKEN-123",
						cookie: "sid=FAKE-COOKIE-456",
						accept: "text/plain",
					},
				},
			},
			"request",
		);

		const line = sink.lines[0] ?? "";
		expect(line).not.toContain("FAKE-TOKEN-123");
		expect(line).not.toContain("FAKE-COOKIE-456");
		expect(line).toContain("[Redacted]");
		expect(line).toContain("text/plain");
	});
});
