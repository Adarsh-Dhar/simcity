import { describe, it, expect } from "vitest"
import { createMemoryRedis } from "../memoryRedis"
import { ensureAccount, getAccount } from "../accounts"
import { loadCity, cityMeta } from "../cities"

describe("Reddit account provisioning", () => {
  it("creates an account and starter city only once", async () => {
    const redis = createMemoryRedis()

    const first = await ensureAccount(
      "t2_test123",
      "TestMayor",
      redis
    )

    expect(first.ok).toBe(true)

    if (!first.ok) return

    expect(first.username).toBe("TestMayor")
    expect(first.cityCreated).toBe(true)

    const account = await getAccount("t2_test123", redis)

    expect(account?.username).toBe("TestMayor")

    const city = await loadCity("t2_test123", {
      redis,
    })

    expect(city.ok).toBe(true)

    const metadata = await cityMeta(
      "t2_test123",
      redis
    )

    expect(metadata?.username).toBe("TestMayor")

    // Repeat the first request.
    const second = await ensureAccount(
      "t2_test123",
      "TestMayor",
      redis
    )

    expect(second.ok).toBe(true)

    if (!second.ok) return

    // No duplicate city should be created.
    expect(second.cityCreated).toBe(false)
  })
})
