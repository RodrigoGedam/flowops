import { Injectable } from "@nestjs/common";
import type {
	BeforeApplicationShutdown,
	OnApplicationShutdown,
} from "@nestjs/common";
import { createLogger } from "@flowops/observability";
import { describe, expect, it } from "vitest";
import { closeWithSignal, createApp } from "./app.js";

const received: string[] = [];

// Provider de teste: registra o sinal que os ganchos de encerramento recebem.
@Injectable()
class ShutdownProbe
	implements BeforeApplicationShutdown, OnApplicationShutdown
{
	beforeApplicationShutdown(signal?: string): void {
		received.push(`before:${signal ?? "none"}`);
	}

	onApplicationShutdown(signal?: string): void {
		received.push(`on:${signal ?? "none"}`);
	}
}

describe("app.close(signal)", () => {
	it("hands the real signal to the module shutdown hooks", async () => {
		const logger = createLogger({
			service: "api",
			env: "test",
			level: "silent",
		});
		const app = await createApp(logger, { providers: [ShutdownProbe] });
		await app.init();

		await closeWithSignal(app, "SIGTERM");

		expect(received).toEqual(["before:SIGTERM", "on:SIGTERM"]);
	});
});
