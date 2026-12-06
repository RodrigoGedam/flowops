CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"organization_id" uuid NOT NULL,
	"execution_id" uuid NOT NULL,
	"node_id" text NOT NULL,
	"status" text NOT NULL,
	"run_at" timestamp with time zone NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"lease_token" uuid,
	"locked_until" timestamp with time zone,
	CONSTRAINT "jobs_execution_node_key" UNIQUE("execution_id","node_id"),
	CONSTRAINT "jobs_status_check" CHECK ("jobs"."status" in ('queued', 'running', 'succeeded', 'failed')),
	CONSTRAINT "jobs_attempt_count_check" CHECK ("jobs"."attempt_count" between 0 and 4),
	CONSTRAINT "jobs_running_attempt_check" CHECK ("jobs"."status" <> 'running' or "jobs"."attempt_count" >= 1),
	CONSTRAINT "jobs_lease_token_state_check" CHECK (("jobs"."lease_token" is not null) = ("jobs"."status" = 'running')),
	CONSTRAINT "jobs_locked_until_state_check" CHECK (("jobs"."locked_until" is not null) = ("jobs"."status" = 'running'))
);
--> statement-breakpoint
-- Reordenado à mão (2.4a): o drizzle-kit emitia esta única depois da FK jobs_step_fk, que a referencia.
ALTER TABLE "execution_steps" ADD CONSTRAINT "execution_steps_org_execution_node_key" UNIQUE("organization_id","execution_id","node_id");--> statement-breakpoint
DROP INDEX "execution_steps_execution_idx";--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_step_fk" FOREIGN KEY ("organization_id","execution_id","node_id") REFERENCES "public"."execution_steps"("organization_id","execution_id","node_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "jobs_step_idx" ON "jobs" USING btree ("organization_id","execution_id","node_id");--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_active_execution_idx" ON "jobs" USING btree ("execution_id") WHERE "jobs"."status" in ('queued', 'running');
