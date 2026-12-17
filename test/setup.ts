// Every test runs with fetch replaced. A test that forgets to install a mock
// gets this blocker: the call throws and the test fails, so nothing reaches the network.
import { afterEach, beforeEach, expect, vi } from "vitest";

let blocked: string[] = [];

beforeEach(() => {
  blocked = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown) => {
      blocked.push(String(input));
      throw new Error(`network blocked in tests: ${String(input)}`);
    }),
  );
  delete process.env.ODDSLINK_API_KEY;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  expect(blocked, "a test tried to reach the network").toEqual([]);
});
