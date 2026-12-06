import type { RedisLike, TxLike, Writer, ZMember, ZRangeOptions } from "./db"

/**
 * In-memory RedisLike for unit tests and local development. Not for production:
 * data is lost on restart and there is no cross-process sharing.
 */
export function createMemoryRedis(): RedisLike {
  const strings = new Map<string, string>()
  const hashes = new Map<string, Map<string, string>>()
  const zsets = new Map<string, Map<string, number>>()
  const expirations = new Map<string, number>()

  const alive = (k: string) => {
    const exp = expirations.get(k)
    if (exp !== undefined && exp <= Date.now()) {
      strings.delete(k)
      hashes.delete(k)
      zsets.delete(k)
      expirations.delete(k)
      return false
    }
    return true
  }

  // WATCH support: every mutation bumps the key's version; EXEC aborts if a watched key moved.
  const versions = new Map<string, number>()
  const bump = (k: string) => versions.set(k, (versions.get(k) ?? 0) + 1)

  const rawWriter: Writer = {
    set: (k, v, o) => {
      strings.set(k, v)
      if (o?.expireInSeconds !== undefined) expirations.set(k, Date.now() + o.expireInSeconds * 1000)
      else expirations.delete(k)
      return Promise.resolve("OK")
    },
    del: (...keys) => {
      for (const k of keys) {
        strings.delete(k)
        hashes.delete(k)
        zsets.delete(k)
        expirations.delete(k)
      }
      return Promise.resolve()
    },
    expire: (k, s) => {
      expirations.set(k, Date.now() + s * 1000)
      return Promise.resolve(1)
    },
    hSet: (k, fv) => {
      let h = hashes.get(k)
      if (!h) hashes.set(k, (h = new Map()))
      for (const [f, v] of Object.entries(fv)) h.set(f, v)
      return Promise.resolve(1)
    },
    hDel: (k, fields) => {
      const h = hashes.get(k)
      if (!h) return Promise.resolve(0)
      let n = 0
      for (const f of fields) if (h.delete(f)) n++
      return Promise.resolve(n)
    },
    zAdd: (k, ...members: ZMember[]) => {
      let z = zsets.get(k)
      if (!z) zsets.set(k, (z = new Map()))
      for (const m of members) z.set(m.member, m.score)
      return Promise.resolve(members.length)
    },
    zRem: (k, members) => {
      const z = zsets.get(k)
      if (!z) return Promise.resolve(0)
      let n = 0
      for (const m of members) if (z.delete(m)) n++
      return Promise.resolve(n)
    },
    zRemRangeByRank: (k, start, stop) => {
      const z = zsets.get(k)
      if (!z) return Promise.resolve(0)
      const sorted = [...z.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
      const s = start < 0 ? Math.max(0, sorted.length + start) : start
      const e = stop < 0 ? sorted.length + stop : Math.min(stop, sorted.length - 1)
      let n = 0
      for (let i = s; i <= e && i < sorted.length; i++) if (z.delete(sorted[i][0])) n++
      return Promise.resolve(n)
    },
    zRemRangeByScore: (k, min, max) => {
      const z = zsets.get(k)
      if (!z) return Promise.resolve(0)
      let n = 0
      for (const [m, s] of [...z.entries()]) if (s >= min && s <= max && z.delete(m)) n++
      return Promise.resolve(n)
    },
  }

  const writer: Writer = Object.fromEntries(
    Object.entries(rawWriter).map(([name, fn]) => [
      name,
      (...args: unknown[]) => {
        if (name === "del") for (const k of args) bump(String(k))
        else bump(String(args[0]))
        return (fn as (...a: unknown[]) => unknown)(...args)
      },
    ]),
  ) as unknown as Writer

  const read = {
    get: (k: string) => Promise.resolve(alive(k) ? strings.get(k) : undefined),
    exists: (...keys: string[]) => Promise.resolve(keys.filter((k) => alive(k) && (strings.has(k) || hashes.has(k) || zsets.has(k))).length),
    incrBy: (k: string, v: number) => {
      bump(k)
      const cur = Number(alive(k) ? strings.get(k) : undefined) || 0
      const next = cur + v
      strings.set(k, String(next))
      return Promise.resolve(next)
    },
    hGet: (k: string, f: string) => Promise.resolve(alive(k) ? hashes.get(k)?.get(f) : undefined),
    hGetAll: (k: string) => Promise.resolve(alive(k) ? Object.fromEntries(hashes.get(k) ?? []) : {}),
    hKeys: (k: string) => Promise.resolve(alive(k) ? [...(hashes.get(k)?.keys() ?? [])] : []),
    zScore: (k: string, m: string) => Promise.resolve(alive(k) ? zsets.get(k)?.get(m) : undefined),
    zRank: (k: string, m: string) => {
      if (!alive(k)) return Promise.resolve(undefined)
      const z = zsets.get(k)
      if (!z?.has(m)) return Promise.resolve(undefined)
      const sorted = [...z.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      return Promise.resolve(sorted.findIndex(([mm]) => mm === m))
    },
    zRange: (k: string, start: number | string, stop: number | string, o?: ZRangeOptions) => {
      if (!alive(k)) return Promise.resolve([])
      const z = zsets.get(k)
      if (!z) return Promise.resolve([])
      let items = [...z.entries()].map(([member, score]) => ({ member, score }))
      items.sort((a, b) => a.score - b.score || a.member.localeCompare(b.member))
      if (o?.by === "score") {
        // Score range [start, stop] inclusive ("-inf"/"+inf" allowed), like Redis ZRANGE ... BYSCORE.
        const bound = (v: number | string) => (v === "-inf" ? -Infinity : v === "+inf" || v === "inf" ? Infinity : Number(v))
        const lo = bound(start)
        const hi = bound(stop)
        let ranged = items.filter((i) => i.score >= lo && i.score <= hi)
        if (o.reverse) ranged = ranged.reverse()
        return Promise.resolve(o.limit ? ranged.slice(o.limit.offset, o.limit.offset + o.limit.count) : ranged)
      }
      if (o?.reverse) items = items.slice().reverse()
      const s = typeof start === "number" ? start : parseInt(start, 10)
      const e = typeof stop === "number" ? stop : parseInt(stop, 10)
      const sliced = items.slice(s < 0 ? Math.max(0, items.length + s) : s, e < 0 ? items.length + e + 1 : e + 1)
      if (o?.limit) return Promise.resolve(sliced.slice(o.limit.offset, o.limit.offset + o.limit.count))
      return Promise.resolve(sliced)
    },
    zIncrBy: (k: string, m: string, v: number) => {
      bump(k)
      if (!alive(k)) return Promise.resolve(v)
      let z = zsets.get(k)
      if (!z) zsets.set(k, (z = new Map()))
      const next = (z.get(m) ?? 0) + v
      z.set(m, next)
      return Promise.resolve(next)
    },
    zCard: (k: string) => Promise.resolve(alive(k) ? (zsets.get(k)?.size ?? 0) : 0),
    mGet: (keys: string[]) => Promise.resolve(keys.map((k) => (alive(k) ? strings.get(k) : undefined))),
    mSet: (kv: Record<string, string>) => {
      for (const [k, v] of Object.entries(kv)) {
        bump(k)
        strings.set(k, v)
      }
      return Promise.resolve("OK")
    },
  }

  /**
   * MULTI/EXEC with WATCH semantics: writes made after multi() are queued and applied
   * atomically (one synchronous run) by exec(), which returns null, applying nothing, if any
   * watched key changed since watch(). Writes made outside multi() apply immediately.
   */
  const makeTx = (watched: Map<string, number> = new Map()): TxLike => {
    let queue: (() => void)[] | null = null
    const w = <A extends unknown[], R>(fn: (...a: A) => Promise<R>) =>
      (...a: A): Promise<R> => {
        if (queue) {
          queue.push(() => void fn(...a))
          return Promise.resolve(undefined as unknown as R)
        }
        return fn(...a)
      }
    return {
      ...read,
      multi: () => {
        queue = []
        return Promise.resolve()
      },
      exec: () => {
        const pending = queue ?? []
        queue = null
        for (const [k, v] of watched) {
          if ((versions.get(k) ?? 0) !== v) return Promise.resolve(null)
        }
        for (const run of pending) run()
        return Promise.resolve([])
      },
      discard: () => {
        queue = null
        return Promise.resolve()
      },
      set: w(writer.set),
      del: w(writer.del),
      expire: w(writer.expire),
      hSet: w(writer.hSet),
      hDel: w(writer.hDel),
      zAdd: w(writer.zAdd),
      zRem: w(writer.zRem),
      zRemRangeByRank: w(writer.zRemRangeByRank),
      zRemRangeByScore: w(writer.zRemRangeByScore),
    }
  }

  return {
    ...writer,
    ...read,
    watch: (...keys: string[]) => Promise.resolve(makeTx(new Map(keys.map((k) => [k, versions.get(k) ?? 0])))),
  }
}
