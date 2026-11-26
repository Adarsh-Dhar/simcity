// Friend request rules (Property 16 lives in __tests__/mn-property-16.test.ts)
import { describe, expect, it } from "vitest"
import {
  EMPTY_FRIEND_LINKS, FRIEND_LIMIT, PENDING_SENT_LIMIT, requestFriend, type FriendLinks,
} from "./friends"

describe("friend links", () => {
  it("rejects self, unknown and duplicate requests", () => {
    expect(requestFriend(EMPTY_FRIEND_LINKS, "a", "a")).toEqual({ ok: false, error: "invalid_request" })
    expect(requestFriend(EMPTY_FRIEND_LINKS, "a", "b", false)).toEqual({ ok: false, error: "invalid_request" })
    const r = requestFriend(EMPTY_FRIEND_LINKS, "a", "b")
    if (!r.ok) throw new Error("expected ok")
    expect(requestFriend(r.links, "a", "b")).toEqual({ ok: false, error: "invalid_request" })
    expect(requestFriend(r.links, "b", "a")).toEqual({ ok: false, error: "invalid_request" })
  })
  it("enforces the pending-sent limit", () => {
    let links: FriendLinks = EMPTY_FRIEND_LINKS
    for (let i = 0; i < PENDING_SENT_LIMIT; i++) {
      const r = requestFriend(links, "a", `p${i}`)
      if (!r.ok) throw new Error("expected ok")
      links = r.links
    }
    expect(requestFriend(links, "a", "z")).toEqual({ ok: false, error: "limit_exceeded" })
    expect(FRIEND_LIMIT).toBe(100)
  })
})
