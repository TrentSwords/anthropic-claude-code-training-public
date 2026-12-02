# SPEC · NWP-201 — Issue virtual cards from the console

> Written before any code. Generated with `/spec`, then edited by a human.
> Load it as context when you build: `@docs/specs/NWP-201-issue-cards.md`

**Ticket:** [NWP-201](../tickets/NWP-201.md)
**Author:** Claude via `/spec`
**Status:** done (see "Where the build departed from the plan" at the end)

## Problem

Ops issue virtual cards by messaging the platform team, who create them by hand: hours per request, twelve to twenty times a week, and last month two cards went out with the wrong spend limit because the request lived in a Slack thread. Ops need to issue a card, see the cards they have issued, and open one to check it, without leaving the console.

## Current state

All paths are relative to `build-battle/merchant-console/`.

- `src/data/store.ts:16-34` — the in-memory store, held on `globalThis`. It has merchants, payments, refunds, disputes and payouts, but **no cards**.
- `src/data/types.ts:1` — `Currency` is already `"USD" | "EUR" | "GBP"`, the exact allowlist the ticket wants. `Merchant.currency` (line 20) gives every merchant a home currency.
- `src/data/merchants.ts:90` — `merchantById`, the lookup to validate `merchantId` against.
- `src/data/queries.ts:18-36` — `parseFilters` is the allowlist-at-the-boundary pattern to copy. Lines 87-99 hold `paginate<T>`, which is generic and reusable for the card list.
- `src/data/generate.ts:20-34` — deterministic seed data from a seeded PRNG (`mulberry32`), with IDs like `pay_000123` (line 93). It is marked "Not for anything that matters", so it must not generate card numbers.
- `src/lib/money.ts` — `formatMoney` (line 15) for display and `parseAmountToMinorUnits` (line 46) for converting the form's `"250.00"` into `25000`. Both have tests in `money.test.ts`.
- `src/lib/dates.ts` — `formatDate` (line 31) for table dates and `formatInZone` (line 22) for detail timestamps.
- `src/app/payments/page.tsx` and `src/app/payments/[id]/page.tsx` — the list and detail patterns to mirror: server components reading through `src/data/queries.ts`, `Table` primitives, `StatusBadge`, a `notFound()` guard, and a timeline on the detail page.
- `src/components/` — `Button`, `Input`, `Select`, `Table`, `Badge`, `Drawer`, `Divider`, `Skeleton`.
- `src/app/siteConfig.ts:5` and `src/components/ui/navigation/AppSidebar.tsx:29-47` — where nav links are registered.

**Where the ticket and docs do not match the code:**
- The app `CLAUDE.md` says seed data is JSON. It is not: `src/data/generate.ts` builds it in code. Demo cards go in a generator next to it.
- `.claude/rules/components.md` lists a `Dialog` component. There is no `Dialog.tsx`; `Drawer.tsx` is the Radix dialog primitive (line 3) with `DrawerTitle`, so the issue form lives in a `Drawer`.
- There is no `POST` route and no shared error helper anywhere in `src/app/api/`. This ticket defines the error shape `{ error: { message, field? } }`.
- The ticket allows 45 minutes; the Build Battle brief says 40.
- `src/data/queries.ts:81` sorts amounts as strings, which is a pre-existing bug unrelated to this ticket. Not touched here.

## Domain rules

| Rule | Source | What breaks if ignored |
| --- | --- | --- |
| "Money is integer minor units. `$250.00` is `25000`." | app `CLAUDE.md`, ticket rule 1 | Limits drift, and the 5,000,000 cap is compared against the wrong number |
| "Every amount travels with its currency code." | `rules/money.md` | A limit renders in the wrong currency |
| "Every generated number starts `4242` and carries a valid Luhn check digit." | `rules/cards.md`, ticket rule 4 | The number could resemble a real card |
| "Generate on the server. A card number produced in the browser is a bug." | `rules/cards.md` | The client controls the card number |
| "The full number appears in the creation response and nowhere else." | `rules/cards.md`, ticket rule 2 | The full number leaks from the list or detail routes |
| "`active ⇄ frozen`, either to `cancelled`, and `cancelled` is terminal. Guard the transition on the server." | `rules/cards.md`, ticket rule 3 | A cancelled card gets reactivated |
| Reject a missing merchant, a limit ≤ 0 or > 5,000,000, and any currency outside USD/EUR/GBP | ticket, core criteria | Bad cards are created through the API directly |
| "Return the same error shape everywhere" | `rules/api-routes.md` | The form cannot show which field failed |
| "Storage and bucketing are UTC." | app `CLAUDE.md` | Created dates shift between viewers |

## Approach

Add a `Card` type and a `cards` collection, plus a `cardEvents` collection, to the existing store. All card logic goes in one server-only module, `src/data/cards.ts`: Luhn generation on the `4242` BIN using `crypto.getRandomValues`, input validation against allowlists, the status transition table, and queries. Two route handlers sit on top of it: `POST /api/cards` (the only response that ever includes the full number) and `PATCH /api/cards/[id]` (status changes only). The `/cards` list and `/cards/[id]` detail are server components that read through `src/data/cards.ts`, like the payments pages do. The issue form is a client component in a `Drawer` that posts to the API and shows the one-time reveal on success. Stored records keep only `last4` and a `numberRef` token, so no list or detail payload can leak the number even by accident.

Decisions taken in review (no preference stated, so the recommended option was used):
- **Spend:** each card stores `spent` in minor units, starting at 0. A few deterministic demo cards with spend are added in a generator beside `generate.ts`, so the detail page and the 80% amber bar can be shown.
- **Currency:** the form pre-fills the merchant's `currency` and warns if it is changed. The server accepts any of USD/EUR/GBP, as the ticket says.
- **Double submit:** the form sends an idempotency key generated once each time it opens, and the button is disabled while the request is in flight. A repeat key returns the existing card masked, never the full number again.
- **History:** every create, freeze, unfreeze and cancel appends a `cardEvents` record with a UTC timestamp. The detail page shows them as a timeline, like `payments/[id]/page.tsx` does. This answers "what happened to this card last Tuesday".

**Considered and rejected:** storing the full number and masking it in the UI. It is simpler, but the number would then be readable through any route that returns the record. The ticket says the reveal is "a one-time response, not a field you can re-read", and only a store that never holds the number guarantees that.

## File map

| File | Add or change | Why |
| --- | --- | --- |
| `src/data/types.ts` | change | `Card`, `PublicCard`, `CardStatus`, `CardCategory`, `CardEvent` |
| `src/data/store.ts` | change | `cards`, `cardEvents` and the idempotency map, seeded from demo cards |
| `src/data/cards.ts` | add | Server only: Luhn generation, validation, idempotent issue, guarded status changes, queries |
| `src/data/cards.test.ts` | add | Luhn, BIN, validation, reveal-once, idempotency and transition tests |
| `src/data/seed-cards.ts` | add | Fixed demo cards with spend and history; last four only, no numbers |
| `src/lib/cards.ts` | add | Rules safe for the browser: allowlists, state machine table, masking, spend percent |
| `src/lib/cards.test.ts` | add | State machine, masking and the 80% threshold |
| `src/lib/api.ts` | add | `apiError`, the one error shape for route handlers |
| `src/app/api/cards/route.ts` | add | `GET` (masked list) and `POST` (issue, one-time reveal, `Idempotency-Key`) |
| `src/app/api/cards/[id]/route.ts` | add | `GET` (masked detail and history) and `PATCH` (guarded status change) |
| `src/app/cards/page.tsx` | add | Card list with empty state and an "Issue card" button |
| `src/app/cards/issue-card-drawer.tsx` | add | Client form, field errors, currency warning, one-time reveal |
| `src/app/cards/card-status-actions.tsx` | add | Freeze, unfreeze and cancel with confirmation, without a full reload |
| `src/app/cards/[id]/page.tsx` | add | Detail, spend bar and history timeline |
| `src/components/ui/payments/StatusBadge.tsx` | change | `active`, `frozen` and `cancelled` labels and colours |
| `src/app/siteConfig.ts`, `src/components/ui/navigation/AppSidebar.tsx`, `src/components/ui/navigation/Breadcrumbs.tsx` | change | "Cards" in the nav and breadcrumbs |

## Plan

1. **Types and the card module** — done when: `npm test` passes new tests showing every generated number is 16 digits, starts `4242` and passes Luhn; invalid inputs are rejected with the right field; and the transition table rejects every move out of `cancelled`.
2. **Store and demo cards** — done when: the store exposes `cards` with demo records holding `last4` and `numberRef` only, and the dev server restarts cleanly.
3. **API routes** — done when: `curl` shows `POST` returns the full number once; `GET` list and detail never contain it; bad merchant, `0`, `-1`, `5000001` and `JPY` each return 400 with a field; a repeated idempotency key creates no second card; `PATCH` from `cancelled` returns 409.
4. **List page and nav** — done when: `/cards` lists the demo cards with masked numbers, formatted limits, a status badge and a UTC date, and shows a written empty state when there are none.
5. **Issue drawer** — done when: issuing a card from the UI shows the full number once, closing the reveal clears it from client state, the new card appears in the list, and server errors appear next to the right field.
6. **Detail page** — done when: `/cards/[id]` shows the full record, the spend bar (amber past 80%) and the event timeline; an unknown ID shows `notFound()`.
7. **Status actions** — done when: freeze, unfreeze and cancel work from the list without a full page reload, and a cancelled card offers no actions.
8. **Check** — done when: `npm test`, `npm run lint` and `/ship-ready` are clean.

## Verification

| Acceptance criterion | How it is proven |
| --- | --- |
| Issue a card | Drawer flow in the browser at `/cards`; the new card appears in the list |
| Card list at `/cards` | Visual check: nickname, merchant, `•••• 1234`, limit, status, created date |
| Card detail with spend vs limit | Open a demo card with spend; the bar matches `spent / limit` |
| Server-generated `4242` + Luhn | Unit tests in `src/data/cards.test.ts`; the `POST` response checked with `curl` |
| Reveal once, mask forever | `curl` the list and detail routes and grep for the full number (none); reload the page after the reveal (gone) |
| Server-side validation | `curl` `POST` with each invalid case and expect 400 plus a field name |
| Freeze/unfreeze, terminal cancel (stretch) | Unit tests on the transition table; `curl` `PATCH` on a cancelled card returns 409 |
| Spend bar amber > 80% (stretch) | A demo card seeded at about 85% spend |

## Risks

- **The full number leaking through client state or logs.** Only the `POST` handler ever holds it; the drawer drops it on close; no `console.log` of responses.
- **Dev server module reloading.** New collections must hang off the existing `globalThis` store (`store.ts:34`), or cards vanish on every edit.
- **Running out of time.** Steps 1–6 are the core criteria; stop and open the PR before starting step 7 if time is short.

## Out of scope

- Persistence (NWP-203). There is no database, ORM or migration; cards live until the dev server restarts.
- Editing a card's limit after issue (NWP-202).
- Authentication, roles and permissions.
- Real card network or issuer calls.
- The amount-sort bug at `src/data/queries.ts:81`.

## Open questions

- Should cancelling a card require a confirmation step? The plan uses a simple confirm, because cancel cannot be undone.
- Should a merchant's `riskTier: "elevated"` (`merchants.ts`) lower the maximum limit? The ticket does not say, so the plan does not.

## Where the build departed from the plan

- **Two card modules, not one.** The browser needs the state machine, masking and allowlists, but must never load the number generator. Shared rules live in `src/lib/cards.ts`; anything that touches numbers or the store stays in the server-only `src/data/cards.ts`.
- **Demo cards are a fixed list** in `src/data/seed-cards.ts`, like `src/data/merchants.ts`, not a generator. Four cards are enough to show every status and the amber bar.
- **The idempotency key travels as an `Idempotency-Key` header**, not in the body, which is the usual convention.
- **The spend bar is a native `<progress>`** styled with Tailwind, because `.claude/rules/components.md` bans inline `style` and the width is data-driven.
- **The merchant category lock was built** as an optional field, since it cost one select and one allowlist.
- **Open questions, as answered by the build:** cancel asks for confirmation inline, and focus moves to "Keep card". Risk tier does not change the maximum limit.
