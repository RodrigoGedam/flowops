import {
	BadRequestException,
	Body,
	Controller,
	Get,
	GoneException,
	Post,
	ServiceUnavailableException,
} from "@nestjs/common";
import { createLogger } from "@flowops/observability";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";

// Rotas só dos testes: uma que falha de forma inesperada, uma com erro de
// validação e uma que recebe corpo (para provar que o corpo não vai ao log).
@Controller("test")
class TestController {
	@Get("boom")
	boom(): never {
		// Marcadores fictícios na mensagem, na causa e numa propriedade da exceção.
		const error = new Error("SECRET-INTERNAL-DETAIL password=hunter2", {
			cause: new Error("SECRET-CAUSE-777"),
		}) as Error & { secret?: string; code?: string };
		error.secret = "SECRET-PROPERTY-888";
		error.code = "ECONNRESET";
		throw error;
	}

	@Get("gone")
	gone(): never {
		throw new GoneException("resource retired");
	}

	@Get("unavailable")
	unavailable(): never {
		throw new ServiceUnavailableException("SECRET-503-TEXT");
	}

	@Get("invalid")
	invalid(): never {
		throw new BadRequestException({
			message: "Validation failed",
			errors: [{ detail: "must not be empty", pointer: "/name" }],
		});
	}

	@Post("echo")
	echo(@Body() body: unknown): { received: boolean } {
		// O corpo chega ao handler, mas nunca ao log.
		return { received: body !== undefined };
	}
}

interface LogEntry {
	msg?: string;
	service?: string;
	requestId?: string;
	[key: string]: unknown;
}

let app: NestFastifyApplication;
let lines: string[];
let startup: LogEntry[];

function entries(): LogEntry[] {
	return lines.map((line) => JSON.parse(line) as LogEntry);
}

// Contrato: um app e um logger por processo. Aqui, um app por arquivo de teste (o
// Vitest isola os arquivos); cada teste só zera as linhas já capturadas.
beforeAll(async () => {
	lines = [];
	const logger = createLogger({
		service: "api",
		env: "test",
		level: "debug",
		destination: { write: (line: string) => void lines.push(line) },
	});
	app = await createApp(logger, { controllers: [TestController] });
	await app.init();
	await app.getHttpAdapter().getInstance().ready();
	startup = entries();
});

beforeEach(() => {
	lines.length = 0;
});

afterAll(async () => {
	await app.close();
});

describe("GET /health", () => {
	it("answers 200 with the liveness body", async () => {
		const response = await app.inject({ method: "GET", url: "/health" });

		expect(response.statusCode).toBe(200);
		expect(response.json()).toEqual({ status: "ok" });
		expect(response.headers["x-request-id"]).toBeTypeOf("string");
	});
});

describe("problem details (RFC 9457)", () => {
	it("answers an unknown route with 404 as application/problem+json", async () => {
		const response = await app.inject({
			method: "GET",
			url: "/nao-existe",
		});

		expect(response.statusCode).toBe(404);
		expect(response.headers["content-type"]).toMatch(
			/^application\/problem\+json/,
		);
		const body = response.json<Record<string, unknown>>();
		expect(body).toMatchObject({
			type: "about:blank",
			title: "Not Found",
			status: 404,
			detail: expect.any(String) as string,
			requestId: response.headers["x-request-id"],
		});
	});

	it("includes errors[] when the exception carries them", async () => {
		const response = await app.inject({
			method: "GET",
			url: "/test/invalid",
		});

		expect(response.statusCode).toBe(400);
		expect(response.json<{ errors: unknown }>().errors).toEqual([
			{ detail: "must not be empty", pointer: "/name" },
		]);
	});

	it("turns an unexpected error into a bare 500 correlated with the log", async () => {
		const response = await app.inject({
			method: "GET",
			url: "/test/boom",
			// O cabeçalho do cliente não vira o ID de correlação.
			headers: { "x-request-id": "client-chosen-id" },
		});

		expect(response.statusCode).toBe(500);
		expect(response.headers["content-type"]).toMatch(
			/^application\/problem\+json/,
		);
		// Nem a mensagem interna nem a stack chegam ao cliente.
		expect(response.body).not.toContain("SECRET-INTERNAL-DETAIL");
		expect(response.body).not.toContain("hunter2");
		expect(response.body).not.toMatch(/\bat .*\(/);
		const body = response.json<Record<string, unknown>>();
		expect(body).toMatchObject({
			title: "Internal Server Error",
			status: 500,
			detail: "An unexpected error occurred.",
		});
		expect(Object.keys(body).sort()).toEqual([
			"detail",
			"requestId",
			"status",
			"title",
			"type",
		]);

		const requestId = response.headers["x-request-id"];
		expect(requestId).not.toBe("client-chosen-id");
		expect(body.requestId).toBe(requestId);
		// O mesmo ID está no log do erro, e é por ele que se acha a causa real.
		const errorLog = entries().find((e) => e.msg === "unhandled exception");
		expect(errorLog?.requestId).toBe(requestId);
		// O log leva a classe, o código seguro e a stack, nunca a mensagem, a causa nem
		// as propriedades da exceção (nem no log de conclusão da requisição).
		expect(errorLog?.error).toMatchObject({
			type: "Error",
			code: "ECONNRESET",
		});
		const log = lines.join(String.fromCharCode(10));
		for (const marker of [
			"SECRET-INTERNAL-DETAIL",
			"hunter2",
			"SECRET-CAUSE-777",
			"SECRET-PROPERTY-888",
		]) {
			expect(log).not.toContain(marker);
		}
		const completed = entries().find((e) => e.path === "/test/boom");
		expect(completed?.statusCode).toBe(500);
	});

	it("keeps a valid 4xx status such as 410", async () => {
		const response = await app.inject({ method: "GET", url: "/test/gone" });

		expect(response.statusCode).toBe(410);
		expect(response.json()).toMatchObject({
			title: "Gone",
			status: 410,
			detail: "resource retired",
		});
	});

	it("keeps a valid 5xx status with a generic detail and the cause in the log", async () => {
		const response = await app.inject({
			method: "GET",
			url: "/test/unavailable",
		});

		expect(response.statusCode).toBe(503);
		expect(response.headers["content-type"]).toMatch(
			/^application\/problem\+json/,
		);
		const body = response.json<Record<string, unknown>>();
		expect(body).toMatchObject({
			title: "Service Unavailable",
			status: 503,
			detail: "The server could not complete the request.",
		});
		expect(response.body).not.toContain("SECRET-503-TEXT");
		const errorLog = entries().find((e) => e.msg === "unhandled exception");
		expect(errorLog?.requestId).toBe(response.headers["x-request-id"]);
		expect(lines.join(String.fromCharCode(10))).not.toContain(
			"SECRET-503-TEXT",
		);
	});

	it("answers Fastify routing errors (malformed URL) in the same format", async () => {
		const response = await app.inject({ method: "GET", url: "/%ZZ" });

		expect(response.statusCode).toBe(400);
		expect(response.headers["content-type"]).toMatch(
			/^application\/problem\+json/,
		);
		const body = response.json<Record<string, unknown>>();
		expect(body).toMatchObject({
			title: "Bad Request",
			status: 400,
			detail: "The request could not be processed.",
			requestId: response.headers["x-request-id"],
		});
		const frameworkLog = entries().find((e) => e.msg === "framework error");
		expect(frameworkLog?.requestId).toBe(body.requestId);
		expect(lines.join(String.fromCharCode(10))).not.toContain("%ZZ");
	});
});

describe("framework logger", () => {
	it("sends Nest startup diagnostics through the shared JSON logger", () => {
		// Linhas do próprio Nest (contexto RoutesResolver, RouterExplorer...) saem em
		// JSON, com os campos base do logger compartilhado.
		const nest = startup.filter((e) => typeof e.context === "string");
		expect(nest.length).toBeGreaterThan(0);
		expect(nest.every((e) => e.service === "api")).toBe(true);
	});
});

describe("request logging", () => {
	it("logs JSON with service, route and status, and never the sensitive parts", async () => {
		const response = await app.inject({
			method: "POST",
			url: "/test/echo?token=FAKE-QUERY-789",
			headers: {
				authorization: "Bearer FAKE-TOKEN-123",
				cookie: "sid=FAKE-COOKIE-456",
				"content-type": "application/json",
			},
			payload: { secret: "FAKE-BODY-321" },
		});
		expect(response.statusCode).toBe(201);

		const log = lines.join("\n");
		for (const marker of [
			"FAKE-TOKEN-123",
			"FAKE-COOKIE-456",
			"FAKE-BODY-321",
			"FAKE-QUERY-789",
			"token=",
		]) {
			expect(log).not.toContain(marker);
		}

		const completed = entries().find((e) => e.path === "/test/echo");
		expect(completed).toMatchObject({
			service: "api",
			env: "test",
			method: "POST",
			path: "/test/echo",
			statusCode: 201,
			requestId: response.headers["x-request-id"],
		});
		expect(completed?.responseTime).toBeTypeOf("number");
	});
});
