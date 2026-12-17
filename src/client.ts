import {
  AuthenticationError,
  ConnectionError,
  OddsLinkError,
  errorFromResponse,
  parseRetryAfter,
} from "./errors";
import { paginate } from "./pagination";
import { replaySeries } from "./replay";
import { isRetryable, retryDelayMs, sleep } from "./retry";
import type {
  BookmakerInfo,
  ClvAnswer,
  ClvParams,
  Event,
  EventOdds,
  EventOddsParams,
  EventProps,
  EventPropsParams,
  EventsParams,
  HistoricalEvent,
  HistoricalEvents,
  HistoricalEventsParams,
  HistoricalOddsParams,
  HistoricalOddsSeries,
  HistoricalOddsSnapshot,
  HistoricalPropsParams,
  HistoricalPropsResultsParams,
  HistoricalPropsSeries,
  HistoricalPropsSnapshot,
  MarketInfo,
  MarketsParams,
  OddsParams,
  PickemPayoutTable,
  PropsParams,
  ScoreRow,
  ScoresParams,
  Sport,
  UsageResponse,
} from "./types";
import { VERSION } from "./version";

export const DEFAULT_BASE_URL = "https://oddslink.app";

export interface ClientOptions {
  /** Defaults to the ODDSLINK_API_KEY environment variable. */
  apiKey?: string;
  /** Defaults to https://oddslink.app. */
  baseUrl?: string;
  /** Per-attempt timeout in milliseconds. Default 30000. */
  timeoutMs?: number;
  /** Retries after the first attempt for retryable errors. Default 3; 0 disables. */
  maxRetries?: number;
}

/** Quota and request details from the last response (success or error). */
export interface ResponseMeta {
  status: number;
  requestId: string | undefined;
  /** Speed limit: X-RateLimit-Limit / -Remaining / -Reset (seconds). */
  rateLimit: { limit?: number; remaining?: number; reset?: number };
  /** Monthly allowance: x-requests-used / -remaining / -last. Absent on a rejected key or 429 SPEED_LIMIT. */
  usage: { used?: number; remaining?: number; last?: number };
  /** All response headers, lower-case names. */
  headers: Record<string, string>;
}

type QueryValue = string | number | boolean | readonly string[] | null | undefined;
type Query = Record<string, QueryValue>;

export class OddsLink {
  readonly baseUrl: string;
  readonly timeoutMs: number;
  readonly maxRetries: number;
  /** Quota headers of the last response, or undefined before the first call. */
  lastMeta: ResponseMeta | undefined;
  readonly #apiKey: string;

  readonly sports = {
    /** All sports. Free. */
    list: () => this.#get<Sport[]>("/v1/sports"),
  };

  readonly bookmakers = {
    /** All books and exchanges. Free. */
    list: () => this.#get<BookmakerInfo[]>("/v1/bookmakers"),
  };

  readonly markets = {
    /** Market keys, optionally for one sport. Free. */
    list: (params: MarketsParams = {}) => this.#get<MarketInfo[]>("/v1/markets", { ...params }),
  };

  readonly pickem = {
    /** Published pick'em entry payouts. Free. */
    payouts: () => this.#get<PickemPayoutTable[]>("/v1/pickem/payouts"),
  };

  readonly account = {
    /** This key's plan, allowance and usage. Free. */
    usage: () => this.#get<UsageResponse>("/v1/account/usage"),
  };

  readonly events = {
    /** Upcoming fixtures, no prices. Free. */
    list: (sport: string, params: EventsParams = {}) =>
      this.#get<Event[]>(`/v1/sports/${enc(sport)}/events`, { ...params }),
    /** Fixtures in play, no prices. Growth and up. */
    listLive: (sport: string, params: EventsParams = {}) =>
      this.#get<Event[]>(`/v1/sports/${enc(sport)}/events/live`, { ...params }),
  };

  readonly scores = {
    /** Live and final scores (finals from the last 7 days). Every plan, free. */
    list: (sport: string, params: ScoresParams = {}) =>
      this.#get<ScoreRow[]>(`/v1/sports/${enc(sport)}/scores`, { ...params }),
  };

  readonly odds = {
    /** Upcoming fixtures with prices. */
    list: (sport: string, params: OddsParams = {}) =>
      this.#get<EventOdds[]>(`/v1/sports/${enc(sport)}/odds`, { ...params }),
    /** Fixtures in play with prices. Growth and up. */
    listLive: (sport: string, params: OddsParams = {}) =>
      this.#get<EventOdds[]>(`/v1/sports/${enc(sport)}/odds/live`, { ...params }),
    /** One fixture's prices. */
    get: (sport: string, eventId: string, params: EventOddsParams = {}) =>
      this.#get<EventOdds>(`/v1/sports/${enc(sport)}/events/${enc(eventId)}/odds`, { ...params }),
  };

  readonly props = {
    /** Player props across a sport's upcoming fixtures. Growth and up. */
    list: (sport: string, params: PropsParams) =>
      this.#get<EventProps[]>(`/v1/sports/${enc(sport)}/props`, { ...params }),
    /** Player props for fixtures in play. Growth and up. */
    listLive: (sport: string, params: PropsParams) =>
      this.#get<EventProps[]>(`/v1/sports/${enc(sport)}/props/live`, { ...params }),
    /** Player props for one fixture. Growth and up. */
    get: (sport: string, eventId: string, params: EventPropsParams) =>
      this.#get<EventProps>(`/v1/sports/${enc(sport)}/events/${enc(eventId)}/props`, { ...params }),
  };

  readonly historical = {
    /** One page of archived fixtures. Use `iterEvents` to walk every page. Scale and Business. */
    events: (sport: string, params: HistoricalEventsParams = {}) =>
      this.#get<HistoricalEvents>(`/v1/historical/sports/${enc(sport)}/events`, { ...params }),
    /** Every archived fixture matching the filters, following `next_cursor`. */
    iterEvents: (sport: string, params: HistoricalEventsParams = {}): AsyncGenerator<HistoricalEvent, void, undefined> =>
      paginate((p) => this.historical.events(sport, p), params),
    /** The full recorded price series. Later points may hold only changed outcomes; see `replay`. */
    oddsSeries: (sport: string, eventId: string, params: HistoricalOddsParams = {}) =>
      this.#get<HistoricalOddsSeries>(this.#hist(sport, eventId, "odds"), { ...params }),
    /** Each book's opening line. */
    openers: (sport: string, eventId: string, params: HistoricalOddsParams = {}) =>
      this.#get<HistoricalOddsSnapshot>(this.#hist(sport, eventId, "openers"), { ...params }),
    /** Each book's closing line. */
    closing: (sport: string, eventId: string, params: HistoricalOddsParams = {}) =>
      this.#get<HistoricalOddsSnapshot>(this.#hist(sport, eventId, "closing"), { ...params }),
    /** Closing line value of one bet. */
    clv: (sport: string, eventId: string, params: ClvParams) =>
      this.#get<ClvAnswer>(this.#hist(sport, eventId, "clv"), { ...params }),
    /** Recorded prop checkpoints. */
    propsSeries: (sport: string, eventId: string, params: HistoricalPropsResultsParams) =>
      this.#get<HistoricalPropsSeries>(this.#hist(sport, eventId, "props"), { ...params }),
    /** Recorded prop price changes. */
    propsMovement: (sport: string, eventId: string, params: HistoricalPropsParams) =>
      this.#get<HistoricalPropsSeries>(this.#hist(sport, eventId, "props/movement"), { ...params }),
    /** Each prop selection as first observed. */
    propsOpeners: (sport: string, eventId: string, params: HistoricalPropsResultsParams) =>
      this.#get<HistoricalPropsSnapshot>(this.#hist(sport, eventId, "props/openers"), { ...params }),
    /** Each prop selection as last observed before kickoff. */
    propsClosing: (sport: string, eventId: string, params: HistoricalPropsResultsParams) =>
      this.#get<HistoricalPropsSnapshot>(this.#hist(sport, eventId, "props/closing"), { ...params }),
    /** Rebuild the full market at each point of an `oddsSeries` answer. No request is made. */
    replay: replaySeries,
  };

  constructor(options: ClientOptions = {}) {
    const apiKey = (options.apiKey ?? readEnvKey())?.trim();
    if (!apiKey) {
      throw new AuthenticationError({
        code: "MISSING_KEY",
        message: "No API key: pass { apiKey } or set the ODDSLINK_API_KEY environment variable.",
      });
    }
    this.#apiKey = apiKey;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.maxRetries = Math.max(0, options.maxRetries ?? 3);
  }

  #hist(sport: string, eventId: string, tail: string): string {
    return `/v1/historical/sports/${enc(sport)}/events/${enc(eventId)}/${tail}`;
  }

  async #get<T>(path: string, query: Query = {}): Promise<T> {
    const url = this.baseUrl + path + toQueryString(query);
    const headers = {
      "X-API-Key": this.#apiKey,
      Accept: "application/json",
      "Accept-Encoding": "gzip",
      "User-Agent": `oddslink-js/${VERSION}`,
    };
    for (let attempt = 0; ; attempt++) {
      let err: OddsLinkError;
      try {
        const res = await fetch(url, {
          method: "GET",
          headers,
          // Never follow a redirect: fetch would send X-API-Key on to the new host.
          redirect: "manual",
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        const resHeaders = headersToObject(res.headers);
        this.lastMeta = toMeta(res.status, resHeaders);
        const text = await res.text();
        if (res.ok) {
          try {
            return JSON.parse(text) as T;
          } catch (cause) {
            throw new OddsLinkError({
              message: `Response from ${path} is not valid JSON`,
              statusCode: res.status,
              requestId: resHeaders["x-request-id"],
              headers: resHeaders,
              cause,
            });
          }
        }
        err = errorFromResponse(res.status, text, resHeaders);
      } catch (cause) {
        if (cause instanceof OddsLinkError) throw cause;
        const timedOut = cause instanceof Error && cause.name === "TimeoutError";
        const raw = cause instanceof Error ? cause.message : String(cause);
        const detail = this.#redact(raw);
        err = new ConnectionError({
          message: timedOut
            ? `Request to ${path} timed out after ${this.timeoutMs} ms`
            : `Request to ${path} failed: ${detail}`,
          // A bad key value can be echoed in fetch's own error: keep the cause only when it holds no key.
          ...(detail === raw ? { cause } : {}),
        });
      }
      if (attempt >= this.maxRetries || !isRetryable(err)) throw err;
      await sleep(retryDelayMs(attempt, parseRetryAfter(err.headers["retry-after"])));
    }
  }

  #redact(text: string): string {
    return text.split(this.#apiKey).join("***");
  }
}

function enc(segment: string): string {
  const value = String(segment);
  // "." and ".." would be collapsed by URL parsing and hit another path.
  if (value === "" || value === "." || value === "..") {
    throw new TypeError(`Invalid path segment: ${JSON.stringify(value)}`);
  }
  return encodeURIComponent(value);
}

/** camelCase names go on the wire as-is; arrays become comma-separated; undefined/null are skipped. */
export function toQueryString(query: Query): string {
  const parts: string[] = [];
  for (const [name, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    const text = Array.isArray(value) ? value.join(",") : String(value);
    parts.push(`${encodeURIComponent(name)}=${encodeURIComponent(text)}`);
  }
  return parts.length ? `?${parts.join("&")}` : "";
}

function headersToObject(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  headers.forEach((value, name) => {
    out[name.toLowerCase()] = value;
  });
  return out;
}

function toMeta(status: number, h: Record<string, string>): ResponseMeta {
  return {
    status,
    requestId: h["x-request-id"],
    rateLimit: {
      limit: num(h["x-ratelimit-limit"]),
      remaining: num(h["x-ratelimit-remaining"]),
      reset: num(h["x-ratelimit-reset"]),
    },
    usage: {
      used: num(h["x-requests-used"]),
      remaining: num(h["x-requests-remaining"]),
      last: num(h["x-requests-last"]),
    },
    headers: h,
  };
}

function num(v: string | undefined): number | undefined {
  if (v === undefined || v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function readEnvKey(): string | undefined {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.ODDSLINK_API_KEY;
}
