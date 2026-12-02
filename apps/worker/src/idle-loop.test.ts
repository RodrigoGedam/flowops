import { afterEach, describe, expect, it, vi } from "vitest";
import { startIdleLoop } from "./idle-loop.js";

afterEach(() => {
	vi.useRealTimers();
});

describe("startIdleLoop", () => {
	it("keeps an active timer until it is stopped", () => {
		vi.useFakeTimers();
		const onTick = vi.fn();
		const loop = startIdleLoop(onTick);

		// Um temporizador ativo é o que mantém o processo Node vivo.
		expect(vi.getTimerCount()).toBe(1);
		vi.advanceTimersByTime(65_000);
		expect(onTick).toHaveBeenCalledTimes(2);

		loop.stop();
		expect(vi.getTimerCount()).toBe(0);
	});
});
