export const NODE_TYPES = [
	"manual_trigger",
	"condition",
	"transform",
	"fault_injection",
] as const;

export type GraphNodeType = (typeof NODE_TYPES)[number];

export type JsonScalarValue = string | number | boolean | null;
export type JsonValue =
	JsonScalarValue | { [key: string]: JsonValue } | JsonValue[];

export type ManualTriggerConfig = Record<string, never>;
export type ConditionOperator =
	"==" | "!=" | ">" | ">=" | "<" | "<=" | "exists" | "contains";
export interface ConditionClause {
	path: string;
	operator: ConditionOperator;
	value: JsonScalarValue;
}

export type ConditionConfig =
	ConditionClause | { all: ConditionClause[] } | { any: ConditionClause[] };
export type TransformField = { path: string } | { value: JsonValue };
export interface TransformConfig {
	mapping: Record<string, TransformField>;
}
export interface FaultInjectionConfig {
	fail_first_n_attempts: number;
}

export type GraphNode = { id: string } & (
	| { type: "manual_trigger"; config: ManualTriggerConfig }
	| { type: "condition"; config: ConditionConfig }
	| { type: "transform"; config: TransformConfig }
	| { type: "fault_injection"; config: FaultInjectionConfig }
);

export interface GraphEdge {
	id: string;
	source: string;
	target: string;
	sourceOutput?: "true" | "false";
}

export interface StructuralGraph {
	schemaVersion: 1;
	nodes: GraphNode[];
	edges: GraphEdge[];
}
