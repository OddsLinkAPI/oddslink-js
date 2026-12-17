# OddsLink JavaScript/TypeScript client

Official JavaScript/TypeScript client for the [OddsLink API](https://oddslink.app): odds from 50+ sportsbooks and exchanges in one JSON API.

[![npm](https://img.shields.io/npm/v/oddslink.svg)](https://www.npmjs.com/package/oddslink)
[![CI](https://github.com/OddsLinkAPI/oddslink-js/actions/workflows/ci.yml/badge.svg)](https://github.com/OddsLinkAPI/oddslink-js/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Typed responses, automatic retries, cursor pagination and a command-line tool. Node 18 or later, ESM and CommonJS, no runtime dependencies.

## Install

**Not on npm yet.** Do not install `oddslink` from npm until this note is gone. The command will be:

```sh
npm install oddslink
```

Get a free API key at [oddslink.app/pricing](https://oddslink.app/pricing/) and set it as `ODDSLINK_API_KEY`.

> **Keep your key on the server.** Anything shipped to a browser can be read by its users. Call OddsLink from your backend and never put the key in front-end code.

## Quickstart

TypeScript or ESM:

```ts
import { OddsLink } from "oddslink";

const client = new OddsLink(); // reads ODDSLINK_API_KEY

const events = await client.odds.list("nfl", { oddsFormat: "decimal" });
for (const e of events) {
  console.log(e.away_team, "@", e.home_team);
}
```

CommonJS:

```js
const { OddsLink } = require("oddslink");

const client = new OddsLink({ apiKey: process.env.ODDSLINK_API_KEY });

client.odds.list("nfl", { oddsFormat: "decimal" }).then((events) => {
  for (const e of events) console.log(e.away_team, "@", e.home_team);
});
```

Options: `new OddsLink({ apiKey, baseUrl, timeoutMs, maxRetries })`. `apiKey` defaults to `process.env.ODDSLINK_API_KEY`, `timeoutMs` to 30000, `maxRetries` to 3.

## Methods

Arguments use the API's own camelCase names (`oddsFormat`, `eventIds`, `commenceTimeFrom`, ...). `markets`, `bookmakers`, `eventIds`, `periods` and `league` take an array or a comma-separated string. Book keys are lowercase (`draftkings`). Event ids are opaque strings; pass them back as returned.

| Method | Endpoint |
|---|---|
| `sports.list()` | `GET /v1/sports` |
| `bookmakers.list()` | `GET /v1/bookmakers` |
| `markets.list({ sport })` | `GET /v1/markets` |
| `pickem.payouts()` | `GET /v1/pickem/payouts` |
| `account.usage()` | `GET /v1/account/usage` |
| `events.list(sport, params)` / `events.listLive(...)` | `GET /v1/sports/{sport}/events[/live]` |
| `scores.list(sport, { live })` | `GET /v1/sports/{sport}/scores` |
| `odds.list(sport, params)` / `odds.listLive(...)` | `GET /v1/sports/{sport}/odds[/live]` |
| `odds.get(sport, eventId, params)` | `GET /v1/sports/{sport}/events/{id}/odds` |
| `props.list(sport, { markets })` / `props.listLive(...)` | `GET /v1/sports/{sport}/props[/live]` |
| `props.get(sport, eventId, { markets })` | `GET /v1/sports/{sport}/events/{id}/props` |
| `historical.events(sport, params)` | `GET /v1/historical/sports/{sport}/events` (one page) |
| `historical.iterEvents(sport, params)` | every page, following `next_cursor` |
| `historical.oddsSeries / openers / closing(sport, eventId, params)` | `.../events/{id}/odds`, `/openers`, `/closing` |
| `historical.clv(sport, eventId, { bookmaker, market, outcome, price })` | `.../events/{id}/clv` |
| `historical.propsSeries / propsMovement / propsOpeners / propsClosing(sport, eventId, { markets })` | `.../events/{id}/props[/movement\|/openers\|/closing]` |
| `historical.replay(series)` | rebuilds full markets from an `oddsSeries` answer (no request) |

Response objects follow the [API reference](https://oddslink.app/docs/api-reference/). Types are exported (`EventOdds`, `EventProps`, `ScoreRow`, ...). Fields the API adds later are kept on the objects. Lists such as plan names or size kinds are typed as `string`, since they can gain values.

## Examples

### Best price across books

```ts
// Best moneyline price for each side across every book.
import { OddsLink } from "oddslink";

const client = new OddsLink(); // reads ODDSLINK_API_KEY

const events = await client.odds.list("nfl", { markets: "h2h", oddsFormat: "decimal" });
for (const event of events) {
  const best = new Map<string, { price: number; book: string }>();
  for (const book of event.bookmakers) {
    for (const market of book.markets) {
      if (market.key !== "h2h" || market.period) continue; // full game only
      for (const outcome of market.outcomes) {
        const current = best.get(outcome.name);
        if (!current || outcome.price > current.price) {
          best.set(outcome.name, { price: outcome.price, book: book.title });
        }
      }
    }
  }
  console.log(`${event.away_team} @ ${event.home_team}`);
  for (const [side, { price, book }] of best) console.log(`  ${side}: ${price} at ${book}`);
}
```

### Line movement (Scale or Business)

The first point of a series holds each book's full market. Later points can hold only the outcomes that changed, and a price the book took down comes back as `removed: true`. `historical.replay()` applies the points in order (matching outcomes by name, point and description) so each point carries the full market. Exchange and prediction-market points are whole markets and replace the state. Some sportsbook markets are also sent as whole-market checkpoints without being marked as such, and games recorded before 10 December 2026 have no removal records; in both cases a line that moved away stays in the rebuilt market. For just the start and end, compare `openers` with `closing`.

```ts
// Pinnacle's spread over time for last week's NFL games. Needs Scale or Business.
import { OddsLink } from "oddslink";

const client = new OddsLink();

const page = await client.historical.events("nfl", {
  commenceTimeFrom: "2026-12-07T00:00:00Z",
  commenceTimeTo: "2026-12-14T00:00:00Z",
  limit: 5,
});

for (const event of page.events) {
  // An ambiguous legacy fixture needs storedCommenceTime (one of event.stored_commence_times).
  if (event.history_ambiguous) continue;
  console.log(`${event.away_team} @ ${event.home_team}`);

  // Later series points can hold only the outcomes that changed. replay() rebuilds
  // the full market at each point (no extra request).
  const series = client.historical.replay(
    await client.historical.oddsSeries("nfl", event.id, { markets: "spreads", bookmakers: "pinnacle" }),
  );
  for (const book of series.bookmakers) {
    for (const market of book.markets) {
      for (const point of market.points) {
        const home = point.outcomes
          .filter((o) => o.name === event.home_team && o.price !== null)
          .map((o) => `${o.point} (${o.price})`);
        console.log(`  ${point.recorded_at}: ${event.home_team} ${home.join(", ")}`);
      }
    }
  }

  // Or compare the opening and closing main lines directly.
  const filters = { markets: "spreads", bookmakers: "pinnacle" };
  const [open, close] = await Promise.all([
    client.historical.openers("nfl", event.id, filters),
    client.historical.closing("nfl", event.id, filters),
  ]);
  const mainHome = (snap: typeof open) =>
    snap.bookmakers[0]?.markets[0]?.outcomes.find((o) => o.main && o.name === event.home_team);
  console.log(`  open ${mainHome(open)?.point} -> close ${mainHome(close)?.point}`);
}
```

Walk every archived fixture with `historical.iterEvents()`:

```ts
for await (const event of client.historical.iterEvents("nfl", { commenceTimeFrom: "2026-12-11T00:00:00Z" })) {
  console.log(event.id);
}
```

### Player props (Growth or above)

```ts
// Best Over and Under for each player's passing-yards line. Needs Growth or above.
import { OddsLink } from "oddslink";

const client = new OddsLink();

const events = await client.props.list("nfl", { markets: "player_pass_yds", oddsFormat: "decimal" });
for (const event of events) {
  console.log(`${event.away_team} @ ${event.home_team}`);
  const lines = new Map<string, { player: string; point: number | undefined; best: Record<string, { price: number; book: string }> }>();
  for (const row of event.props) {
    const key = `${row.player_id ?? row.player}|${row.point ?? ""}`;
    const line = lines.get(key) ?? { player: row.player, point: row.point, best: {} };
    for (const outcome of row.outcomes) {
      if (outcome.price === undefined) continue; // pick'em rows carry payout_multiplier instead
      const current = line.best[outcome.name];
      if (!current || outcome.price > current.price) {
        line.best[outcome.name] = { price: outcome.price, book: row.bookmaker.title };
      }
    }
    lines.set(key, line);
  }
  for (const { player, point, best } of lines.values()) {
    const sides = Object.entries(best).map(([side, b]) => `${side} ${b.price} (${b.book})`);
    console.log(`  ${player} ${point ?? ""}: ${sides.join(", ")}`);
  }
}
```

### Scores (every plan)

Live and final scores; finals stay listed for 7 days.

```ts
// Final scores from the last 7 days. Every plan; does not count against the allowance.
import { OddsLink } from "oddslink";

const client = new OddsLink();

const rows = await client.scores.list("nfl");
for (const row of rows) {
  if (row.score.final) {
    console.log(`${row.away_team} ${row.score.away}, ${row.home_team} ${row.score.home}`);
  }
}
```

## Errors and retries

Every error is an `OddsLinkError` with `statusCode`, `code`, `message`, `requestId`, `docsUrl`, `details` and `headers`.

| Class | HTTP | Codes |
|---|---|---|
| `BadRequestError` | 400 | `BAD_REQUEST`, `INVALID_PARAMETER` |
| `AuthenticationError` | 401 | `MISSING_KEY`, `INVALID_KEY` |
| `PlanRequiredError` | 403 | `PLAN_REQUIRED` (`currentPlan`, `requiredPlan`) |
| `NotFoundError` | 404 | `UNKNOWN_SPORT`, `UNKNOWN_EVENT`, `NOT_FOUND` |
| `AmbiguousEventError` | 409 | `AMBIGUOUS_EVENT` (`storedCommenceTimes`; retry with `storedCommenceTime`) |
| `ValidationError` | 422 | `VALIDATION_ERROR`, `INVALID_MARKET`, `INVALID_CURSOR`, `INVALID_STORED_COMMENCE_TIME` |
| `InvalidBookmakerError` | 422 | `INVALID_BOOKMAKER` (`validBookmakers`) |
| `RateLimitError` | 429 | `SPEED_LIMIT` |
| `AllowanceSpentError` | 429 | `ALLOWANCE_SPENT` |
| `OddsUnavailableError` | 503 | `ODDS_UNAVAILABLE` and any other 503 |
| `ServerError` | 5xx | `INTERNAL_ERROR` and others |
| `ConnectionError` | none | network failure or timeout |

```ts
import { OddsLink, PlanRequiredError } from "oddslink";

const client = new OddsLink();
try {
  await client.props.list("nfl", { markets: "player_pass_yds" });
} catch (err) {
  if (err instanceof PlanRequiredError) console.log(`Needs ${err.requiredPlan}, you have ${err.currentPlan}`);
  else throw err;
}
```

The client retries 429 `SPEED_LIMIT`, 503, 500, 502, 504 and network errors up to 3 times. It waits the `Retry-After` seconds when the response sends one, otherwise 0.5 s, 1 s, 2 s with a little jitter. `ALLOWANCE_SPENT` and other 4xx errors are never retried. Change it with `new OddsLink({ maxRetries: 0 })`.

## Plans and usage

```ts
const usage = await client.account.usage();
console.log(usage.plan, usage.requests_used_this_period, "/", usage.requests_allowance);

// Quota headers of the last call (success or error):
console.log(client.lastMeta?.usage.remaining, client.lastMeta?.rateLimit.remaining);
```

- Free: 1,000 requests a month, pre-match only. Paid plans: Starter, Growth, Scale, Business. See [pricing](https://oddslink.app/pricing/).
- In-play (`listLive`, or a started fixture by id) and player props: Growth and up.
- History, `results: true` and CLV: Scale and Business.
- Scores: every plan.
- Odds, props and history calls count as requests. Sports, bookmakers, markets, events, scores and account calls are free.

## Command line

```sh
export ODDSLINK_API_KEY=...
npx oddslink sports
npx oddslink odds nfl --markets h2h,spreads --bookmakers pinnacle,draftkings --format decimal
npx oddslink props nfl --markets player_pass_yds
npx oddslink scores nfl --live
npx oddslink usage
```

Prints JSON. Run `npx oddslink --help` for every command.

## Links

- Website: [oddslink.app](https://oddslink.app)
- Docs: [oddslink.app/docs](https://oddslink.app/docs/)
- API reference: [oddslink.app/docs/api-reference](https://oddslink.app/docs/api-reference/)
- Errors: [oddslink.app/docs/errors](https://oddslink.app/docs/errors/)
- Free API key: [oddslink.app/pricing](https://oddslink.app/pricing/)
- Python client: [OddsLinkAPI/oddslink-python](https://github.com/OddsLinkAPI/oddslink-python)

## License

MIT
