import { Controller, Get } from "@nestjs/common";

// Liveness: só diz que o processo responde. A prontidão (conseguir falar com o
// banco) entra quando a API passar a usar o banco, na 2.6a.
@Controller("health")
export class HealthController {
	@Get()
	check(): { status: "ok" } {
		return { status: "ok" };
	}
}
