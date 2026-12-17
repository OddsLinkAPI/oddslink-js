import {
  ConnectionError,
  OddsLinkError,
  OddsUnavailableError,
  RateLimitError,
  ServerError,
} from "./errors";

const BASE_DELAY_MS = 500;
const MAX_BACKOFF_MS = 30_000;
const MAX_RETRY_AFTER_MS = 60_000;

/**
 * Retried: 429 SPEED_LIMIT, 503 ODDS_UNAVAILABLE, 500/502/504 and network errors or timeouts.
 * Never retried: 429 ALLOWANCE_SPENT, any other 429 or 503 code, and every other 4xx (409 included).
 */
export function isRetryable(err: OddsLinkError): boolean {
  if (err instanceof ConnectionError) return true;
  if (err instanceof RateLimitError) return err.code === "SPEED_LIMIT";
  if (err instanceof OddsUnavailableError) return err.code === "ODDS_UNAVAILABLE";
  if (err instanceof ServerError) {
    return err.statusCode === 500 || err.statusCode === 502 || err.statusCode === 504;
  }
  return false;
}

/**
 * Wait before retry number `attempt` (0-based): Retry-After seconds when the
 * response sent one (capped at 60 s), else 0.5 s, 1 s, 2 s ... with up to 25%
 * jitter, capped at 30 s.
 */
export function retryDelayMs(attempt: number, retryAfterSeconds?: number): number {
  if (retryAfterSeconds !== undefined) {
    return Math.min(retryAfterSeconds * 1000, MAX_RETRY_AFTER_MS);
  }
  const base = Math.min(BASE_DELAY_MS * 2 ** attempt, MAX_BACKOFF_MS);
  return Math.min(base * (1 + Math.random() * 0.25), MAX_BACKOFF_MS);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
