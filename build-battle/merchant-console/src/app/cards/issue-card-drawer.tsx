"use client"

import { Button } from "@/components/Button"
import {
  Drawer,
  DrawerBody,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/Drawer"
import { Input } from "@/components/Input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/Select"
import { CardCategory, Currency, PublicCard } from "@/data/types"
import {
  CARD_CATEGORIES,
  CARD_CURRENCIES,
  CATEGORY_LABELS,
  MAX_SPEND_LIMIT,
  NICKNAME_MAX_LENGTH,
  groupCardNumber,
  maskCardNumber,
} from "@/lib/cards"
import { formatMoney, parseAmountToMinorUnits } from "@/lib/money"
import { Plus } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { FormEvent, useState } from "react"

type MerchantOption = { id: string; name: string; currency: Currency }
type Field = "nickname" | "merchantId" | "spendLimit" | "currency" | "category"
type FieldErrors = Partial<Record<Field, string>>

const FIELDS: readonly Field[] = [
  "nickname",
  "merchantId",
  "spendLimit",
  "currency",
  "category",
]
const ANY_CATEGORY = "any"

/** One key per opened form, so a double click or a retry issues one card. */
const newIdempotencyKey = () => crypto.randomUUID()

/**
 * Issue a card. The browser never makes up a card number: it sends the
 * details, and the server answers once with the full number. That number lives
 * in this component's state until the drawer closes, and nowhere else.
 */
export function IssueCardDrawer({ merchants }: { merchants: MerchantOption[] }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey)

  const [nickname, setNickname] = useState("")
  const [merchantId, setMerchantId] = useState("")
  const [limit, setLimit] = useState("")
  const [currency, setCurrency] = useState<Currency>("USD")
  const [category, setCategory] = useState<string>(ANY_CATEGORY)

  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [issued, setIssued] = useState<{ card: PublicCard; cardNumber: string } | null>(null)
  const [alreadyIssued, setAlreadyIssued] = useState<PublicCard | null>(null)
  const [copied, setCopied] = useState(false)

  const merchant = merchants.find((m) => m.id === merchantId)

  const reset = () => {
    setIdempotencyKey(newIdempotencyKey())
    setNickname("")
    setMerchantId("")
    setLimit("")
    setCurrency("USD")
    setCategory(ANY_CATEGORY)
    setErrors({})
    setFormError(null)
    setSubmitting(false)
    setIssued(null)
    setAlreadyIssued(null)
    setCopied(false)
  }

  const onOpenChange = (next: boolean) => {
    setOpen(next)
    // Closing drops the full number from memory along with the rest of the form.
    if (!next) reset()
  }

  /** An edited field's old error is no longer true, so it goes. */
  const clearError = (...fields: Field[]) =>
    setErrors((current) => {
      const next = { ...current }
      for (const field of fields) delete next[field]
      return next
    })

  const chooseMerchant = (id: string) => {
    setMerchantId(id)
    const chosen = merchants.find((m) => m.id === id)
    if (chosen) setCurrency(chosen.currency)
    clearError("merchantId", "currency")
  }

  /** Quick checks so obvious mistakes show at once. The server is the enforcement. */
  const checkLocally = (spendLimit: number | null): FieldErrors => {
    const found: FieldErrors = {}
    if (!nickname.trim()) found.nickname = "Give the card a nickname."
    if (!merchantId) found.merchantId = "Choose a merchant."
    if (spendLimit === null) found.spendLimit = "Enter an amount like 250 or 250.00."
    else if (spendLimit <= 0) found.spendLimit = "Spend limit must be greater than zero."
    else if (spendLimit > MAX_SPEND_LIMIT) {
      found.spendLimit = `Spend limit can be at most ${formatMoney(MAX_SPEND_LIMIT, currency)}.`
    }
    return found
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) return

    const spendLimit = parseAmountToMinorUnits(limit)
    const found = checkLocally(spendLimit)
    setErrors(found)
    setFormError(null)
    if (Object.keys(found).length > 0) {
      const first = FIELDS.find((field) => found[field])
      if (first) document.getElementById(`card-${first}`)?.focus()
      return
    }

    setSubmitting(true)
    try {
      const response = await fetch("/api/cards", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": idempotencyKey,
        },
        body: JSON.stringify({
          nickname: nickname.trim(),
          merchantId,
          spendLimit,
          currency,
          category: category === ANY_CATEGORY ? null : category,
        }),
      })
      const data = await response.json().catch(() => null)

      if (response.status === 201 && data?.cardNumber) {
        setIssued({ card: data.card, cardNumber: data.cardNumber })
        router.refresh()
      } else if (response.ok && data?.replayed) {
        setAlreadyIssued(data.card)
        router.refresh()
      } else {
        const field = data?.error?.field as Field | undefined
        const message: string = data?.error?.message ?? "The card could not be issued. Try again."
        if (field && FIELDS.includes(field)) {
          setErrors({ [field]: message })
          document.getElementById(`card-${field}`)?.focus()
        } else {
          setFormError(message)
        }
      }
    } catch {
      setFormError("Could not reach the server. Nothing was issued; try again.")
    } finally {
      setSubmitting(false)
    }
  }

  const copyNumber = async () => {
    if (!issued) return
    try {
      await navigator.clipboard.writeText(issued.cardNumber)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  const describedBy = (field: Field, hint?: string) =>
    [hint, errors[field] ? `card-${field}-error` : null].filter(Boolean).join(" ") || undefined

  const fieldError = (field: Field) =>
    errors[field] ? (
      <p id={`card-${field}-error`} className="mt-1 text-sm text-red-600 dark:text-red-500">
        {errors[field]}
      </p>
    ) : null

  const labelClass = "text-sm font-medium text-gray-900 dark:text-gray-50"

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerTrigger asChild>
        <Button className="w-full gap-2 py-1.5 sm:w-fit">
          <Plus className="-ml-0.5 size-4 shrink-0" aria-hidden="true" />
          Issue card
        </Button>
      </DrawerTrigger>
      <DrawerContent className="sm:max-w-lg">
        {issued ? (
          <>
            <DrawerHeader>
              <DrawerTitle>Card issued</DrawerTitle>
              <DrawerDescription>
                {issued.card.nickname} for {merchant?.name} is active.
              </DrawerDescription>
            </DrawerHeader>
            <DrawerBody className="space-y-4">
              <div
                role="status"
                className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
              >
                This is the only time the full number is shown. It is not
                stored, so copy it now. After you close this panel the card
                shows as {maskCardNumber(issued.card.last4)}.
              </div>
              <div>
                <p className={labelClass} id="issued-number-label">
                  Card number
                </p>
                <p
                  aria-labelledby="issued-number-label"
                  className="mt-1 select-all font-mono text-xl tracking-wider text-gray-900 dark:text-gray-50"
                >
                  {groupCardNumber(issued.cardNumber)}
                </p>
                <Button variant="secondary" className="mt-2 py-1 text-xs" onClick={copyNumber}>
                  {copied ? "Copied" : "Copy number"}
                </Button>
                <span className="sr-only" aria-live="polite">
                  {copied ? "Card number copied to clipboard" : ""}
                </span>
              </div>
              <dl className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-gray-500">Spend limit</dt>
                  <dd className="mt-1 text-gray-900 dark:text-gray-50">
                    {formatMoney(issued.card.spendLimit, issued.card.currency)}{" "}
                    {issued.card.currency}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">Category</dt>
                  <dd className="mt-1 text-gray-900 dark:text-gray-50">
                    {issued.card.category ? CATEGORY_LABELS[issued.card.category] : "Any category"}
                  </dd>
                </div>
              </dl>
            </DrawerBody>
            <DrawerFooter className="gap-2">
              <Button variant="secondary" asChild>
                <Link href={`/cards/${issued.card.id}`} onClick={() => onOpenChange(false)}>
                  View card
                </Link>
              </Button>
              <DrawerClose asChild>
                <Button>Done</Button>
              </DrawerClose>
            </DrawerFooter>
          </>
        ) : alreadyIssued ? (
          <>
            <DrawerHeader>
              <DrawerTitle>Card already issued</DrawerTitle>
              <DrawerDescription>
                This request was already sent once, so no second card was
                created.
              </DrawerDescription>
            </DrawerHeader>
            <DrawerBody>
              <p role="status" className="text-sm text-gray-900 dark:text-gray-50">
                {alreadyIssued.nickname} exists as {maskCardNumber(alreadyIssued.last4)}. Its
                full number was shown when it was created and cannot be shown again.
              </p>
            </DrawerBody>
            <DrawerFooter className="gap-2">
              <Button variant="secondary" asChild>
                <Link href={`/cards/${alreadyIssued.id}`} onClick={() => onOpenChange(false)}>
                  View card
                </Link>
              </Button>
              <DrawerClose asChild>
                <Button>Done</Button>
              </DrawerClose>
            </DrawerFooter>
          </>
        ) : (
          <form onSubmit={submit} noValidate className="flex flex-1 flex-col">
            <DrawerHeader>
              <DrawerTitle>Issue a virtual card</DrawerTitle>
              <DrawerDescription>
                Single-merchant and virtual, with a spend limit from the start.
              </DrawerDescription>
            </DrawerHeader>
            <DrawerBody className="space-y-5">
              <div>
                <label htmlFor="card-nickname" className={labelClass}>
                  Nickname
                </label>
                <Input
                  id="card-nickname"
                  className="mt-2"
                  value={nickname}
                  maxLength={NICKNAME_MAX_LENGTH}
                  placeholder="e.g. Ad spend, Q3"
                  autoComplete="off"
                  onChange={(event) => {
                    setNickname(event.target.value)
                    clearError("nickname")
                  }}
                  hasError={Boolean(errors.nickname)}
                  aria-invalid={Boolean(errors.nickname)}
                  aria-describedby={describedBy("nickname")}
                />
                {fieldError("nickname")}
              </div>

              <div>
                <label htmlFor="card-merchantId" className={labelClass}>
                  Merchant
                </label>
                <Select value={merchantId} onValueChange={chooseMerchant}>
                  <SelectTrigger
                    id="card-merchantId"
                    className="mt-2"
                    hasError={Boolean(errors.merchantId)}
                    aria-invalid={Boolean(errors.merchantId)}
                    aria-describedby={describedBy("merchantId")}
                  >
                    <SelectValue placeholder="Choose a merchant" />
                  </SelectTrigger>
                  <SelectContent>
                    {merchants.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {fieldError("merchantId")}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="card-spendLimit" className={labelClass}>
                    Spend limit
                  </label>
                  <Input
                    id="card-spendLimit"
                    className="mt-2"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="250.00"
                    value={limit}
                    onChange={(event) => {
                      setLimit(event.target.value)
                      clearError("spendLimit")
                    }}
                    hasError={Boolean(errors.spendLimit)}
                    aria-invalid={Boolean(errors.spendLimit)}
                    aria-describedby={describedBy("spendLimit", "card-spendLimit-hint")}
                  />
                  <p id="card-spendLimit-hint" className="mt-1 text-sm text-gray-500">
                    Up to {formatMoney(MAX_SPEND_LIMIT, currency)}.
                  </p>
                  {fieldError("spendLimit")}
                </div>
                <div>
                  <label htmlFor="card-currency" className={labelClass}>
                    Currency
                  </label>
                  <Select
                    value={currency}
                    onValueChange={(value) => {
                      setCurrency(value as Currency)
                      clearError("currency", "spendLimit")
                    }}
                  >
                    <SelectTrigger
                      id="card-currency"
                      className="mt-2"
                      hasError={Boolean(errors.currency)}
                      aria-invalid={Boolean(errors.currency)}
                      aria-describedby={describedBy(
                        "currency",
                        merchant && merchant.currency !== currency
                          ? "card-currency-warning"
                          : undefined,
                      )}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CARD_CURRENCIES.map((code) => (
                        <SelectItem key={code} value={code}>
                          {code}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {fieldError("currency")}
                </div>
              </div>
              {merchant && merchant.currency !== currency && (
                <p
                  id="card-currency-warning"
                  role="status"
                  className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  {merchant.name} settles in {merchant.currency}. Check this card
                  should really be in {currency}.
                </p>
              )}

              <div>
                <label htmlFor="card-category" className={labelClass}>
                  Merchant category lock
                </label>
                <Select
                  value={category}
                  onValueChange={(value) => {
                    setCategory(value)
                    clearError("category")
                  }}
                >
                  <SelectTrigger
                    id="card-category"
                    className="mt-2"
                    aria-describedby={describedBy("category", "card-category-hint")}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ANY_CATEGORY}>Any category</SelectItem>
                    {CARD_CATEGORIES.map((value: CardCategory) => (
                      <SelectItem key={value} value={value}>
                        {CATEGORY_LABELS[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p id="card-category-hint" className="mt-1 text-sm text-gray-500">
                  Optional. Locks the card to one kind of spend.
                </p>
                {fieldError("category")}
              </div>

              {formError && (
                <p
                  role="alert"
                  className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
                >
                  {formError}
                </p>
              )}
            </DrawerBody>
            <DrawerFooter className="gap-2">
              <DrawerClose asChild>
                <Button variant="secondary" type="button" disabled={submitting}>
                  Cancel
                </Button>
              </DrawerClose>
              <Button type="submit" isLoading={submitting} loadingText="Issuing card">
                Issue card
              </Button>
            </DrawerFooter>
          </form>
        )}
      </DrawerContent>
    </Drawer>
  )
}
