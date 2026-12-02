import { describe, expect, it } from "vitest"
import {
  CARD_STATUSES,
  canTransition,
  eventForTransition,
  groupCardNumber,
  isNearLimit,
  maskCardNumber,
  nextStatuses,
  spendPercent,
} from "./cards"

describe("card status state machine", () => {
  it("lets active and frozen move between each other", () => {
    expect(canTransition("active", "frozen")).toBe(true)
    expect(canTransition("frozen", "active")).toBe(true)
  })

  it("lets either live status be cancelled", () => {
    expect(canTransition("active", "cancelled")).toBe(true)
    expect(canTransition("frozen", "cancelled")).toBe(true)
  })

  it("treats cancelled as terminal", () => {
    for (const to of CARD_STATUSES) {
      expect(canTransition("cancelled", to)).toBe(false)
    }
    expect(nextStatuses("cancelled")).toEqual([])
  })

  it("does not count staying put as a transition", () => {
    for (const status of CARD_STATUSES) {
      expect(canTransition(status, status)).toBe(false)
    }
  })

  it("names the event each transition records", () => {
    expect(eventForTransition("active", "frozen")).toBe("frozen")
    expect(eventForTransition("frozen", "active")).toBe("unfrozen")
    expect(eventForTransition("active", "cancelled")).toBe("cancelled")
    expect(eventForTransition("frozen", "cancelled")).toBe("cancelled")
  })
})

describe("card number display", () => {
  it("masks to the last four", () => {
    expect(maskCardNumber("4242")).toBe("•••• 4242")
  })

  it("groups a full number in fours for the one-time reveal", () => {
    expect(groupCardNumber("4242424242424242")).toBe("4242 4242 4242 4242")
  })
})

describe("spend against limit", () => {
  it("reports whole percent, capped at 100", () => {
    expect(spendPercent(0, 25000)).toBe(0)
    expect(spendPercent(12500, 25000)).toBe(50)
    expect(spendPercent(30000, 25000)).toBe(100)
  })

  it("does not divide by a zero limit", () => {
    expect(spendPercent(100, 0)).toBe(0)
  })

  it("turns amber only past 80%", () => {
    expect(isNearLimit(80000, 100000)).toBe(false)
    expect(isNearLimit(80001, 100000)).toBe(true)
    expect(isNearLimit(100000, 100000)).toBe(true)
  })
})
