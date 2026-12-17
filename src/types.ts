// Named response and parameter types for the OddsLink v1 API.
// Response types come from src/schema.ts, which is generated from spec/openapi.json
// (`npm run generate`). Every object type keeps an index signature, so fields the
// spec does not list yet (the API only adds within v1) stay reachable.

import type { components } from "./schema";

type Schemas = components["schemas"];

export type Sport = Schemas["Sport"];
export type BookmakerInfo = Schemas["BookmakerInfo"];
export type MarketInfo = Schemas["MarketInfo"];
export type PickemPayoutTable = Schemas["PickemPayoutTable"];
export type UsageResponse = Schemas["UsageResponse"];

export type Event = Schemas["Event"];
export type Score = Schemas["Score"];
export type ScoreRow = Schemas["ScoreRow"];
export type League = Schemas["League"];
export type Tournament = Schemas["Tournament"];
export type Timestamp = Schemas["Timestamp"];
export type Price = Schemas["Price"];
export type Size = Schemas["Size"];
export type Period = Schemas["Period"];

export type Outcome = Schemas["Outcome"];
export type Market = Schemas["Market"];
export type BookmakerOdds = Schemas["BookmakerOdds"];
export type EventOdds = Schemas["EventOdds"];

export type PropOutcome = Schemas["PropOutcome"];
export type PropRow = Schemas["PropRow"];
export type EventProps = Schemas["EventProps"];

export type HistoricalEvents = Schemas["HistoricalEvents"];
export type HistoricalEvent = HistoricalEvents["events"][number];
export type HistoricalOddsSeries = Schemas["HistoricalOddsSeries"];
export type HistoricalBookmakerSeries = Schemas["HistoricalBookmakerSeries"];
export type HistoricalMarketSeries = Schemas["HistoricalMarketSeries"];
export type SeriesPoint = Schemas["SeriesPoint"];
/** `removed: true` (with `price: null`) marks a price the book took down. */
export type HistoricalOutcome = Schemas["HistoricalOutcome"] & { removed?: boolean };
export type HistoricalOddsSnapshot = Schemas["HistoricalOddsSnapshot"];
export type HistoricalPropsSeries = Schemas["HistoricalPropsSeries"];
export type HistoricalPropsSnapshot = Schemas["HistoricalPropsSnapshot"];
export type ClvAnswer = Schemas["ClvAnswer"];

/** The error envelope body: `{ error: { code, message, docs_url, request_id, ... } }`. */
export type ErrorBody = Schemas["Error"];

// ---- Parameters -----------------------------------------------------------
// Argument names are the wire names (camelCase). A list argument accepts an
// array or a comma-separated string. Book keys are lowercase (`draftkings`).

export type ListParam = string | readonly string[];
export type DateFormat = "iso" | "unix";
export type OddsFormat = "american" | "decimal";
export type Devig = boolean | "true" | "false" | "power" | "multiplicative" | "shin" | "additive";
export type Fees = boolean | "taker" | "true" | "false";

export interface MarketsParams {
  sport?: string;
}

export interface EventsParams {
  league?: ListParam;
  tournament?: string;
  commenceTimeFrom?: string;
  commenceTimeTo?: string;
  dateFormat?: DateFormat;
}

export interface ScoresParams {
  league?: ListParam;
  tournament?: string;
  eventIds?: ListParam;
  /** Only fixtures in play. Default false (in play and finals from the last 7 days). */
  live?: boolean;
  dateFormat?: DateFormat;
}

interface PriceParams {
  /** US state for state-specific bet-slip links, e.g. `nj`. */
  state?: string;
  league?: ListParam;
  tournament?: string;
  periods?: ListParam;
  bookmakers?: ListParam;
  oddsFormat?: OddsFormat;
  devig?: Devig;
  fees?: Fees;
  dateFormat?: DateFormat;
}

export interface EventOddsParams extends PriceParams {
  /** Omit for the main h2h, spreads and totals. */
  markets?: ListParam;
}

export interface OddsParams extends EventOddsParams {
  eventIds?: ListParam;
  commenceTimeFrom?: string;
  commenceTimeTo?: string;
}

export interface EventPropsParams extends PriceParams {
  /** Required, e.g. `player_pass_yds`. */
  markets: ListParam;
}

export interface PropsParams extends EventPropsParams {
  eventIds?: ListParam;
}

export interface HistoricalEventsParams {
  commenceTimeFrom?: string;
  commenceTimeTo?: string;
  /** Page size, 1..1000 (default 100). */
  limit?: number;
  cursor?: string;
  dateFormat?: DateFormat;
}

export interface HistoricalOddsParams {
  /** Pick one stored kickoff after a 409 AMBIGUOUS_EVENT. */
  storedCommenceTime?: string | number;
  markets?: ListParam;
  periods?: ListParam;
  bookmakers?: ListParam;
  oddsFormat?: OddsFormat;
  devig?: Devig;
  fees?: Fees;
  /** Adds `result` per outcome and the final score. */
  results?: boolean;
  dateFormat?: DateFormat;
}

export interface ClvParams {
  bookmaker: string;
  market: string;
  outcome: string;
  price: number;
  point?: number;
  period?: string;
  description?: string;
  player?: string;
  /** Reference book for the closing line. Default `pinnacle`. */
  reference?: string;
  oddsFormat?: OddsFormat;
  dateFormat?: DateFormat;
  storedCommenceTime?: string | number;
}

export interface HistoricalPropsParams {
  /** Required, e.g. `player_pass_yds`. */
  markets: ListParam;
  storedCommenceTime?: string | number;
  periods?: ListParam;
  bookmakers?: ListParam;
  oddsFormat?: OddsFormat;
  dateFormat?: DateFormat;
}

export interface HistoricalPropsResultsParams extends HistoricalPropsParams {
  results?: boolean;
}
