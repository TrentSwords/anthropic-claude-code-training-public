import { describe, expect, it } from "vitest"
import {
  TEST_BIN,
  changeCardStatus,
  eventsForCard,
  generateCardNumber,
  isValidIdempotencyKey,
  isValidLuhn,
  issueCard,
  listCards,
  luhnCheckDigit,
  publicCardById,
  validateIssueCardInput,
} from "./cards"
import { store } from "./store"

const validInput = {
  nickname: "Ad spend",
  merchantId: "mch_01",
  spendLimit: 25000,
  currency: "USD",
  category: "advertising",
}

describe("Luhn", () => {
  it("computes the check digit of the canonical test number", () => {
    expect(luhnCheckDigit("424242424242424")).toBe(2)
    expect(isValidLuhn("4242424242424242")).toBe(true)
  })

  it("rejects a number with the wrong check digit", () => {
    expect(isValidLuhn("4242424242424241")).toBe(false)
  })

  it("rejects anything that is not digits", () => {
    expect(isValidLuhn("4242-4242")).toBe(false)
    expect(isValidLuhn("")).toBe(false)
  })
})

describe("generateCardNumber", () => {
  it("always produces 16 digits on the 4242 BIN with a valid check digit", () => {
    for (let i = 0; i < 500; i++) {
      const number = generateCardNumber()
      expect(number).toMatch(/^\d{16}$/)
      expect(number.startsWith(TEST_BIN)).toBe(true)
      expect(isValidLuhn(number)).toBe(true)
    }
  })

  it("is deterministic given a digit source", () => {
    // 4+2+4+2 with every other digit doubled sums to 20, so the check digit is 0.
    expect(generateCardNumber(() => 0)).toBe("4242000000000000")
    // Feeding 4,2,4,2… rebuilds the canonical test number, check digit included.
    let i = 0
    expect(generateCardNumber(() => (i++ % 2 === 0 ? 4 : 2))).toBe(
      "4242424242424242",
    )
  })
})

describe("validateIssueCardInput", () => {
  const fieldFor = (overrides: Record<string, unknown>) => {
    const result = validateIssueCardInput({ ...validInput, ...overrides })
    return result.ok ? null : result.error.field
  }

  it("accepts a valid card", () => {
    const result = validateIssueCardInput(validInput)
    expect(result.ok).toBe(true)
  })

  it("trims the nickname and accepts a missing category as any category", () => {
    const result = validateIssueCardInput({
      ...validInput,
      nickname: "  Tools  ",
      category: undefined,
    })
    expect(result).toEqual({
      ok: true,
      value: { ...validInput, nickname: "Tools", category: null },
    })
  })

  it("rejects a missing or unknown merchant", () => {
    expect(fieldFor({ merchantId: undefined })).toBe("merchantId")
    expect(fieldFor({ merchantId: "" })).toBe("merchantId")
    expect(fieldFor({ merchantId: "mch_99" })).toBe("merchantId")
  })

  it("rejects a zero or negative limit", () => {
    expect(fieldFor({ spendLimit: 0 })).toBe("spendLimit")
    expect(fieldFor({ spendLimit: -100 })).toBe("spendLimit")
  })

  it("rejects a limit above 5,000,000 minor units and accepts exactly 5,000,000", () => {
    expect(fieldFor({ spendLimit: 5_000_001 })).toBe("spendLimit")
    expect(fieldFor({ spendLimit: 5_000_000 })).toBeNull()
  })

  it("rejects a limit that is not integer minor units", () => {
    expect(fieldFor({ spendLimit: 250.5 })).toBe("spendLimit")
    expect(fieldFor({ spendLimit: "25000" })).toBe("spendLimit")
    expect(fieldFor({ spendLimit: Number.NaN })).toBe("spendLimit")
  })

  it("rejects a currency outside USD, EUR, GBP", () => {
    expect(fieldFor({ currency: "JPY" })).toBe("currency")
    expect(fieldFor({ currency: "usd" })).toBe("currency")
    expect(fieldFor({ currency: undefined })).toBe("currency")
  })

  it("rejects a blank or overlong nickname", () => {
    expect(fieldFor({ nickname: "   " })).toBe("nickname")
    expect(fieldFor({ nickname: "x".repeat(41) })).toBe("nickname")
  })

  it("rejects a category outside the list", () => {
    expect(fieldFor({ category: "gambling" })).toBe("category")
  })

  it("rejects a body that is not an object", () => {
    expect(validateIssueCardInput(null).ok).toBe(false)
    expect(validateIssueCardInput([]).ok).toBe(false)
    expect(validateIssueCardInput("card").ok).toBe(false)
  })
})

describe("isValidIdempotencyKey", () => {
  it("accepts a UUID and rejects junk", () => {
    expect(isValidIdempotencyKey("6f1c2b8e-1d2a-4c55-9a43-0b1e8f6c9d21")).toBe(true)
    expect(isValidIdempotencyKey("short")).toBe(false)
    expect(isValidIdempotencyKey("has spaces in it")).toBe(false)
  })
})

describe("issueCard", () => {
  const input = () => {
    const result = validateIssueCardInput(validInput)
    if (!result.ok) throw new Error("fixture is invalid")
    return result.value
  }

  it("reveals the full number once and stores only the last four", () => {
    const result = issueCard(input())
    if (result.replayed) throw new Error("unexpected replay")

    expect(result.cardNumber.startsWith(TEST_BIN)).toBe(true)
    expect(isValidLuhn(result.cardNumber)).toBe(true)
    expect(result.card.last4).toBe(result.cardNumber.slice(-4))
    expect(result.card.status).toBe("active")
    expect(result.card.spent).toBe(0)

    const stored = JSON.stringify(store)
    expect(stored).not.toContain(result.cardNumber)
    expect(JSON.stringify(listCards())).not.toContain(result.cardNumber)
    expect(JSON.stringify(publicCardById(result.card.id))).not.toContain(
      result.cardNumber,
    )
    expect(result.card).not.toHaveProperty("numberRef")
  })

  it("records an issued event in UTC", () => {
    const now = new Date("2026-08-10T12:00:00.000Z")
    const { card } = issueCard(input(), { now })
    expect(card.createdAt).toBe("2026-08-10T12:00:00.000Z")
    expect(eventsForCard(card.id).map((event) => event.type)).toEqual(["issued"])
  })

  it("creates one card per idempotency key and never re-reveals the number", () => {
    const key = "test-key-0001"
    const before = store.cards.length
    const first = issueCard(input(), { idempotencyKey: key })
    const second = issueCard(input(), { idempotencyKey: key })

    expect(store.cards.length).toBe(before + 1)
    expect(second.replayed).toBe(true)
    expect(second.card.id).toBe(first.card.id)
    expect(second).not.toHaveProperty("cardNumber")
  })
})

describe("changeCardStatus", () => {
  const fresh = () => {
    const result = validateIssueCardInput(validInput)
    if (!result.ok) throw new Error("fixture is invalid")
    return issueCard(result.value).card
  }

  it("freezes, unfreezes, and cancels, recording each step", () => {
    const card = fresh()
    expect(changeCardStatus(card.id, "frozen").ok).toBe(true)
    expect(changeCardStatus(card.id, "active").ok).toBe(true)
    expect(changeCardStatus(card.id, "cancelled").ok).toBe(true)
    expect(eventsForCard(card.id).map((event) => event.type)).toEqual([
      "issued",
      "frozen",
      "unfrozen",
      "cancelled",
    ])
  })

  it("never brings a cancelled card back", () => {
    const card = fresh()
    changeCardStatus(card.id, "cancelled")
    for (const to of ["active", "frozen"]) {
      const result = changeCardStatus(card.id, to)
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.status).toBe(409)
    }
    expect(publicCardById(card.id)?.status).toBe("cancelled")
  })

  it("treats a repeated request as a no-op, without a second event", () => {
    const card = fresh()
    changeCardStatus(card.id, "frozen")
    expect(changeCardStatus(card.id, "frozen").ok).toBe(true)
    expect(eventsForCard(card.id).map((event) => event.type)).toEqual([
      "issued",
      "frozen",
    ])
  })

  it("rejects an unknown status and an unknown card", () => {
    const card = fresh()
    const bad = changeCardStatus(card.id, "deleted")
    expect(bad.ok).toBe(false)
    if (!bad.ok) expect(bad.status).toBe(400)

    const missing = changeCardStatus("card_999999", "frozen")
    expect(missing.ok).toBe(false)
    if (!missing.ok) expect(missing.status).toBe(404)
  })
})
