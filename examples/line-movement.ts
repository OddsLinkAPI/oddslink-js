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
