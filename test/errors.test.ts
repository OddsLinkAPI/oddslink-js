import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  AllowanceSpentError,
  AmbiguousEventError,
  AuthenticationError,
  BadRequestError,
  ConnectionError,
  InvalidBookmakerError,
  NotFoundError,
  OddsLinkError,
  OddsUnavailableError,
  PlanRequiredError,
  RateLimitError,
  ServerError,
  ValidationError,
} from "../src/index";
import { TEST_KEY, client, mockFetch } from "./helpers";

const examples = JSON.parse(
  readFileSync(new URL("./fixtures/errors.json", import.meta.url), "utf8"),
) as Record<string, { error: Record<string, unknown> }>;

function envelope(code: string, extra: Record<string, unknown> = {}) {
  return {
    error: {
      code,
      message: `message for ${code}`,
      docs_url: `https://oddslink.app/docs/errors/#${code.toLowerCase().replace(/_/g, "-")}`,
      request_id: "req_test",
      ...extra,
    },
  };
}

async function failWith(status: number, body: unknown, headers: Record<string, string> = {}) {
  mockFetch({ status, body, headers });
  return client({ maxRetries: 0 }).sports.list().then(
    () => {
      throw new Error("expected an error");
    },
    (e: unknown) => e as OddsLinkError,
  );
}

describe("error mapping", () => {
  const cases: [number, string, typeof OddsLinkError][] = [
    [400, "BAD_REQUEST", BadRequestError],
    [400, "INVALID_PARAMETER", BadRequestError],
    [401, "MISSING_KEY", AuthenticationError],
    [401, "INVALID_KEY", AuthenticationError],
    [403, "PLAN_REQUIRED", PlanRequiredError],
    [404, "UNKNOWN_SPORT", NotFoundError],
    [404, "UNKNOWN_EVENT", NotFoundError],
    [404, "NOT_FOUND", NotFoundError],
    [409, "AMBIGUOUS_EVENT", AmbiguousEventError],
    [422, "VALIDATION_ERROR", ValidationError],
    [422, "INVALID_MARKET", ValidationError],
    [422, "INVALID_CURSOR", ValidationError],
    [422, "INVALID_STORED_COMMENCE_TIME", ValidationError],
    [422, "INVALID_BOOKMAKER", InvalidBookmakerError],
    [429, "SPEED_LIMIT", RateLimitError],
    [429, "ALLOWANCE_SPENT", AllowanceSpentError],
    [503, "ODDS_UNAVAILABLE", OddsUnavailableError],
    [500, "INTERNAL_ERROR", ServerError],
  ];

  it.each(cases)("%i %s -> %o", async (status, code, Cls) => {
    const err = await failWith(status, envelope(code), { "X-Request-Id": "req_test" });
    expect(err).toBeInstanceOf(Cls);
    expect(err).toBeInstanceOf(OddsLinkError);
    expect(err.name).toBe(Cls.name);
    expect(err.statusCode).toBe(status);
    expect(err.code).toBe(code);
    expect(err.message).toBe(`message for ${code}`);
    expect(err.requestId).toBe("req_test");
    expect(err.docsUrl).toContain("https://oddslink.app/docs/errors/#");
    expect(err.headers["x-request-id"]).toBe("req_test");
  });

  it.each([
    [400, BadRequestError],
    [401, AuthenticationError],
    [403, PlanRequiredError],
    [404, NotFoundError],
    [409, AmbiguousEventError],
    [422, ValidationError],
    [429, RateLimitError],
    [503, OddsUnavailableError],
    [502, ServerError],
    [418, OddsLinkError],
  ] as const)("unknown code on %i falls back to the status class", async (status, Cls) => {
    const err = await failWith(status, envelope("SOMETHING_NEW"));
    expect(err.constructor).toBe(Cls);
    expect(err.code).toBe("SOMETHING_NEW");
  });

  it("handles a body that is not an envelope", async () => {
    const err = await failWith(502, "<html>Bad gateway</html>", { "X-Request-Id": "req_gw" });
    expect(err).toBeInstanceOf(ServerError);
    expect(err.code).toBeUndefined();
    expect(err.message).toBe("HTTP 502: <html>Bad gateway</html>");
    expect(err.requestId).toBe("req_gw");
  });

  it("PLAN_REQUIRED exposes current and required plan (spec example)", async () => {
    const err = (await failWith(403, examples.PropsPlanRequired)) as PlanRequiredError;
    expect(err).toBeInstanceOf(PlanRequiredError);
    expect(err.currentPlan).toBe("starter");
    expect(err.requiredPlan).toBe("growth");
    expect(err.details).toEqual({ current_plan: "starter", required_plan: "growth" });
  });

  it("AMBIGUOUS_EVENT exposes stored commence times (spec example)", async () => {
    const err = (await failWith(409, examples.AmbiguousEvent)) as AmbiguousEventError;
    expect(err.storedCommenceTimes).toEqual([1790528400, 1790539200]);
  });

  it("INVALID_BOOKMAKER exposes valid bookmakers (spec example)", async () => {
    const err = (await failWith(422, examples["HistoryInvalidParameter.invalid_bookmaker"])) as InvalidBookmakerError;
    expect(err).toBeInstanceOf(InvalidBookmakerError);
    expect(err).toBeInstanceOf(ValidationError);
    expect(err.validBookmakers).toContain("draftkings");
  });

  it("INVALID_STORED_COMMENCE_TIME exposes stored commence times", async () => {
    const err = (await failWith(422, envelope("INVALID_STORED_COMMENCE_TIME", { stored_commence_times: [1, 2] }))) as ValidationError;
    expect(err.storedCommenceTimes).toEqual([1, 2]);
  });

  it("RateLimitError exposes Retry-After", async () => {
    const err = (await failWith(429, examples["TooManyRequests.speed_limit"], { "Retry-After": "2" })) as RateLimitError;
    expect(err.retryAfter).toBe(2);
  });

  it("a network failure becomes ConnectionError", async () => {
    mockFetch(new TypeError("fetch failed"));
    const err = await client({ maxRetries: 0 }).sports.list().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConnectionError);
    expect((err as ConnectionError).statusCode).toBeUndefined();
  });

  it("a timeout becomes ConnectionError naming the timeout", async () => {
    mockFetch(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
    const err = await client({ maxRetries: 0, timeoutMs: 1234 }).sports.list().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConnectionError);
    expect((err as Error).message).toContain("timed out after 1234 ms");
  });

  it("never puts the API key in an error", async () => {
    const statuses: [number, unknown][] = [
      [401, examples["ApiKeyUnauthorized.invalid_key"]],
      [403, examples.PropsPlanRequired],
      [500, "oops"],
    ];
    for (const [status, body] of statuses) {
      const err = await failWith(status, body);
      const dump = JSON.stringify({ ...err, message: err.message, stack: err.stack });
      expect(dump).not.toContain(TEST_KEY);
    }
    mockFetch(new TypeError("fetch failed"));
    const netErr = (await client({ maxRetries: 0 }).sports.list().catch((e: unknown) => e)) as Error;
    expect(JSON.stringify({ ...netErr, message: netErr.message, stack: netErr.stack })).not.toContain(TEST_KEY);
  });
});
