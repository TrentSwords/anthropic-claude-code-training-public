import {
  CARD_CATEGORIES,
  CARD_CURRENCIES,
  CARD_STATUSES,
  MAX_SPEND_LIMIT,
  NICKNAME_MAX_LENGTH,
  canTransition,
  eventForTransition,
} from "@/lib/cards"
import { formatMoney } from "@/lib/money"
import { randomBytes, randomInt } from "node:crypto"
import { merchantById } from "./merchants"
import { store } from "./store"
import {
  Card,
  CardCategory,
  CardEvent,
  CardEventType,
  CardStatus,
  Currency,
  PublicCard,
} from "./types"

/**
 * Card issuing. Server only: this module generates card numbers, so it must
 * never be imported from a client component.
 */

export const TEST_BIN = "4242"
const CARD_NUMBER_LENGTH = 16

/** The Luhn check digit for a number that does not have one yet. */
export function luhnCheckDigit(payload: string): number {
  let sum = 0
  for (let i = 0; i < payload.length; i++) {
    let digit = Number(payload[payload.length - 1 - i])
    // The check digit will sit to the right, so the payload's last digit is doubled.
    if (i % 2 === 0) {
      digit *= 2
      if (digit > 9) digit -= 9
    }
    sum += digit
  }
  return (10 - (sum % 10)) % 10
}

export function isValidLuhn(cardNumber: string): boolean {
  if (!/^\d{2,}$/.test(cardNumber)) return false
  const payload = cardNumber.slice(0, -1)
  return luhnCheckDigit(payload) === Number(cardNumber.slice(-1))
}

/**
 * A 16-digit number on the 4242 test BIN with a valid check digit.
 * Uses the crypto RNG; `randomDigit` exists so tests can pin the output.
 */
export function generateCardNumber(
  randomDigit: () => number = () => randomInt(10),
): string {
  let payload = TEST_BIN
  while (payload.length < CARD_NUMBER_LENGTH - 1) payload += String(randomDigit())
  return payload + luhnCheckDigit(payload)
}

export interface IssueCardInput {
  nickname: string
  merchantId: string
  spendLimit: number
  currency: Currency
  category: CardCategory | null
}

export interface ValidationError {
  message: string
  field: string
}

type Validated<T> = { ok: true; value: T } | { ok: false; error: ValidationError }

const fail = (field: string, message: string): { ok: false; error: ValidationError } => ({
  ok: false,
  error: { field, message },
})

/**
 * Everything from the client is checked against an allowlist here, before it
 * reaches the store. The form checks too, but that is a convenience.
 */
export function validateIssueCardInput(body: unknown): Validated<IssueCardInput> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return fail("body", "Send the card details as a JSON object.")
  }
  const input = body as Record<string, unknown>

  const nickname = typeof input.nickname === "string" ? input.nickname.trim() : ""
  if (!nickname) return fail("nickname", "Give the card a nickname.")
  if (nickname.length > NICKNAME_MAX_LENGTH) {
    return fail("nickname", `Keep the nickname to ${NICKNAME_MAX_LENGTH} characters.`)
  }

  const merchantId = typeof input.merchantId === "string" ? input.merchantId : ""
  if (!merchantId || !merchantById(merchantId)) {
    return fail("merchantId", "Choose a merchant.")
  }

  const currency = input.currency
  if (!CARD_CURRENCIES.includes(currency as Currency)) {
    return fail("currency", "Currency must be USD, EUR, or GBP.")
  }

  const spendLimit = input.spendLimit
  if (typeof spendLimit !== "number" || !Number.isSafeInteger(spendLimit)) {
    return fail("spendLimit", "Spend limit must be a whole number of minor units.")
  }
  if (spendLimit <= 0) {
    return fail("spendLimit", "Spend limit must be greater than zero.")
  }
  if (spendLimit > MAX_SPEND_LIMIT) {
    return fail(
      "spendLimit",
      `Spend limit can be at most ${formatMoney(MAX_SPEND_LIMIT, currency as Currency)}.`,
    )
  }

  const rawCategory = input.category ?? null
  if (rawCategory !== null && !CARD_CATEGORIES.includes(rawCategory as CardCategory)) {
    return fail("category", "Choose a category from the list, or any category.")
  }

  return {
    ok: true,
    value: {
      nickname,
      merchantId,
      spendLimit,
      currency: currency as Currency,
      category: rawCategory as CardCategory | null,
    },
  }
}

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,64}$/

export function isValidIdempotencyKey(key: string): boolean {
  return IDEMPOTENCY_KEY.test(key)
}

const pad = (n: number) => String(n).padStart(6, "0")

/**
 * What leaves the server. Fields are listed explicitly so a field added to
 * `Card` later is private until someone decides otherwise.
 */
export function toPublicCard(card: Card): PublicCard {
  return {
    id: card.id,
    nickname: card.nickname,
    merchantId: card.merchantId,
    last4: card.last4,
    spendLimit: card.spendLimit,
    spent: card.spent,
    currency: card.currency,
    category: card.category,
    status: card.status,
    createdAt: card.createdAt,
  }
}

function recordEvent(cardId: string, type: CardEventType, at: string): void {
  store.cardEvents.push({
    id: `cev_${pad(store.cardEvents.length + 1)}`,
    cardId,
    type,
    at,
  })
}

export type IssueResult =
  | { replayed: false; card: PublicCard; cardNumber: string }
  | { replayed: true; card: PublicCard }

/**
 * Create a card. The full number is generated here, returned once, and never
 * stored: the record keeps the last four and an opaque reference.
 *
 * A repeated idempotency key returns the card it already created, masked.
 * The full number is never revealed a second time.
 */
export function issueCard(
  input: IssueCardInput,
  options: { idempotencyKey?: string; now?: Date } = {},
): IssueResult {
  const { idempotencyKey, now = new Date() } = options

  if (idempotencyKey) {
    const existingId = store.cardIdempotency.get(idempotencyKey)
    const existing = existingId ? cardById(existingId) : null
    if (existing) return { replayed: true, card: toPublicCard(existing) }
  }

  const cardNumber = generateCardNumber()
  const createdAt = now.toISOString()
  const card: Card = {
    id: `card_${pad(store.cards.length + 1)}`,
    nickname: input.nickname,
    merchantId: input.merchantId,
    last4: cardNumber.slice(-4),
    numberRef: `tok_${randomBytes(12).toString("hex")}`,
    spendLimit: input.spendLimit,
    spent: 0,
    currency: input.currency,
    category: input.category,
    status: "active",
    createdAt,
  }

  store.cards.push(card)
  recordEvent(card.id, "issued", createdAt)
  if (idempotencyKey) store.cardIdempotency.set(idempotencyKey, card.id)

  return { replayed: false, card: toPublicCard(card), cardNumber }
}

/** Newest first. */
export function listCards(): PublicCard[] {
  return [...store.cards]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(toPublicCard)
}

function cardById(id: string): Card | null {
  return store.cards.find((card) => card.id === id) ?? null
}

export function publicCardById(id: string): PublicCard | null {
  const card = cardById(id)
  return card ? toPublicCard(card) : null
}

/** Oldest first, so the history reads top to bottom. */
export function eventsForCard(cardId: string): CardEvent[] {
  return store.cardEvents
    .filter((event) => event.cardId === cardId)
    .sort((a, b) => a.at.localeCompare(b.at))
}

export type StatusChangeResult =
  | { ok: true; card: PublicCard }
  | { ok: false; status: 400 | 404 | 409; error: ValidationError }

/**
 * Move a card through the state machine. Guarded here, on the server, so a
 * crafted request cannot bring a cancelled card back.
 *
 * Asking for the status a card already has is a no-op rather than an error,
 * so a double-clicked Freeze does not show a failure.
 */
export function changeCardStatus(
  id: string,
  requested: unknown,
  now: Date = new Date(),
): StatusChangeResult {
  if (!CARD_STATUSES.includes(requested as CardStatus)) {
    return {
      ok: false,
      status: 400,
      error: { field: "status", message: "Status must be active, frozen, or cancelled." },
    }
  }
  const to = requested as CardStatus

  const card = cardById(id)
  if (!card) {
    return { ok: false, status: 404, error: { field: "id", message: "No card with that id." } }
  }

  if (card.status === to) return { ok: true, card: toPublicCard(card) }

  if (!canTransition(card.status, to)) {
    return {
      ok: false,
      status: 409,
      error: {
        field: "status",
        message:
          card.status === "cancelled"
            ? "This card is cancelled. A cancelled card cannot be reactivated."
            : `A ${card.status} card cannot be moved to ${to}.`,
      },
    }
  }

  const from = card.status
  card.status = to
  recordEvent(card.id, eventForTransition(from, to), now.toISOString())
  return { ok: true, card: toPublicCard(card) }
}
