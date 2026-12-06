// Resultados das operações. Uma recusa esperada volta como valor, e nenhuma grava
// algo; a API (2.6a) a traduz para 404, 409, 413 ou 422. Falha do banco continua sendo
// exceção.
import type {
	GraphValidationError,
	InputContentError,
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

// Disparo (ENG-P12): as recusas, na ordem em que são conferidas.
export type WorkflowNotPublished = {
	ok: false;
	code: "workflow_not_published";
};
export type FaultInjectionDisabled = {
	ok: false;
	code: "fault_injection_disabled";
	// IDs dos nós `fault_injection` da versão, na ordem do grafo (ENG-F05).
	nodeIds: string[];
};
export type InputTooLarge = { ok: false; code: "input_too_large" };
export type InputInvalid = {
	ok: false;
	code: "input_invalid";
	errors: InputContentError[];
};

export type Triggered = { ok: true; executionId: string; versionId: string };

export type TriggerWorkflowResult =
	| Triggered
	| WorkflowNotFound
	| WorkflowArchived
	| WorkflowNotPublished
	| FaultInjectionDisabled
	| InputTooLarge
	| InputInvalid;
