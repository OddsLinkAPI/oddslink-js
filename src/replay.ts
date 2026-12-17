import type {
  HistoricalBookmakerSeries,
  HistoricalMarketSeries,
  HistoricalOddsSeries,
  HistoricalOutcome,
  SeriesPoint,
} from "./types";

/**
 * Rebuild the full market at every point of a historical odds series.
 *
 * The rule (https://oddslink.app/docs/guides/history/): for each bookmaker and
 * market the first point holds the full market; every later point holds only
 * the outcomes that changed. Apply points in order, matching outcomes by name
 * and point (and description, which tells team-total sides apart). An unseen
 * outcome is added; an outcome with `removed: true` is dropped.
 *
 * Returns a copy of the series where each point's `outcomes` is the full
 * market at that time. The input is not changed.
 *
 * Exchange and prediction-market quotes (price null with bid/ask/mid
 * probabilities) are whole-market checkpoints, so such a point replaces the state.
 *
 * Limit: sportsbook markets recorded without change rows also send whole-market
 * checkpoints, and the response does not mark them; there a line that moved
 * away is carried forward from the earlier checkpoint.
 */
export function replaySeries<T extends HistoricalOddsSeries>(series: T): T {
  return {
    ...series,
    bookmakers: series.bookmakers.map(
      (book): HistoricalBookmakerSeries => ({
        ...book,
        markets: book.markets.map((market) => replayMarket(market)),
      }),
    ),
  };
}

function replayMarket(market: HistoricalMarketSeries): HistoricalMarketSeries {
  const state = new Map<string, HistoricalOutcome>();
  const points: SeriesPoint[] = market.points.map((point) => {
    const outcomes = point.outcomes as HistoricalOutcome[];
    if (outcomes.some(isExchangeQuote)) state.clear();
    for (const outcome of outcomes) {
      const key = outcomeKey(outcome);
      if (outcome.removed === true) state.delete(key);
      else state.set(key, outcome);
    }
    return { ...point, outcomes: [...state.values()] };
  });
  return { ...market, points };
}

function outcomeKey(o: HistoricalOutcome): string {
  const description = typeof o.description === "string" ? o.description : "";
  return JSON.stringify([o.name, o.point ?? null, description]);
}

function isExchangeQuote(o: HistoricalOutcome): boolean {
  return (o.price === null || o.price === undefined) && (o.bid_prob != null || o.ask_prob != null || o.mid_prob != null);
}
