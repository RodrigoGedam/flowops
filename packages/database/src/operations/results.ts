// Resultados das operações. Uma recusa esperada volta como valor, e nenhuma grava
// algo; a API (2.6a) a traduz para 404, 409 ou 422. Falha do banco continua sendo
// exceção.
import type {
	GraphValidationError,
	JsonReadError,
} from "@flowops/workflow-engine";

export type WorkflowNotFound = { ok: false; code: "workflow_not_found" };
export type WorkflowArchived = { ok: false; code: "workflow_archived" };
export type GraphUnreadable = {
	ok: false;
	code: "graph_unreadable";
	error: JsonReadError;
};
export type GraphInvalid = {
	ok: false;
	code: "graph_invalid";
	errors: GraphValidationError[];
};

export type Published = { ok: true; versionId: string; number: number };

export type PublishGraphResult =
	Published | WorkflowNotFound | WorkflowArchived | GraphInvalid;
export type PublishDraftResult = PublishGraphResult | GraphUnreadable;
export type ArchiveWorkflowResult =
	{ ok: true; archivedAt: Date } | WorkflowNotFound;
