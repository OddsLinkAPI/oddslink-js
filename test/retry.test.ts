import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AllowanceSpentError,
  AmbiguousEventError,
  AuthenticationError,
  ConnectionError,
  NotFoundError,
  PlanRequiredError,
  RateLimitError,
  ServerError,
  ValidationError,
} from "../src/index";
import { retryDelayMs } from "../src/retry";
import { client, mockFetch, settle } from "./helpers";

const examples = JSON.parse(
  readFileSync(new URL("./fixtures/errors.json", import.meta.url), "utf8"),
) as Record<string, unknown>;

const SPEED = { status: 429, body: examples["TooManyRequests.speed_limit"] };
const ALLOWANCE = { status: 429, body: examples["TooManyRequests.allowance_spent"] };
const UNAVAILABLE = { status: 503, body: examples.OddsUnavailable };
const SERVER = { status: 500, body: examples.ServerError };
const OK = { body: [] };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("retries (counted fetch calls)", () => {
  it("429 SPEED_LIMIT then 200 = 2 calls, waiting Retry-After seconds", async () => {
    const { fn } = mockFetch({ ...SPEED, headers: { "Retry-After": "2" } }, OK);
    const c = client();
    const p = c.sports.list();
    await vi.advanceTimersByTimeAsync(1999);
    expect(fn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(p).resolves.toEqual([]);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("503 ODDS_UNAVAILABLE then 200 = 2 calls", async () => {
    const { fn } = mockFetch({ ...UNAVAILABLE, headers: { "Retry-After": "1" } }, OK);
    await settle(client().odds.list("nfl"));
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it.each([500, 502, 504])("%i then 200 = 2 calls", async (status) => {
    const { fn } = mockFetch({ status, body: examples.ServerError }, OK);
    await settle(client().sports.list());
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("network error then 200 = 2 calls", async () => {
    const { fn } = mockFetch(new TypeError("fetch failed"), OK);
    await settle(client().sports.list());
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("gives up after maxRetries: 1 + 3 = 4 calls by default", async () => {
    const { fn } = mockFetch(SERVER, SERVER, SERVER, SERVER);
    await expect(settle(client().sports.list())).rejects.toBeInstanceOf(ServerError);
    expect(fn).toHaveBeenCalledTimes(4);
  });

  it("maxRetries: 1 -> 2 calls; maxRetries: 0 -> 1 call", async () => {
    const a = mockFetch(SPEED, SPEED);
    await expect(settle(client({ maxRetries: 1 }).sports.list())).rejects.toBeInstanceOf(RateLimitError);
    expect(a.fn).toHaveBeenCalledTimes(2);
    const b = mockFetch(SPEED);
    await expect(settle(client({ maxRetries: 0 }).sports.list())).rejects.toBeInstanceOf(RateLimitError);
    expect(b.fn).toHaveBeenCalledTimes(1);
  });

  it("every retry re-sends the same URL and headers", async () => {
    const { calls } = mockFetch(SPEED, UNAVAILABLE, OK);
    await settle(client().odds.list("nfl", { markets: ["h2h", "totals"] }));
    expect(calls).toHaveLength(3);
    expect(new Set(calls.map((c) => c.url.href)).size).toBe(1);
    expect(calls[2]!.headers).toEqual(calls[0]!.headers);
  });

  const noRetry: [string, { status: number; body: unknown }, unknown][] = [
    ["429 ALLOWANCE_SPENT", ALLOWANCE, AllowanceSpentError],
    ["401 INVALID_KEY", { status: 401, body: examples["ApiKeyUnauthorized.invalid_key"] }, AuthenticationError],
    ["403 PLAN_REQUIRED", { status: 403, body: examples.PropsPlanRequired }, PlanRequiredError],
    ["404 UNKNOWN_EVENT", { status: 404, body: examples["EventNotFound.unknown_event"] }, NotFoundError],
    ["409 AMBIGUOUS_EVENT", { status: 409, body: examples.AmbiguousEvent }, AmbiguousEventError],
    ["422 INVALID_MARKET", { status: 422, body: examples.UnprocessableEntity }, ValidationError],
  ];

  it.each(noRetry)("%s is not retried: 1 call", async (_n, reply, Cls) => {
    const { fn } = mockFetch(reply, OK);
    await expect(settle(client().sports.list())).rejects.toBeInstanceOf(Cls);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe("retry delay", () => {
  it("uses Retry-After seconds, capped at 60 s", () => {
    expect(retryDelayMs(0, 3)).toBe(3000);
    expect(retryDelayMs(5, 0)).toBe(0);
    expect(retryDelayMs(0, 600)).toBe(60_000);
  });

  it("backs off 0.5 s, 1 s, 2 s ... with up to 25% jitter, capped at 30 s", () => {
    for (const [attempt, base] of [[0, 500], [1, 1000], [2, 2000]] as const) {
      const d = retryDelayMs(attempt);
      expect(d).toBeGreaterThanOrEqual(base);
      expect(d).toBeLessThanOrEqual(base * 1.25);
    }
    expect(retryDelayMs(20)).toBe(30_000);
  });

  it("a ConnectionError is retryable and carries no status", async () => {
    const { fn } = mockFetch(new TypeError("down"), new TypeError("down"));
    await expect(settle(client({ maxRetries: 1 }).sports.list())).rejects.toBeInstanceOf(ConnectionError);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("an OddsUnavailableError without Retry-After falls back to backoff", async () => {
    const { fn } = mockFetch(UNAVAILABLE, OK);
    const p = client().sports.list();
    await vi.advanceTimersByTimeAsync(499);
    expect(fn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(130);
    await expect(p).resolves.toEqual([]);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
