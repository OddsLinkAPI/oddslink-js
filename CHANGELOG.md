# Changelog

## 0.1.0

First release.

- `OddsLink` client for the OddsLink v1 REST API: sports, bookmakers, markets, pick'em payouts,
  account usage, events, scores, odds, props and history (odds series, openers, closing, CLV, props history).
- Typed responses generated from the public OpenAPI spec; unknown fields are kept.
- Error classes per API error code; automatic retries for 429 SPEED_LIMIT, 503 and 500/502/504.
- `historical.iterEvents()` follows `next_cursor`; `historical.replay()` rebuilds full markets from a series.
- `oddslink` command-line tool.
- ESM and CommonJS builds, Node 18 and up, no runtime dependencies.
