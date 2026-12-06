CREATE TABLE "execution_steps" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"organization_id" uuid NOT NULL,
	"execution_id" uuid NOT NULL,
	"node_id" text NOT NULL,
	"status" text NOT NULL,
	"skip_reason" text,
	"output" jsonb,
	"error_code" text,
	CONSTRAINT "execution_steps_execution_node_key" UNIQUE("execution_id","node_id"),
	CONSTRAINT "execution_steps_organization_id_key" UNIQUE("organization_id","id"),
	CONSTRAINT "execution_steps_node_id_check" CHECK ("execution_steps"."node_id" ~ '^[A-Za-z0-9_-]{1,64}$'),
	CONSTRAINT "execution_steps_status_check" CHECK ("execution_steps"."status" in ('queued', 'running', 'succeeded', 'failed', 'skipped')),
	CONSTRAINT "execution_steps_skip_reason_check" CHECK ("execution_steps"."skip_reason" in ('branch_not_taken', 'upstream_failed')),
	CONSTRAINT "execution_steps_skip_reason_state_check" CHECK (("execution_steps"."skip_reason" is not null) = ("execution_steps"."status" = 'skipped')),
	CONSTRAINT "execution_steps_output_state_check" CHECK (("execution_steps"."output" is not null) = ("execution_steps"."status" = 'succeeded')),
	CONSTRAINT "execution_steps_error_code_check" CHECK ("execution_steps"."error_code" ~ '^[a-z][a-z_]{0,63}$'),
	CONSTRAINT "execution_steps_error_code_state_check" CHECK (("execution_steps"."error_code" is not null) = ("execution_steps"."status" = 'failed'))
);
--> statement-breakpoint
CREATE TABLE "executions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"organization_id" uuid NOT NULL,
	"workflow_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"status" text NOT NULL,
	"trigger_kind" text NOT NULL,
	"reprocessed_from" uuid,
	"input" jsonb NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "executions_organization_id_key" UNIQUE("organization_id","id"),
	CONSTRAINT "executions_status_check" CHECK ("executions"."status" in ('queued', 'running', 'succeeded', 'failed')),
	CONSTRAINT "executions_trigger_kind_check" CHECK ("executions"."trigger_kind" in ('manual', 'reprocess')),
	CONSTRAINT "executions_finished_at_check" CHECK (("executions"."finished_at" is not null) = ("executions"."status" in ('succeeded', 'failed'))),
	CONSTRAINT "executions_reprocessed_from_kind_check" CHECK ("executions"."trigger_kind" = 'reprocess' or "executions"."reprocessed_from" is null),
	CONSTRAINT "executions_reprocessed_from_self_check" CHECK ("executions"."reprocessed_from" <> "executions"."id")
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "step_attempts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"organization_id" uuid NOT NULL,
	"step_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"status" text NOT NULL,
	"error_code" text,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "step_attempts_step_number_key" UNIQUE("step_id","number"),
	CONSTRAINT "step_attempts_number_check" CHECK ("step_attempts"."number" between 1 and 4),
	CONSTRAINT "step_attempts_status_check" CHECK ("step_attempts"."status" in ('running', 'succeeded', 'failed', 'abandoned')),
	CONSTRAINT "step_attempts_finished_at_check" CHECK (("step_attempts"."finished_at" is null) = ("step_attempts"."status" = 'running')),
	CONSTRAINT "step_attempts_error_code_check" CHECK ("step_attempts"."error_code" ~ '^[a-z][a-z_]{0,63}$'),
	CONSTRAINT "step_attempts_error_code_state_check" CHECK (("step_attempts"."error_code" is not null) = ("step_attempts"."status" in ('failed', 'abandoned')))
);
--> statement-breakpoint
CREATE TABLE "workflow_versions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"organization_id" uuid NOT NULL,
	"workflow_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"graph" jsonb NOT NULL,
	CONSTRAINT "workflow_versions_workflow_number_key" UNIQUE("workflow_id","number"),
	CONSTRAINT "workflow_versions_org_workflow_id_key" UNIQUE("organization_id","workflow_id","id"),
	CONSTRAINT "workflow_versions_number_check" CHECK ("workflow_versions"."number" >= 1)
);
--> statement-breakpoint
CREATE TABLE "workflows" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"draft_graph" text NOT NULL,
	"draft_layout" text NOT NULL,
	"archived_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workflows_organization_id_key" UNIQUE("organization_id","id")
);
--> statement-breakpoint
DROP TABLE "database_canary" CASCADE;--> statement-breakpoint
ALTER TABLE "execution_steps" ADD CONSTRAINT "execution_steps_execution_fk" FOREIGN KEY ("organization_id","execution_id") REFERENCES "public"."executions"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "executions" ADD CONSTRAINT "executions_workflow_fk" FOREIGN KEY ("organization_id","workflow_id") REFERENCES "public"."workflows"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "executions" ADD CONSTRAINT "executions_version_fk" FOREIGN KEY ("organization_id","workflow_id","version_id") REFERENCES "public"."workflow_versions"("organization_id","workflow_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "step_attempts" ADD CONSTRAINT "step_attempts_step_fk" FOREIGN KEY ("organization_id","step_id") REFERENCES "public"."execution_steps"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_versions" ADD CONSTRAINT "workflow_versions_workflow_fk" FOREIGN KEY ("organization_id","workflow_id") REFERENCES "public"."workflows"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_organization_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "execution_steps_execution_idx" ON "execution_steps" USING btree ("organization_id","execution_id");--> statement-breakpoint
CREATE INDEX "executions_version_idx" ON "executions" USING btree ("organization_id","workflow_id","version_id");--> statement-breakpoint
CREATE INDEX "executions_reprocessed_from_idx" ON "executions" USING btree ("organization_id","reprocessed_from");--> statement-breakpoint
CREATE INDEX "step_attempts_step_idx" ON "step_attempts" USING btree ("organization_id","step_id");