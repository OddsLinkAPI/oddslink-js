import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OddsLink, AuthenticationError, VERSION, type EventOdds } from "../src/index";
import { TEST_KEY, client, mockFetch } from "./helpers";

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));

const ID = "nfl:atlantafalcons-carolinapanthers:2026-09-20";
const ENC_ID = "nfl%3Aatlantafalcons-carolinapanthers%3A2026-09-20";
const H = "/v1/historical/sports/nfl/events";

describe("every endpoint path", () => {
  const cases: [string, (c: OddsLink) => Promise<unknown>, string][] = [
    ["sports.list", (c) => c.sports.list(), "/v1/sports"],
    ["bookmakers.list", (c) => c.bookmakers.list(), "/v1/bookmakers"],
    ["markets.list", (c) => c.markets.list({ sport: "nfl" }), "/v1/markets"],
    ["pickem.payouts", (c) => c.pickem.payouts(), "/v1/pickem/payouts"],
    ["account.usage", (c) => c.account.usage(), "/v1/account/usage"],
    ["events.list", (c) => c.events.list("nfl"), "/v1/sports/nfl/events"],
    ["events.listLive", (c) => c.events.listLive("nfl"), "/v1/sports/nfl/events/live"],
    ["scores.list", (c) => c.scores.list("nfl"), "/v1/sports/nfl/scores"],
    ["odds.list", (c) => c.odds.list("nfl"), "/v1/sports/nfl/odds"],
    ["odds.listLive", (c) => c.odds.listLive("nfl"), "/v1/sports/nfl/odds/live"],
    ["odds.get", (c) => c.odds.get("nfl", ID), `/v1/sports/nfl/events/${ENC_ID}/odds`],
    ["props.list", (c) => c.props.list("nfl", { markets: "player_pass_yds" }), "/v1/sports/nfl/props"],
    ["props.listLive", (c) => c.props.listLive("nfl", { markets: "player_pass_yds" }), "/v1/sports/nfl/props/live"],
    ["props.get", (c) => c.props.get("nfl", ID, { markets: "player_pass_yds" }), `/v1/sports/nfl/events/${ENC_ID}/props`],
    ["historical.events", (c) => c.historical.events("nfl"), H],
    ["historical.oddsSeries", (c) => c.historical.oddsSeries("nfl", ID), `${H}/${ENC_ID}/odds`],
    ["historical.openers", (c) => c.historical.openers("nfl", ID), `${H}/${ENC_ID}/openers`],
    ["historical.closing", (c) => c.historical.closing("nfl", ID), `${H}/${ENC_ID}/closing`],
    [
      "historical.clv",
      (c) => c.historical.clv("nfl", ID, { bookmaker: "draftkings", market: "h2h", outcome: "Atlanta Falcons", price: 120 }),
      `${H}/${ENC_ID}/clv`,
    ],
    ["historical.propsSeries", (c) => c.historical.propsSeries("nfl", ID, { markets: "player_pass_yds" }), `${H}/${ENC_ID}/props`],
    ["historical.propsMovement", (c) => c.historical.propsMovement("nfl", ID, { markets: "player_pass_yds" }), `${H}/${ENC_ID}/props/movement`],
    ["historical.propsOpeners", (c) => c.historical.propsOpeners("nfl", ID, { markets: "player_pass_yds" }), `${H}/${ENC_ID}/props/openers`],
    ["historical.propsClosing", (c) => c.historical.propsClosing("nfl", ID, { markets: "player_pass_yds" }), `${H}/${ENC_ID}/props/closing`],
  ];

  it.each(cases)("%s -> GET %s", async (_name, call, path) => {
    const { calls } = mockFetch({ body: [] });
    await call(client());
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url.origin).toBe("https://oddslink.app");
    expect(calls[0]!.url.pathname).toBe(path);
  });
});

describe("requests", () => {
  it("sends the key in X-API-Key, plus gzip and a versioned User-Agent", async () => {
    const { calls } = mockFetch({ body: [] });
    await client().sports.list();
    expect(calls[0]!.headers["X-API-Key"]).toBe(TEST_KEY);
    expect(calls[0]!.headers["Accept-Encoding"]).toBe("gzip");
    expect(calls[0]!.headers["User-Agent"]).toBe(`oddslink-js/${VERSION}`);
    expect(calls[0]!.url.search).not.toContain(TEST_KEY);
  });

  it("reads ODDSLINK_API_KEY when no apiKey is given", async () => {
    process.env.ODDSLINK_API_KEY = "env_key_placeholder";
    const { calls } = mockFetch({ body: [] });
    await new OddsLink().sports.list();
    expect(calls[0]!.headers["X-API-Key"]).toBe("env_key_placeholder");
  });

  it("throws AuthenticationError before any request when there is no key", () => {
    const { fn } = mockFetch();
    expect(() => new OddsLink()).toThrow(AuthenticationError);
    expect(fn).not.toHaveBeenCalled();
  });

  it("uses a custom baseUrl without a trailing slash", async () => {
    const { calls } = mockFetch({ body: [] });
    await client({ baseUrl: "http://localhost:8000/" }).sports.list();
    expect(calls[0]!.url.href).toBe("http://localhost:8000/v1/sports");
  });

  it("sends camelCase query names, joins lists with commas, skips undefined", async () => {
    const { calls } = mockFetch({ body: [] });
    await client().odds.list("nfl", {
      markets: ["h2h", "spreads"],
      bookmakers: "pinnacle,draftkings",
      eventIds: [ID],
      periods: ["full", "1h"],
      league: undefined,
      oddsFormat: "decimal",
      devig: "power",
      fees: "taker",
      dateFormat: "unix",
      commenceTimeFrom: "2026-09-01T00:00:00Z",
      commenceTimeTo: "2026-09-30T00:00:00Z",
      state: "nj",
    });
    const q = calls[0]!.url.searchParams;
    expect(Object.fromEntries(q)).toEqual({
      markets: "h2h,spreads",
      bookmakers: "pinnacle,draftkings",
      eventIds: ID,
      periods: "full,1h",
      oddsFormat: "decimal",
      devig: "power",
      fees: "taker",
      dateFormat: "unix",
      commenceTimeFrom: "2026-09-01T00:00:00Z",
      commenceTimeTo: "2026-09-30T00:00:00Z",
      state: "nj",
    });
    expect(q.has("league")).toBe(false);
  });

  it("sends booleans and numbers as text", async () => {
    const { calls } = mockFetch({ body: [] }, { body: {} }, { body: {} });
    const c = client();
    await c.scores.list("nfl", { live: true, eventIds: ["a", "b"] });
    await c.historical.oddsSeries("nfl", ID, { results: true, devig: true, storedCommenceTime: 1790528400 });
    await c.historical.clv("nfl", ID, { bookmaker: "draftkings", market: "spreads", outcome: "Atlanta Falcons", price: -110, point: 3 });
    expect(Object.fromEntries(calls[0]!.url.searchParams)).toEqual({ live: "true", eventIds: "a,b" });
    expect(Object.fromEntries(calls[1]!.url.searchParams)).toEqual({
      results: "true",
      devig: "true",
      storedCommenceTime: "1790528400",
    });
    expect(Object.fromEntries(calls[2]!.url.searchParams)).toEqual({
      bookmaker: "draftkings",
      market: "spreads",
      outcome: "Atlanta Falcons",
      price: "-110",
      point: "3",
    });
  });

  it("URL-encodes sport and event id path segments", async () => {
    const { calls } = mockFetch({ body: {} });
    await client().odds.get("soccer/x", "mlb:a-b:2026-07-04:g2");
    expect(calls[0]!.url.pathname).toBe("/v1/sports/soccer%2Fx/events/mlb%3Aa-b%3A2026-07-04%3Ag2/odds");
  });
});

describe("responses", () => {
  it("returns the parsed body and keeps fields the spec does not list", async () => {
    const odds = fixture("listOdds") as EventOdds[];
    const withExtra = structuredClone(odds);
    const outcome = withExtra[0]!.bookmakers[0]!.markets[0]!.outcomes[0]!;
    Object.assign(outcome, { sid: "s-1", market_sid: "m-1", link: "https://example.test/slip" });
    mockFetch({ body: withExtra });
    const got = await client().odds.list("nfl");
    expect(got).toEqual(withExtra);
    const o = got[0]!.bookmakers[0]!.markets[0]!.outcomes[0]!;
    expect(o.sid).toBe("s-1");
    expect(o["market_sid"]).toBe("m-1");
  });

  it("parses quota headers into lastMeta", async () => {
    mockFetch({
      body: fixture("getAccountUsage"),
      headers: {
        "X-RateLimit-Limit": "10",
        "X-RateLimit-Remaining": "9",
        "X-RateLimit-Reset": "1",
        "X-Request-Id": "req_abc",
        "x-requests-used": "43112",
        "x-requests-remaining": "56888",
        "x-requests-last": "0",
      },
    });
    const c = client();
    expect(c.lastMeta).toBeUndefined();
    const usage = await c.account.usage();
    expect(usage.plan).toBe("growth");
    expect(c.lastMeta).toMatchObject({
      status: 200,
      requestId: "req_abc",
      rateLimit: { limit: 10, remaining: 9, reset: 1 },
      usage: { used: 43112, remaining: 56888, last: 0 },
    });
  });

  it("leaves usage fields undefined when the x-requests-* headers are missing", async () => {
    mockFetch({ body: [], headers: { "X-RateLimit-Limit": "10" } });
    const c = client();
    await c.sports.list();
    expect(c.lastMeta!.usage).toEqual({ used: undefined, remaining: undefined, last: undefined });
  });

  it("keeps the version constant equal to package.json", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
    expect(VERSION).toBe(pkg.version);
  });
});
