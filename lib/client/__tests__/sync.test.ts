import { describe, expect, it, vi } from "vitest"
import { createApiClient, CLIENT_ERRORS } from "../api"
import { createServerClock, remainingSeconds, startTicker } from "../clock"
import { createConnectionMonitor } from "../connection"

const city = (n: number) => ({ marker: n }) as never

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
}

function setup(fetchImpl: (url: string, init?: RequestInit) => Promise<Response>, online = true) {
  const sync = vi.fn()
  const markLost = vi.fn()
  const delays: number[] = []
  const client = createApiClient({
    fetch: vi.fn(fetchImpl) as unknown as typeof fetch,
    clock: { sync },
    connection: { isOnline: () => online, markLost },
    timers: { setTimeout: (fn, ms) => (delays.push(ms), fn(), 0) },
    retryDelayMs: 500,
    newIdempotencyKey: () => "generated-key-1",
  })
  client.setCity(city(1), 5)
  return { client, sync, markLost, delays }
}

describe("api client", () => {
  it("retries a network error once with the same Idempotency_Key (11.6)", async () => {
    let n = 0
    const { client, delays, sync } = setup(async () => {
      if (n++ === 0) throw new TypeError("fail")
      return jsonRes({ ok: true, city: city(2), cityVersion: 6, serverTime: 1000, events: [] })
    })
    const r = await client.sendAction("collect" as never, {} as never)
    expect(r.ok).toBe(true)
    expect(delays).toEqual([500])
    expect(client.getCityVersion()).toBe(6)
    expect(sync).toHaveBeenCalledWith(1000)
  })

  it("sends identical bodies (same key and version) on the retry", async () => {
    const calls: string[] = []
    let n = 0
    const { client } = setup(async (_u, init) => {
      calls.push(init!.body as string)
      if (n++ === 0) throw new TypeError("fail")
      return jsonRes({ ok: true, city: city(2), cityVersion: 6, serverTime: 1, events: [] })
    })
    await client.sendAction("x" as never, { a: 1 } as never)
    expect(calls).toHaveLength(2)
    expect(calls[0]).toBe(calls[1])
    expect(JSON.parse(calls[0]).idempotencyKey).toBe("generated-key-1")
  })

  it("reports failure after the retry fails and leaves the City untouched (11.7)", async () => {
    const { client, markLost } = setup(async () => {
      throw new TypeError("down")
    })
    const r = await client.sendAction("x" as never, {} as never)
    expect(r).toMatchObject({ ok: false, error: CLIENT_ERRORS.actionFailed })
    expect(markLost).toHaveBeenCalled()
    expect(client.getCity()).toEqual(city(1))
    expect(client.getCityVersion()).toBe(5)
  })

  it("does not retry application errors", async () => {
    const fetchSpy = vi.fn(async () => jsonRes({ error: "insufficient_funds", message: "no" }, 400))
    const { client } = setup(fetchSpy)
    const r = await client.sendAction("x" as never, {} as never)
    expect(r).toMatchObject({ ok: false, error: "insufficient_funds", status: 400 })
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it("replaces the held City on version_conflict (11.10)", async () => {
    const { client, sync } = setup(async () =>
      jsonRes({ ok: false, error: "version_conflict", city: city(9), cityVersion: 12, serverTime: 777 }, 409),
    )
    const r = await client.sendAction("x" as never, {} as never)
    expect(r).toMatchObject({ ok: false, error: "version_conflict" })
    expect(client.getCity()).toEqual(city(9))
    expect(client.getCityVersion()).toBe(12)
    expect(sync).toHaveBeenCalledWith(777)
  })

  it("rejects Actions locally while offline without sending a request (11.4)", async () => {
    const fetchSpy = vi.fn(async () => jsonRes({}))
    const { client } = setup(fetchSpy, false)
    const r = await client.sendAction("x" as never, {} as never)
    expect(r).toMatchObject({ ok: false, error: CLIENT_ERRORS.connectionLost })
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

describe("server clock (9.6)", () => {
  it("computes offset and derives server time and remaining time", () => {
    let local = 10_000
    const clock = createServerClock(() => local)
    expect(clock.offset()).toBe(0)
    clock.sync(15_000)
    expect(clock.offset()).toBe(5000)
    local = 11_000
    expect(clock.now()).toBe(16_000)
    expect(clock.remainingMs(18_500)).toBe(2500)
    expect(remainingSeconds(clock, 18_500)).toBe(3)
    expect(clock.remainingMs(1000)).toBe(0)
  })

  it("uses an explicit localAt and notifies subscribers only on change", () => {
    const clock = createServerClock(() => 0)
    const l = vi.fn()
    clock.subscribe(l)
    clock.sync(500, 100)
    clock.sync(600, 200)
    expect(clock.offset()).toBe(400)
    expect(l).toHaveBeenCalledTimes(1)
    clock.sync(Number.NaN)
    expect(clock.offset()).toBe(400)
  })

  it("ticks immediately and at most 1000 ms apart", () => {
    const periods: number[] = []
    const stop = vi.fn()
    const ticks: number[] = []
    const off = startTicker(
      { now: () => 42 },
      (t) => ticks.push(t),
      5000,
      { setInterval: (_fn, ms) => (periods.push(ms), 1), clearInterval: stop },
    )
    expect(ticks).toEqual([42])
    expect(periods).toEqual([1000])
    off()
    expect(stop).toHaveBeenCalledWith(1)
  })
})

describe("connection monitor (11.4)", () => {
  it("goes lost, probes, restores, then returns online", async () => {
    let pending: (() => void) | null = null
    const timers = {
      setTimeout: (fn: () => void) => ((pending = fn), 1),
      clearTimeout: () => {},
    }
    let reachable = false
    const restore = vi.fn()
    const m = createConnectionMonitor({ probe: async () => reachable, timers })
    m.setRestoreHandler(restore)
    expect(m.isOnline()).toBe(true)
    m.markLost()
    expect(m.isOnline()).toBe(false)

    const run = async () => {
      const fn = pending!
      pending = null
      fn()
      await new Promise((r) => setTimeout(r, 0))
    }
    await run()
    expect(m.isOnline()).toBe(false)
    expect(pending).not.toBeNull()
    reachable = true
    await run()
    expect(restore).toHaveBeenCalledTimes(1)
    expect(m.isOnline()).toBe(true)
  })
})
