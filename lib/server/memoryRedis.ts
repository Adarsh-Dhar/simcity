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

  const writer: Writer = {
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

  const read = {
    get: (k: string) => Promise.resolve(alive(k) ? strings.get(k) : undefined),
    exists: (...keys: string[]) => Promise.resolve(keys.filter((k) => alive(k) && (strings.has(k) || hashes.has(k) || zsets.has(k))).length),
    incrBy: (k: string, v: number) => {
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
      if (o?.by === "score" || o?.by === "lex") {
        items.sort((a, b) => a.score - b.score || a.member.localeCompare(b.member))
      } else {
        items.sort((a, b) => b.score - a.score || a.member.localeCompare(b.member))
      }
      if (o?.reverse) items = items.slice().reverse()
      const s = typeof start === "number" ? start : parseInt(start, 10)
      const e = typeof stop === "number" ? stop : parseInt(stop, 10)
      const sliced = items.slice(s < 0 ? Math.max(0, items.length + s) : s, e < 0 ? items.length + e + 1 : e + 1)
      if (o?.limit) return Promise.resolve(sliced.slice(o.limit.offset, o.limit.offset + o.limit.count))
      return Promise.resolve(sliced)
    },
    zIncrBy: (k: string, m: string, v: number) => {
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
      for (const [k, v] of Object.entries(kv)) strings.set(k, v)
      return Promise.resolve("OK")
    },
  }

  const makeTx = (): TxLike => ({
    ...writer,
    multi: () => Promise.resolve(),
    exec: () => Promise.resolve([]),
    discard: () => Promise.resolve(),
    ...read,
    set: writer.set,
    del: writer.del,
    expire: writer.expire,
    hSet: writer.hSet,
    hDel: writer.hDel,
    zAdd: writer.zAdd,
    zRem: writer.zRem,
    zRemRangeByRank: writer.zRemRangeByRank,
    zRemRangeByScore: writer.zRemRangeByScore,
  })

  return {
    ...writer,
    ...read,
    watch: () => Promise.resolve(makeTx()),
  }
}
