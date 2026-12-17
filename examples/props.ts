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
