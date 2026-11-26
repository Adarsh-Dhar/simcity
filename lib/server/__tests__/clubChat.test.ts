// Unit tests for Club_Chat input validation (no database). Requirements: 29.8
import { describe, expect, it } from "vitest"
import { sendClubMessage } from "../clubChat"

describe("sendClubMessage validation", () => {
  it("rejects empty, over-long and non-string text before touching storage", async () => {
    expect(await sendClubMessage("acct", "")).toMatchObject({ ok: false, error: "invalid_message" })
    expect(await sendClubMessage("acct", "x".repeat(281))).toMatchObject({ ok: false, error: "invalid_message" })
    expect(await sendClubMessage("acct", 5)).toMatchObject({ ok: false, error: "invalid_message" })
  })
})
