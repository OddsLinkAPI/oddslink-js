import { vi } from "vitest";
import { OddsLink, type ClientOptions } from "../src/index";

/** A placeholder, not a real key. */
export const TEST_KEY = "test_key_not_real_0000";

export type Reply = { status?: number; body?: unknown; headers?: Record<string, string> } | Error;

export interface Call {
  url: URL;
  headers: Record<string, string>;
}

/** Replace fetch with a mock that answers `replies` in order and records every call. */
export function mockFetch(...replies: Reply[]) {
  const calls: Call[] = [];
  const fn = vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url, headers: { ...(init?.headers as Record<string, string>) } });
    const reply = replies[calls.length - 1];
    if (reply === undefined) throw new Error(`unexpected extra request #${calls.length}: ${url}`);
    if (reply instanceof Error) throw reply;
    const body = typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body ?? null);
    return new Response(body, {
      status: reply.status ?? 200,
      headers: { "content-type": "application/json", ...reply.headers },
    });
  });
  vi.stubGlobal("fetch", fn);
  return { fn, calls };
}

export function client(options: ClientOptions = {}) {
  return new OddsLink({ apiKey: TEST_KEY, ...options });
}

/** Run a promise to completion while fake timers skip every retry wait. */
export async function settle<T>(promise: Promise<T>): Promise<T> {
  const guarded = promise.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );
  await vi.runAllTimersAsync();
  const result = await guarded;
  if (result.ok) return result.value;
  throw result.error;
}
