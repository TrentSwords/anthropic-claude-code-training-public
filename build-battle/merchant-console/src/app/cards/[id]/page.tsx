import { Divider } from "@/components/Divider"
import { StatusBadge } from "@/components/ui/payments/StatusBadge"
import { eventsForCard, publicCardById } from "@/data/cards"
import { merchantById } from "@/data/merchants"
import { CardEventType, Currency } from "@/data/types"
import {
  CATEGORY_LABELS,
  isNearLimit,
  maskCardNumber,
  spendPercent,
} from "@/lib/cards"
import { formatInZone } from "@/lib/dates"
import { formatMoney } from "@/lib/money"
import { cx } from "@/lib/utils"
import Link from "next/link"
import { notFound } from "next/navigation"
import { CardStatusActions } from "../card-status-actions"

export const dynamic = "force-dynamic"

const EVENT_LABELS: Record<CardEventType, string> = {
  issued: "Card issued",
  frozen: "Frozen",
  unfrozen: "Unfrozen",
  cancelled: "Cancelled",
}

const EVENT_DOTS: Record<CardEventType, string> = {
  issued: "bg-emerald-500",
  frozen: "bg-blue-500",
  unfrozen: "bg-emerald-500",
  cancelled: "bg-gray-500",
}

export default async function CardDetail({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const card = publicCardById(id)
  if (!card) notFound()

  const merchant = merchantById(card.merchantId)!
  const events = eventsForCard(card.id)
  const remaining = Math.max(0, card.spendLimit - card.spent)

  return (
    <div className="p-4 sm:p-6">
      <Link
        href="/cards"
        className="text-sm text-gray-500 hover:text-gray-900 dark:hover:text-gray-50"
      >
        ← All cards
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-50">
              {card.nickname}
            </h1>
            <StatusBadge status={card.status} />
          </div>
          <p className="mt-1 font-mono text-sm text-gray-500">
            {maskCardNumber(card.last4)} · {card.id}
          </p>
        </div>
        <CardStatusActions
          cardId={card.id}
          nickname={card.nickname}
          status={card.status}
        />
      </div>

      <Divider />

      <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">
        Spend
      </h2>
      <SpendProgress
        spent={card.spent}
        limit={card.spendLimit}
        currency={card.currency}
      />

      <Divider />

      <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Merchant">
          {merchant.name}
          <span className="ml-2 text-gray-500">{merchant.country}</span>
        </Field>
        <Field label="Number">
          <span className="font-mono">{maskCardNumber(card.last4)}</span>
        </Field>
        <Field label="Category lock">
          {card.category ? CATEGORY_LABELS[card.category] : "Any category"}
        </Field>
        <Field label="Spend limit">
          {formatMoney(card.spendLimit, card.currency)} {card.currency}
        </Field>
        <Field label="Spent">{formatMoney(card.spent, card.currency)}</Field>
        <Field label="Remaining">{formatMoney(remaining, card.currency)}</Field>
        <Field label="Created (UTC)">
          <span className="font-mono text-sm">{card.createdAt}</span>
        </Field>
        <Field label={`Created (${merchant.timezone})`}>
          {formatInZone(card.createdAt, merchant.timezone)}
        </Field>
        <Field label="Type">Virtual · single merchant</Field>
      </dl>

      <Divider />

      <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">
        History
      </h2>
      {events.length === 0 ? (
        <p className="mt-4 text-sm text-gray-500">
          No history recorded for this card.
        </p>
      ) : (
        <ol className="mt-4 space-y-4">
          {events.map((event) => (
            <li key={event.id} className="flex gap-3">
              <span
                className={cx("mt-1.5 size-2 shrink-0 rounded-full", EVENT_DOTS[event.type])}
                aria-hidden="true"
              />
              <div>
                <p className="text-sm text-gray-900 dark:text-gray-50">
                  {EVENT_LABELS[event.type]}
                </p>
                <p className="text-sm text-gray-500">
                  {formatInZone(event.at, merchant.timezone)}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function SpendProgress({
  spent,
  limit,
  currency,
}: {
  spent: number
  limit: number
  currency: Currency
}) {
  const percent = spendPercent(spent, limit)
  const nearLimit = isNearLimit(spent, limit)
  const reached = spent >= limit

  return (
    <div className="mt-4 max-w-xl">
      <div className="flex items-baseline justify-between gap-4 text-sm">
        <p className="text-gray-900 dark:text-gray-50">
          <span className="font-medium tabular-nums">
            {formatMoney(spent, currency)}
          </span>{" "}
          <span className="text-gray-500">
            of {formatMoney(limit, currency)}
          </span>
        </p>
        <p
          className={cx(
            "tabular-nums",
            nearLimit
              ? "font-medium text-amber-700 dark:text-amber-400"
              : "text-gray-500",
          )}
        >
          {percent}%
        </p>
      </div>
      <progress
        max={100}
        value={percent}
        aria-label="Spend against limit"
        aria-valuetext={`${formatMoney(spent, currency)} of ${formatMoney(limit, currency)} spent, ${percent}%`}
        className={cx(
          "mt-2 block h-2 w-full appearance-none overflow-hidden rounded-full border-0",
          "bg-gray-200 dark:bg-gray-800",
          "[&::-webkit-progress-bar]:bg-gray-200 dark:[&::-webkit-progress-bar]:bg-gray-800",
          "[&::-webkit-progress-value]:rounded-full [&::-moz-progress-bar]:rounded-full",
          nearLimit
            ? "[&::-webkit-progress-value]:bg-amber-500 [&::-moz-progress-bar]:bg-amber-500"
            : "[&::-webkit-progress-value]:bg-blue-500 [&::-moz-progress-bar]:bg-blue-500",
        )}
      />
      {nearLimit && (
        <p className="mt-2 text-sm text-amber-700 dark:text-amber-400">
          {reached
            ? "Limit reached. New charges will be declined."
            : "Over 80% of the limit is spent."}
        </p>
      )}
    </div>
  )
}

function Field({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div>
      <dt className="text-sm text-gray-500">{label}</dt>
      <dd className="mt-1 text-sm text-gray-900 dark:text-gray-50">{children}</dd>
    </div>
  )
}
