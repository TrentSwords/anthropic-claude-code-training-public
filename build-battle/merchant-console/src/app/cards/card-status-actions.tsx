"use client"

import { Button } from "@/components/Button"
import { CardStatus } from "@/data/types"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState, useTransition } from "react"

/**
 * Freeze, unfreeze, and cancel. The server decides what is allowed; this only
 * offers the moves that make sense and refreshes the page data in place, so
 * there is no full reload.
 */
export function CardStatusActions({
  cardId,
  nickname,
  status,
}: {
  cardId: string
  nickname: string
  status: CardStatus
}) {
  const router = useRouter()
  const [sending, setSending] = useState(false)
  const [refreshing, startRefresh] = useTransition()
  const [confirmingCancel, setConfirmingCancel] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const busy = sending || refreshing
  const cancelButton = useRef<HTMLButtonElement>(null)
  const keepButton = useRef<HTMLButtonElement>(null)
  const wasConfirming = useRef(false)

  // Keyboard users land on the safe choice when asked to confirm, and back on
  // Cancel if they back out, rather than on a button that no longer exists.
  useEffect(() => {
    if (confirmingCancel) keepButton.current?.focus()
    else if (wasConfirming.current) cancelButton.current?.focus()
    wasConfirming.current = confirmingCancel
  }, [confirmingCancel])

  if (status === "cancelled") {
    return <span className="text-sm text-gray-500">No actions</span>
  }

  const change = async (to: CardStatus) => {
    if (busy) return
    setSending(true)
    setError(null)
    try {
      const response = await fetch(`/api/cards/${cardId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: to }),
      })
      if (!response.ok) {
        const data = await response.json().catch(() => null)
        setError(data?.error?.message ?? "The card could not be updated. Try again.")
        return
      }
      setConfirmingCancel(false)
      startRefresh(() => router.refresh())
    } catch {
      setError("Could not reach the server. Check your connection and try again.")
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="flex flex-col items-start gap-1">
      {confirmingCancel ? (
        <div
          role="group"
          aria-label={`Confirm cancelling ${nickname}`}
          className="flex flex-wrap items-center gap-2"
        >
          <span className="text-sm text-gray-900 dark:text-gray-50">
            Cancel for good?
          </span>
          <Button
            variant="destructive"
            className="py-1 text-xs"
            isLoading={busy}
            loadingText="Cancelling"
            onClick={() => change("cancelled")}
          >
            Yes, cancel<span className="sr-only"> {nickname}</span>
          </Button>
          <Button
            ref={keepButton}
            variant="secondary"
            className="py-1 text-xs"
            disabled={busy}
            onClick={() => setConfirmingCancel(false)}
          >
            Keep card
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            className="py-1 text-xs"
            isLoading={busy}
            loadingText="Saving"
            onClick={() => change(status === "frozen" ? "active" : "frozen")}
          >
            {status === "frozen" ? "Unfreeze" : "Freeze"}
            <span className="sr-only"> {nickname}</span>
          </Button>
          <Button
            ref={cancelButton}
            variant="ghost"
            className="py-1 text-xs text-red-600 dark:text-red-500"
            disabled={busy}
            onClick={() => setConfirmingCancel(true)}
          >
            Cancel<span className="sr-only"> {nickname}</span>
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-500">
          {error}
        </p>
      )}
    </div>
  )
}
