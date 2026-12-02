import { CardCategory, CardEventType, CardStatus, Currency } from "@/data/types"

/**
 * Card rules shared by the server and the browser. Nothing in here can
 * generate or hold a card number; that lives in `src/data/cards.ts` and never
 * reaches the client bundle.
 */

export const CARD_CURRENCIES: readonly Currency[] = ["USD", "EUR", "GBP"]

/** 5,000,000 minor units: $50,000.00. Integer minor units, like every amount. */
export const MAX_SPEND_LIMIT = 5_000_000

export const NICKNAME_MAX_LENGTH = 40

export const CARD_STATUSES: readonly CardStatus[] = [
  "active",
  "frozen",
  "cancelled",
]

export const CARD_CATEGORIES: readonly CardCategory[] = [
  "software",
  "advertising",
  "travel",
  "office_supplies",
  "professional_services",
]

export const CATEGORY_LABELS: Record<CardCategory, string> = {
  software: "Software and SaaS",
  advertising: "Advertising",
  travel: "Travel",
  office_supplies: "Office supplies",
  professional_services: "Professional services",
}

/**
 * The status state machine. `active ⇄ frozen`, either to `cancelled`, and
 * `cancelled` is terminal. The server enforces this; the UI only reads it to
 * decide which buttons to show.
 */
const TRANSITIONS: Record<CardStatus, readonly CardStatus[]> = {
  active: ["frozen", "cancelled"],
  frozen: ["active", "cancelled"],
  cancelled: [],
}

export function canTransition(from: CardStatus, to: CardStatus): boolean {
  return TRANSITIONS[from].includes(to)
}

export function nextStatuses(from: CardStatus): readonly CardStatus[] {
  return TRANSITIONS[from]
}

/** The event a transition records in the card's history. */
export function eventForTransition(
  from: CardStatus,
  to: CardStatus,
): CardEventType {
  if (to === "cancelled") return "cancelled"
  if (to === "frozen") return "frozen"
  return from === "frozen" ? "unfrozen" : "issued"
}

/** How every card number is shown after the one-time reveal. */
export function maskCardNumber(last4: string): string {
  return `•••• ${last4}`
}

/** Group a full number in fours for the one-time reveal. Display only. */
export function groupCardNumber(cardNumber: string): string {
  return cardNumber.replace(/(\d{4})(?=\d)/g, "$1 ")
}

/**
 * Whole percent of the limit spent, capped at 100. Integer math on minor
 * units; the result is for display and is never stored.
 */
export function spendPercent(spent: number, limit: number): number {
  if (limit <= 0) return 0
  return Math.min(100, Math.floor((spent * 100) / limit))
}

/** Past 80% of the limit, compared in integers so no float rounding decides it. */
export function isNearLimit(spent: number, limit: number): boolean {
  return spent * 100 > limit * 80
}
