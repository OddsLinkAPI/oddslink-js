// Zero-dependency smoke test of the BUILT package, for Node 18, 20 and 22.
// Loads "oddslink" through ESM import and CJS require (package self-reference
// in the repo, node_modules after installing the tarball), stubs fetch so no
// request leaves the machine, and checks one call plus one counted retry.
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const esm = await import("oddslink");
const cjs = require("oddslink");
const KEY = "smoke_placeholder_not_a_key";

for (const [label, mod] of [["esm", esm], ["cjs", cjs]]) {
  assert.equal(typeof mod.OddsLink, "function", `${label}: OddsLink export`);
  assert.equal(typeof mod.replaySeries, "function", `${label}: replaySeries export`);

  const calls = [];
  const replies = [
    new Response(JSON.stringify({ error: { code: "SPEED_LIMIT", message: "slow down", docs_url: "", request_id: "r1" } }), {
      status: 429,
      headers: { "Retry-After": "0" },
    }),
    new Response(JSON.stringify([{ key: "nfl", title: "NFL" }]), {
      status: 200,
      headers: { "x-requests-used": "5", "X-RateLimit-Limit": "10" },
    }),
  ];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), key: init.headers["X-API-Key"] });
    const r = replies.shift();
    if (!r) throw new Error("unexpected extra request");
    return r;
  };

  const client = new mod.OddsLink({ apiKey: KEY });
  const sports = await client.sports.list();
  assert.deepEqual(sports, [{ key: "nfl", title: "NFL" }], `${label}: body`);
  assert.equal(calls.length, 2, `${label}: 429 SPEED_LIMIT then 200 = 2 calls`);
  assert.equal(calls[1].url, "https://oddslink.app/v1/sports", `${label}: url`);
  assert.equal(calls[1].key, KEY, `${label}: X-API-Key header`);
  assert.equal(client.lastMeta.usage.used, 5, `${label}: quota headers`);

  globalThis.fetch = async () =>
    new Response(JSON.stringify({ error: { code: "ALLOWANCE_SPENT", message: "used up", docs_url: "", request_id: "r2" } }), {
      status: 429,
    });
  await assert.rejects(client.sports.list(), (e) => e instanceof mod.AllowanceSpentError, `${label}: AllowanceSpentError`);
  console.log(`${label}: ok`);
}
console.log(`smoke ok on node ${process.version}`);
