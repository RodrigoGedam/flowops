import type { JsonNode } from "../reader/nodes.js";
import { findContentIssues } from "./json-content.js";

export type InputContentError = { pointer: string } & (
	| { ruleId: "ENG-P10"; code: "input_unicode_invalid" }
	| { ruleId: "ENG-P11"; code: "input_integer_unsafe" }
);

export function checkInputContent(root: JsonNode): InputContentError[] {
	const { unicode, number } = findContentIssues(root);
	const errors: InputContentError[] = [];
	if (unicode !== undefined)
		errors.push({
			ruleId: "ENG-P10",
			code: "input_unicode_invalid",
			pointer: unicode,
		});
	if (number !== undefined)
		errors.push({
			ruleId: "ENG-P11",
			code: "input_integer_unsafe",
			pointer: number,
		});
	return errors;
}
