import { changeCardStatus, eventsForCard, publicCardById } from "@/data/cards"
import { apiError } from "@/lib/api"
import { NextRequest, NextResponse } from "next/server"

type Params = { params: Promise<{ id: string }> }

/** One card, masked, with its history. */
export async function GET(_request: NextRequest, { params }: Params) {
  const { id } = await params
  const card = publicCardById(id)
  if (!card) return apiError(404, "No card with that id.", "id")
  return NextResponse.json({ card, events: eventsForCard(id) })
}

/**
 * Change a card's status. Only `status` can change here; the limit is NWP-202.
 * The state machine is enforced in `changeCardStatus`, so a cancelled card
 * answers 409 whatever the UI shows.
 */
export async function PATCH(request: NextRequest, { params }: Params) {
  const { id } = await params

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return apiError(400, "Send the change as JSON.", "body")
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return apiError(400, "Send the change as a JSON object.", "body")
  }

  const result = changeCardStatus(id, (body as Record<string, unknown>).status)
  if (!result.ok) {
    return apiError(result.status, result.error.message, result.error.field)
  }
  return NextResponse.json({ card: result.card })
}
