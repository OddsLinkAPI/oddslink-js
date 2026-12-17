// Error classes. Every API error body is `{ error: { code, message, docs_url, request_id, ...details } }`.

export interface OddsLinkErrorInit {
  message: string;
  statusCode?: number;
  code?: string;
  requestId?: string;
  docsUrl?: string;
  details?: Record<string, unknown>;
  headers?: Record<string, string>;
  cause?: unknown;
}

export class OddsLinkError extends Error {
  /** HTTP status; undefined for network errors and client-side checks. */
  readonly statusCode: number | undefined;
  /** Machine-readable code such as `PLAN_REQUIRED`; undefined when the body had none. */
  readonly code: string | undefined;
  readonly requestId: string | undefined;
  readonly docsUrl: string | undefined;
  /** Extra fields from the error body (valid_bookmakers, stored_commence_times, current_plan, ...). */
  readonly details: Record<string, unknown>;
  /** Response headers, lower-case names. Never contains your API key. */
  readonly headers: Record<string, string>;

  constructor(init: OddsLinkErrorInit) {
    super(init.message, init.cause === undefined ? undefined : { cause: init.cause });
    this.name = new.target.name;
    this.statusCode = init.statusCode;
    this.code = init.code;
    this.requestId = init.requestId;
    this.docsUrl = init.docsUrl;
    this.details = init.details ?? {};
    this.headers = init.headers ?? {};
  }
}

/** 400 BAD_REQUEST, INVALID_PARAMETER. */
export class BadRequestError extends OddsLinkError {}

/** 401 MISSING_KEY, INVALID_KEY (also thrown before any request when no key is set). */
export class AuthenticationError extends OddsLinkError {}

/** 403 PLAN_REQUIRED. */
export class PlanRequiredError extends OddsLinkError {
  get currentPlan(): string | undefined {
    return asString(this.details.current_plan);
  }
  get requiredPlan(): string | undefined {
    return asString(this.details.required_plan);
  }
}

/** 404 UNKNOWN_SPORT, UNKNOWN_EVENT, NOT_FOUND. */
export class NotFoundError extends OddsLinkError {}

/** 409 AMBIGUOUS_EVENT: retry history with `storedCommenceTime` set to one of `storedCommenceTimes`. */
export class AmbiguousEventError extends OddsLinkError {
  get storedCommenceTimes(): number[] {
    return asNumbers(this.details.stored_commence_times);
  }
}

/** 422 VALIDATION_ERROR, INVALID_MARKET, INVALID_CURSOR, INVALID_STORED_COMMENCE_TIME, INVALID_BOOKMAKER. */
export class ValidationError extends OddsLinkError {
  /** Set on INVALID_STORED_COMMENCE_TIME. */
  get storedCommenceTimes(): number[] {
    return asNumbers(this.details.stored_commence_times);
  }
}

/** 422 INVALID_BOOKMAKER. */
export class InvalidBookmakerError extends ValidationError {
  get validBookmakers(): string[] {
    const v = this.details.valid_bookmakers;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  }
}

/** 429 SPEED_LIMIT: too many requests this second. Retried automatically. */
export class RateLimitError extends OddsLinkError {
  /** Seconds from the Retry-After header, when present. */
  get retryAfter(): number | undefined {
    return parseRetryAfter(this.headers["retry-after"]);
  }
}

/** 429 ALLOWANCE_SPENT: the monthly allowance is used up. Never retried. */
export class AllowanceSpentError extends OddsLinkError {}

/** 503 ODDS_UNAVAILABLE. Retried automatically. */
export class OddsUnavailableError extends OddsLinkError {
  get retryAfter(): number | undefined {
    return parseRetryAfter(this.headers["retry-after"]);
  }
}

/** 5xx INTERNAL_ERROR and other server errors. */
export class ServerError extends OddsLinkError {}

/** Network failure or timeout; no HTTP response was received. */
export class ConnectionError extends OddsLinkError {}

const BY_CODE: Record<string, typeof OddsLinkError> = {
  BAD_REQUEST: BadRequestError,
  INVALID_PARAMETER: BadRequestError,
  MISSING_KEY: AuthenticationError,
  INVALID_KEY: AuthenticationError,
  PLAN_REQUIRED: PlanRequiredError,
  UNKNOWN_SPORT: NotFoundError,
  UNKNOWN_EVENT: NotFoundError,
  NOT_FOUND: NotFoundError,
  AMBIGUOUS_EVENT: AmbiguousEventError,
  VALIDATION_ERROR: ValidationError,
  INVALID_MARKET: ValidationError,
  INVALID_CURSOR: ValidationError,
  INVALID_STORED_COMMENCE_TIME: ValidationError,
  INVALID_BOOKMAKER: InvalidBookmakerError,
  SPEED_LIMIT: RateLimitError,
  ALLOWANCE_SPENT: AllowanceSpentError,
  ODDS_UNAVAILABLE: OddsUnavailableError,
};

const BY_STATUS: Record<number, typeof OddsLinkError> = {
  400: BadRequestError,
  401: AuthenticationError,
  403: PlanRequiredError,
  404: NotFoundError,
  409: AmbiguousEventError,
  422: ValidationError,
  429: RateLimitError,
  503: OddsUnavailableError,
};

function classFor(status: number, code: string | undefined): typeof OddsLinkError {
  const byCode = code === undefined ? undefined : BY_CODE[code];
  if (byCode) return byCode;
  const byStatus = BY_STATUS[status];
  if (byStatus) return byStatus;
  return status >= 500 ? ServerError : OddsLinkError;
}

/** Build the right error from a non-2xx status, its raw body text and its headers. */
export function errorFromResponse(
  status: number,
  bodyText: string,
  headers: Record<string, string>,
): OddsLinkError {
  let envelope: Record<string, unknown> | undefined;
  try {
    const parsed: unknown = JSON.parse(bodyText);
    const inner = (parsed as { error?: unknown } | null)?.error;
    if (inner && typeof inner === "object" && !Array.isArray(inner)) {
      envelope = inner as Record<string, unknown>;
    }
  } catch {
    // not JSON: keep the text below
  }
  const { code, message, docs_url, request_id, ...details } = envelope ?? {};
  const codeStr = asString(code);
  const Cls = classFor(status, codeStr);
  return new Cls({
    message:
      asString(message) ??
      `HTTP ${status}${bodyText ? `: ${bodyText.slice(0, 200)}` : ""}`,
    statusCode: status,
    code: codeStr,
    requestId: asString(request_id) ?? headers["x-request-id"],
    docsUrl: asString(docs_url),
    details,
    headers,
  });
}

export function parseRetryAfter(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function asString(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

function asNumbers(v: unknown): number[] {
  return Array.isArray(v) ? v.filter((x): x is number => typeof x === "number") : [];
}
