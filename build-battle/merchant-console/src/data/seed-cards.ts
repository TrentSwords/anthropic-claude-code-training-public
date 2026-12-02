import { Card, CardEvent } from "./types"

/**
 * Demo cards, so the list, the detail page, and the spend bar have something
 * to show on a fresh boot. Like every seed record here they are fictional and
 * identical on every machine.
 *
 * They carry the last four only. No full number ever existed for them, and
 * none is stored for the cards issued at runtime either.
 */
export const seedCards: Card[] = [
  {
    id: "card_000001",
    nickname: "Roastery SaaS stack",
    merchantId: "mch_01",
    last4: "3117",
    numberRef: "tok_seed_000001",
    spendLimit: 250000,
    spent: 87450,
    currency: "USD",
    category: "software",
    status: "active",
    createdAt: "2026-06-02T14:05:00.000Z",
  },
  {
    id: "card_000002",
    nickname: "Spring ad campaign",
    merchantId: "mch_04",
    last4: "6084",
    numberRef: "tok_seed_000002",
    spendLimit: 500000,
    spent: 431200,
    currency: "GBP",
    category: "advertising",
    status: "active",
    createdAt: "2026-06-18T09:30:00.000Z",
  },
  {
    id: "card_000003",
    nickname: "Contractor tools",
    merchantId: "mch_05",
    last4: "9921",
    numberRef: "tok_seed_000003",
    spendLimit: 120000,
    spent: 15000,
    currency: "EUR",
    category: "professional_services",
    status: "frozen",
    createdAt: "2026-07-07T11:12:00.000Z",
  },
  {
    id: "card_000004",
    nickname: "Trade show travel",
    merchantId: "mch_02",
    last4: "2750",
    numberRef: "tok_seed_000004",
    spendLimit: 300000,
    spent: 300000,
    currency: "USD",
    category: "travel",
    status: "cancelled",
    createdAt: "2026-05-21T16:45:00.000Z",
  },
]

export const seedCardEvents: CardEvent[] = [
  { id: "cev_000001", cardId: "card_000001", type: "issued", at: "2026-06-02T14:05:00.000Z" },
  { id: "cev_000002", cardId: "card_000002", type: "issued", at: "2026-06-18T09:30:00.000Z" },
  { id: "cev_000003", cardId: "card_000003", type: "issued", at: "2026-07-07T11:12:00.000Z" },
  { id: "cev_000004", cardId: "card_000003", type: "frozen", at: "2026-08-04T08:20:00.000Z" },
  { id: "cev_000005", cardId: "card_000004", type: "issued", at: "2026-05-21T16:45:00.000Z" },
  { id: "cev_000006", cardId: "card_000004", type: "frozen", at: "2026-07-14T10:00:00.000Z" },
  { id: "cev_000007", cardId: "card_000004", type: "cancelled", at: "2026-07-15T13:40:00.000Z" },
]
