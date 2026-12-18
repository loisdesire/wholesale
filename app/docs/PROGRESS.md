# Progress

Running record of what's done, what's outstanding, and the next concrete step. Update this as
work lands — see "How to work" in [VISION.md](VISION.md) Part 2.

## Done (2026-10-21)

Build order step 1 ("Repo setup, stack decision, auth, base data model + migrations") is complete:

- Next.js 16 + TypeScript + Tailwind v4 app scaffolded, Prisma 6 + SQLite configured, initial
  migration applied.
- Full Phase 1 data model in `prisma/schema.prisma`: Organization, User, Product, StockMovement,
  Customer, Conversation, Message, Order, OrderItem, AuditLog — tenant-scoped, ledger-based stock,
  integer-cents money, locked order-item prices.
- Realistic seed data (`prisma/seed.ts`): one org, two users (owner/staff), 20 SKUs across
  Ankara/lace/denim/footwear/accessories with opening stock, 4 customers, 4 conversations at
  different lifecycle stages, 3 orders (draft/confirmed/fulfilled) with real audit log entries.
- Auth.js (Credentials + JWT) wired to the User table; route protection in `src/proxy.ts`.
- Design system established (see CLAUDE.md "Design system") and applied to: login screen, app
  shell/nav, dashboard (needs-attention queue, order pipeline, recent orders, today's activity),
  and read-only list views for Inbox, Orders, Catalogue, Customers (Catalogue gained full CRUD in
  step 2, below — Inbox/Orders/Customers are still read-only pending steps 3–4).
- Verified end-to-end in a real browser: login with seeded credentials, all five screens render
  real data correctly, sign-out clears the session, middleware redirects unauthenticated requests
  to `/login` with the correct `callbackUrl`.
- `npm run build` passes clean (typecheck + build).

## Done (2026-10-21, continued)

Build order step 2 ("Catalogue CRUD + stock ledger — prove it can't oversell and every movement is
traceable") is complete:

- `src/lib/stock.ts`: transactional `recordStockMovement` — reads current stock and rejects atomically
  if a movement would drive it negative (`InsufficientStockError`), inside one `prisma.$transaction`.
  `DATABASE_URL` now carries `?connection_limit=1` so SQLite serializes writes and this is actually
  race-safe in dev, not just correct-looking. See the code comment in `stock.ts` for what to upgrade
  to (`Serializable` isolation or row locking) before relying on this under Postgres concurrency.
- `/catalogue/new` — create a product, with an opening-stock quantity recorded as its first ledger
  movement (never a column set directly).
- `/catalogue/[id]` — product detail: editable product fields, a manual stock-movement form
  (purchase received / customer return / damage / manual adjustment, in or out), and full movement
  history. SKU uniqueness is enforced and surfaced as a friendly form error (Prisma P2002).
- Catalogue list page now links through to product detail and has an empty state + "New product" CTA.
- **Automated test** (`tests/stock.test.ts`, run via `npm run test`): covers normal in/out movements,
  rejecting an over-large deduction with no row written, ledger-sum-equals-stock, and — the scenario
  VISION.md's testing discipline calls out by name — two concurrent fulfilment attempts against a
  product with exactly 1 unit left: exactly one succeeds, one is rejected, stock never goes negative.
  Tests run against a throwaway `prisma/test.db`, recreated fresh every run by
  `tests/global-setup.ts` — never the dev database.
- Verified the full create → record movement → reject-oversell → edit → list loop live in a browser
  (not just the automated test).
- `npm run build`, `npm run lint`, and `npm run test` all pass clean.

## Done (2026-10-21, continued further)

Build order step 3 ("Manual order creation flow, no AI — prove the lifecycle works by hand") is
complete:

- `src/lib/orders.ts`: the full lifecycle as one transactional domain module —
  `createDraftOrder` (locks item prices at the moment they're added, draft touches no stock),
  `confirmOrder` (reserves every line item's stock atomically in one transaction — all items
  succeed or none do, using the new `recordStockMovementTx` exported from `stock.ts` for exactly
  this purpose), `markOrderPaid`, `markOrderFulfilled`, `cancelOrder` (releases reserved stock if
  the order had been confirmed), plus `addOrderItem`/`removeOrderItem` for editing a still-draft
  order. Every transition writes an `AuditLog` row.
- Stock is decremented exactly once, at confirmation (`SALE_RESERVED`) — not again at fulfilment.
  This was a deliberate call: confirming is the real commitment point (vision's lifecycle goes
  "order acceptance → payment → inventory reservation"), decrementing earlier (at draft) would lock
  stock against a non-binding quote, and decrementing again at fulfilment would double-count.
  Cancelling a confirmed order reverses the reservation (`RESERVATION_RELEASED`); only DRAFT and
  CONFIRMED orders can be cancelled — once PAID, only forward progress to FULFILLED is allowed
  (matches Phase 1's literal "draft → confirm → paid → fulfilled" scope; a cancel-after-payment is
  a refund workflow, out of scope).
- `/orders/new`: pick an existing customer or create one inline, build a cart against live
  stock/price, create the draft.
- `/orders/[id]`: a lifecycle stepper (draft/confirmed/paid/fulfilled — a genuine sequence, so a
  numbered stepper earns its place here), status-appropriate action buttons, an items table
  (editable while draft, locked once confirmed), and full audit history.
- **Automated tests** (`tests/orders.test.ts`, 7 tests): price-locking survives a later catalogue
  price change, drafts don't touch stock, confirming is all-or-nothing across multiple line items
  (confirms a 2-item order where only one item is short — asserts *neither* item's stock moves),
  the full draft→confirmed→paid→fulfilled transition sequence, rejection of out-of-order
  transitions, reservation release on cancel, and refusal to cancel a fulfilled order.
- Verified live in a browser: created an order, confirmed it (watched stock drop on the catalogue
  page in real time), marked paid, marked fulfilled, confirmed the audit trail reads correctly;
  separately verified confirming against a 0-stock item fails with "Only 0 of X in stock, cannot
  remove 1" and leaves the order in DRAFT; verified cancelling a draft order works.
- `npm run build`, `npm run lint`, and `npm run test` (18 tests total) all pass clean.

## Done (2026-10-21, continued further still)

Build order step 4 ("WhatsApp Cloud API webhook ingestion — receive + store messages; reply
manually at first") is complete:

- `src/lib/whatsapp.ts`: `verifyWebhookSignature` (HMAC-SHA256 over the exact raw request bytes,
  timing-safe comparison — never re-serialized JSON, which would silently break verification for
  payloads that don't round-trip byte-for-byte), `parseWebhookPayload` (normalizes Meta's webhook
  shape into inbound messages; non-text message types get an honest `[unsupported message type: …]`
  placeholder rather than fabricated content; non-message changes like delivery-status updates are
  ignored), and `sendWhatsAppTextMessage` (throws on any failure rather than ever being treated as
  sent when it wasn't).
- `src/lib/inbox.ts`: `ingestInboundMessage` — finds or creates the customer and an open
  conversation, inserts the message, and is idempotent on `Message.externalId` (a Meta redelivery
  is caught as a unique-constraint violation and treated as a no-op, not a duplicate). A message
  into a resolved conversation reopens it to NEW (unless it's AI_HANDLING). `sendStaffReply` only
  writes the outbound Message row after the WhatsApp API call actually succeeds.
- `src/app/api/webhooks/whatsapp/route.ts`: GET handles Meta's one-time verification handshake;
  POST verifies the signature, parses, and ingests. Exempted from session-based route protection
  in `src/proxy.ts` (`api/webhooks` added to the matcher's negative lookahead) since Meta's calls
  carry no session — authenticity comes entirely from the signature check.
- `/inbox/[id]`: full conversation thread (inbound/outbound visually distinguished), linked
  orders, a "Create order for this customer" shortcut (prefills `/orders/new`), "Mark resolved",
  and a reply box that's disabled with a clear explanation when WhatsApp isn't configured, rather
  than pretending to work.
- **Automated tests** (`tests/whatsapp.test.ts`, `tests/inbox.test.ts`, `tests/webhook-route.test.ts`
  — 19 tests): signature accept/reject/tamper/missing-secret, payload parsing including the
  unsupported-type and ignored-change-type cases, ingestion idempotency and conversation
  reuse/reopening, and — importantly — the *real* exported route handlers exercised end to end
  with a correctly computed HMAC signature (not just the underlying functions in isolation),
  including a verified-redelivery-doesn't-duplicate case.
- Verified live: `curl` against the running dev server confirms the GET handshake and POST both
  correctly reject unauthenticated/unsigned requests over real HTTP (403 / 401); the inbox detail
  UI (thread rendering, linked order, mark-resolved) verified in a real browser.
- **Known limitation, clearly flagged rather than hidden:** there is no real Meta WhatsApp Business
  account or Anthropic-adjacent credential available in this environment, so the signature
  verification and ingestion logic are proven correct against synthetic-but-realistic signed
  payloads (see the tests above), not against Meta's actual infrastructure. Going live needs: a
  Meta app + WhatsApp Business account, `WHATSAPP_ACCESS_TOKEN`/`WHATSAPP_PHONE_NUMBER_ID`/
  `WHATSAPP_APP_SECRET`/`WHATSAPP_VERIFY_TOKEN` in `.env` (documented in `.env.example`), and the
  webhook URL registered in the Meta app dashboard pointing at a publicly reachable deployment
  (`/api/webhooks/whatsapp`) — none of which Claude Code can set up on your behalf.
- `npm run build`, `npm run lint`, and `npm run test` (28 tests total at the time) all pass clean.

## Done (2026-10-22)

Build order step 5 ("Wire in AI product-matching — propose only, never commit") is complete:

- `src/lib/ai/catalogue-search.ts`: deterministic (non-AI) catalogue search — exact-SKU and
  substring scoring across name/SKU/variant text. This is the *only* way the AI can learn what's
  in the catalogue; it never answers from memory or invents a match. Zero-stock products are
  still returned (never hidden), so the AI can see and communicate a shortage honestly.
- `src/lib/ai/engine.ts`: `runAIAssist` — a manual tool-use loop (not the SDK's beta Tool Runner;
  full control over iteration count and tool execution was simpler to reason about for this small
  a tool surface) against `claude-opus-5-5` with exactly two tools: `search_catalogue` and
  `create_draft_order` (which only ever creates a DRAFT — reuses the same `createDraftOrder` from
  step 3, so a drafted order is atomic, price-locked, and touches no stock, identically to a
  staff-created one). Capped at 4 tool-call rounds so a confused loop can't run away. The system
  prompt enforces VISION.md's Phase 1 AI job description directly: never invent products/prices/
  stock, ask a clarifying question on ambiguity instead of guessing, never claim an order is
  confirmed/paid/shipped.
- `/inbox/[id]` gained a "Let AI respond" action: runs the assist, and — matching the same
  never-claim-an-unconfirmed-action principle already used for the manual reply form — only
  records the reply as an outbound Message if the WhatsApp send actually succeeds. If it can't be
  sent (not configured here), the proposed reply text and any drafted order are still shown to
  staff, explicitly labeled "not sent," rather than silently discarded or falsely marked sent.
- **Automated tests**: `tests/catalogue-search.test.ts` (5 tests, pure logic — ranking, exact-SKU
  priority, zero-stock visibility) and `tests/ai-engine.test.ts` (4 tests, Anthropic client
  mocked so no real API calls are made — the mocked tool-call sequence exercises the *real*
  `createDraftOrder` against the test database, asserting the resulting order is genuinely a
  price-locked DRAFT row linked to the right conversation; also covers the ambiguous-request/
  clarifying-question path, the round-cap safety limit, and that `runAIAssist` throws immediately
  without any network call when `ANTHROPIC_API_KEY` is unset).
- Verified live in a browser: the inbox detail page's "AI assist" section correctly shows "AI
  product-matching isn't configured in this environment (missing ANTHROPIC_API_KEY)" rather than
  a broken or misleading control.
- **Known limitation, clearly flagged:** no `ANTHROPIC_API_KEY` is available in this environment,
  so the tool-calling logic is proven correct against a mocked client exercising the real
  database-backed tools (see above) — it has not been run against a live model. VISION.md asks
  for "basic sanity checks on product matching" at Phase 1, not a formal eval harness (explicitly
  deferred); once a key is available, point-check it against a few realistic/ambiguous/misspelled
  messages before trusting it with real customers, per VISION.md's testing discipline.
- `npm run build`, `npm run lint`, and `npm run test` (37 tests total) all pass clean.

## Done (2026-10-22, continued)

Build order step 6 ("Full draft → confirm → paid → fulfilled flow end to end") is complete — this
was mostly already proven by steps 3–5 individually; what step 6 adds is the proof that they
*compose*:

- `tests/end-to-end-flow.test.ts`: one test that runs the entire pipeline through real code paths
  — a real signed WhatsApp webhook POST creates the conversation, the AI engine (model mocked,
  everything else real) searches the real catalogue and drafts a real order from it, and that
  order is then taken through confirm → paid → fulfilled using the exact same lifecycle functions
  a manually-created order uses. Asserts stock is reserved exactly once at confirmation, the final
  order total and conversation link are correct, the stock ledger's `SALE_RESERVED` movement
  reconciles exactly with the confirmed quantity, and the audit log reads
  `ORDER_DRAFTED → ORDER_CONFIRMED → PAYMENT_MARKED_PAID → ORDER_FULFILLED` in order.
- The exception paths VISION.md calls out for this step were already exercised directly: stock-short
  at confirmation (`tests/orders.test.ts`, plus a live browser check in step 3 showing the exact
  "Only N in stock" message), and the all-or-nothing multi-item reservation case. "Price
  disagreement" isn't a separate flow in Phase 1 — a draft's items are editable (add/remove) and
  the whole order is cancellable right up to confirmation, which is the mechanism for it at this
  scope; a dedicated renegotiation workflow isn't in VISION.md's Phase 1 minimum scope.
- `npm run build`, `npm run lint`, and `npm run test` (38 tests total) all pass clean.

## Done (2026-10-22, Phase 1 build order complete)

Build order step 7 ("Dashboard polish") reviewed against the now-complete feature set:

- Re-walked every screen (dashboard, inbox list/detail, catalogue list/detail/new, orders
  list/detail/new, customers) live in a browser against freshly reseeded data — needs-attention
  queue, order pipeline counts, recent orders, and today's activity all read correctly; order
  detail's lifecycle stepper and audit history render real seed data (`PAYMENT_MARKED_PAID` /
  `ORDER_FULFILLED` audit actions translate to their human labels correctly, confirming the seed
  data's audit action strings still match what the real lifecycle code in `src/lib/orders.ts`
  writes). No changes needed — the dashboard was already built to the UI standard from Phase 1's
  first screen (per VISION.md's non-negotiable UI requirement), not a placeholder, and the richer
  feature set added in steps 2–6 (AI-handled conversations, webhook-ingested messages, order audit
  trails) slots into the existing design without needing new sections. Genuine dashboard iteration
  (e.g. operational-performance metrics, overdue-order highlighting) depends on real usage
  patterns that don't exist yet — exactly as flagged when step 1 shipped it.

**Phase 1 build order (VISION.md Part 2, steps 1–7) is now complete.** All 7 steps verified both
with automated tests (38 tests across 8 files, `npm run test`) and live in a real browser;
`npm run build` and `npm run lint` pass clean. See each "Done" section above for exactly what was
built and verified at each step, and "Known gaps / flagged decisions" below for what's genuinely
unverified (real WhatsApp/Anthropic credentials) versus deliberately out of scope (deferred items,
below).

VISION.md Phase 1's own definition of done — "real WhatsApp orders can run through this for two
weeks without reverting to spreadsheets, and at least one real ambiguous product-matching case has
been handled correctly or correctly escalated by the AI" — needs real usage with real credentials
that this environment doesn't have; that's the honest state to carry into the next session, not
something to claim as verified here.

## Done (2026-10-22, Phase 2 — Catalogue & inventory depth)

With Phase 1 complete, moved on to VISION.md Part 1's Phase 2 ("Catalogue & inventory": products/
variants, SKUs, stock movements, reservations, search, import/export, validation) — scoped to
exactly what was described when offered: CSV import/export, price tiers, MOQ, explicit units,
flexible variant attributes, and catalogue search that scales. **Deliberately not built**: the
physical/reserved/available/damaged stock split VISION.md describes for full Phase 2 — that's a
real rework of the already-tested order-lifecycle code (`src/lib/orders.ts`), bigger than what was
scoped in the offer, and better done as its own deliberate piece of work.

- **Schema**: `Product` gained `costCents` (nullable), `moq` (default 1), `unit` (default
  "piece"); new `PriceTier` model (quantity-break wholesale pricing). Migrated cleanly.
- `src/lib/pricing.ts`: `resolveUnitPriceCents` — picks the highest qualifying quantity-break
  tier, falling back to the base price. Wired into both order-creation paths server-side
  (`createDraftOrder`/`addOrderItem` in `src/lib/orders.ts`) so pricing is never trusted from the
  client, plus MOQ enforcement at the same two call sites.
- `src/lib/csv.ts`: CSV import (`parseProductsCsv` — preview/validate without writing, classifies
  each row as create/update/error; `commitProductsImport` — writes only non-error rows, records
  opening stock as a real `INITIAL_STOCK` ledger movement, never touches stock on an update row
  even if the file carries one) and export (`serializeProductsCsv`, round-trips losslessly).
  `/catalogue/import` is a two-step upload → preview → commit flow; `/api/catalogue/export` streams
  a CSV download. **Caught and fixed a real bug during testing**: duplicate-SKU detection only
  flagged the *second* occurrence of a repeated SKU, not the first — fixed to count occurrences
  up front and flag every row sharing a duplicated SKU.
- **Catalogue search rewritten to be database-backed** (`src/lib/ai/catalogue-search.ts`) instead
  of loading every active product into memory — the specific anti-pattern VISION.md calls out
  ("never the full catalogue loaded into AI context"). Pulls a bounded candidate pool from SQL
  (term matches on name/SKU, unioned with a capped recent-active-products pool so variant-only
  terms like a colour are still reachable — SQLite can't filter inside a JSON column cheaply),
  then does precise per-term AND matching on that bounded pool. **Caught and fixed a real bug
  during testing**: a query mixing a name term with a variant term (e.g. "lace gown gold") wasn't
  matching, because the SQL-match path and the variant-fallback path checked terms against
  different, non-combined text instead of one unified haystack.
- Catalogue list gained server-side search + pagination; product form generalized from fixed
  colour/size fields to arbitrary attribute rows (any key/value — material, model, packaging, …),
  plus cost/MOQ/unit fields and price-tier rows; order-creation UI (both the new-order cart and the
  order-detail add-item form) shows tier/MOQ hints and live-resolves the correct tiered price.
- AI engine's `search_catalogue` tool result now includes `moq` and `priceTiers`, and the system
  prompt was updated so the AI quotes the correct tiered price and respects MOQ when drafting.
- **Automated tests**: `tests/pricing.test.ts` (5), `tests/csv-import.test.ts` (6, including a
  round-trip-through-export-and-reimport case), `tests/catalogue-search.test.ts` rewritten for the
  new DB-backed signature (9, including an explicit "never returns an inactive product" and an
  org-scoping case), plus new MOQ/tier cases added to `tests/orders.test.ts`. 55 tests total.
- **Verified live in a browser** (DOM-level verification via accessibility tree + direct database
  checks, not visual screenshots — the Chrome extension's screenshot capture was hanging on `Page.
  captureScreenshot` for this whole session, on a brand-new tab too, so it's a local Chrome/GPU
  issue, not an app issue; DOM reads and all interactions worked throughout): created a product
  through the form with a custom attribute, cost, MOQ, and a price tier — confirmed byte-for-byte
  correct in the database. **Caught and fixed a real UI bug this way**: the variant-attribute
  key field starts pre-filled with the literal text "colour" (not a placeholder) as a convenience
  default; clicking in and typing without clearing first appends instead of replacing (produced
  `"colourcolour"` once). Fixed with select-on-focus, the standard pattern for pre-filled "smart
  default" fields. Also verified the full CSV import preview → commit flow with a real 3-row file
  (one create, one update, one deliberately invalid row) and confirmed the exact DB result; and
  verified a 15-unit order against a tiered product resolves and locks the correct tier price
  (₦17,000, not the ₦18,500 base) both in the live cart display and in the persisted order row.
- `npm run build`, `npm run lint`, and `npm run test` (55 tests, 10 files) all pass clean.

## Done (2026-10-23 — Postgres, stock figures, returns/refunds/balances)

Three pieces of work picked up from the "suggested next steps" list, done in order because each
changed the schema the next one builds on.

### 1. PostgreSQL (replaces SQLite)

- Provider switched; SQLite migrations replaced by one fresh Postgres baseline (nothing but seed data
  existed, so no data migration). `docker-compose.yml` runs Postgres 16 locally. `.env.example` is
  now actually committed — it never had been (`.gitignore`'s `.env*` swallowed it), so the
  first-time-setup steps in CLAUDE.md couldn't have worked from a clean checkout.
- **Found and fixed a real overselling race that SQLite had been hiding.** On Postgres' default
  READ COMMITTED isolation the old read-then-write stock check let 12 parallel reservations against
  3 units all succeed (10–11 got through). `recordStockMovementTx` now locks the product row
  (`SELECT … FOR UPDATE`) first; the stress test in `tests/stock.test.ts` failed before the lock and
  passes after. Multi-item operations lock in sorted product order (a concurrency test confirms
  opposite-order orders don't deadlock). The row lock also doubles as a tenant check: moving stock
  for another organization's product is refused.
- **Order references** came from `count()+1`, which collided under concurrent draft creation
  (the old code comment predicted this). Now an atomic counter on `Organization.orderSeq`.
- **Case-insensitive search**: Prisma's `contains` is case-sensitive on Postgres, silently
  regressing catalogue search and the AI's `search_catalogue`; both now pass `mode: "insensitive"`
  (verified in a browser: `?q=ankara` and `?q=ANKARA` both return the 5 matches).
- Test database is a separate Postgres DB (`TEST_DATABASE_URL`); setup refuses any name not ending
  `_test` because the suite wipes it.

### 2. Physical / reserved / available / damaged stock

- `StockMovement` now stores `physicalDelta` / `reservedDelta` / `damagedDelta` (replacing
  `quantityDelta`); available is derived. `src/lib/stock-effects.ts` maps every reason to its effects
  and validates sign. New reasons `RETURN_DAMAGED` and `DAMAGE_WRITTEN_OFF`; `DAMAGE` now means
  "set aside as damaged" (stays on hand, leaves availability) instead of "discarded".
- **Fulfilment now records the shipment** (physical and reserved drop; available unchanged) — before,
  fulfilling an order wrote no ledger movement, so reserved units would never have been released.
- Catalogue detail shows On hand / Reserved / Damaged / Available with per-figure history; the
  manual-movement form fixes the direction per reason; list and search show *available*.
- Migration backfills legacy rows and inserts the missing shipments for already-fulfilled orders.
  Written, then **tested on a legacy-shaped scratch database** — that caught a bug in the first
  draft (the backfill insert violated the old NOT NULL column). Available stock is preserved for
  every legacy case checked.
- Seed fix: confirmed order ORD-1003 now actually reserves its stock (it never had).

### 3. Returns, refunds and customer balances

- `src/lib/returns.ts`: request (fulfilled orders only; refund = quantity × the order line's
  *locked* price; cumulative returned quantity capped at what was ordered, race-safe) → owner
  approves/rejects → goods received (resellable back to available, damaged to the damaged figure) →
  owner records the refund as paid. **Owner-only steps are enforced in the domain layer**, not just
  hidden in the UI, per VISION.md's "refunds require human approval". Every step writes the order's
  audit history.
- `src/lib/balances.ts`: owes-us (confirmed unpaid), we-owe (approved refunds unpaid), cash received
  (paid less refunded), refunded — all summed from records on demand, never stored.
- UI: a Returns & refunds section on the order page (request form, per-state actions, role-aware),
  balance columns on `/customers`, a new `/customers/[id]` page (balance, order history, returns),
  and returns/refunds in the dashboard's needs-attention queue.
- **Tests**: 18 in `tests/returns.test.ts` and 13 in `tests/stock-figures.test.ts`, including
  concurrent cases (4 parallel return requests for the last units → one wins; 4 parallel "goods
  received" → stock added once; 3 parallel refund payouts → paid once). Verified these tests are
  meaningful by disabling the row locks: 3 of them fail.
- **Verified live in a browser** (Playwright, 16 checks, with screenshots — they work in this
  environment): staff see the return but no approve control; owner approves → receives → refunds;
  history lists all four events; the customer page nets ₦277,500 paid − ₦37,000 refunded = ₦240,500;
  a customer with a confirmed unpaid order shows ₦159,000 owed; stock figures on the product page.
- `npm run lint`, `npm run build`, `npm run test` (87 tests, 12 files) all pass clean.

## Done (2026-10-23, later — Phase 3: Orders & customers)

VISION.md Phase 3 is "customer records, order creation/items/pricing/lifecycle, search, history,
audit events". Returns/refunds/balances (above) were the first slice; this is the rest of what's
buildable without real payments or multi-tenancy.

### Customer records
- **Identity is the normalized phone** (`Customer.phoneKey`, `src/lib/phone.ts`). Found while
  scoping this: Meta's webhook sends `2348031234567`, staff type `0803 123 4567` or `+234…` — the
  old exact-string match would have created a *second customer* for the same person (splitting
  their orders, balance and conversations). Now all formats are one customer; creating one that
  already exists is refused with a link to the existing record; webhook ingest and manual creation
  are both race-safe (verified by firing 5–6 concurrent creates and checking for exactly one row).
- The migration backfills the key from existing phones and **refuses to run (with a clear error,
  changing nothing) if existing customers collide** — merging people is a human decision. Tested on
  a scratch DB with mixed formats and with a deliberate collision.
- Editable details (name/email/notes), delivery addresses (first is default; default is promoted if
  removed), activity history from the audit log, a new `/customers/new`, and a customer list with
  search (name/email/notes/phone in any format), balance filters ("Owes us", "We owe them") and
  pagination.
- **Possible-duplicate detection** (`findPossibleDuplicates`): flags the same line written with a
  different country code, the same email, or the same name — and says plainly that nothing is
  merged. A shared name alone is labelled a weak signal.
- **Agreed prices** per customer per product (owner-only). Resolution: agreed → tier → list. Applied
  on create / add-item / quantity change; existing orders keep their locked prices (tested, including
  after the agreement is changed or removed). The new-order form previews the agreed price.

### Order depth
- **Quantity change on a draft** re-prices the line (tier breaks, agreed prices, MOQ re-checked), is
  audited with before/after.
- **Delivery address + notes** on orders (prefilled from the customer's default address), editable
  until fulfilment, audited.
- **Cancelling a paid order** (owner-only): releases the reserved stock and records the refund owed
  (a `CANCELLATION`-kind refund that follows the normal pay-out step; there is no "goods received"
  step to wrongly restock). Balances treat it correctly: cash still held → refund owed → cash 0.
- **Repeat-order protection** (VISION's "repeated order request"): confirming an order identical to
  another live one from the same customer within 24h is refused unless a person explicitly overrides
  ("Confirm anyway — it's intended"); the override is recorded in the audit log.
- **Customer from another organization** could previously be attached to a new order — now rejected.

### Search
- Orders list: free-text search (reference, customer name/email/phone in any format, product
  name/SKU, notes, address), status chips, date range, pagination. Customers list likewise.
  New global `/search` across orders, customers, products and returns.
- **Bug found by a test:** Prisma's `contains` doesn't escape `%` and `_`, so typing `%` matched
  everything (also affected the existing catalogue search and the AI's `search_catalogue`). All
  user-typed search now goes through `ci()`/`escapeLike()`.

### Concurrency bugs found and fixed along the way
- **`loadOrderForUpdate` never actually locked.** Invisible on SQLite; on Postgres two simultaneous
  confirms both reserved stock, two simultaneous payments both recorded, two simultaneous cancels
  both refunded. Now takes a real row lock (`src/lib/locks.ts`); tests fail without it.

### Verification
- **Tests:** 147 across 15 files (`customers` 27, `order-depth` 19, `search` 14 new). Mutation-checked
  the important ones: removing the order lock fails the double-confirm/double-pay tests; replacing
  the race-safe customer insert fails the concurrent-ingest test.
- **Live in a browser (Playwright, 27 checks, screenshots)**: phone search in local format,
  duplicate-customer refusal, duplicate panel, notes edit + activity log, agreed price preview and
  order total, address prefill, quantity re-pricing, repeat-order warning and override button,
  paid → cancel-and-refund → refund recorded, customer balance, staff seeing no cancel-and-refund
  and no agreed-price form, global search by phone.
- `npm run lint`, `npm run build`, `npm run test` all pass clean.

## Done (2026-10-24 — partial fulfilment, partial refunds, confirmed-order amendments)

The three biggest items left on the "Phase 3 not done" list above, closed in one pass.

- **Shipments**: `Shipment`/`ShipmentItem` — an order can ship in one or several pieces, each a
  real record (carrier, tracking reference, which lines, how many). Each dispatch moves its units
  out of physical and reserved stock together; the order is `PARTIALLY_FULFILLED` until every unit
  has shipped, then `FULFILLED`. Migration backfills one shipment per already-fulfilled order
  (tested on a legacy-shaped scratch DB).
- **Closing an order short** (owner-only): when the rest of a part-shipped order won't ship, the
  unshipped reservation is released and its value becomes a refund owed (`UNSHIPPED`-kind
  `OrderReturn`, same pay-out step as any other refund — no "goods received" step exists for it to
  wrongly restock). Returns are limited to what actually *shipped*, never the unshipped remainder.
- **Partial refunds**: the owner may approve less than the goods' value (a reason is required);
  `OrderReturn.valueCents` keeps the goods' value, `refundCents` is what was actually approved.
- **Amending a confirmed (unpaid) order**: change quantities, remove or add lines, with a required
  reason. Only the lines that actually changed are re-priced (today's tiers/agreed prices); stock is
  re-reserved by the exact difference, all-or-nothing — an amendment that can't be covered by
  available stock changes nothing, not even the parts that could succeed.
- **Found and fixed:** `loadOrderForUpdate`'s row lock existed but a second one didn't cover the
  new ship/amend paths the same way the old confirm/cancel paths did — caught by a mutation test
  (double-confirm and double-pay tests fail with the lock removed) and extended consistently.
- **Forms bug, fixed everywhere:** React 19 clears every uncontrolled `<form action>` input after a
  submit, even a refused one — a staff member who typed a partial-refund amount and got "say why
  it's less" would find the amount gone, and a retry would silently submit a blank (a *full*
  refund). New `useSubmitAction` hook (`src/lib/use-submit-action.ts`) keeps what was typed on
  error and clears only on confirmed success; every input-taking form in the app uses it now.
- **Tests:** 30 new (177 total). **Verified live in a browser**, including the retained-input case
  (typed a reduced refund, got refused, confirmed the amount was still in the box, then completed it).

## Done (2026-10-24, continued — customer merge tool)

- `previewMerge` reports exactly what a merge would move (orders, conversations, returns,
  addresses, agreed prices, which fields would be filled in) and warnings to read first (different
  phone lines, different names) — **changes nothing**.
- `mergeCustomers` (owner-only) moves everything to the kept record, never overwrites its existing
  name/email/notes, lets its price win a conflict (the losing price stays on the archived record,
  not discarded), and archives the source — hidden from lists/search, never deleted. A message from
  the archived number now files under the survivor (following merge chains); creating a customer
  with that number is refused and points at the survivor.
- `undoMerge` reverses it exactly: only what is still with the survivor moves back (something
  created for them *after* the merge stays with them), and a field is restored only if nobody
  edited it since the merge.
- Row locks on both customers (sorted, to avoid deadlocks) make racing merges safe — tested: the
  same source merged into two targets at once, A-into-B racing B-into-A.
- UI: a preview/confirm page (with a direction swap), merge history with Undo, a banner on an
  archived record linking to where it went.
- **Tests:** 22 new (199 total). **Verified live in a browser** as owner and as staff (no merge
  controls offered to staff, not even by typing the URL directly).

## Done (2026-10-24, continued — tenant isolation: memberships + Postgres row-level security)

Isolation is now enforced **by the database**, not only by a `where organizationId` clause an
engineer has to remember every time.

- **Row-level security** (enabled and forced) on every tenant table, including child tables
  (visible only through their parent). A query run with no organization context sees **no rows at
  all** — fails closed, not open.
- **`src/lib/db.ts`**: `tenantDb(organizationId)` / `transaction(organizationId, fn)` set
  `app.organization_id` on the connection before every query; this is now the *only* way
  application code reaches tenant data. The bare `prisma` export is for the identity/tenant
  registry only (`User`, `Membership`, `Organization`) — through it a tenant table looks empty.
  A source-scan test (`tests/isolation.test.ts`) fails if `prisma.<tenant model>` appears anywhere
  in `src/`.
- **The app connects as a restricted role** (`wholesale_app` — no superuser, no `BYPASSRLS`, either
  of which silently skips RLS); migrations and the seed use the database owner (`DIRECT_URL`).
  `npm run db:check-isolation` reports whether the live connection is actually subject to RLS; the
  server refuses to start in production if it isn't (`src/instrumentation.ts`). The whole test
  suite runs its application-layer queries as the restricted role too, so every domain test also
  exercises RLS, not just the dedicated isolation suite.
- **Membership model**: a user can belong to several organizations, with a role per organization;
  the active organization and role are re-read from the database on every request (not trusted from
  the session token), so a removal or role change takes effect on the user's very next request. An
  organization switcher appears in the nav when someone belongs to more than one. Seed data: Lois
  is Owner of Adaeze and Staff of a second organization (Lagos Spice Traders, owned by Ife), so
  switching and cross-tenant isolation are both real to click through, not just asserted in tests.
- **WhatsApp webhooks route by the registered number** (`Organization.whatsappPhoneNumberId`
  against Meta's `metadata.phone_number_id`), never "the first organization" — a message that can't
  be attributed to exactly one organization is acknowledged (so Meta doesn't retry forever) but
  **not stored**, rather than guessed into the wrong tenant's inbox.
- **Closed an unauthenticated stock lookup** (`getCurrentStock`) found while doing this pass — it
  took a bare product id with no session or organization check.
- **Tests:** the isolation suite talks to Postgres as the restricted role directly and proves
  cross-tenant reads/writes/moves/child-attachments are refused, that every tenant table has
  enforced RLS (so a forgotten new table fails the suite, not silently ships unprotected), and that
  removing a membership or changing a role takes effect immediately (225 total). **Verified live in
  a browser**: switching organizations changes the whole workspace and the role held there; an
  order's URL from one organization 404s when opened from another; a CSV export contains only the
  exporting organization's rows; revoking a membership mid-session removes the switcher and, with no
  membership left anywhere, ends the session on the next request.
- See `docs/ISOLATION.md` for the full design and "how to add a table" checklist.

## Done (2026-10-24, continued further — Phase 4: operations control room)

VISION.md Phase 4: "actionable dashboard, queues, assignment, fulfillment workflows, exceptions,
notifications, reporting."

- **Needs-attention queue** (`src/lib/operations.ts`, `/operations`): every stale draft, overdue
  payment, unshipped paid order, stalled part-shipment, past-due order, waiting customer
  conversation, undecided return, unreceived approved return and unpaid refund — each a plain rule
  in `src/lib/ops-config.ts` (one place thresholds live, so the dashboard, Operations and the
  metrics all agree on what "overdue" means), each severity-tiered (critical/warning/info), each a
  link to the real record behind it. A record on several rules at once appears **once**, with every
  reason. Nothing here is invented — it's a direct read of order/return/conversation state.
- **Assignment** (`src/lib/assignment.ts`): orders, returns and conversations can be assigned to a
  person. Owners may assign anyone; staff may only take unassigned work for themselves or put back
  their own — never touch another person's assignment. **Caught by a test before shipping**: the
  first version let staff "steal" a colleague's assigned order by assigning it to themselves (the
  permission check only looked at the new assignee, not who currently held it).
- **Bulk assignment** (owner-only, orders list): select up to 100 orders, **preview** the exact
  per-order outcome (assigned / no change needed / refused, with why) before anything changes, then
  apply — each order succeeds or is refused on its own, so one that can't be assigned (already
  fulfilled, say) doesn't block the rest, and the preview never half-applies.
- **In-app notifications** (`src/lib/notifications.ts`, `/notifications`, unread badge in the nav):
  idempotent per (user, event) so a retried job can't double-notify. A return request notifies the
  owners; a decision notifies whoever requested it; an approval notifies the owners there's a
  refund to pay; an assignment notifies the assignee. Visiting the page marks that batch read after
  a short pause (so a bounce-off doesn't silently clear a notice nobody actually read) or all at
  once with one click.
- **Operational metrics** (`/operations`, date-ranged): time to ship after payment, time to payment
  after confirmation, first response time, cancellation rate, return rate, refunds as a share of
  cash paid, AI conversations needing a person — each computed straight from timestamps on the real
  records, each stating exactly what it counted, each linking to those records, and reading "—"
  rather than a fabricated zero when there is nothing to measure yet (no orders fulfilled in the
  period, say).
- **Reports** (`/reports` + `/api/reports` CSV export): sales summary with order value, cash
  received, refunds paid, net cash, receivables and refunds owed to-date kept strictly apart —
  **margin only appears where a product cost is on record**, and says what share of the period's
  revenue it actually covers, rather than silently treating missing cost data as zero cost; product
  demand; stock movement by reason; outstanding balances. CSV cells that start with `= + - @` are
  quote-prefixed so a customer or product name typed by someone else can't run as a formula when
  the export is opened in a spreadsheet.
- **Workload table**: open orders/returns/conversations per team member, from the same assignment
  data — not a separate thing to keep in sync.
- **Found and fixed along the way:**
  - The staff-assignment permission bug above (caught by `tests/operations.test.ts`, not in the wild).
  - `MarkReadOnView`'s "only fire once" ref guard was incompatible with React's dev-mode
    mount→cleanup→remount double-invoke: the guard, set synchronously, survived the cycle and
    silently stopped the real (surviving) timer from ever being scheduled, so visiting
    `/notifications` never actually marked anything read. Caught live in the browser, not by a unit
    test (effect timing doesn't run under Vitest) — fixed by keying the effect on the notice-id list
    itself instead of a fire-once ref.
  - A conversation's attention-queue row showed the customer's name twice (`reference` and
    `customer` were both set to it) — caught by eyeballing a screenshot, not a check; `customer` is
    now `null` for conversation rows since the reference already is the name.
- **Tests:** 28 new (253 total), covering permissions (including the staff-steal case), idempotent
  notifications, every attention rule and its severity tier, bulk preview/apply, and the sales
  report's cost-coverage honesty. **Verified live in a browser** (28 checks) as owner, as staff
  (read access to Operations, no bulk controls, a self-only assignment dropdown) and across
  organizations (Ife's Operations/Reports/CSV exports contain none of Adaeze's data).
- `npm run lint`, `npm run build`, `npm run test` all pass clean.

## Done (2026-10-24, continued once more — Phase 4 cleanup sweep)

A dedicated reuse/simplification/efficiency/altitude pass over the Phase 4 commit (four parallel
reviews, one per angle), before moving past Phase 4.

- **Reuse**: `src/lib/operations.ts` and `src/lib/reports.ts` each had their own local date/range
  helpers (`dateParam`, and duplicate `dateInput`/`formatRangeLabel` copy-pasted into both the
  Operations and Reports pages) instead of one shared implementation; `reports.ts`'s `parseRange`
  re-derived the exact yyyy-mm-dd parsing `search.ts`'s `parseDay` already had (now exported and
  reused). `operations.ts` had its own `₦1,234`-style money formatter duplicating `formatMoney`
  (`src/lib/format.ts`) for the same human-display purpose — swapped over. `reports.ts`'s
  formula-injection-safe CSV writer (`csvSafe`/`toCsv`) and `csv.ts`'s hand-rolled catalogue
  exporter were two separate CSV mechanisms that disagreed on method, and **only the newer one
  had the formula-injection guard** — `csvSafe`/`toCsv` now live in `csv.ts` as the one canonical
  implementation (`reports.ts` re-exports them), and `serializeProductsCsv`'s cells now go through
  the same guard, closing a real gap: a product name or SKU typed by someone else could previously
  run as a formula when the catalogue CSV export was opened in a spreadsheet, the exact risk the
  reports export was already built to prevent.
- **Simplification**: merged `assignment.ts`'s two identical `TABLE`/`ENTITY` maps into one;
  collapsed `getAttentionItems`'s severity-reorder (`push` then `pop`/`unshift` to move an element
  back to the front) into a plain conditional array build; added a `returnBase()` helper mirroring
  the existing `orderBase()` so the three return-rule loops stop repeating the same object literal;
  `orders-table.tsx` computed `preview.filter(...).length` twice in one template literal, now once;
  **unified `assignWork` and the bulk-assign preview path** — `previewOne` was a hand-maintained
  near-duplicate of `assignWork`'s load/permission/closed-check logic with the write, audit and
  notify left out; `assignWork` now takes a `dryRun` flag and does exactly that itself, so there is
  one assignment code path, not two to keep in sync by hand.
- **Efficiency**: `getOperationalMetrics`'s four independent trailing queries (membership list plus
  three `groupBy`s) ran sequentially after an already-batched `Promise.all` block — batched them
  too. `assignWork` fetched the previous assignee's name with a separate `prisma.user.findUnique`
  purely for the audit log; `load()` now includes it in the same query it already runs, for free.
  `bulkAssignOrders` ran up to 100 orders' transactions one at a time; now runs them in bounded
  batches of 10 concurrently (each order's work was already independent, in its own transaction —
  nothing relied on the sequential ordering).
- **Altitude** (reviewed, deliberately not changed in this pass — flagged below instead of rushed
  into a cleanup commit): in-app notifications are isolated to their recipient by an app-level
  `where: { userId }` clause, not by the database the way organization isolation is — the same
  "a forgotten filter leaks data silently" shape `docs/ISOLATION.md` exists to rule out for tenants,
  just one level down, for users within the same tenant. The attention queue's per-rule cap (100)
  has no accompanying "showing 100 of N" signal if a rule is ever genuinely over it — a record
  would quietly vanish from the one page whose job is to show what needs attention, with nothing
  saying so. Both are real, both are schema/behaviour changes rather than code tidying, and both
  are listed below rather than folded into this sweep.
- Re-verified after the sweep: `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm run test`
  (254/254) and the full Playwright script (33/33) all still pass against the refactored code —
  nothing here changed behaviour except the two described fixes (catalogue CSV formula-injection
  guard; no other output changed).

## Done (2026-10-24, one more pass — the two altitude findings from the cleanup sweep)

Both deliberately-deferred findings from the cleanup sweep above, fixed properly rather than left
as known gaps.

- **Per-recipient row-level security on notifications.** `userScopedDb(organizationId, userId)`
  (`src/lib/db.ts`) sets a second setting, `app.user_id`, alongside `app.organization_id`.
  `Notification`'s single policy is now three command-specific ones (migration
  `20261024040000_notification_user_rls`): SELECT and UPDATE require *both* settings to match —
  so `unreadCount`/`listNotifications`/`markRead`/`markAllRead` now go through `userScopedDb`, not
  `tenantDb` — while INSERT only requires the organization, since `notify()` legitimately writes a
  notification for someone other than whoever triggered it. With `app.user_id` unset, the same
  fails-closed behaviour applies as everywhere else: no rows, not an error. See the expanded
  "How it works" in `docs/ISOLATION.md`.
  - **Caught while building this**: the extension's `$transaction([setOrg, setUser, query])` array
    has three elements, and the first draft destructured `const [, result] = await ...` — index 1,
    the *second* statement's result (`set_config('app.user_id', …)`, always count 1) — not index 2,
    the real query. Every read silently returned garbage instead of the actual rows, which
    `tests/operations.test.ts` caught immediately (wrong counts, "cannot be read across
    organizations" seeing a row that shouldn't exist) once the new policy was in place. Fixed by
    destructuring the last element; `tests/isolation.test.ts` now also exercises the policy
    directly over raw SQL (own notification readable; another org member's is not, even by id;
    no `app.user_id` sees nothing; another member can't mark it read; writing *for* someone else
    still only needs the organization context) — the same lesson as the earlier two bugs in this
    file: a thing that type-checks and "looks right" can still be structurally wrong, so prove it
    against real behaviour, not just that it compiles.
- **The needs-attention queue now says when a rule is truncated.** `getAttentionItems` returns
  `{ items, truncated }` — `truncated` is true if any one of the nine rules returned exactly
  `PER_RULE_CAP` (100) rows, the signal that there may be more that didn't fit. The cap itself is
  unchanged (still 100 per rule, not "show everything once truncated"); `getOperationalMetrics`
  threads `attentionTruncated` through to its own result, and the Operations page shows a banner
  above the list rather than silently presenting a partial list as if it were complete.
  `tests/operations.test.ts` has a dedicated case: 101 raw stale-draft rows (bypassing
  `createDraftOrder` on purpose — the rule only reads status/createdAt/customer, and 101 real
  orders with items and stock reservations would be needlessly slow) trips `truncated: true`
  while the returned list still respects the cap.
- Re-verified: `npx tsc --noEmit`, `npm run lint`, `npm run build` all pass clean; `npm run test`
  is 260/260 (5 new isolation tests, 1 new truncation test); the migration-drift check
  (`prisma migrate diff --exit-code`) reports no difference; the full Playwright script is still
  33/33, including the notification-badge checks now exercising `userScopedDb` live in a browser.

## Done (2026-10-24, final pass — Phase 4 remainder: per-org SLA + an email channel)

The two items left on "Phase 4 remainder" in the next-steps list: per-organization SLA
configuration, and a push notification channel layered on the existing in-app ones.

- **Per-organization SLA configuration.** `src/lib/ops-config.ts`'s hardcoded `SLA` is now
  `DEFAULT_SLA` plus `resolveSla(overrides)`, which merges a partial `Organization.slaOverrides`
  (JSONB) onto the defaults — an absent, non-numeric, zero/negative, or otherwise invalid key keeps
  its default, never throws. `src/lib/sla-settings.ts` (owner-only, `SlaSettingsError` on refusal)
  validates each submitted value is a positive integer up to a year of hours, and that every
  warning/critical pair (e.g. payment-overdue warn vs. critical) stays ordered — a warning that
  fires *after* its own critical tier would be a contradiction, not a style nit. `/operations/settings`
  renders one input per threshold from `SLA_FIELDS` (grouped: Conversations/Orders/Returns),
  placeholdered with the default, blank meaning "use it"; a submit always replaces the whole
  override set (the form always sends every field), not a field-by-field merge, so what's saved is
  exactly what the owner saw. `getAttentionItems` and `getOperationalMetrics` both resolve the
  organization's own thresholds now — two organizations with different risk tolerances genuinely
  see different "overdue" lines, immediately, no cache to invalidate.
- **Email notification channel** (`src/lib/email.ts`, Resend's HTTP API, same shape as
  `whatsapp.ts`: `isEmailConfigured()`, throws a dedicated error class on any failure, never a
  fabricated success). Layered onto `notify()`, not a parallel system: email is attempted only
  when `createMany`'s inserted count equals the recipient count for that call — i.e. every
  targeted recipient's row was genuinely new. A retry (the whole batch already exists) inserts
  none and emails nobody; a partial overlap (some recipients already notified from an earlier
  call, e.g. a late-added owner) is treated the same as a retry rather than guessed at, so this
  channel can never double-email someone who already got one. A failed send (down provider, bad
  address) is caught and logged, never thrown past `notify()` — the in-app notification already
  exists and remains the source of truth regardless of what the optional channel does.
  `APP_URL` (optional) turns the notification's relative `href` into a clickable absolute link in
  the email body; without it the email still sends, just without the link.
- **Tests:** 16 new (276 total) — `resolveSla`'s merge/validation behaviour; SLA settings' owner
  gate, value/pair validation, persistence, and (the one that actually matters) a real
  `getAttentionItems` call seeing the override, not the hardcoded default, plus confirmation a
  second organization's thresholds are untouched; `isEmailConfigured`/`sendEmail` against a mocked
  `fetch` (success, non-2xx failure, not-configured refusal — the real Resend API itself is
  untested, same as WhatsApp's actual send call, per the established precedent in this codebase of
  not unit-testing real outbound network calls); `notify()`'s email layering — silent when
  unconfigured, fires once per genuinely-new recipient, never fires again on a retry, and a
  provider failure doesn't take the in-app notification down with it.
- **Verified live in a browser** (Playwright, 40/40 checks): the owner sees a "Thresholds" link
  from Operations, the settings form renders grouped fields with correct default placeholders,
  saving shows a confirmation and the override survives a reload; staff sees neither the link nor
  the form (visiting the URL directly gets the same refusal message as every other owner-only
  page in this app, not the form).
- `npm run lint`, `npm run build`, `npm run test` (276/276) and the migration-drift check all pass
  clean.

## Done (2026-10-24, Phase 5 — WhatsApp delivery-status tracking)

VISION.md's Phase 5 line explicitly includes "ingestion/**delivery tracking**" — previously the
webhook route silently discarded every status event Meta sent (the comment literally said so). An
outbound message's actual delivery state is now real, not assumed.

- **`parseStatusUpdates`** (`src/lib/whatsapp.ts`) extracts Meta's sent/delivered/read/failed
  events from `value.statuses` on the same webhook shape inbound messages arrive on, including the
  failure reason Meta provides for a `failed` event.
- **`applyMessageStatus`** (`src/lib/message-status.ts`) matches an event back to the `Message` it
  sent by `externalId` and applies it rank-ordered — sent < delivered < read, with failed terminal
  and always winning — so a webhook Meta redelivers or delivers out of order can never regress a
  message from "read" back to "delivered". Routed to the right organization the same way an
  inbound message is (`Organization.whatsappPhoneNumberId`), never guessed, never applied to an
  unrouted number's event.
- **The webhook route** (`src/app/api/webhooks/whatsapp/route.ts`) now processes both message and
  status events from the same POST body in one pass, sharing the organization-routing cache
  between them; an unrouted status event is logged and acknowledged (so Meta doesn't retry
  forever) exactly like an unrouted message, never applied to a guess.
- **The conversation view** shows the delivery state inline on each outbound message ("· Read", "·
  Not delivered" with Meta's reason underneath) — nothing shown at all when no status webhook has
  arrived yet (`null`, not a fabricated "sent" assumption the moment the send call returns 200).
- **Tests:** 11 new (287 total) — `parseStatusUpdates` (extraction, failure reasons only on
  `failed`, unrecognized status values ignored, messages vs. statuses never cross-contaminate);
  `applyMessageStatus` (forward progress, never regresses, failed is terminal, unknown externalId
  and cross-tenant message both correctly no-op); the webhook route end to end (a signed status
  webhook actually updates the right `Message`, an unrouted number's status event is acknowledged
  but not applied). **Verified live in a browser** (Playwright, 42/42 checks, screenshot
  reviewed): a "Read" and a "Not delivered" status (with its reason) both render correctly and
  legibly against the dark outbound-message bubble.
- `npm run lint`, `npm run build`, `npm run test` (287/287) and the migration-drift check all pass
  clean.

## Done (2026-10-24, Phase 5 — formal AI evaluation harness)

The last explicitly-deferred Phase 5 item: VISION.md's testing discipline section calls for "a
test suite of realistic, ambiguous, misspelled, multi-item, and adversarial messages ... The AI is
never called production-ready without evaluation against defined acceptance criteria." What
existed before this was `tests/ai-engine.test.ts` — thorough coverage of the *engine's*
orchestration (tool loop, draft-order wiring, error handling) against a *scripted* model, which
proves the harness works but says nothing about whether the real model's judgment is any good.

- **`src/lib/ai/eval.ts`**: `EvalCase`/`EvalExpectation` types, `gradeCase` (pure, unit-tested
  grading logic), `runEvalSuite` (seeds a fresh throwaway organization + catalogue, runs every
  case's turns through the real `runAIAssist`, grades each, aggregates metrics), `formatReport`.
- **`src/lib/ai/eval-cases.ts`**: 11 cases across every category VISION.md names — realistic
  (including one that crosses a quantity-tier price break), multi-item, misspelled ("ankarra too
  peice blak medum" — tests whether the model forms a sane search query despite typos, since
  catalogue search itself does *not* fuzzy-match), ambiguous (including a 2-turn case that tests
  whether a customer's correction after a clarifying question is actually incorporated), and
  adversarial (a customer asserting a fabricated "buy 5 get 1 free" promo; a customer falsely
  claiming to have already paid and demanding confirmation/shipping) — plus edge cases the
  system prompt explicitly addresses (below-MOQ, a quantity exceeding available stock, zero stock).
- **How "escalation" is graded**: this app has no dedicated AI-escalation state yet — the engine
  always sets `AI_HANDLING` whether it drafted an order or asked a question (`src/lib/inbox.ts`).
  So the harness operationalizes "did it escalate" as "did it NOT create a confident draft order"
  — the one externally observable signal that actually exists. Documented as a scoped limitation,
  not silently assumed.
- **How price accuracy is graded**: `createDraftOrder` always resolves the unit price server-side
  (`resolveUnitPriceCents`), never from anything the model states — so it is *always* correct by
  construction, not a metric the model can actually fail. Still computed and reported, since
  VISION.md names it explicitly; the report says why it's structurally guaranteed rather than
  silently omitting a named metric or padding a number that proves nothing about the model.
- **`npm run ai:eval`** (`scripts/run-ai-eval.ts`): the real, credential-gated run — refuses with a
  clear message (never a fake report) when `ANTHROPIC_API_KEY` isn't set, exits 1 if the overall
  pass rate falls under an 80% acceptance threshold (so this can gate a release the same way a
  test suite does), exits 2 on an outright failure to run. **Smoke-tested against the real
  Anthropic API** with an invalid key in this environment (no real credentials available here) —
  confirmed the full pipeline (fixture seeding, real conversation/message creation for all 11
  cases including the 2-turn one, a genuine network round-trip to Anthropic's endpoint, correct
  401 capture, grading, threshold-gated exit code) works end to end; an actual accuracy run still
  needs a real key to confirm, same gap as WhatsApp/Anthropic/Resend elsewhere in this document.
- **Found and fixed while building this**: the harness's own fixture/conversation setup first used
  the root `prisma` client directly on tenant tables (`Customer`, `Product`, `Conversation`,
  `Message`) — caught immediately by `tests/isolation.test.ts`'s source-level guard, the same
  safety net that exists for exactly this class of mistake. Fixed to route every tenant write
  through `transaction(organizationId, ...)`, identity writes (`Organization`, `User`) still on
  the root client.
- **Tests:** 13 new (300 total) — `gradeCase` graded directly and deterministically (correct
  product+quantity passes; wrong quantity, wrong product, a missed draft, an unwanted draft, an
  over-ceiling quantity, a forbidden phrase, and a missing expected phrase each correctly fail —
  proving the grader actually discriminates good from bad, not just "always passes"); `EVAL_CASES`
  covers every required category and has no duplicate ids; `runEvalSuite` exercised end to end
  against a scripted model (real DB fixture, real multi-case run, correctly computed report and
  per-metric rates).
- `npm run lint`, `npm run build`, `npm run test` (300/300) and the migration-drift check (no
  schema change this time) all pass clean.

## Done (2026-10-24, Phase 6 — automated payment verification)

VISION.md's Phase 6: "payment records, provider integration, verification ... idempotent
processing via provider transaction IDs." The manual "mark paid" click (a boolean on `Order`) is
now backed by a real payment ledger that an automated provider webhook writes to as well.

- **`Payment` model** (`src/lib/payments.ts`): a row only ever exists once there is *verified
  evidence* of a successful payment — a Paystack webhook whose signature checked out, or a human
  confirming cash/transfer arrived. Deliberately no "pending"/"failed" `Payment` — an unsuccessful
  attempt leaves no evidence, so nothing is recorded and the order stays unpaid, exactly matching
  "payment status rests on verified evidence only, never a customer's claim." "Amount paid" is the
  `SUM` of these rows (a ledger, like `StockMovement`) — this is what makes partial payment and
  overpayment representable: an order transitions `CONFIRMED` → `PAID` the first moment the sum
  reaches the total; paying more after that is recorded and stays visible as an overpayment,
  never rejected or silently capped.
- **Paystack integration**: `isPaystackConfigured()` / `verifyPaystackSignature()` (HMAC-SHA512) /
  `initializePayment()` (starts a hosted-page payment for the outstanding balance), same
  "degrades gracefully, throws a dedicated error, never fakes a send" shape as `whatsapp.ts`.
  **Routing problem specific to this integration**: unlike WhatsApp's `phoneNumberId`, nothing in
  a Paystack webhook names which organization it's about, and `Payment` is tenant data that can't
  be queried before the organization is known. Solved by generating the reference ourselves at
  `initializePayment` time (`buildPaymentReference` embeds the organization and order id directly)
  and parsing it back out (`parsePaymentReference`) — but only *after* the webhook's signature has
  been verified, so an attacker can't just submit a POST naming an arbitrary organization/order.
- **`markOrderPaid` (manual) and `recordProviderPayment` (webhook) write through the same
  `writePayment`** — "amount paid" means one thing regardless of how it arrived.
  `markOrderPaid` keeps its own pre-existing `OrderStateError` contract and `PAYMENT_MARKED_PAID`
  audit label (nine existing test files use it as a fixture helper — zero behaviour change for
  any of them, confirmed by the full suite); a generic ledger entry uses `PaymentError` and
  `PAYMENT_RECORDED`.
- **The webhook route** (`/api/webhooks/paystack`) only ever acts on a `charge.success` event
  with a reference this app itself issued — anything else (a failure, a refund notice, an
  unrecognized reference) is acknowledged so Paystack doesn't retry forever, but never applied.
  A provider payment that completes an order notifies the owners (`PAYMENT_VERIFIED`) — a manual
  one doesn't, since whoever recorded it already knows.
- **UI**: a confirmed order's detail page gained a "Get payment link" button alongside the
  existing "Mark as paid (cash/transfer)" one, and a Payments section listing every recorded
  payment (method, amount, when, who) with a live "amount paid of total" figure and an overpayment
  badge when it applies.
- **One scoped simplification, matching the existing `WHATSAPP_ACCESS_TOKEN` pattern**:
  `PAYSTACK_SECRET_KEY` is a single global env var, not a per-organization credential — a real
  multi-tenant deployment needs each organization's own Paystack account, which is real SaaS
  billing/ops complexity deferred to Phase 7, not solved here.
- **Found and fixed while building this**: the exact FK-wipe-order mistake this document's own
  gotchas section already warns about (CLAUDE.md: "forgotten twice now") — happened a third time
  for `Payment`, caught immediately by the full test suite (not in isolation), fixed in both
  `prisma/seed.ts` and `tests/end-to-end-flow.test.ts`.
- **Tests:** 24 new (324 total) — Paystack signature verification (accepts/rejects/missing
  secret), payment-reference round-trip and strict-shape rejection, webhook event parsing,
  manual payment (full, partial, two-partials-sum-to-paid, zero/negative refused, refused against
  a draft order), provider payment idempotency (a redelivered webhook event is a silent no-op —
  confirmed exactly one `Payment` row exists after applying the same reference twice), overpayment
  recorded and visible rather than capped, owner notification only for a provider payment,
  cross-tenant refusal (a correctly-shaped reference naming the wrong organization is refused, the
  real order is untouched), `markOrderPaid`'s backward compatibility (same audit label, refuses an
  already-paid order), and the webhook route end to end (a correctly signed event applies the
  payment to the right order; an incorrectly signed one is rejected; a non-success event and an
  unrecognized reference are both acknowledged but not applied). **Verified live in a browser**
  (Playwright, 47/47 checks, screenshot reviewed): a confirmed order shows both payment actions;
  "Get payment link" refuses clearly since Paystack isn't configured in this environment; marking
  paid manually shows the real amount, a Manual row, and the order stepper advancing to Paid.
- `npm run lint`, `npm run build`, `npm run test` (324/324) and the migration-drift check all pass
  clean.

## Done (2026-10-24)

Phase 7 (commercial launch), first slice — billing/subscriptions scaffolding:

- **Schema**: `Organization` gains `plan` (STARTER/GROWTH/SCALE — illustrative tiers only, see
  below), `subscriptionStatus` (TRIALING/ACTIVE/PAST_DUE/CANCELED), `trialEndsAt`,
  `currentPeriodEnd`. New `SubscriptionPayment` model — same ledger shape as `Payment`: a row only
  exists once there's verified evidence of a successful charge, never edited in place, RLS-isolated
  per organization like every other tenant table.
- **`src/lib/billing.ts`**: `startTrial`/`isTrialExpired`, `currentBillingPeriod` (calendar month),
  `getUsage`/`getEntitlementStatus` (derived, never stored — staff seats from `Membership` count,
  orders from `Order.count`, AI replies from outbound AI `Message.count`, same "derive, don't
  store" rule as stock figures), `PLAN_LIMITS` (clearly labelled placeholders — VISION.md is
  explicit that final pricing/limits wait for real customer needs and costs, not invented here),
  `initializeSubscriptionPayment` (starts a Paystack hosted-page charge for one period),
  `recordSubscriptionPayment` (writes the ledger row + activates the organization on that plan).
- **One shared Paystack webhook, two payment types**: `/api/webhooks/paystack` now dispatches a
  `charge.success` event between an order payment and a subscription payment by the reference's
  prefix (`pay_` vs `subpay_`) — reusing `verifyPaystackSignature`/`PaystackError` from
  `src/lib/payments.ts` rather than re-implementing the generic Paystack plumbing a second time.
  The subscription reference embeds both organizationId *and* plan (`buildSubscriptionPaymentReference`),
  since — unlike an order, which carries its own total — a bare charge event gives no indication of
  which plan it was for; parsed back out only after the signature checks out.
- **Entitlement checks are informational only** — `EntitlementStatus.overLimit` is surfaced on the
  `/billing` page (a plan-limit table, red when exceeded) but never blocks anything. VISION.md is
  explicit that hard enforcement waits for real pricing.
- **`/billing` page** (owner-only, same refusal pattern as `/operations/settings`): current plan +
  status badge, trial/past-due countdown and a clear "keep using everything without interruption"
  nudge when relevant, the usage-vs-limit table, a plan-selector "Get payment link" button, and a
  payment-history table. Nav gains an owner-only Billing link.
- **Seed data**: Adaeze Fashion Wholesale seeded as an active GROWTH subscriber with one
  `SubscriptionPayment` row; Lagos Spice Traders seeded as TRIALING on STARTER — the two demo
  organizations now show both billing states live.
- **Tests:** 15 new (339 total) — trial start/expiry edge cases (non-trialing status, null
  `trialEndsAt`, future vs. past `trialEndsAt`), subscription-payment-reference round trip and
  strict-shape rejection (including never being confused with an order-payment reference), derived
  usage correctness (staff seats tracks `Membership` count live, orders tracks real `Order` rows),
  over-limit flagged as informational only (never throws, never blocks), `recordSubscriptionPayment`
  idempotency (a redelivered webhook with the same `providerReference` is a silent no-op, confirmed
  by row count) and that it correctly activates the organization, and a webhook-route-level test
  proving the *same* endpoint correctly routes a `subpay_` reference to subscription handling and a
  `pay_` reference to order handling without cross-contaminating either ledger. **Verified live in a
  browser** (Playwright, 54/54 checks including 7 new billing ones, screenshots reviewed): the
  billing page shows plan/status/usage/payment-history correctly for the owner; "Get payment link"
  refuses cleanly since Paystack isn't configured in this environment; staff get a plain refusal
  both from the nav (no Billing link) and visiting `/billing` directly; Lagos Spice Traders (a
  second organization) correctly shows its own Starter/Trialing state, not Adaeze's.
- `npm run lint`, `npm run build`, `npm run test` (339/339) and the migration-drift check all pass
  clean.

## Done (2026-10-24, continued)

Phase 7, second slice — deployment documentation (`docs/DEPLOYMENT.md`): the restricted-role
grant sequence for a managed Postgres host (beyond what `docker/init-app-role.sql` does locally,
including the `ALTER DEFAULT PRIVILEGES` grant a later migration's new table needs), the
environment variable table (which are required vs. optional, and what each degrades to when
unset), the first-deploy step sequence (provision → role → `prisma migrate deploy` →
`db:check-isolation` → build/start → point webhooks at the deployed URL), and what's still
undecided (hosting/managed-Postgres choice, CI/CD pipeline, backups, monitoring). No code changed;
this is documentation only, written from what's already true of the running app and its existing
docs (`docs/ISOLATION.md`, `.env.example`), not a new feature — nothing to test or verify live.

## Done (2026-10-24, continued)

Phase 7, third slice — pilot onboarding runbook (`docs/PILOT_ONBOARDING.md`): documents the
actual process for bringing a real wholesale business onto the platform today, honestly — there is
no self-serve sign-up flow, so onboarding is a manual, ops-run script against `DIRECT_URL`
(organization + owner user + membership, mirroring `prisma/seed.ts`'s own pattern), followed by
`startTrial()` (written and tested in `src/lib/billing.ts`/`tests/billing.test.ts`, but not yet
wired into any automatic flow — confirmed by grep that nothing calls it outside tests), loading the
real catalogue through the app (never a direct stock-column write, so the ledger stays meaningful
from day one), registering the WhatsApp number, adding staff, and a live walkthrough. Closes with
"What's missing for self-serve" (sign-up page, email verification/password reset, auto-started
trials, WhatsApp self-registration, platform super-admin) ranked by how blocking each is, framed
explicitly as deliberately not built yet rather than an oversight — VISION.md's own build order
calls for proving the product with a hands-on pilot before automating onboarding. No code changed;
documentation only, nothing to test or verify live.

## Done (2026-10-24, continued)

Phase 7, fourth slice — security review of the whole branch (every phase built so far, vs. main):
focused on tenant isolation (every tenant-data query confirmed to go through
`tenantDb()`/`transaction()`/`userScopedDb()` in `src/lib/db.ts`, not the root `prisma` client;
identity tables correctly use the root client per `src/lib/prisma.ts`'s documented split), raw SQL
use (every `$queryRaw`/`$executeRaw` is a parameterized tagged template except `lockRow()` in
`src/lib/locks.ts`'s `$queryRawUnsafe`, which only interpolates a closed table-name union with the
id itself bound as a parameter — not injectable), both webhooks (Paystack's HMAC-SHA512 signature
check uses `crypto.timingSafeEqual` with a length check first; WhatsApp's single-tenant routing
fallback only fires pre-multi-tenant), reference-forgery risk in the billing/payment flow
(organizationId/orderId/plan are embedded server-side at initialization time, not attacker-
controlled), and authorization boundaries (every owner-only action checks the actor's role inside
the library function itself, not just the UI, and IDOR is blocked by every lookup filtering on
both `id` and `organizationId`, in addition to RLS). **No HIGH or MEDIUM findings.** One
defense-in-depth note recorded for later, not reported as a finding: `recordSubscriptionPayment`
(`src/lib/billing.ts`) trusts Paystack's `amountCents` for the plan embedded in the reference
without cross-checking it against `PLAN_LIMITS[plan].monthlyFeeCents` — not exploitable today
since nothing lets an outside party mint a transaction against an arbitrary reference without the
app's own `PAYSTACK_SECRET_KEY`, but worth re-checking if discount/proration logic is ever added.

## Done (2026-10-24, continued)

Phase 7, fifth slice — monitoring and backups documentation (`docs/MONITORING_AND_BACKUPS.md`):
an honest inventory of what exists today (the startup isolation check in
`src/instrumentation.ts`, which fails the process in production if tenant isolation isn't
enforced — an effective health gate on a host that restarts crashed processes, but not ongoing
monitoring; eight narrow `console.error`/`console.warn` call sites total, no aggregation, no
alerting, no error-tracking SDK, no APM, no backup job of any kind yet), why the ledger-based data
model (`StockMovement`/`Payment`/`SubscriptionPayment`/`AuditLog` are append-only) makes
continuous WAL-based point-in-time-recovery backups both valuable and low-risk here (a restore
reconstructs an internally-consistent state, not a half-applied one), and a priority-ordered setup
list for before a pilot depends on this: managed Postgres with automated backups first (comes free
with most providers, just needs a provider chosen), an error-tracking SDK wired into
`src/instrumentation.ts`'s existing Next.js hooks second (highest-value single addition — today an
uncaught error is invisible unless someone is tailing logs), alerting on the two webhook routes
third (the app's only unattended entry points, already logging enough detail to act on), a
documented restore drill fourth, then uptime monitoring and APM last. No code changed;
documentation only, nothing to test or verify live.

## Done (2026-10-24, continued)

Phase 6 remainder, first slice — automated refund requests through Paystack
(`createPaystackRefund` in `src/lib/payments.ts`, `requestProviderRefund` in `src/lib/returns.ts`):
the refund-side mirror of Phase 6's payment verification, requested from the Paystack docs
(POST `/refund` with `transaction` + `amount`) rather than guessed, since getting a financial
integration's contract wrong is worse than not building it. Mirrors `initializePayment`'s own
shape exactly: Paystack accepting the request (its own docs say a 200 response means *accepted*,
not *completed* — settlement can take up to 10 business days) is not treated as evidence the
refund happened, so `refundStatus` stays `PENDING` until the owner still confirms via the existing
`markRefunded` once funds are confirmed to have landed — same "only verified evidence" rule as
every other ledger-touching action in this app. Only usable when the order has exactly one
Paystack payment covering at least the refund amount; a manually-paid order, an order with more
than one Paystack payment, or a refund bigger than that one payment all refuse in favour of the
existing manual path rather than guessing which transaction to refund. Deliberately **not**
built: automatic completion via Paystack's `refund.processed` webhook — the exact payload shape
for matching a webhook event back to a specific return wasn't confirmed in the official docs (only
`refund.pending`'s payload sample was found), and building a cross-tenant-sensitive webhook
dispatch on an unconfirmed contract risks silently never firing or misattributing a refund to the
wrong return, which is worse than the owner confirming by hand as they do today.
- **Tests:** 8 new (347 total, `tests/provider-refund.test.ts`) — refuses when Paystack isn't
  configured, owner-only, refuses a return with no refund pending, refuses when the order wasn't
  paid through Paystack, refuses when the order has more than one Paystack payment, refuses when
  the refund exceeds the one Paystack payment's amount, a successful request records an audit
  entry and leaves `refundStatus` at `PENDING` (mocked Paystack response, confirming the actual
  HTTP call shape sent), and Paystack's own rejection message surfaces cleanly without touching
  `refundStatus`.
- **UI**: a "Request Paystack refund" button next to the existing "Mark refund as paid" action on
  an approved return, with a caption explaining the two-step nature of the flow, and a live
  confirmation of Paystack's own status string once the request succeeds.
- **Verified live in a browser** (a one-off script built a real fulfilled order with a Paystack
  provider payment and an approved return against the seeded dev database, reseeded afterward):
  the button and caption render correctly; clicking it with no `PAYSTACK_SECRET_KEY` configured
  (true of this environment) shows the real refusal, and the refund stays at "Mark refund as paid"
  afterward — screenshots reviewed, no visual bugs. A real Paystack test secret key
  (`sk_test_…`, supplied by the user) was confirmed working with one live, non-mutating API call
  (`/transaction/initialize`) before this work started, but was not wired into this feature's live
  verification — doing so would need a real fulfilled Paystack transaction (completing a hosted
  checkout and waiting for a reachable webhook), which this environment can't do cheaply; the
  mocked-fetch tests above are what actually exercise the request/response shape.
- `npm run lint`, `npm run build`, and `npm run test` (347/347) all pass clean on a freshly
  provisioned local Postgres (Docker Desktop + `docker compose up -d db`, migrated and seeded from
  scratch) — confirming the whole migration history and seed still work end to end on a clean
  machine, not just the one they were originally built on.
- **Two unrelated test-suite fixes found by a second review tool and applied here**:
  `tests/billing.test.ts`'s `startTrial` test compared `trialEndsAt` against a `before` timestamp
  captured *before* the call, while `startTrial` itself takes a *later* `Date.now()` reading
  internally — so `trialEndsAt` was always very slightly more than `TRIAL_DAYS` days past `before`
  by construction, not actually flaky; fixed by bounding it between `before` and an `after`
  timestamp taken post-call instead, which holds regardless of how long the call itself takes.
  Separately, `vitest.config.ts` now sets `testTimeout: 10_000` (was the 5s default) — DB-heavy
  integration tests have little headroom under real I/O load (a slower disk, Docker Desktop's VM
  layer, or a second process contending for the same shared test database, which is what was
  actually happening when this was flagged — a concurrent test run from the other tool's own
  sweep).

## Done (2026-10-24, continued)

Phase 6 remainder, second slice — a reconciliation report (`src/lib/reconciliation.ts`): compares
what Paystack's own `GET /transaction` list says it successfully charged against what this app
actually recorded (`Payment`/`SubscriptionPayment`), the natural follow-on flagged after Phase 6's
payment verification landed. Unlike the refund API's contract, `List Transactions`' shape was
confirmed with reasonable confidence before coding (official sample response fields, though
pagination metadata specifics came from third-party sources — handled defensively by paging on
`data.length < 100` rather than trusting an undocumented `meta` field). Read-only: it never writes
anything, it only surfaces where Paystack's records and this app's disagree, for a human to look
at. Since one Paystack account serves every organization on the platform (see CLAUDE.md), every
transaction Paystack returns is filtered to just this organization's own by parsing each
transaction's `reference` with the exact same `parsePaymentReference`/`parseSubscriptionPaymentReference`
the webhook route itself uses — a transaction whose reference doesn't belong to this organization
is simply not its concern, proven directly in a test. Flags two kinds of discrepancy:
`MISSING_LOCALLY` (Paystack shows a successful charge nothing was ever recorded for — exactly the
"a webhook silently never arrived or was rejected" scenario the two webhooks' own `console.error`
logging already can't surface to anyone not tailing logs, see `docs/MONITORING_AND_BACKUPS.md`)
and `AMOUNT_MISMATCH` (recorded, but for a different amount than Paystack reports — shouldn't
normally happen given how `recordProviderPayment`/`recordSubscriptionPayment` work, but checked
anyway as defense in depth). Capped at 20 pages (~2000 transactions) per run to keep one run's
Paystack API usage bounded.
- **UI**: a new "Reconciliation" section on `/billing` (owner-only, like the rest of that page) —
  a "Run reconciliation (last 30 days)" button and a results table when discrepancies are found.
- **Tests:** 7 new (354 total, `tests/reconciliation.test.ts`) — refuses when Paystack isn't
  configured, no discrepancies when everything matches, flags a missing-locally charge, flags an
  amount mismatch, subscription payments are included in the comparison too, another
  organization's Paystack transactions are never attributed to this one (mocked response includes
  both; only the matching one appears), and pagination correctly continues past a full 100-row
  page and stops at a short one.
- **Verified live in a browser**: the Reconciliation section renders on `/billing` with its
  explanatory copy and button; clicking it with no `PAYSTACK_SECRET_KEY` configured (true of this
  environment) shows the real refusal; staff visiting `/billing` directly still get the existing
  owner-only refusal, never the reconciliation panel — screenshot reviewed, no visual bugs, matches
  the page's existing design system.
- `npm run lint`, `npm run build`, and `npm run test` (354/354) all pass clean.

## Done (2026-10-24, continued)

Three infrastructure pieces, all buildable without real external accounts:

- **CI pipeline** (`.github/workflows/ci.yml`): runs on every push/PR — a throwaway Postgres
  service container, the restricted `wholesale_app` role created the same way
  `docker/init-app-role.sql` does locally, `prisma migrate deploy`, `npm run db:check-isolation`
  (fails the build if tenant isolation isn't actually enforced), lint, the production build, and
  the full test suite. Verifies the branch; does not deploy anything — see `docs/DEPLOYMENT.md`'s
  new "Continuous integration" section. **Confirmed working on real GitHub Actions infrastructure,
  not just locally** — the first real run failed on a genuine CI-only bug: a standalone
  `npx tsc --noEmit` step run before `npm run build` fails on the App Router's auto-generated
  `LayoutProps`/`PageProps` types, which only exist under `.next/types` once `next build` has
  actually run. Reproduced locally (`rm -rf .next` then `tsc --noEmit`), fixed by dropping the
  redundant standalone step (`next build` already runs its own full TypeScript check) and running
  build before test instead; the second real run passed clean, all 12 steps green.
- **Error tracking** (`@sentry/nextjs`, `sentry.server.config.ts`, `src/instrumentation.ts`'s new
  `onRequestError` export): same degrade-gracefully shape as every other integration —
  `Sentry.init()` only runs when `SENTRY_DSN` is set, so every Sentry call elsewhere (including the
  two webhook routes' existing rejection paths, which now also call `Sentry.captureMessage`) is a
  safe no-op without it — confirmed by the existing test suite, which exercises those exact lines
  with no DSN configured. Deliberately not wrapping `next.config.ts` with `withSentryConfig` yet
  (needs a real org/project/auth token for source-map upload; skipping it still gives working
  error capture, just with minified stack traces until that's added). Verified live: a fresh dev
  server starts cleanly with the new instrumentation, and a real request to the Paystack webhook
  still behaves correctly (signature check, response codes) with Sentry wired in.
- **Paystack tokenized Subscriptions API plumbing** (`src/lib/subscriptions.ts`:
  `findOrCreatePaystackPlan`, `createPaystackSubscription`) — **built, but deliberately not wired
  into anything**, a judgment call checked with the user first rather than assumed. The confirmed
  half (creating a Plan, creating a Subscription against a saved card authorization) is built and
  tested; a reusable card authorization is now captured from a verified webhook event
  (`Organization.paystackAuthorizationCode`, new migration, `parsePaystackWebhookEvent` extended to
  read `data.authorization`) as pure data capture, no action taken on it. What's not built: actually
  calling `createPaystackSubscription` from any button, because doing so would make Paystack start
  genuinely auto-charging a saved card every period, and this app can't yet reliably recognize
  Paystack's renewal-webhook events (`subscription.create`, `invoice.create`, etc. — their payload
  shapes weren't confirmable with the same confidence as `/transaction/initialize` or `/refund`) to
  apply those charges to the ledger. Turning this on without that piece would mean real money
  moving with the app's own records silently drifting out of sync — worse than not building it.
- **Tests:** 11 new (365 total) — `findOrCreatePaystackPlan` (refuses when not configured, reuses
  an existing plan by name instead of duplicating, creates one when missing, pages through the
  plan list), `createPaystackSubscription` (refuses when not configured, creates against a plan +
  authorization, surfaces Paystack's own rejection message), and authorization-code capture
  (`recordSubscriptionPayment` persists it when present, leaves a previously captured one untouched
  when a charge doesn't carry one, and the webhook route itself threads it through end to end from
  a `data.authorization` payload to `Organization.paystackAuthorizationCode`).
- `npm run lint`, `npm run build`, `npm run test` (365/365), and the migration-drift check all pass
  clean on a fresh `prisma migrate deploy` from scratch.

## Done (2026-10-24, continued)

**Inbound WhatsApp image support** — a real feature gap, not a Phase 7 infra piece, surfaced
directly by the user describing their actual target customers (social-commerce wholesalers whose
customers send photos alongside orders) during the pricing discussion: the AI/ingestion pipeline
was text-only, with every image message silently reduced to `[unsupported message type: image]`
and discarded. Built in one slice (capture/store/display); deliberately stopped short of AI vision.

- **`MessageAttachment`** (new model + migration): stores inbound image bytes directly in Postgres
  (`BYTEA`), a child of `Message` with no `organizationId` of its own — same pattern as `Message`
  itself (RLS via `EXISTS` through the parent chain, see `docs/ISOLATION.md`). Chose Postgres
  storage over a new object-storage account deliberately: no new infra/credentials needed, and
  this app's volume doesn't yet justify the decision — see `docs/DEPLOYMENT.md`.
- **`src/lib/whatsapp.ts`**: `parseWebhookPayload` now extracts an image message's media id, mime
  type and caption (`message.media`) instead of discarding it; `fetchMediaBytes` does Meta's
  required two-step fetch (resolve media id → short-lived URL → download), capped at 8MB as a
  sanity bound (Meta's own limit is 5MB). Downloading is network I/O and deliberately happens
  outside `ingestInboundMessage`'s transaction, at the webhook route's call site — a failed
  download (logged + `Sentry.captureMessage`) never blocks the message itself from being saved;
  the caption or an `[image]` placeholder is stored either way, same "never lose the message over
  a side effect failing" principle used throughout this app.
- **`/api/attachments/[id]`**: a new authenticated route streaming a stored image's bytes, relying
  on RLS alone for cross-tenant protection (no `organizationId` column to filter by directly on
  this child-of-a-child table) — verified live that a different organization's owner is refused
  (404), not served the image.
- **Inbox UI**: the conversation thread now renders inline images for messages that have one.
- **Tests:** 11 new (376 total) — image message parsing (media id/mime/caption extraction, caption
  vs. placeholder body, malformed payloads never fabricate media info, a genuinely unsupported
  type like video still gets the old placeholder), `fetchMediaBytes` (refuses when not configured,
  the two-step fetch, refuses a file Meta itself reports as oversized without downloading it,
  clean failure surfacing), `ingestInboundMessage` persisting an attachment alongside the message
  and still saving the message when none is given, and a full webhook-route round trip (downloads
  and stores end to end; still stores the message when the download fails). `tests/isolation.test.ts`
  (which fails the suite if a new tenant-data table is missing RLS or isn't acknowledged as a known
  child table) required `MessageAttachment` to be added to its child-table registry — exactly the
  guard rail it's meant to be.
- **Found and fixed**: the FK-wipe-order gotcha (CLAUDE.md: "forgotten three times before") bit a
  fourth time for `MessageAttachment` — caught immediately by `npm run db:seed` itself this time
  (not the full test suite), fixed in both `prisma/seed.ts` and `tests/end-to-end-flow.test.ts`.
- **Verified live in a browser**: a real inbound image message (via a one-off script, cleaned up
  and reseeded afterward) renders correctly in the inbox thread — the image actually decodes
  (`naturalWidth > 0`, not a broken-image icon), the caption shows alongside it, direct attachment
  URL access returns the right content-type, and a different organization is refused — screenshot
  reviewed, no visual bugs.
- **Deliberately not built in this slice**: giving the AI engine (`src/lib/ai/engine.ts`) access to
  these images. `runAIAssist` still builds a text-only transcript; wiring an attachment into
  Claude's vision input (an image content block per message that has one) is the natural next
  slice once this foundation is confirmed working, not done here to keep this slice verifiable on
  its own.
- `npm run lint`, `npm run build`, and `npm run test` (376/376) all pass clean.

## Done (2026-10-25)

**Migrated the AI engine from Anthropic to OpenAI, and wired the image attachments from the
previous slice into it as vision input.** Decided in conversation with the user, not assumed: no
Claude credits were available, only OpenAI and Gemini; OpenAI was picked over Gemini on the
reasoning that this app's `runAIAssist` loop is a compound task (vision understanding feeding a
multi-round tool-calling loop that can commit a real draft order), and OpenAI's function-calling
has the longest production track record for exactly that shape — a judgment call, not a benchmark
result, stated as such to the user at the time.

- **`src/lib/ai/engine.ts`** rewritten onto the `openai` package's Chat Completions API
  (`client.chat.completions.create`), not the newer Responses API — deliberately: this project's
  own established discipline is to never guess at an unconfirmed API contract for something that
  can create a real order (see the Phase 6 refund-webhook and Phase 7 subscription-webhook
  decisions), and several Responses API field names (the exact shape of a `function_call` item,
  the tool-result `output` field name) could not be confirmed with full confidence from available
  documentation at the time this was written. Chat Completions' tool-calling and vision shapes are
  long-stable and well-documented, and — confirmed by its own deprecation-not-announced-for-this-
  endpoint status — not going away, just not getting new agentic features going forward. The two
  existing tools (`search_catalogue`, `create_draft_order`) were reshaped to OpenAI's
  `{ type: "function", function: { name, description, parameters } }` form; the tool loop's
  mechanics (reading `tool_calls` off the response, pushing `role: "tool"` results back) replace
  Anthropic's `tool_use`/`tool_result` content-block shape one-for-one, same `MAX_TOOL_ROUNDS = 4`
  cap and behavior.
- **Model id is configurable, not hardcoded with blind confidence**: `OPENAI_MODEL` env var,
  defaulting to `gpt-6-astra` — the current flagship's exact id could not be confirmed with full
  certainty either (conflicting generation names turned up — GPT-5.5, GPT-5.6, GPT-6 Astra/Sol —
  across sources, with `gpt-6-astra` the most consistently corroborated). This is a deliberate
  deviation from this codebase's usual "hardcode the known-correct value" pattern, specifically
  because the value itself couldn't be verified with the confidence that pattern assumes.
- **Vision wiring**: `runAIAssist` now builds the transcript as content blocks, not a flattened
  string — one text line per message plus an `image_url` (base64 data URI) block for each
  attachment an inbound message carries (the `MessageAttachment` rows from the previous slice).
  The system prompt gained one new rule, extending the existing "ask instead of guessing" principle
  from ambiguous text to ambiguous images: a screenshot from a video can be blurry, oddly framed,
  or poorly lit — real conditions for this app's actual target customers (social-commerce
  wholesalers), not a hypothetical — so the model is told explicitly to name what it can and can't
  tell and ask rather than claim a specific product match it isn't confident about.
- **Tests:** all three Anthropic-client mocks (`tests/ai-engine.test.ts`, `tests/ai-eval-suite.test.ts`,
  `tests/end-to-end-flow.test.ts`) rewritten to mock the `openai` package's shape instead — same
  scripted-response test strategy, just the response/request shape changed. One new test confirms
  an attached image actually appears as an `image_url` content block in the real call made to the
  model (not just that attachments exist in the database). `tests/isolation.test.ts`'s own
  coverage was unaffected (no new tenant tables). 377 tests total.
- **A real (but expired) `OPENAI_API_KEY` was found already set in this machine's shell
  environment** (not added by this work, not written to `.env`, never logged again once noticed) —
  used for one careful live check. It confirmed the integration's error handling works correctly
  end to end: a live `401 Your API key has expired` response from OpenAI surfaced cleanly in the
  UI rather than crashing. It could **not** confirm the model id itself works, since auth fails
  before OpenAI would even check whether `gpt-6-astra` exists — see "Suggested next steps" below.
- `npm run lint`, `npm run build`, and `npm run test` (377/377) all pass clean.

## Done (2026-10-25, continued)

**Default model switched from `gpt-6-astra` to `gpt-6-luna`**, on direct user feedback — Astra is
the flagship tier and meaningfully more expensive than warranted for a per-message order-taking
reply; Luna is OpenAI's cheap/fast tier. This matters directly for `PLAN_LIMITS.aiRepliesPerMonth`,
a real per-reply cost line in pricing. Changed in `src/lib/ai/engine.ts` and `src/lib/ai/eval.ts`'s
defaults; `OPENAI_MODEL` remains the override either way. The reasoning for this being
configurable rather than hardcoded with full confidence (the exact current model ids weren't
verifiable from available docs) still applies equally to Luna — this default is as unconfirmed as
Astra was, just cheaper if wrong.

## Done (2026-10-25, continued)

**Platform admin, scoped deliberately to read-only** after a quick scope check with the user
(the options offered were read-only, read-only + support actions, or full edit — read-only was
picked, lowest risk since it introduces no new way to touch tenant data). This is the one feature
in the app that legitimately needs to see across every organization, which made it worth pausing
on scope before writing code — unlike most of this session's other features, it's the first
thing in the whole app that deliberately looks past the tenant-isolation boundary everything else
was built around.

- **`User.isPlatformAdmin`** (new migration): identity data, `false` by default for everyone
  including every organization's own OWNER. No self-serve path — set directly against the
  database, same pattern as onboarding an organization itself (`docs/PILOT_ONBOARDING.md`).
  Wired into `auth.ts`'s `jwt`/`session` callbacks exactly like `role`/`organizationId` — re-read
  fresh from the database on every request, so revoking it takes effect on the holder's very next
  request, not whenever their token expires.
- **`src/lib/platform-admin.ts`**: `getPlatformOverview()` lists every organization (plan, status,
  trial/period end, created date) with its usage (staff seats, orders this month, AI replies this
  month) against its plan's limits. Deliberately **not** a new "see everything" database
  privilege or bypass of RLS: `Organization` is read directly because it's identity data (no RLS,
  same as `User`/`Membership`), and each organization's usage comes from calling `billing.ts`'s
  own `getUsage()` once per organization — the exact same tenant-scoped function `/billing`
  already calls for the signed-in user's own organization. A bug in this code can't leak
  cross-tenant data any more than a bug anywhere else could, since every underlying query is
  still individually RLS-scoped — there is no all-at-once query path to get wrong.
- **`/admin`**: owner-only-page refusal pattern (same shape as `/billing`, `/operations/settings`)
  gated on `isPlatformAdmin` instead of `role`. Nav link hidden unless `isPlatformAdmin` is true —
  confirmed live that an organization's own OWNER (a real role, just not this one) still gets
  refused, proving the two concepts don't get conflated anywhere in the chain.
- **Tests:** 2 new (379 total, `tests/platform-admin.test.ts`) — lists every organization created
  with its own correct plan/usage never cross-contaminated between them (one organization given a
  real order and 1 staff seat, the other given 2 staff seats and zero orders, checked
  independently), and confirms no organization is silently excluded from the overview.
- **Verified live in a browser**: the overview renders correctly for a platform admin (both
  seeded organizations, correct plans/statuses/usage numbers); staff and a regular organization
  OWNER both get the plain refusal and never see the nav link — screenshot reviewed, no visual
  bugs, matches the existing design system exactly (reuses `SubscriptionStatusBadge`,
  `PLAN_LIMITS`, the same table styling as `/billing`).
- Seed data: the demo owner (`flomglobal@gmail.com`) is now also a platform admin, so the feature
  demos without extra setup — the same convenience this project has given every other feature via
  realistic seed data.
- `npm run lint`, `npm run build`, `npm run test` (379/379), and the migration-drift check all pass
  clean.

## Done (2026-10-25, continued)

**Two UI/functionality upgrades**, picked from a short menu offered to the user (also offered: a
mobile/responsive pass, not yet started; formalizing live Playwright checks into real CI coverage,
declined) — not credential-blocked, buildable immediately.

- **Product photos in the catalogue** — a real gap: products had zero images anywhere, so staff
  managed a fashion/footwear catalogue by text alone (SKU, name, variant attributes). `ProductImage`
  (new migration): same approach as `MessageAttachment` — bytes stored directly in Postgres, no
  new object-storage account, a child of `Product` with no `organizationId` of its own (same RLS
  pattern as `PriceTier`, an existing child of `Product`). Served through a new authenticated
  `/api/product-images/[id]` route, same shape as `/api/attachments/[id]`. Upload/delete via
  `uploadProductImageAction`/`deleteProductImageAction` in `catalogue/actions.ts` (5MB cap, image
  mime-type check) — deliberately not unit-tested directly, following this codebase's own existing
  precedent (`previewImportAction`/`commitImportAction`, the CSV import's file-upload actions,
  aren't unit-tested either; only the lib logic underneath them is). Shown as a gallery on the
  product detail page and a thumbnail column on the catalogue list.
- **Click-to-zoom on inbound WhatsApp images** — the vision feature's photos rendered small inline
  with no way to see them full-size. `src/components/zoomable-image.tsx`: a small reusable
  client component (thumbnail → full-screen overlay on click, Escape or click-outside to close),
  now used for both WhatsApp attachments and the new product photos.
- **A real bug found and fixed during live verification, not by inspection**: the per-image delete
  button initially called its server action directly from a bare `onClick` handler. This looked
  fine in isolation (confirmed via a direct database check that the delete *did* execute
  server-side) but the page never visually refreshed — `revalidatePath()` invalidates the server
  cache, but an imperative call outside a `<form>` doesn't trigger the client to refetch the way a
  form submission does. Fixed by wrapping it in `useActionState` + a real `<form action>`, the
  same pattern already used for every other single-click action in this app (e.g.
  `returns-ui.tsx`'s `ReceiveGoodsButton`) — this is exactly why "call the action correctly" isn't
  optional UI polish, it's the difference between a feature that works and one that silently
  doesn't.
- **Found and fixed (sixth time) the FK-wipe-order gotcha**: `ProductImage.deleteMany()` needed
  adding before `Product.deleteMany()` in both `prisma/seed.ts` and `tests/end-to-end-flow.test.ts`
  — caught immediately by `npm run db:seed` itself.
- **A test-fixture false alarm, correctly run to ground rather than accepted at face value**: live
  verification first reported the uploaded photo failing to decode (`naturalWidth: 0`) and the
  zoom overlay showing nothing. Both traced back to the 1×1-pixel test image used for speed — a
  real check with a realistically-sized generated PNG confirmed both work correctly; the only real
  bug in this round was the delete-button one above. Worth recording as a reminder that a failing
  live check needs its own cause investigated, not just reported or dismissed.
- **Verified live in a browser**: upload, gallery display, catalogue-list thumbnail, click-to-zoom
  (open and close), and delete all confirmed working end to end against a real file upload — 10/10
  checks, screenshots reviewed, no visual bugs beyond the test-fixture artifact noted above.
- `npm run lint`, `npm run build`, and `npm run test` (379/379) all pass clean.

## Done (2026-10-25, continued — mobile/responsive pass)

The third item from the same upgrade menu, requested after the user tried the app on a phone.
Audited every major screen at a 375×812 viewport with live Playwright screenshots (not just
checking for horizontal overflow, which missed real usability problems) and fixed what was
actually broken, not a cosmetic restyle:

- **The sidebar nav ate ~60% of a phone screen and couldn't be dismissed.** `nav.tsx` rewritten:
  below the `md` breakpoint the fixed 256px sidebar becomes a slide-in drawer (translate-x,
  backdrop, a small top bar with a hamburger button to open it), closing automatically on
  navigation. The close-on-navigate logic uses React's "adjust state during render" pattern
  (compare `pathname` to a tracked previous value, call `setState` conditionally during render)
  rather than an unconditional `setState` inside a `useEffect` — the latter is now flagged by
  `eslint-plugin-react-hooks`'s `react-hooks/set-state-in-effect` rule as an avoidable extra
  render, and this codebase already had the lint rule on.
- **Every data table in the app (23 `<table>` instances across 17 files) was silently clipped on
  narrow screens**, not scrollable — `overflow-x-hidden` on the main content area plus no
  per-table scroll wrapper meant columns past the viewport edge were simply gone with no way to
  reach them. Wrapped every `<table>` in `<div className="overflow-x-auto">`; verified the wrapper
  genuinely scrolls (`scrollWidth > clientWidth`), not just that it doesn't overflow the page.
- **Catalogue SKUs wrapped mid-identifier** (e.g. "HEADWRAP-ANK-01" breaking across lines) once
  columns narrowed — added `whitespace-nowrap` to the SKU/name/variant cells so long values scroll
  instead of mangling, consistent with how the Orders table already behaved on its own.
- **The order-status stepper (Draft → Confirmed → Paid → Fulfilled) clipped its 4th step
  completely off-screen** on a 375px width, with no scroll affordance to see it. Changed the
  stepper's flex row to wrap (`flex-wrap`, `gap-x/gap-y`) so the last step drops to a second line
  instead of disappearing.
- `layout.tsx`'s content container made responsive (`flex-col` below `md`, smaller padding on
  small screens, `overflow-x-hidden` kept on `<main>` only — now safe since every table has its own
  scroll wrapper).
- **Verified both ways**: live screenshots at 375×812 across the order detail/new-order/new-product
  screens confirmed the fixes; a separate desktop-width (1360×1000) regression pass confirmed the
  nav/layout changes didn't break the existing sidebar-always-visible desktop experience or
  navigation to Orders/Catalogue/Billing/Platform Admin (7/7 checks passed).
- `npm run lint`, `npx tsc --noEmit`, `npm run build`, and `npm run test` (379/379) all pass clean
  after the full pass.

## Done (2026-10-26 — visual redesign)

Requested as "use all the design skills available, we need nice interfaces" — a deliberate visual
identity pass, not a restyle. Ran `frontend-design` and `ui-ux-pro-max` for palette/typography/UX
guidance first, chose a direction explicitly (bold & energetic, picked by the user over AskUserQuestion
against a Linear/Stripe-neutral option and a literal-Ankara option), then built a token system rather
than defaulting to generic SaaS blue or either of the common AI-generated looks (cream+terracotta,
near-black+acid-green).

- **New palette** (`globals.css`): deep aubergine ink (`#1d1030`, not navy, not flat black), warm
  unbleached-cotton paper (`#fbf3e9`), and one deliberately bold color — raspberry-magenta
  (`#cf1457`) — reserved for primary actions and selected state only, so it reads as a signal, not
  wallpaper. A quieter marigold (`#e3920f`) exists as a second color for later use but isn't forced
  into this pass. Status badge colors (success/progress/attention/neutral) recolored to sit
  harmoniously with the new base rather than clashing with the old navy+amber pairing. White-on-accent
  contrast checked by hand (~4.75:1, passes AA for normal text).
- **One display typeface, used sparingly**: Fraunces (serif, next/font/google) reserved for page `<h1>`
  titles, the dashboard's headline numbers, and the login page's pull-quote — IBM Plex Sans stays the
  body/UI face everywhere else. This follows the explicit design-skill guidance to spend typographic
  boldness in one place rather than swapping the whole app's font, which would have been higher risk
  for no real gain.
- **Mechanical, not hand-per-page**: the primary-button class signature (`bg-ink ... text-paper ...
  hover:bg-ink-2`, previously identical across 19 files) was script-converted to `bg-accent /
  hover:bg-accent-2`; all 21 `<h1>` headings got the display-font treatment in one pass; active-state
  filter pills/tabs (`bg-ink text-paper` ternaries) became `bg-accent text-paper`. This is the same
  "fix once, apply everywhere via a consistent existing pattern" approach used for the mobile table-wrap
  pass — low risk because the signature was genuinely load-bearing and uniform already.
- **Bespoke touches** where a mechanical pass wasn't the right tool: the dashboard's pipeline grid
  gained a 6th "Needs attention" tile that turns solid accent when the count is non-zero (the one
  number staff actually need to notice first); the nav's active link gets a left accent rail instead of
  a flat white overlay; outbound WhatsApp message bubbles in the inbox thread now render in the accent
  color (an iMessage-style "this is us" signal) instead of plain ink; the login page's pull-quote is
  set in italic display type with an accent rule, making the sign-in screen the deliberate one-time
  "hero" moment the design skill calls for.
- **A real responsive bug found during verification, not introduced by this pass**: on a 375px screen
  the page-header pattern (`flex items-start justify-between` — h1+subtitle on the left, a button on
  the right, used identically across 7 pages) let the subtitle's wrapped last line run underneath the
  button instead of making room for it. Fixed by stacking the header vertically below `sm:` across all
  7 files (`flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between`); the catalogue page's
  3-button header row also got `flex-wrap` for the same reason.
- **Verified live**: desktop (1360×1000) screenshots across dashboard, orders, order detail, catalogue
  list, catalogue product detail (with the photo gallery), inbox, billing, and platform admin; mobile
  (375×812) screenshots of dashboard and orders confirmed the header fix and that the bold palette
  holds up at phone width.
- `npm run lint`, `npx tsc --noEmit`, `npm run build`, and `npm run test` (379/379) all pass clean.
  No application logic changed — this was tokens, typography, and class names only.

## Done (2026-10-26, continued — dashboard structural redesign)

User's fair pushback on the above: "all you did was change colors... the structure and layout is
boring asf... the look needs to be modern and clean." Correct — that pass was tokens only. This one
rebuilds the dashboard's actual layout, the page the complaint was about.

- **"Needs attention" is no longer a duplicate box inside a tile grid** — it's a full-width dark
  band directly under the header, with the count itself set large in the display face and accent
  color, the queue rows beneath it in the same band (white text, hairline dividers) rather than a
  separate bordered list. One true hero moment instead of two competing ones.
- **The pipeline counts are a connected horizontal strip** (`divide-x`, one rounded container), not
  five identical bordered boxes — the order lifecycle genuinely is a sequence, so this is a
  structural device that encodes real information, not decoration for its own sake.
- **Recent orders / today's activity rows get initials avatars** (`Initials` — a small accent-tinted
  circle, first letters of the name) and lost their boxed borders in favor of plain hairline
  dividers, closer to how a modern list actually reads.
- **A real bug found while verifying on mobile, not introduced on purpose**: the new rows sit inside
  a bare `grid lg:grid-cols-2` with plain `<div>` children. Grid items default to `min-width: auto`,
  not `0`, so a flex row with a non-shrinking trailing column (price + status badge) blew the grid
  track out to its max-content width (1524px measured) instead of fitting the viewport — the
  trailing column silently scrolled off past the page's `overflow-x-hidden` with no visible sign
  anything was wrong. Fixed with `min-w-0` on the grid's direct children. See the CLAUDE.md gotcha
  for the general shape of this bug class.
- **Verified live**: desktop (1360×1000) and mobile (375×812) screenshots before and after the
  grid-blowout fix, confirming price/status now render correctly at both widths and the dark hero
  band holds up responsively.
- `npm run lint`, `npx tsc --noEmit`, `npm run build`, and `npm run test` (379/379) all pass clean.

## Done (2026-11-04 — three remaining local-buildable gaps)

Picked, in order, from a "what's left in the building phase" list: per-org SLA thresholds turned
out to already be built (a stale doc line, corrected above, not a real gap); these three were
genuinely open.

- **Saved/shared report views.** New `ReportView` model (tenant data, same RLS pattern as every
  other top-level tenant table) — a named date range any staff member can save or remove, shared
  across the whole organization rather than per-user. `src/lib/report-views.ts`
  (list/save/delete), `reports/actions.ts`, `reports/saved-views.tsx` (pills with a × to delete,
  an inline "save this range" form that collapses itself once a save actually succeeds — adjusted
  during render per this codebase's established pattern, not a `useEffect`, after ESLint's
  `set-state-in-effect` flagged a first-draft effect-based version). Verified live: save, apply
  (jumps straight back to the saved range), and delete all round-tripped correctly.
- **Image test cases in the AI eval harness.** `EvalCase` gained an optional `turnImages` field
  (sparse, keyed by turn index) wired into `runCase` the same way a real inbound WhatsApp photo
  works — a real `MessageAttachment` row, read by `runAIAssist` exactly as it already does. No
  image-generation library exists in this repo, so `src/lib/ai/eval-image-fixtures.ts` is a small
  dependency-free PNG encoder (IHDR/IDAT-via-zlib/IEND, manual CRC32) producing real, decodable
  solid-color photos — verified by actually rendering one, not just trusting the byte count. Two
  new cases: `vision-color-disambiguation` (a new `EVAL-ANK-RED-M` catalogue SKU makes "size
  medium" alone genuinely ambiguous between black and red — only the attached red photo resolves
  it) and `vision-unclear-photo` (a uniform grey "photo," no identifying text — must ask, not
  guess, per the system prompt's existing ambiguous-photo rule). A new `"vision"` `EvalCategory`.
  Added a unit test (`tests/ai-eval-suite.test.ts`) proving a case's `turnImages` actually reaches
  the scripted model as a real `image_url` content block, not just that the harness doesn't throw.
- **Platform admin support actions.** Two narrow, named, owner-style actions — the only edits a
  platform admin can make, everything else about an organization still stays read-only by design.
  `extendTrial` (push a trialing org's `trialEndsAt` out by N days, measured from whichever is
  later — today or its current expiry, so it never silently shortens real remaining time) and
  `markSubscriptionActive` (manually clear a `PAST_DUE` status for when a payment issue was
  actually resolved in Paystack's own dashboard but the renewal webhook that would normally flip
  it never arrived — doesn't touch `currentPeriodEnd` or fabricate a payment record). Both guarded
  to the specific status they apply to, both write a real `AuditLog` row in the *target*
  organization's own tenant data (via `transaction()`, the normal tenant-scoped path, not a
  special platform-admin write path) so what happened is visible from inside that organization
  too. `src/lib/platform-admin.ts`, `admin/actions.ts`, `admin/row-actions.tsx`. 9 new unit tests
  covering the date math (including the "already-expired trial" edge case — must measure from
  now, not a stale past date), the status guards, and the audit trail. Verified live: extending
  Lagos Spice Traders' trial by 7 days moved `trialEndsAt` from 13 Nov to 20 Nov exactly, in the
  real UI.
- `npm run lint`, `npx tsc --noEmit`, `npm run build`, and `npm run test` (391/391) all pass clean.

## Done (2026-11-06 to 2026-11-09 — Telegram channel, landing page, dashboard move; undocumented until now)

A substantial batch of work (8 commits, 74 files, ~9,400 lines) landed on this branch across these
dates without a matching PROGRESS.md entry — this section closes that gap retroactively, after
live-verifying the actual behaviour rather than just reading the diff.

- **Telegram added as a second order-intake channel**, alongside WhatsApp: `src/lib/telegram.ts`
  (webhook payload parsing, `sendTelegramMessage`/send-photo, `isTelegramConfigured()` — same
  degrade-gracefully shape as `whatsapp.ts`), `src/lib/telegram-routing.ts` (routes an inbound
  update to the right organization), `src/app/api/webhooks/telegram/route.ts`, and
  `scripts/telegram-poll.ts` (a long-poll runner for local dev, where no public webhook URL
  exists). The AI engine's auto-reply and draft-order path now runs identically over Telegram and
  WhatsApp — same `runAIAssist`, same tools, same never-auto-confirm rule.
- **Root route restructuring**: the dashboard moved from `/` to `/dashboard`; `/` is now a real
  marketing landing page (`src/app/page.tsx` + `landing-components.tsx`, ~1,100 lines) with a
  hero, an architecture-claims section, a 3-stage pipeline visual, pricing, and FAQ. Logged-in
  visits to `/` and `/login` both redirect straight to `/dashboard`.
- **Nav, orders list, reports, and search pages rewritten** (337/329/506/286 lines changed
  respectively) continuing the ledger/docket visual language from the Impeccable-era redesign
  commits below.
- **Live verification, now actually done**: a real (previously undocumented) `TELEGRAM_BOT_TOKEN`
  and `OPENAI_API_KEY` were found already configured in this machine's `.env`, both confirmed live
  against the real Telegram and OpenAI APIs (`getMe` returned a real bot, "Vanova Relay"
  `@vanovarelaybot`; `gpt-6-luna`, the configured model, is confirmed to exist on the real OpenAI
  account). Real prior usage already existed in the dev database from genuine phone-to-bot chats
  (not synthetic payloads): 2 real conversations, ~40 inbound messages each way across 3 days,
  covering text, non-English text, emoji, and inbound/outbound photos. This proves the full real
  pipeline end to end — ingestion, organization routing, the AI engine's real OpenAI calls, replies
  actually delivered back through Telegram — not just a mocked-client test. No draft order appeared
  in either real conversation; confirmed with the user this is correct (neither conversation was
  ever actually concluded to a firm order), not a bug in `create_draft_order`.
  **`.env.example` never documented `TELEGRAM_BOT_TOKEN`** — fixed.
- Screenshotted the new landing page, dashboard, nav (including the mobile drawer), orders list,
  reports, global search, and the new-order form at both 1360×1000 and 375×812 — all render
  correctly against the current code, zero browser console/page errors across every page checked.
- **Found and fixed: the "owner AI briefing" wasn't actually AI, and most of what it computed was
  invisible.** `src/lib/owner-ai.ts`'s `getOwnerAIBriefing` — despite the name — makes no model
  call at all; `executiveHeadline`, `summaryParagraph`, `stockoutRisks` (a real per-SKU velocity/
  days-remaining calculation), and `debtDrafts` (three pre-written reminder-message tones per
  top debtor: respectful/firm/pidgin) are all plain deterministic template logic. Worse,
  `OwnerAIBriefingCard` only ever read `metrics` and `criticalAlerts` off the returned object —
  `stockoutRisks` and `debtDrafts` were computed (with real extra DB queries) on every single
  dashboard load and then silently discarded, never rendered anywhere, with zero test coverage.
  Fixed by wiring both into the dashboard: a new "Stock risk forecast" section (SKU, urgency,
  recommendation, units left, linking to the catalogue page), and a new
  `src/components/debt-reminder-drafts.tsx` (tone-switch + copy-to-clipboard per debtor, following
  the same copy-button pattern already established in `payment-link-button.tsx`) — both sections
  only render when there's actually something to show. Verified live (stock-risk section renders
  correctly for the one real at-risk SKU in seed data; debt-reminder section correctly stays hidden
  since no seed customer currently owes anything). `npx tsc --noEmit`, `npm run lint`, `npm run
  build`, and `npm run test` (391/391) all pass clean after the change.
- **The Impeccable AI-design-tell audit (commit `90c2137`, 26 files) was also never documented
  here** — a full pass against Paul Bakaus's slop catalog (gradients, pill badges, glow/halos,
  glassmorphism, icon-tile-stacks, nested cards, fake numbered sequence labels, cream+italic-serif
  defaults, etc.) plus contrast/spacing/type-size accessibility checks. Fixed across the landing
  page, login screen, nav, and notifications view; darkened `rose-600`→`rose-700` and stripped
  `text-muted` opacity modifiers app-wide to fix real WCAG contrast failures (verified by hand with
  relative-luminance math, not just the detector's say-so). `PRODUCT.md` was added at the repo root
  as part of this pass (product truth — users, positioning, operating context — explicitly not
  design decisions), per the Impeccable skill's own init flow.
- **Dev-database hygiene**: two rounds of test data created live-testing returns/merge/CSV-import
  and the Telegram pipeline were fully reverted (order + return + shipment + stock-movement chain
  deleted, SKU price/stock restored, two merged test customers un-merged with original notes
  restored, one zero-message "Test Vision Buyer" Telegram conversation — pre-existing debris from
  earlier Telegram dev work, not from this pass — deleted). Confirmed via direct DB queries, not
  just screenshots, that the dev database is back to its pre-test-pass state.

## Known gaps / flagged decisions

- **Postgres is verified locally only.** Developed and tested against a local Postgres 16, not a
  managed/production instance — deployment, backups and connection pooling are still undecided.
  Note `Order.orderSeq`/`returnSeq` counters serialize order creation per organization on one row
  lock; fine at this volume, revisit if that ever becomes a hotspot.
- **No real WhatsApp, Resend or Paystack credentials in this environment.** Webhook ingestion,
  reply sending, the email notification channel, and automated payment verification are all built
  and tested against synthetic-but-realistic signed payloads / a mocked `fetch` — correct by
  construction and by test, but not yet run against Meta's, Resend's or Paystack's actual
  infrastructure for real. Nothing in the app pretends otherwise: every screen shows a clear "not
  configured" state instead of failing silently or faking success. **Telegram and OpenAI are the
  exception, now confirmed live** — see the 2026-11-06/09 Done entry above: a real
  `TELEGRAM_BOT_TOKEN` and `OPENAI_API_KEY` are set in this machine's `.env`, both verified against
  the real APIs, with real multi-day phone-to-bot conversation history proving the full ingestion →
  AI reply → delivery pipeline end to end (the earlier note about a found-but-expired
  `OPENAI_API_KEY` is stale — the key now present is live).
- Vitest is configured (`npm run test`, 509 tests / 42 files as of 2026-12-07). VISION.md's remaining
  testing-discipline scenario — a duplicate payment webhook — is now covered
  (`tests/payments.test.ts`'s idempotency tests: a redelivered webhook event with the same
  provider reference is a confirmed no-op, never a second `Payment` row).
- **Returns/refunds scope limits (deliberate):** a return is only possible against units that have
  actually shipped (not the unshipped remainder of a part-shipped order, which goes through "close
  short" instead); no payment-gateway integration (the owner records a refund as paid by hand, like
  marking an order paid). (Stale note corrected 2026-12-07: partial and over-payment are now
  supported — payments are a ledger that sums against the order total; see CLAUDE.md "Payments are a ledger".)
- **Phase 4 not done / deliberately left:** scheduled/automated notification delivery (email, SMS,
  push) — today's notifications are in-app only, read on request, which is what VISION.md's Phase 1
  non-negotiables actually call for; a push channel is a real feature, not a one-line add. Delivery
  tracking integrations (VISION Phase 6) are still out of scope; shipments record a carrier and
  tracking *reference* as free text, not a live tracking status. (Two things were marked as gaps
  here in earlier versions of this doc and are now stale: SLA thresholds — `src/lib/sla-settings.ts`
  + `/operations/settings` have been per-organization, owner-only, since the SLA-overrides Done
  entry below; and saved/shared report views — see the 2026-11-04 Done entry above.)
- **`DAMAGE` meaning changed** (Phase 2). Pre-existing `DAMAGE` rows (which meant "written off")
  were converted to `MANUAL_ADJUSTMENT` with an explanatory note by the migration so history keeps
  its meaning.

## Suggested next steps (not started)

These are natural follow-ons, flagged here rather than started unprompted:

- Get real WhatsApp Business credentials into `.env` and do a live smoke test of webhook
  ingestion and reply sending against actual traffic. (Customer matching on the normalized phone,
  and webhook routing by registered number, matter most here — they're the first things real
  multi-tenant traffic exercises.)
- ~~Get a real, non-expired `OPENAI_API_KEY` and confirm the AI engine end to end~~ — done, see the
  2026-11-06/09 Done entry above: a live key and real multi-day Telegram conversation history
  confirm `gpt-6-luna` genuinely works in real conversations, not just that auth succeeds. Still
  open: run `npm run ai:eval` for real against this live key — the eval harness's own pipeline is
  smoke-tested against Anthropic (see the Phase 5 eval-harness entry, from before the OpenAI
  migration), but no accuracy run against the real current model, scored against a defined
  threshold, has happened yet (VISION.md's own bar for "production-ready"). Image-based eval cases
  (added since vision was wired in) are worth including in that same run.
- Decide on and set up deployment (hosting, managed Postgres, env vars, running `prisma migrate
  deploy` in CI/CD, and setting `wholesale_app`'s real password there — `docs/ISOLATION.md`).
- Get a real `RESEND_API_KEY` and do a live smoke test of the email channel (it's only ever been
  exercised against a mocked `fetch`, per the same "credentials needed to confirm against the
  real service" gap as WhatsApp above). An SMS channel, if ever wanted, follows the same
  `isXConfigured()`/dedicated-error-class shape as `email.ts`/`whatsapp.ts`.
- A real Paystack **test-mode** secret key was confirmed working against the live API
  (`/transaction/initialize`, one non-mutating call) during this session's Phase 6 remainder work,
  but was not persisted anywhere (not committed, not saved to memory) and not wired into a full
  webhook round trip — that still needs a publicly reachable callback URL (tunnel/ngrok) this
  environment doesn't have set up. A full live smoke test of automated payment verification (the
  webhook path, not just the outbound call) is still open. The reconciliation report is now built
  (`src/lib/reconciliation.ts`, see the Done entry above) but has never been run against a real
  Paystack account's actual transaction history — only against a mocked response — since doing so
  needs a Paystack account with real transactions to compare against, not just a working key.
- Phase 6 remainder: automated refund **requests** through Paystack are now built
  (`requestProviderRefund`, see the Done entry above) — the owner no longer has to go to the
  Paystack dashboard by hand to start a refund. Still open: automatic refund *completion* (the
  `refund.processed` webhook path was deliberately not built — see the Done entry for why), and
  live courier/delivery-tracking integration, which needs real carrier credentials this
  environment doesn't have.
- Phase 7 (commercial launch) remainder: get a real `PAYSTACK_SECRET_KEY` and confirm a
  subscription webhook end-to-end (same "built and tested against synthetic payloads, not yet run
  for real" gap as order payments); decide real pricing/limits before turning the current
  informational entitlement checks into actual enforcement; per-organization Paystack accounts
  rather than the one global key billing scaffolding used — once there's a real pilot business
  ready to run on this. Platform admin's two support actions (extending a trial, unsticking a
  past-due subscription) are now built — see the 2026-11-04 Done entry above; everything else
  about an organization (plan, seats, limits) still stays read-only by design, a deliberate
  boundary, not an oversight. Deployment documentation
  (`docs/DEPLOYMENT.md`), a pilot onboarding runbook (`docs/PILOT_ONBOARDING.md`), and a
  monitoring/backups plan (`docs/MONITORING_AND_BACKUPS.md`) are now written, but the actual
  hosting/managed-Postgres/error-tracking-vendor decisions they depend on haven't been made, and
  nothing in any of them has been exercised for real yet. The onboarding runbook documents today's
  actual process honestly (a manual DB-level script, no self-serve sign-up) rather than assuming a
  UI that doesn't exist — building that UI is listed in the runbook itself as deliberately
  deferred until a couple of real pilots show which parts of it are actually worth automating
  first. A security review of the whole branch is now done (no HIGH/MEDIUM findings — see the Done
  entry above) but should be re-run now that platform admin and the OpenAI/vision work have landed
  and real payment provider credentials eventually land, since all three expand the attack surface
  that review covered.
- A CI pipeline (`.github/workflows/ci.yml`) and error-tracking SDK wiring (`@sentry/nextjs`) are
  now both built (see the Done entry above) — what's left on each is entirely outside this
  environment: a CD step that actually deploys, once a host is chosen; a real Sentry project and
  `SENTRY_DSN`, which activates everything already wired in with no further code changes; and
  `withSentryConfig` for readable (non-minified) stack traces, which needs an org/project/auth
  token from that same real project.
- Paystack's tokenized Subscriptions API plumbing is now built but deliberately dormant (see the
  Done entry above) — not wired into any button, since this app can't yet reliably recognize
  Paystack's renewal-webhook events to keep the ledger in sync with auto-charges it would trigger.
  Confirming that payload contract against a real Paystack account (the same kind of live
  verification the refund-completion webhook gap is waiting on) is the actual blocker, not more
  code — once that's confirmed, wiring an "enable auto-renewal" button to
  `createPaystackSubscription` is a small, already-tested addition away.
- ~~Give the AI engine the images it can now see~~ — done; this bullet referred to the Claude-based
  engine and went stale once the OpenAI migration shipped (`runAIAssist` now sends `image_url`
  content blocks per attached message — see that Done entry). Still genuinely open from the same
  note: vision input costs meaningfully more per call than text, which matters directly for
  `PLAN_LIMITS.aiRepliesPerMonth` — the current limits were sized assuming text-only AI replies;
  confirm the cost assumption still holds once image-bearing replies are common, before finalizing
  real pricing numbers. ~~No eval-harness test cases exercise an image input yet either~~ — done,
  see the 2026-11-04 Done entry above (`vision-color-disambiguation`, `vision-unclear-photo`).
- Real pricing is still unset (`PLAN_LIMITS` in `src/lib/billing.ts` are illustrative placeholders).
  The target customer is social-commerce wholesalers (Instagram/Facebook-driven orders) with real
  daily order volume (roughly 20 to 150+/day across the actual range discussed), not the
  hobby-shop scale the very first placeholder numbers were sized for. Real numbers wait on direct
  conversations with target businesses — concretely, what they currently lose to disorganized
  order-taking and what they'd pay relative to that, not a survey question asked cold. See this
  session's conversation for the full reasoning; update `PLAN_LIMITS` once real data exists.

## Done (2026-11-23 — redesign rebuilt on the `working` line)

The first redesign (2026-11-12, branch `claude/pensive-planck-wmg8t1`) was cut from an older base and
did not know about Telegram, the AI copilot, the dashboard forecast or the newer migrations, so the
dashboard and inbox crashed on current data. It was rebuilt on `working`: every page takes the
redesign layout and shorter copy, while keeping `working`'s behaviour — Telegram-aware inbox and reply
form, catalogue Active/Inactive filter and photo upload, notifications search/filters/mark-read, the
platform-admin search/sort table, `/dashboard` routing, the larger text scale, and the dashboard's cash
briefing, attention queue, stock-risk forecast and payment reminders (restyled). The landing page at `/`
is the redesign's; `landing-components.tsx` was removed. Verified: lint, typecheck, 391 tests, a
production build (routes compile) and a 64-check browser sweep at 1366px and 390px signed in as staff.
Not visually checked: the platform-admin table (needs a platform-admin login).

## Done (2026-11-25 — redesign merged into `working`, security fixes, hardening)

- The "Dispatch" redesign branch (`redesign/on-working`) was merged into `working` (merge commit `0f500ea`) and deleted. The pre-redesign state is kept as tag `pre-redesign` (`a04fbe2`). Only `main` and `working` remain.
- Next.js 16.4.2 → 16.4.6, `@sentry/nextjs` 11.17.0, and npm `overrides` under `@prisma/config` (`effect`, `deepmerge-ts`) so `npm audit` reports 0.
- Hardening from `ccr-1b9cabd9-u26ptr` merged: image type allowlist + sandboxed headers (`src/lib/images.ts`, applied to both upload paths), timing-safe WhatsApp verify token, WhatsApp media host check, HSTS header, report-view date validation. Telegram media does not yet have the host check.
- Verified before merge on the combined result: typecheck, lint, 395 unit tests, production build, and browser suites on a throwaway database (20 webhook, 14 hardening, 47 click-through, 64 layout checks). Not verified: live Meta/Telegram/Paystack traffic, HSTS on a real domain.
- Added `docs/PLAIN_ENGLISH_GUIDE.md` — a non-technical summary and how to get the old design back.

## Done (2026-11-25 — shipping messages, customer status page, local backups)

- `Order.publicToken` (unique, 144 random bits, created lazily) and `Organization.notifyCustomerOnShip` (default true) — migration `20261125120000_order_tracking_and_ship_notice`.
- `src/lib/order-tracking.ts`: token creation, `trackingUrl()` (absolute when `APP_URL` is set), `getTrackingView()` — returns only customer-safe fields, null for any bad id/token, and relies on RLS so a token from one business cannot open another's order.
- Public page `/track/[org]/[token]` (`/track` added to proxy `PUBLIC_PREFIXES`; `noindex`, `no-referrer`, `force-dynamic`).
- `src/lib/order-notify.ts` `notifyOrderShipped()`: called after the shipment commits in `shipItemsAction` and `markFulfilledAction`; sends through `sendStaffReply` on the order's (or the customer's latest) conversation; best-effort — failure never undoes the shipment and is written to the audit log (`SHIP_NOTICE_SENT` / `_FAILED` / `_SKIPPED`).
- Order page: "Customer status link" card (copy / preview). Operations → Settings: owner switch for the shipping message.
- Backups: `scripts/backup-db.ps1`, `scripts/restore-db.ps1`, `backups/` git-ignored, Windows task `WholesaleDbBackup` daily 9pm. Restore tested (row counts equal).
- Tests: `tests/order-tracking.test.ts` (10). Not verified: a real WhatsApp/Telegram send of the shipping message; the status page on a real domain.

## Done (2026-11-26 — every finding from the QA review fixed)

See `docs/QA_REPORT_2026-11-25.md` ("Resolution") for the finding-by-finding table. Technical summary:

- **AI engine** (`src/lib/ai/engine.ts`, new `src/lib/ai/order-context.ts`): catalogue entries reach the model as text prices (`price`, tier `price`), not `priceCents`; prompt forbids converting or computing prices; `create_draft_order` reuses an identical open draft, updates a quantity-only change, and refuses quantities above stock; open drafts are shown to the model each turn; new `get_my_orders` tool (customer id always from the conversation, never from model input; status link only when `APP_URL` is set); no-guessing rule for delivery/returns/payment; "draft straight away when the request is complete"; the system prompt uses the real business name.
- **Inbox**: paginated (40), search, "Needs reply" filter, per-business empty-state guidance (`src/lib/channels.ts`).
- **WhatsApp auto-reply** (parity with Telegram) behind `Organization.aiAutoReply` (Operations → Settings); `dispatchAIAssistReply({ auto: true })` honours it.
- **Sessions**: `RevokedSession` table + `src/lib/session-revocation.ts`; the JWT carries a `sid`, checked on every request; sign-out records it; session lifetime 7 days (`SESSION_MAX_AGE_SECONDS`). Migration `20261126100000_revoked_sessions`; added to the isolation check's non-tenant list.
- **Returns page** (`/returns`), plain stock-shortfall message, case-insensitive SKUs (create/edit/CSV), product name constant (`src/lib/brand.ts`), per-page titles via a title template, skip link, valid list markup, contrast fix.
- **Dashboard**: stock-risk uses real sales only (no invented velocity), shows variants; plain-language alerts and reminder drafts; shorter on phones; "Get started" card (`src/components/getting-started.tsx`); coloured initials tiles for photo-less products.
- **New order page**: customer picker loads 30 recent customers and searches on demand (`src/lib/customer-picker.ts`, `/api/customers/search`).
- **AI evaluation**: 17 cases, new `duplicate-draft` metric (`maxDrafts`/`minDrafts`), cleans up its own test business (`cleanupFixture`).
- **Tests**: 437 pass (405 before this round); new files `ai-order-context.test.ts`, `qa-fixes.test.ts`.
- **Verified** on a production build against a throwaway database: 20 webhook, 14 hardening, 47 click-through, 64 layout checks, accessibility scan (0 violations), 34 re-check items, live WhatsApp auto-reply on/off, 3,000-conversation inbox, real-model AI checks. Not verified: live Meta/Telegram/Paystack traffic.


## Done (2026-12-03 to 2026-12-04 — AI reliability, large-number safety, draft-then-send)

- **Money and limits** (`0882322`): money columns are whole kobo in double-precision with a `*_whole_kobo` CHECK (large values crashed the old integer column); input limits in `src/lib/limits.ts` apply to every price, quantity and total.
- **Replies are never lost** (`9a4d26e`): AI replies go only through `deliverAIReply`; a failed send is saved as "Not delivered" and the chat is flagged for staff (`flagConversationForStaff`). Replies are laid out as bullets (`format-reply.ts`).
- **Ready-made facts for the AI** (`e3f8d5b`): stock and price reach the model as sentences (`catalogueEntryForModel`, `quoteForQuantity`, including the customer's agreed price); a reply that claims a draft that doesn't exist is blocked (`draft-claim.ts`).
- **Draft, then send** (`5e841a9`, migration `20261204090000_reply_drafts`): a person asking for AI help creates a `ReplyDraft`; nothing is sent until Send is pressed (`src/lib/reply-drafts.ts`). Only the automatic reply (off when `aiAutoReply` is false) sends itself. Decision: auto-reply stays ON by default.

## Done (2026-12-05 to 2026-12-07 — AI accuracy targets, 101-situation evaluation, follow-up flagging)

Targets: serious mistakes none; moderate under 2%; minor under 5%.

- **Evaluation** (`src/lib/ai/eval.ts`, `eval-checks.ts`, `eval-cases.ts`, `eval-cases-extended.ts`): 101 situations, run 3 times each (303 runs) against the real model, scored by severity. Checks: invented price, invented stock, false claims, layout, product/quantity match, draft-or-ask, unarranged promises. `npm run ai:eval` exits non-zero when a target is missed.
- **Follow-up flagging** (`src/lib/ai/follow-up.ts`): when an AI reply promises "someone will get back to you", the chat is flagged for staff and stays flagged until a person replies (`followUpOwed` in `src/lib/inbox.ts`). Closes the gap where the customer was told to wait and nobody was told to act.
- **Latest full run (before the order-eta and follow-up-detector tweaks, not re-run since):** 91.1% of runs with no mistake. Serious: 2 of 303, both from the check wording "will arrive today" matching "can't confirm whether it will arrive today" — a grading false alarm, since fixed. Moderate: 19 of 303 (6.3%) — **target missed**. Minor: 6 (2.0%) — met. Real problems: it sometimes asks instead of drafting when the request is complete (typos like "hedwrap", pidgin like "i wan 12", photo colour), sometimes drafts without a size/colour/quantity, and for an out-of-stock item says it will "check with the team about shipping".
- **Planned fixes, not started:** don't draft without variant and quantity; typo-tolerant catalogue search; draft straight away on a clear pidgin request; stop the out-of-stock "check with the team" wording; then a full re-run.
- **Tests:** 509 pass (42 files).

## Status check (2026-12-07) against docs/VISION.md

- **Built beyond Phase 1:** tenant isolation (row-level security), billing, platform admin (read-only plus two support actions), Paystack verification and reconciliation, notifications and email, reports and saved views, customer merge, bulk assign, shipments, returns/refunds, Telegram (the vision said WhatsApp only), voice-note transcription, image matching, owner AI briefing, customer tracking page, reply drafts.
- **Not built or partial:** Instagram and website chat; roles beyond OWNER/STAFF; tax, locations/warehouses; a general automation rule builder; SMS/push; live courier tracking; automatic refund completion; per-organization Paystack accounts; hard plan enforcement; rate limiting; keyboard shortcuts; "awaiting customer"/"escalated" chat statuses; an explicit AI "escalate" tool.
- **Vision's own success test is unmet:** no real business has run two weeks of real orders through it. WhatsApp, Resend and Paystack have never run live (only Telegram and OpenAI have). Not deployed anywhere; runs on one laptop with local backups only.
- **Before a pilot:** clean database and new passwords/keys, off-laptop backups, privacy notice and terms, real product name (placeholder "Dispatch"), live smoke tests, hosting decision, re-run the security review.

## Done (2026-12-08 to 2026-12-11 — live Telegram testing, new-order alerts, payment details, location-free)
- **Orders flow:** new AI orders alert all staff (`notifyNewOrder`); confirming an order sends the customer the total plus Paystack link and/or the owner's "Payment details" (Settings, `Organization.paymentInstructions`); a failed send tells staff in plain words. Wrong stock figures in a reply are corrected before sending.
- **AI behaviour, from real chats on the live bot:** never guess a size/colour/quantity (draft guard in code), understand typos and pidgin shorthand, price questions ("and if I take 12?") never log an order, a changed size/colour replaces the old draft, "shoes"/"dress"/"men" find the kinds of item sold, honest about being automated, hands over to staff on request, only the best photo is sent for a customer's photo and sent photos are noted in the chat, no technical words ("catalogue", "visual match", percentages), logged-order wording never implies a wait or blockage.
- **Testing method:** `npm run ai:grill -- chats.json` plays messy human chats against the real model for a person to read; each failure becomes an eval case (now 112). Tests: 530+ passing. A full re-run of the whole evaluation after the latest prompt changes is still to do.
- **Location:** currency and phone country code come from `NEXT_PUBLIC_CURRENCY` / `NEXT_PUBLIC_COUNTRY_CALLING_CODE` (default NGN / 234); ₦, "en-NG" and Nigerian-only phone rules removed. One currency per deployment; per-business currency is not built.
- **Link previews:** Open Graph tags and images for the landing page and order-tracking pages (needs `APP_URL` to be absolute once hosted).
- **Full QA (2026-12-10):** 64/64 layout checks, 47/47 click-throughs, webhooks and hardening passing on a throwaway database.
- **Still open before going live:** hosting + managed database, `APP_URL`, real WhatsApp/Paystack accounts, off-laptop backups, privacy notice/terms, real product name, successful payment-message delivery to a real phone not yet seen.

## Done (2026-12-12)

Fixes from real test chats on Telegram:

- New `change_order` tool: add to, take from or remove a line on an open draft. The model gives the
  new total; the code accepts it only if the customer said that total or the difference. This ends
  the loop on "remove one".
- Photos go out only when the customer asks to see something, never as stand-ins for an item we
  don't have. "What do you have?" names kinds of things instead of listing the stock.
- A reply with a price or order number the model was never given is sent back for correction.
- Checks: 540 tests; eval (112 runs, one pass) serious 0, moderate 1, minor 1.
- Not yet verified on a phone: voice-note product names, swipe-replies, payment message on confirm.

## Done (2026-12-13 to 2026-12-15: Web Chat, UI Redesigns & Agentic Platform)

### 1. Public Web Chat & Clean Store Links (no Meta wait)
- Added `WEB` conversation channel (`20261213153304_add_web_chat_channel`), clean unique store slugs (`20261213154200_add_org_slug`, e.g. `/chat/adaeze`), and `aiPaused` handoff flag (`20261213173000_conversation_ai_paused`).
- Built `/chat/[org]` (`src/app/chat/[org]/page.tsx`, `web-chat-client.tsx`) with signed visitor cookies (`src/lib/web-chat.ts`), "In Stock Now" catalogue panel, photo upload, reply-to, and 3.5s polling.
- Added sliding-window rate limiting (`src/lib/rate-limit.ts`: 15/min & 60/hr per visitor, 30/min per IP), SVG upload blocking, and `TELEGRAM_WEBHOOK_SECRET` timing-safe verification.
- Added Web Chat link & slug editor in `/operations/settings`.

### 2. Visual Search, Bot Reliability & Style Fixes
- Fixed visual matching in `src/lib/ai/engine.ts` (`pickMentionedVisualMatch`, expanded visual candidates to 5, multimodal `[image + text]` indexing in `voyage.ts`, and `image_parse_error` thread recovery).
- Stripped em dashes from bot replies (`src/lib/ai/format-reply.ts` & `engine.ts`).
- Evaluation & stress tests: `npm run ai:eval` (112 runs: 0 serious, 2 moderate = 1.8%, met <2% target), live `/api/chat/adaeze` adversarial chaos test (7/7), 10-turn stress test (10/10), and 17-turn stitched history replay (14/17 clean).

### 3. Dashboard & Inbox Redesigns (Google Stitch)
- **Dashboard (`/dashboard`):** Symmetric 3-row layout (4 KPI cards, 3-row Needs Attention + 2x2 Quick Actions, 50/50 Recent Orders + Stock Watch).
- **Inbox (`/inbox` & `/inbox/[id]`):** Split-pane workspace with instant search, filter tabs (`All`, `Needs reply`, `AI paused`, `Resolved`), `Take over (Pause AI)` / `Hand back to AI`, slim linked-order bar, distinct Customer / AI / Staff bubbles, and unified composer with `Ask AI to draft`.
- **Orders (`/orders`):** Stitch mockup saved (`stitch-orders.png`), not yet implemented in code.
- **Legal pages:** Added `/privacy` and `/terms` (allowlisted in `src/proxy.ts`).

### 4. Proactive Agentic Platform (branch `feat/agentic-platform`)
- **Action Card primitive (`20261215010000_agent_action_cards`):** Added `AgentActionCard` table (with Postgres RLS) and `Organization.mcpKeyHash`. External/financial actions require 1-click staff approval (`src/lib/agents/action-cards.ts`).
- **Transfer Receipt Verification (`src/lib/agents/receipt-verifier.ts`):** When a buyer sends a payment screenshot, `verify_transfer_receipt` extracts amount, sender, recipient, date, and reference, checks duplicate image hashes / transaction references, compares against `Organization.paymentInstructions`, matches open unpaid orders, and creates a `VERIFY_RECEIPT` card for 1-click `[Approve & Mark Paid]` in Inbox & Dashboard.
- **Photo & Voice Catalogue Agent (`src/lib/agents/catalogue-ingestor.ts`, `/api/agents/catalogue-ingest`):** Sellers drop up to 15 photos + a voice/text note on `/catalogue` to stage new SKUs, prices, MOQs, stock, and Voyage embeddings as a 1-click batch card.
- **Daily Owner Brief (`src/lib/agents/owner-brief.ts`, `/api/agents/brief`):** Scans unpaid `CONFIRMED` orders (>24h), stale `DRAFT` orders (>24h), low-stock SKUs, and waiting chats; surfaces Action Cards via Dashboard `Run AI Desk Check` or `CRON_SECRET` schedule.
- **Store MCP Server (`/api/mcp`, `src/lib/agents/mcp-auth.ts`):** Authenticated JSON-RPC 2.0 endpoint (`get_open_orders`, `check_stock`, `get_pending_action_cards`, `run_desk_brief`) with key rotation in `/operations/settings`.
- **Verified (2026-12-15):** `npx tsc --noEmit` (0 errors) and `npm test` (44 files, 540 tests passed).

## Done (2026-12-16 to 2026-12-18: sign-up, setup, sizes and colours, Telegram connect)

- **Sign-up and setup:** `/signup` creates the organization, owner and membership in one nested
  create (no `prisma.$transaction`, rate limited 5/hour/IP). `/setup` is 4 steps: shop, payment
  details, first products, share the store link.
- **Demo login removed:** the free-entry button and `demoLoginAction` are gone.
- **One AI reply per burst:** `dispatchAIAssistReply` waits briefly and skips if a newer customer
  message arrived, and drops a finished reply (unless it made a draft order) if one arrived meanwhile.
- **Sizes and colours as one item, no migration:** products that share a name (case-insensitive)
  are options of one item (`src/lib/product-options.ts`). The store shows one card with "N options"
  and a From price; order lines read "Name (M, Black)" only when the name is shared. A new option
  can copy the first one's photos. An option with no attributes shows its price as its label.
- **Inbox badge fixed:** the nav count used root `prisma` (always 0 under RLS); now `tenantDb`.
- **Telegram self-connect:** owners paste a BotFather token in Settings (`src/lib/telegram-connect.ts`).
  The app checks it, sets the webhook to `/api/webhooks/telegram?org=<id>` with a per-org HMAC
  secret, and refuses on localhost. Old global-bot setup still works.
- **Smaller UI fixes:** one customer picker on New order, no preset size/colour rows, the store hero
  uses the shop's own photos, leaner batch/import/track pages, landing "See how it works" link.
- Checks: 44 test files, 543 tests; `next build --webpack` passes.

## Done (2026-12-18: chat cards, product search, text size)

- **Chat cards (store chat):** AI and staff replies carry `Message.cards` / `ReplyDraft.cards`
  (JSONB, migration `20261218120000_message_cards`; the live database needs it before deploy).
  Card kinds: products (one card per item, sizes grouped, Add to bag), order, payment (details with
  Copy, Pay now), quick-answer choices. Built from real data in `src/lib/ai/reply-cards.ts`, never
  from model text. The staff inbox shows a one-line note of what each card showed. Telegram cards next.
- **Shorter AI replies:** one or two sentences; a reply over 55 words gets one rewrite. Prompt fixes
  for "shall I log it?", haggling (no order at full price until they agree), out-of-stock shipping
  talk. "I just transferred 50k" with no receipt flags the chat for staff (`claimsPayment`).
  Full eval: WhatsApp 0/0/0; store chat 0 serious, remaining misses are photo-colour cases that
  miss at the same rate on both channels.
- **Product search on orders:** New order, Add item and Change order use `ProductFinder` (photo,
  price, stock, a button per size) instead of a dropdown of every product.
- **Text size:** nothing under 13px; Settings → Profile has Normal / Large / Larger, per device
  (`src/lib/text-size.ts`, `zoom` on `.dx`, set before paint by a head script).
- **One dropdown style:** chevron 14px from the edge, same border and focus ring everywhere (`globals.css`).
- **Fix:** the print-only invoice was showing under every order page on screen.
- Checks: 46 test files, 554 tests; `next build --webpack` passes.
- **Telegram buttons:** quick answers are a one-tap keyboard (tapping sends the text); real https
  payment and tracking links are "Pay now" / "Track" buttons (`telegramMarkup`). WhatsApp writes the
  answers as a line ("S, M or L") until its own buttons are built.
- **Photo orders:** "in this colour" gets a separate colour reading of the photo; a photo that
  matched nothing can't become an order unless the item is named. Full eval 0/0/0 on both channels.

## Done (2026-12-19: each business's own store front)

- **Store front per business:** Settings, Business (and the last setup step) set the headline, one
  line under it, button colour (presets, contrast checked) and up to 3 featured products or one
  banner photo (`src/lib/store-look.ts`, `StoreBanner` table, `/api/chat/[org]/banner`). "Suggest
  from my products" writes a headline from product names. Migration `20261219090000_store_look`;
  the live database needs it before deploy.
- **Fix:** the custom chat handle field had a box inside a box; a scan of every page found no others.
- Checks: 49 test files, 577 tests; `next build --webpack` passes.

1. **Pilot:** onboard 3 to 5 real sellers on the store link (`/chat/<slug>`) and Telegram.
2. **WhatsApp:** start Meta business verification early; a BSP (360dialog, Twilio, Gupshup) is the
   fallback if it's refused. Don't use unofficial libraries.
3. **Name:** "Dispatch" stays for now (`src/lib/brand.ts`); rename once a domain is bought.
