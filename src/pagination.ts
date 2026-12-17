import type { HistoricalEvent, HistoricalEvents, HistoricalEventsParams } from "./types";

/**
 * Follow `next_cursor` page by page with the same filters, yielding each event.
 * Each page is requested once; a retried page re-sends only its own cursor.
 */
export async function* paginate(
  fetchPage: (params: HistoricalEventsParams) => Promise<HistoricalEvents>,
  params: HistoricalEventsParams,
): AsyncGenerator<HistoricalEvent, void, undefined> {
  let cursor = params.cursor;
  for (;;) {
    const page = await fetchPage({ ...params, cursor });
    yield* page.events;
    if (!page.next_cursor) return;
    cursor = page.next_cursor;
  }
}
