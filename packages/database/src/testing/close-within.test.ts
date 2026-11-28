import { describe, expect, it } from "vitest";
import { closeWithin } from "./close-within.js";

describe("closeWithin", () => {
	it("resolves when the close finishes in time", async () => {
		await expect(
			closeWithin(() => Promise.resolve(), 1000),
		).resolves.toBeUndefined();
	});

	it("rejects when the close never finishes", async () => {
		await expect(
			closeWithin(() => new Promise<void>(() => {}), 20),
		).rejects.toThrow("o pool não encerrou em 20 ms");
	});

	it("keeps the error of a close that fails", async () => {
		await expect(
			closeWithin(() => Promise.reject(new Error("fictitious")), 1000),
		).rejects.toThrow("fictitious");
	});
});
