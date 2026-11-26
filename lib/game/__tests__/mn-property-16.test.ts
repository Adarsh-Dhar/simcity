// Feature: mayors-network-online, Property 16: Friend links are symmetric
// **Validates: Requirements 20.12**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import {
  acceptFriend, areFriends, EMPTY_FRIEND_LINKS, removeFriend, requestFriend, type FriendLinks,
} from "../friends"

const ids = ["a", "b", "c", "d"]
const op = fc.record({
  kind: fc.constantFrom("request", "accept", "remove"),
  x: fc.constantFrom(...ids),
  y: fc.constantFrom(...ids),
})

describe("Property 16: Friend links are symmetric", () => {
  it("areFriends(a,b) === areFriends(b,a) after any operation sequence", () => {
    fc.assert(
      fc.property(fc.array(op, { maxLength: 40 }), (ops) => {
        let links: FriendLinks = EMPTY_FRIEND_LINKS
        for (const o of ops) {
          const r =
            o.kind === "request" ? requestFriend(links, o.x, o.y)
            : o.kind === "accept" ? acceptFriend(links, o.x, o.y)
            : removeFriend(links, o.x, o.y)
          if (r.ok) links = r.links
          for (const a of ids) for (const b of ids) expect(areFriends(links, a, b)).toBe(areFriends(links, b, a))
        }
      }),
      { numRuns: 200 },
    )
  })
  it("accepting then removing leaves no one-sided link", () => {
    const r = requestFriend(EMPTY_FRIEND_LINKS, "a", "b")
    if (!r.ok) throw new Error("expected ok")
    const acc = acceptFriend(r.links, "b", "a")
    if (!acc.ok) throw new Error("expected ok")
    expect(areFriends(acc.links, "a", "b") && areFriends(acc.links, "b", "a")).toBe(true)
    const rem = removeFriend(acc.links, "b", "a")
    if (!rem.ok) throw new Error("expected ok")
    expect(areFriends(rem.links, "a", "b") || areFriends(rem.links, "b", "a")).toBe(false)
  })
})
