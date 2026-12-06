-- Migration própria (drizzle-kit generate --custom): objetos que o schema do Drizzle não descreve.

-- 1. FK de reprocessamento, com SET NULL só na coluna reprocessed_from.
-- O onDelete do drizzle-orm 0.45 não aceita lista de colunas. Sem a lista, o SET NULL
-- tentaria anular também organization_id (NOT NULL), e apagar a origem falharia.
-- Com ela, a retenção apaga a origem e preserva a execução reprocessada (ENG-R06).
-- Por ser composta com organization_id, a origem tem de ser da mesma organização.
ALTER TABLE "executions" ADD CONSTRAINT "executions_reprocessed_from_fk" FOREIGN KEY ("organization_id","reprocessed_from") REFERENCES "public"."executions"("organization_id","id") ON DELETE SET NULL ("reprocessed_from") ON UPDATE NO ACTION;--> statement-breakpoint

-- 2. Versão imutável (ENG-P02). A garantia é um trigger, e não uma permissão: o MVP usa
-- um único papel no banco, e revogar UPDATE e DELETE dele não protegeria nada.
-- O SQLSTATE IM001 é da classe IM, da faixa (I a Z) que o padrão SQL deixa para implementações e que o
-- PostgreSQL não usa; a mensagem não traz dado da linha.
CREATE FUNCTION "public"."workflow_versions_reject_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'workflow_versions is immutable' USING ERRCODE = 'IM001';
END;
$$;--> statement-breakpoint

-- UPDATE e DELETE, linha a linha.
CREATE TRIGGER "workflow_versions_immutable_row_trg" BEFORE UPDATE OR DELETE ON "public"."workflow_versions" FOR EACH ROW EXECUTE FUNCTION "public"."workflow_versions_reject_change"();--> statement-breakpoint

-- TRUNCATE não passa pelo trigger de linha: precisa de um trigger por comando.
-- Um TRUNCATE simples de workflow_versions já é recusado pelo PostgreSQL (0A000), porque
-- executions a referencia; este trigger cobre TRUNCATE ... CASCADE de workflow_versions
-- e de workflows.
CREATE TRIGGER "workflow_versions_immutable_truncate_trg" BEFORE TRUNCATE ON "public"."workflow_versions" FOR EACH STATEMENT EXECUTE FUNCTION "public"."workflow_versions_reject_change"();
