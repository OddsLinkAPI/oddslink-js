// Final scores from the last 7 days. Every plan; does not count against the allowance.
import { OddsLink } from "oddslink";

const client = new OddsLink();

const rows = await client.scores.list("nfl");
for (const row of rows) {
  if (row.score.final) {
    console.log(`${row.away_team} ${row.score.away}, ${row.home_team} ${row.score.home}`);
  }
}
