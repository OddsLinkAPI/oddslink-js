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
