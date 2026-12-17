import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { replaySeries, type HistoricalOddsSeries } from "../src/index";
import { client, mockFetch } from "./helpers";

const base = JSON.parse(
  readFileSync(new URL("./fixtures/getHistoricalOddsSeries.json", import.meta.url), "utf8"),
) as HistoricalOddsSeries;

function seriesWith(points: unknown[]): HistoricalOddsSeries {
  return {
    ...base,
    bookmakers: [
      { key: "pinnacle", title: "Pinnacle", markets: [{ key: "spreads", movement: "recorded", points }] },
    ],
  } as HistoricalOddsSeries;
}

const outcomesAt = (s: HistoricalOddsSeries, i: number) => s.bookmakers[0]!.markets[0]!.points[i]!.outcomes;

describe("replaySeries", () => {
  it("an exchange point (null price, mid_prob) replaces the whole market", () => {
    const series = seriesWith([
      { recorded_at: "t0", outcomes: [
        { name: "A", price: null, point: 3.5, mid_prob: 0.5 },
        { name: "B", price: null, point: -3.5, mid_prob: 0.5 },
      ] },
      { recorded_at: "t1", outcomes: [
        { name: "A", price: null, point: 4.5, mid_prob: 0.5 },
        { name: "B", price: null, point: -4.5, mid_prob: 0.5 },
      ] },
    ]);
    expect(outcomesAt(replaySeries(series), 1).map((o) => o.point)).toEqual([4.5, -4.5]);
  });

  it("applies delta points in order, matching outcomes by name and point", () => {
    const series = seriesWith([
      {
        recorded_at: "t0",
        outcomes: [
          { name: "Atlanta Falcons", price: -110, point: 3 },
          { name: "Carolina Panthers", price: -110, point: -3 },
          { name: "Atlanta Falcons", price: 120, point: 1.5 },
          { name: "Carolina Panthers", price: -140, point: -1.5 },
        ],
      },
      { recorded_at: "t1", outcomes: [{ name: "Atlanta Falcons", price: -115, point: 3 }] },
      {
        recorded_at: "t2",
        outcomes: [
          { name: "Atlanta Falcons", price: null, point: 1.5, removed: true },
          { name: "Atlanta Falcons", price: 140, point: 0.5 },
        ],
      },
    ]);
    const out = replaySeries(series);
    expect(outcomesAt(out, 0)).toHaveLength(4);
    expect(outcomesAt(out, 1)).toEqual([
      { name: "Atlanta Falcons", price: -115, point: 3 },
      { name: "Carolina Panthers", price: -110, point: -3 },
      { name: "Atlanta Falcons", price: 120, point: 1.5 },
      { name: "Carolina Panthers", price: -140, point: -1.5 },
    ]);
    expect(outcomesAt(out, 2)).toEqual([
      { name: "Atlanta Falcons", price: -115, point: 3 },
      { name: "Carolina Panthers", price: -110, point: -3 },
      { name: "Carolina Panthers", price: -140, point: -1.5 },
      { name: "Atlanta Falcons", price: 140, point: 0.5 },
    ]);
    expect(out.bookmakers[0]!.markets[0]!.points.map((p) => p.recorded_at)).toEqual(["t0", "t1", "t2"]);
    // input untouched
    expect(outcomesAt(series, 1)).toHaveLength(1);
  });

  it("keeps team-total sides apart by description", () => {
    const series = seriesWith([
      {
        recorded_at: "t0",
        outcomes: [
          { name: "Over", description: "Atlanta Falcons", price: -110, point: 21.5 },
          { name: "Over", description: "Carolina Panthers", price: -105, point: 21.5 },
        ],
      },
      { recorded_at: "t1", outcomes: [{ name: "Over", description: "Carolina Panthers", price: -120, point: 21.5 }] },
    ]);
    expect(outcomesAt(replaySeries(series), 1).map((o) => o.price)).toEqual([-110, -120]);
  });

  it("is reachable as client.historical.replay and makes no request", async () => {
    const { fn } = mockFetch();
    const out = client().historical.replay(base);
    expect(out.bookmakers[0]!.markets.map((m) => m.points.length)).toEqual([2, 1, 0]);
    expect(fn).not.toHaveBeenCalled();
  });
});
