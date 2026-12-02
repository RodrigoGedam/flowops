import { Module, type DynamicModule, type Type } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import type { Logger } from "@flowops/observability";
import { LoggerModule } from "nestjs-pino";
import { HealthController } from "./health.controller.js";
import { LOGGER } from "./logger.token.js";
import { httpLoggingOptions } from "./logging.js";
import { ProblemDetailsFilter } from "./problem-details.filter.js";

@Module({})
export class AppModule {
	// O logger vem de fora: a API e o worker usam a mesma função de criação, e os
	// testes injetam um logger que escreve em memória.
	static register(
		logger: Logger,
		extraControllers: Type[] = [],
	): DynamicModule {
		return {
			module: AppModule,
			imports: [
				LoggerModule.forRoot({ pinoHttp: httpLoggingOptions(logger) }),
			],
			controllers: [HealthController, ...extraControllers],
			providers: [
				{ provide: LOGGER, useValue: logger },
				{ provide: APP_FILTER, useClass: ProblemDetailsFilter },
			],
		};
	}
}
