import {
  isValidIdempotencyKey,
  issueCard,
  listCards,
  validateIssueCardInput,
} from "@/data/cards"
import { apiError } from "@/lib/api"
import { NextRequest, NextResponse } from "next/server"

/** Every issued card, masked. Never carries a full number. */
export function GET() {
  return NextResponse.json({ cards: listCards() })
}

/**
 * Issue a card. The only response in the app that carries a full card number,
 * and only on first creation: a retried `Idempotency-Key` gets the existing
 * card back, masked, with 200 instead of 201.
 */
export async function POST(request: NextRequest) {
  const idempotencyKey = request.headers.get("idempotency-key") ?? undefined
  if (idempotencyKey !== undefined && !isValidIdempotencyKey(idempotencyKey)) {
    return apiError(400, "Idempotency-Key must be 8–64 letters, digits, - or _.", "idempotencyKey")
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return apiError(400, "Send the card details as JSON.", "body")
  }

  const validated = validateIssueCardInput(body)
  if (!validated.ok) {
    return apiError(400, validated.error.message, validated.error.field)
  }

  const result = issueCard(validated.value, { idempotencyKey })
  if (result.replayed) {
    return NextResponse.json({ card: result.card, replayed: true }, { status: 200 })
  }

  return NextResponse.json(
    { card: result.card, cardNumber: result.cardNumber },
    { status: 201, headers: { "cache-control": "no-store" } },
  )
}
