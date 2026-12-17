import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "../src/cli";
import { VERSION } from "../src/version";
import { TEST_KEY, mockFetch } from "./helpers";

let out = "";
let err = "";

beforeEach(() => {
  out = "";
  err = "";
  vi.spyOn(process.stdout, "write").mockImplementation((s) => {
    out += String(s);
    return true;
  });
  vi.spyOn(process.stderr, "write").mockImplementation((s) => {
    err += String(s);
    return true;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("cli", () => {
  it.each(["--version", "-v"])("%s prints the version", async (flag) => {
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    expect(await main([flag])).toBe(0);
    expect(write.mock.calls).toEqual([[`${VERSION}\n`]]);
    write.mockRestore();
  });

  it("--help prints usage without a key or a request", async () => {
    const { fn } = mockFetch();
    expect(await main(["--help"])).toBe(0);
    expect(out).toContain("oddslink odds <sport>");
    expect(fn).not.toHaveBeenCalled();
  });

  it("odds prints JSON and maps flags to query params", async () => {
    process.env.ODDSLINK_API_KEY = TEST_KEY;
    const { calls } = mockFetch({ body: [{ id: "x" }] });
    expect(await main(["odds", "nfl", "--markets", "h2h,spreads", "--bookmakers", "pinnacle", "--format", "decimal"])).toBe(0);
    expect(JSON.parse(out)).toEqual([{ id: "x" }]);
    expect(calls[0]!.url.pathname).toBe("/v1/sports/nfl/odds");
    expect(Object.fromEntries(calls[0]!.url.searchParams)).toEqual({
      markets: "h2h,spreads",
      bookmakers: "pinnacle",
      oddsFormat: "decimal",
    });
  });

  it.each([
    [["sports"], "/v1/sports", {}],
    [["bookmakers"], "/v1/bookmakers", {}],
    [["markets", "--sport", "nba"], "/v1/markets", { sport: "nba" }],
    [["events", "nfl"], "/v1/sports/nfl/events", {}],
    [["props", "nfl", "--markets", "player_pass_yds"], "/v1/sports/nfl/props", { markets: "player_pass_yds" }],
    [["scores", "nfl", "--live"], "/v1/sports/nfl/scores", { live: "true" }],
    [["scores", "nfl"], "/v1/sports/nfl/scores", {}],
    [["usage"], "/v1/account/usage", {}],
  ] as const)("%j -> GET %s", async (argv, path, query) => {
    process.env.ODDSLINK_API_KEY = TEST_KEY;
    const { calls } = mockFetch({ body: [] });
    expect(await main([...argv])).toBe(0);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url.pathname).toBe(path);
    expect(Object.fromEntries(calls[0]!.url.searchParams)).toEqual(query);
  });

  it("an API error exits 1 with the message on stderr and no key", async () => {
    process.env.ODDSLINK_API_KEY = TEST_KEY;
    mockFetch({
      status: 403,
      body: { error: { code: "PLAN_REQUIRED", message: "Props require the Growth plan or above.", docs_url: "", request_id: "req_1" } },
    });
    expect(await main(["props", "nfl", "--markets", "player_pass_yds"])).toBe(1);
    expect(err).toContain("403 PLAN_REQUIRED: Props require the Growth plan or above.");
    expect(err).toContain("req_1");
    expect(out).toBe("");
    expect(err + out).not.toContain(TEST_KEY);
  });

  it("a missing key exits 1 with a clear message", async () => {
    mockFetch();
    expect(await main(["sports"])).toBe(1);
    expect(err).toContain("ODDSLINK_API_KEY");
  });

  it("usage mistakes exit 2", async () => {
    process.env.ODDSLINK_API_KEY = TEST_KEY;
    const { fn } = mockFetch();
    expect(await main(["odds"])).toBe(2);
    expect(await main(["props", "nfl"])).toBe(2);
    expect(await main(["odds", "nfl", "--format", "fractional"])).toBe(2);
    expect(await main(["nope"])).toBe(2);
    expect(await main(["sports", "--bogus"])).toBe(2);
    expect(fn).not.toHaveBeenCalled();
  });
});
