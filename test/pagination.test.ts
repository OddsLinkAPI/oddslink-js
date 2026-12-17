import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ServerError } from "../src/index";
import { client, mockFetch, settle } from "./helpers";

const ev = (id: string) => ({
  id,
  sport_key: "nfl",
  sport_title: "NFL",
  home_team: "H",
  away_team: "A",
  commence_time: "2026-09-20T17:00:00.000Z",
  status: "archived",
  history_ambiguous: false,
  stored_commence_times: [],
});
const page = (ids: string[], next: string | null) => ({
  body: { events: ids.map(ev), next_cursor: next, archive_from: "2026-01-01T00:00:00.000Z" },
});
const SERVER = { status: 500, body: { error: { code: "INTERNAL_ERROR", message: "x", docs_url: "", request_id: "r" } } };

const cursorsOf = (calls: { url: URL }[]) => calls.map((c) => c.url.searchParams.get("cursor"));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("historical.iterEvents", () => {
  it("fetches each page exactly once, following next_cursor with the same filters", async () => {
    const { calls } = mockFetch(page(["e1", "e2"], "c1"), page(["e3"], "c2"), page(["e4"], null));
    const ids: string[] = [];
    for await (const e of client().historical.iterEvents("nfl", {
      commenceTimeFrom: "2026-09-01T00:00:00Z",
      commenceTimeTo: "2026-09-30T00:00:00Z",
      limit: 2,
    })) {
      ids.push(e.id);
    }
    expect(ids).toEqual(["e1", "e2", "e3", "e4"]);
    expect(calls).toHaveLength(3);
    expect(cursorsOf(calls)).toEqual([null, "c1", "c2"]);
    for (const c of calls) {
      expect(c.url.searchParams.get("commenceTimeFrom")).toBe("2026-09-01T00:00:00Z");
      expect(c.url.searchParams.get("commenceTimeTo")).toBe("2026-09-30T00:00:00Z");
      expect(c.url.searchParams.get("limit")).toBe("2");
    }
  });

  it("a failed page is retried with its own cursor only; page 1 is never re-requested", async () => {
    const { calls } = mockFetch(page(["e1"], "c1"), SERVER, page(["e2"], "c2"), page(["e3"], null));
    const ids: string[] = [];
    await settle(
      (async () => {
        for await (const e of client().historical.iterEvents("nfl")) ids.push(e.id);
      })(),
    );
    expect(ids).toEqual(["e1", "e2", "e3"]);
    const perCursor: Record<string, number> = {};
    for (const c of cursorsOf(calls)) perCursor[String(c)] = (perCursor[String(c)] ?? 0) + 1;
    expect(perCursor).toEqual({ null: 1, c1: 2, c2: 1 });
    expect(calls).toHaveLength(4);
  });

  it("a page that fails past maxRetries stops the walk without re-requesting earlier pages", async () => {
    const { calls } = mockFetch(page(["e1"], "c1"), SERVER, SERVER);
    const ids: string[] = [];
    const walk = (async () => {
      for await (const e of client({ maxRetries: 1 }).historical.iterEvents("nfl")) ids.push(e.id);
    })();
    await expect(settle(walk)).rejects.toBeInstanceOf(ServerError);
    expect(ids).toEqual(["e1"]);
    expect(cursorsOf(calls)).toEqual([null, "c1", "c1"]);
  });

  it("starts from a given cursor", async () => {
    const { calls } = mockFetch(page(["e9"], null));
    const ids: string[] = [];
    for await (const e of client().historical.iterEvents("nfl", { cursor: "c5" })) ids.push(e.id);
    expect(ids).toEqual(["e9"]);
    expect(cursorsOf(calls)).toEqual(["c5"]);
  });

  it("historical.events returns one page with next_cursor", async () => {
    const { calls } = mockFetch(page(["e1"], "c1"));
    const p = await client().historical.events("nfl", { limit: 1 });
    expect(p.next_cursor).toBe("c1");
    expect(p.events.map((e) => e.id)).toEqual(["e1"]);
    expect(calls).toHaveLength(1);
  });
});
