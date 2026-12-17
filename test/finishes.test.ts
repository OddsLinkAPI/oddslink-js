import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectionError, OddsLink, OddsLinkError } from "../src/index";
import { client, mockFetch, settle, TEST_KEY } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("final finishes", () => {
  it("429 with no SPEED_LIMIT code is not retried (1 call)", async () => {
    const { fn } = mockFetch({ status: 429, body: { error: { message: "slow down" } } });
    await expect(settle(client().sports.list())).rejects.toBeInstanceOf(OddsLinkError);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("503 with a code other than ODDS_UNAVAILABLE is not retried (1 call)", async () => {
    const { fn } = mockFetch({ status: 503, body: { error: { code: "INTERNAL_ERROR", message: "x" } } });
    await expect(settle(client().sports.list())).rejects.toBeInstanceOf(OddsLinkError);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("a fetch error that echoes the key is redacted and drops its cause", async () => {
    mockFetch(new TypeError(`invalid header value ${TEST_KEY}`), new TypeError(`x ${TEST_KEY}`), new TypeError(`x ${TEST_KEY}`), new TypeError(`x ${TEST_KEY}`));
    const err = (await settle(client().sports.list()).catch((e: unknown) => e)) as ConnectionError;
    expect(err).toBeInstanceOf(ConnectionError);
    expect(err.message).not.toContain(TEST_KEY);
    expect(err.message).toContain("***");
    expect(err.cause).toBeUndefined();
  });

  it("does not follow a redirect, so the key stays on our host (1 call)", async () => {
    const { fn } = mockFetch({ status: 302, body: {}, headers: { location: "https://example.com/" } });
    await expect(settle(client().sports.list())).rejects.toMatchObject({ statusCode: 302 });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn.mock.calls[0]?.[1]?.redirect).toBe("manual");
  });

  it("trims whitespace around the key", async () => {
    const { calls } = mockFetch({ body: [] });
    await settle(new OddsLink({ apiKey: ` ${TEST_KEY}\n` }).sports.list());
    expect(calls[0]?.headers["X-API-Key"]).toBe(TEST_KEY);
  });

  it.each(["", ".", ".."])("rejects path segment %j without a request", async (bad) => {
    const { fn } = mockFetch();
    await expect(async () => client().odds.get("nfl", bad)).rejects.toThrow(/Invalid path segment/);
    expect(fn).toHaveBeenCalledTimes(0);
  });
});
