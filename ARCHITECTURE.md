# Architecture

This document explains how the food ordering app is organized, how the main systems talk to each other, and how the important workflows move through the app.

## System Overview

The app is a full-stack Next.js App Router application. Pages, server route handlers, API logic, and UI live in the same repository. MongoDB stores the application data through Mongoose models. External services handle payments, media uploads, email, OAuth, AI text generation, rate limiting, and maps. Shared helpers centralize money arithmetic, phone normalization, and timezone-aware display dates.

```mermaid
flowchart LR
  Browser[Browser / React UI]
  NextApp[Next.js App Router]
  Api[Route Handlers in app/api]
  Mongo[(MongoDB)]
  Stripe[Stripe Checkout + Webhook]
  Cloudinary[Cloudinary Uploads]
  Resend[Resend + React Email]
  Google[Google OAuth]
  OpenAI[OpenAI Menu Description]
  Redis[Upstash Redis Rate Limits]
  QStash[Upstash QStash Delayed Jobs]
  Maps[Leaflet Maps]
  SSE[SSE Streams]
  Query[TanStack Query Cache]
  Tables[TanStack Table UI]
  Sentry[Sentry Monitoring]
  Analytics[Vercel Web Analytics]
  SpeedInsights[Vercel Speed Insights]

  Browser --> NextApp
  Browser --> Query
  Browser --> Tables
  Query --> Api
  NextApp --> Api
  Api --> Mongo
  Api --> Stripe
  Api --> Cloudinary
  Api --> Resend
  Api --> Google
  Api --> OpenAI
  Api --> Redis
  Api --> QStash
  QStash --> Api
  Browser --> Maps
  Browser --> SSE
  SSE --> Api
  Browser --> Sentry
  Browser --> Analytics
  Browser --> SpeedInsights
  Api --> Sentry
  Stripe --> Api
```

## Main Technology Layers

- `app/`: Next.js routes, pages, layouts, loading states, and API route handlers.
- `components/`: shared UI components and shadcn/Radix primitives.
- `contexts/`: client-side global state for cart, notifications, and messages.
- `hooks/`: client hooks such as profile and favorites data loading.
- `libs/`: auth, database, notifications, messages, coupons, loyalty, email, AI, rate limiting, date formatting, and helper utilities.
- `models/`: Mongoose schemas and MongoDB collection contracts.
- `types/`: reusable TypeScript domain models, DTOs, and API response contracts shared across pages, components, contexts, and server helpers.
- `__tests__/`, `e2e/`, `mocks/`: Vitest unit/integration/e2e test areas.

## Client UX Shell

`app/layout.tsx` mounts the cross-cutting client tools used by the frontend:

- `NuqsAdapter` enables URL-backed client state through `nuqs`.
- `AppCommandPalette` uses `cmdk` for global route/action search from the header or `Ctrl/Cmd + K`.
- `AppErrorBoundary` uses `react-error-boundary` and sends caught render errors to Sentry.
- `Analytics` from `@vercel/analytics/next` records production traffic on Vercel.
- `SpeedInsights` from `@vercel/speed-insights/next` records real-user Web Vitals and route performance on Vercel.
- `TanStackDataTable` uses TanStack Table for reusable searchable, sortable, paginated data-table UI.
- `sharp` is installed for Next.js image optimization and is used automatically by the framework.
- `libs/money.ts` wraps `currency.js` for precise checkout, coupon, earnings, delivery fee, and report calculations.
- `libs/phone.ts` wraps `libphonenumber-js` so profile and checkout phones are validated and stored in E.164 format.
- `libs/dateFormat.ts` uses `date-fns` with `@date-fns/tz` so UI, email, and PDF dates render in the app timezone.
- Restaurant schedules use that same `APP_TIME_ZONE` (`Europe/Sarajevo`) for weekday selection,
  opening/closing instants, blocked-day comparisons and next-opening messages. See
  `libs/restaurantAvailability.ts` and `libs/restaurantSchedule.ts`; never mix a zoned weekday
  with host-local `Date.setHours()` or assume the deployment server uses Sarajevo time.

### Restaurant Calendar Contract

Working hours are recurring same-day local clock times. The owner form and `/api/restaurant`
share Zod validation: at most one entry per valid weekday, valid times, and closing strictly
after opening for open days. Empty schedules/missing weekdays remain closed; closed days may
keep empty clocks. Overnight and 24-hour windows are not supported. Existing valid records
need no migration; one-digit legacy hours are accepted and normalized on save.

Blocked dates are calendar-day keys encoded as MongoDB UTC-midnight dates, not local appointment
timestamps. The stored UTC date is compared with the current Sarajevo calendar date, including
the hours before UTC midnight. Impossible dates and blank reasons are rejected on writes.
Legacy malformed blocked-date entries are ignored on reads, as before; invalid or duplicate
working-hour windows fail closed without crashing public status requests.

`TZDate` handles summer/winter offsets and calendar-day stepping. A recurring clock time that
does not exist on a spring-forward date makes that day's window unavailable rather than silently
moving it forward; the next valid opening is offered. For repeated autumn clock times, the first
opening occurrence and last closing occurrence define one continuous window. Offset candidates
come from `tzOffset` and are round-trip checked, so host-local ambiguity cannot change the window.
The cutoff uses 60 elapsed minutes, including on DST days. Checkout permits the exact cutoff instant and
blocks later instants through closing. `isOpen` remains separate from accepting new orders.
This is one application business timezone, not per-restaurant international timezone support.

`nuqs` is currently used where refreshed or shared URLs should preserve UI state: public menu filters, restaurant menu filters, public restaurant discovery filters, customer orders, customer reports, admin orders, admin users, admin restaurants, admin menu items, support ticket filters, and restaurant report period/date filters.

TanStack Query is currently used for client-side server data that benefits from cache and refetch behavior: shared profile data, favorite IDs/lists, public restaurant discovery/detail/menu views, notification/message sound settings, message inbox/thread views, order lists/queues, and global message/notification unread state.

TanStack Table is currently used for larger list views that benefit from client-side search, sorting, pagination, and column visibility controls: `/admin-dashboard/orders`, `/admin-dashboard/users`, `/admin-dashboard/menu-items`, `/admin-dashboard/audit-logs`, and `/my-orders`. Order detail item tables on `/admin-dashboard/orders/[id]` and `/my-orders/[id]` use a simple TanStack mode without toolbar or pagination so the read-only receipt-style layout stays quiet.

## Account Switch Privacy

NextAuth session changes do not recreate the shared QueryClient. Profile and favorite queries
therefore include the signed-in session email in their keys: `['profile', viewer, ...]` and
`['favorites', viewer, ...]`. This covers profile details, saved delivery addresses, favorite IDs,
and both favorite list pages. Requests remain session-authorized on the server; the viewer key
partitions browser state and is not an authorization credential sent to the API.

- `AccountCacheBoundary`, inside `TanStackQueryProvider` and below the NextAuth session provider,
  cancels and removes previous-viewer profile/favorites and `['reviews', 'personal', viewer, ...]`
  queries when identity changes. On logout it removes these private queries. Public restaurant
  and public review queries and the cart provider
  remain intact; do not clear or remount the entire QueryClient to solve this problem.
- Private GET functions consume TanStack Query's AbortSignal. A response that arrives after
  cancellation must not become visible under the next viewer's key.
- `useAccountScope` provides a viewer, generation-aware `isCurrent()` check, and `assertCurrent()`.
  An old callback stays invalid after A -> B -> A or unmount. Session `loading` with the same known
  email preserves the generation so a normal session update does not cancel its own save.
- Saved-address mutations carry the initiating scope in their variables, recheck it before the
  request and after the response, and update/invalidate only that owner's keys. Stale caller
  continuations cannot select an old address or show a success/error toast in the new account.
- Profile and cart inner forms are keyed by viewer. Profile drafts and checkout delivery details,
  coordinates, selected address, coupon state, loyalty preview, and order-level instructions reset
  on identity changes. Cart products, quantities and per-item notes remain device-local in the
  existing `CartProvider`/localStorage; this feature does not make the cart account-specific.
- Profile save/delete and checkout continuations check ownership before updating session/cache,
  signing out, clearing the cart, redirecting, or showing completion feedback. Same-account profile
  session refreshes do not overwrite a dirty form; successful saves apply the server's normalized fields.
- Favorite hearts update optimistically; list cards are removed only after a successful response,
  so their mutation owner is not unmounted by its own optimistic removal. Failure rolls back only
  the affected ID. Settled mutations invalidate the original viewer prefix, never the new viewer;
  invalidation alone does not recreate deleted queries.

Scope: this is client-state isolation after an observed session change, not session revocation,
request rollback, or a replacement for server-side ownership checks. Already accepted writes may
finish on the server. Cloudinary endpoints, upload/delete timing, payment rules, and database
schemas are unchanged. Verify with `npm run test:account-privacy` and the manual checks in `TESTING.md`.

## Restaurant Review Read Models

Public review lists separate paginated comments from a global restaurant rating summary. MongoDB
groups all matching restaurant reviews into five rating buckets; the weighted average and global
count remain independent of the list's rating filter. Date/ID cursors use descending timestamps
with ObjectId tie-breakers, bounded pages and one extra row for continuation detection. Legacy
offset callers remain supported. No stored averages or historical review backfill are introduced.

The personal API applies the authenticated user match and escaped restaurant-name search before
a facet computes its filtered count and cursor page. It sends private/no-store responses. TanStack
Query owns incremental client pages, consumed abort signals and viewer/restaurant/filter-scoped
keys. Previous placeholders cannot cross account or restaurant boundaries. Initial loading,
background updating, empty results and next-page failures are distinct UI states. Accepted review
writes invalidate review and restaurant queries without changing order/payment/media workflows.
See the review API/UI READMEs and `npm run test:reviews` for contracts and focused checks.

## Application Areas

```mermaid
flowchart TD
  App[Next.js App]

  App --> Public[Public pages]
  App --> Customer[Customer flows]
  App --> Admin[Admin dashboard]
  App --> Courier[Courier flows]
  App --> Api[API routes]
  App --> Shared[Shared components]

  Public --> Menu["/menu and restaurant pages"]
  Public --> Auth["/login, /register, email verification"]

  Customer --> Cart["/cart"]
  Customer --> MyOrders["/my-orders"]
  Customer --> Favorites["/favorite-meals, /favorite-restaurants"]
  Customer --> Reviews["/reviews"]
  Customer --> Messages["/messages"]

  Admin --> Restaurant["/admin-dashboard/restaurant"]
  SuperAdmin --> Restaurants["/admin-dashboard/restaurants"]
  Admin --> Reports["/admin-dashboard/restaurant-reports"]
  Admin --> MenuItems["/admin-dashboard/menu-items"]
  Admin --> Orders["/admin-dashboard/orders"]
  Admin --> Tickets["/admin-dashboard/support-tickets"]
  Admin --> Users["/admin-dashboard/users"]
  Admin --> Stats["/admin-dashboard/statistics"]

  Courier --> MyDelivery["/my-delivery"]
  Courier --> MyDeliveries["/my-deliveries"]
  Courier --> CourierDashboard["/courier-dashboard"]
```

## Data Model Map

The important persistent models are:

- `User`: account, role, profile fields, saved delivery addresses, courier availability/location, restaurant ownership, favorites.
- `Restaurant`: owner, location, contact, images, working hours, blocked dates, tax, courier fee, preparation/delivery estimates, active order limit, max items per order.
- `MenuItem`: restaurant item, category, image, prices, availability, max quantity per order.
- `Order`: customer delivery details, cart snapshot, payment data, restaurant fee/tax snapshots, coupon/loyalty snapshots, estimate snapshots, status timeline timestamps, courier, delivery PIN, completion state.
- `LoyaltyLedgerEntry`: customer reward history for completed-order credits, applied loyalty
  discounts, and idempotent reversals when a later refund/cancel path invalidates a reward.
- `Coupon`: restaurant-scoped discounts and validity rules.
- `RestaurantReview` and `CourierReview`: one review per completed order flow.
- `Notification`: role-aware notifications with read state and metadata routing.
- `Conversation` and `Message`: approved in-app messaging threads and messages.
- `SupportTicket`: reported order, delivery, restaurant, or app issues.
- `RestaurantAvailabilityRequest`: customer requests to be notified when a blocked restaurant can accept orders again.
- `Category`: menu categories managed by super admin.

```mermaid
erDiagram
  USER ||--o| RESTAURANT : owns
  RESTAURANT ||--o{ MENU_ITEM : offers
  RESTAURANT ||--o{ ORDER : receives
  RESTAURANT ||--o{ COUPON : defines
  RESTAURANT ||--o{ SUPPORT_TICKET : receives
  RESTAURANT ||--o{ RESTAURANT_AVAILABILITY_REQUEST : has
  USER ||--o{ ORDER : places
  USER ||--o{ SAVED_DELIVERY_ADDRESS : embeds
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ RESTAURANT_AVAILABILITY_REQUEST : requests
  USER ||--o{ SUPPORT_TICKET : reports
  USER ||--o{ MESSAGE : sends
  USER ||--o{ CONVERSATION : participates
  ORDER ||--o{ RESTAURANT_REVIEW : has
  ORDER ||--o{ COURIER_REVIEW : has
  ORDER ||--o{ SUPPORT_TICKET : can_have
  ORDER }o--o| USER : courier
  CATEGORY ||--o{ MENU_ITEM : groups
```

## Authentication And Roles

Authentication uses NextAuth. Credentials users can go through email verification and password reset flows. Google OAuth users are handled through the NextAuth Google provider.

Upstash Redis rate limiting protects sensitive auth routes and credentials login from repeated abuse. The counters are short-lived and do not replace MongoDB user data.

Roles:

- `user`: customer account.
- `admin`: restaurant owner or super admin.
- `courier`: delivery account.

Super admin is identified by `NEXT_PUBLIC_SUPER_ADMIN_EMAIL` in the UI and optionally `SUPER_ADMIN_EMAIL` server-side.

Super-admin user deletion is handled as a guarded cleanup workflow instead of a blind document delete. The workflow blocks deletion while the target account is still involved in active customer orders, courier deliveries, or owned restaurant orders. When deletion is safe, historical `Order` documents remain as immutable snapshots, while owned restaurant data, menu items, coupons, availability requests, Cloudinary media, authored reviews, courier reviews for the deleted courier, user notifications, and favorite references are cleaned up. Support tickets are retained for operational history, but reporter identity fields are anonymized.

```mermaid
flowchart LR
  Visitor[Visitor] --> Login[Login/Register]
  Login --> NextAuth[NextAuth]
  NextAuth --> Session[Session]
  Session --> UserRole{Role}
  UserRole --> CustomerUI[Customer UI]
  UserRole --> AdminUI[Admin Dashboard]
  UserRole --> CourierUI[Courier Dashboard]
```

## Checkout And Payment Flow

Checkout is intentionally server-authoritative. The cart can show warnings, but `/api/cart/validate` and `/api/checkout` share `libs/cartValidation.ts` so cart preflight and final Stripe checkout use the same menu, restaurant, radius, minimum-order, busy-capacity, delivery-readiness, and quantity-limit rules before creating a Stripe session. Optional per-item cart notes are normalized separately and saved into the order snapshot, receipt views, and order detail item tables without affecting menu availability validation. Restaurant open/paused/radius state plus active kitchen capacity are centralized in `libs/restaurantOrderingStatus.ts`, with pure capacity math in `libs/restaurantCapacity.ts`, courier coverage in `libs/courierReadiness.ts`, and load-adjusted timing in `libs/restaurantEta.ts`, so cart validation, public restaurant status checks, restaurant detail payloads, availability alerts, checkout order estimates, and admin operations summaries do not drift apart.

Key checks:

- User must be signed in.
- Cart must not be empty.
- Cart items must belong to one restaurant.
- User cannot order from their own restaurant.
- User cannot start another checkout while a previous delivered order still needs customer confirmation.
- Menu items must still exist and be available.
- Public menu surfaces can call `/api/restaurants/[id]/ordering-status` before adding an item to the cart, so users get early feedback before checkout.
- Restaurant must currently accept orders based on working hours, the 60-minute-before-closing checkout cutoff, pause state, blocked dates, delivery radius, and active kitchen capacity.
- Restaurant active kitchen order count must be below `activeOrderLimit`.
- Restaurant preparation estimates can increase with active kitchen load, and delivery estimates can increase when courier availability is unavailable or tight; the adjusted preparation/delivery/total estimates are returned to cart/restaurant UI and saved on the order at checkout.
- Total cart quantity must be at or below `Restaurant.maxItemsPerOrder`, and repeated quantities for the same menu item across sizes must stay at or below `MenuItem.maxQuantityPerOrder`.
- Coupon and loyalty discounts are validated server-side.
- Loyalty tier math is still based on completed orders, while `loyalty_ledger_entries` records the
  explainable history of completed-order credits, applied discount snapshots, and reversals.
- Historical completed orders can be synced into the ledger with the dry-run-first
  `loyalty:ledger:backfill` maintenance command.
- Best coupon suggestions shown in cart are revalidated at checkout before Stripe is created.
- Tracked menu items reserve available stock for the unpaid Stripe payment window before redirecting
  the customer to Stripe. Available stock is calculated as `stockQuantity - reservedStockQuantity`,
  so another open Checkout session cannot take units that are already held by a still-unpaid order.
- Recent identical unpaid `placed` checkout attempts are matched by `checkoutFingerprint`; the app reuses or recovers the existing Stripe Checkout session instead of creating duplicate orders.
- System cancellation of stale unpaid orders attempts to expire the open Stripe Checkout session and release reserved tracked stock so an old hosted payment page cannot pay a canceled order or hold inventory forever.
- Customer cancellation of an unpaid `placed` order uses the same Stripe Checkout session expiration and inventory-release helpers.
- Stripe webhook payment confirmation captures reserved tracked stock by decrementing physical stock and reserved stock together. Older unpaid orders without reservation metadata still use the direct decrement path, guarded by current available stock.
- Reorders rebuild cart items from current `menu_items` records so deleted, unavailable, cross-restaurant, or changed-price items cannot silently proceed.
- Restaurant details and favorite restaurant cards can quick reorder the latest previous order from that restaurant using the same current `menu_items` validation.
- `orderCartSnapshot` allocates each item's available stock (physical minus reserved) and per-order limit across its sizes in original line order. It reports one final adjustment per reduced line and skips lines whose shared allowance is exhausted; this rebuild does not reserve stock.
- `useReorderCart` centralizes the four client reorder entry points, fetches fresh data even for the usual-order preview, guards repeated clicks, and aborts on unmount. It awaits `CartProvider.replaceCart`, which confirms nonempty-cart replacement, preserves existing items/notes on cancel, and rejects empty/invalid payloads. Recovery toasts and navigation run only on acceptance; checkout remains authoritative.
- Customers can request back-online notifications for restaurants blocked by closed, paused, closing-soon, or busy checkout states.
- Customers can reuse saved delivery addresses from `/api/profile/delivery-addresses`; duplicate saved-address attempts reuse the existing address, and checkout still validates the final delivery payload and radius server-side.

```mermaid
sequenceDiagram
  participant User
  participant Cart
  participant CheckoutAPI as POST /api/checkout
  participant Mongo
  participant Stripe
  participant QStash
  participant Webhook as POST /api/webhook

  User->>Cart: Click Proceed to Checkout
  Cart->>CheckoutAPI: Send delivery info and cart
  CheckoutAPI->>Mongo: Validate user, restaurant availability, menu items, coupons, capacity
  CheckoutAPI->>Mongo: Check recent unpaid matching checkout fingerprint
  CheckoutAPI->>Mongo: Reserve tracked inventory for unpaid payment window
  CheckoutAPI->>Mongo: Create unpaid order snapshot with reservation metadata
  CheckoutAPI->>Stripe: Create checkout session
  CheckoutAPI->>QStash: Schedule delayed unpaid-order check
  Stripe-->>User: Hosted payment page
  Stripe->>Webhook: checkout.session.completed
  Webhook->>Mongo: Mark order paid
  Webhook->>Mongo: Capture reserved inventory or cancel for refund review if capture fails
  Webhook->>Mongo: Save receipt/email state
```

## Order Lifecycle

Orders move through a controlled status flow.

```mermaid
stateDiagram-v2
  [*] --> placed
  placed --> processing: Restaurant starts kitchen work
  processing --> ready: Restaurant marks ready
  ready --> transportation: Courier accepts, restaurant hands off, courier picks up
  transportation --> delivered: Courier enters delivery PIN
  transportation --> canceled: Failed delivery verified by owner or super admin
  delivered --> completed: Customer confirms
  delivered --> completed: Restaurant admin finalizes
  placed --> canceled: Customer cancels unpaid order
  placed --> canceled: System auto-cancels stale unpaid order
  ready --> canceled: System auto-cancels ready order without courier
  completed --> [*]
  canceled --> [*]
```

Timing fields on `Order` capture the real phase timestamps:

- `processingAt`
- `readyAt`
- `transportationAt`
- `courierDeliveredAt`
- `customerConfirmedDeliveryAt`
- `adminConfirmedDeliveryAt`
- `completedAt`
- `canceledAt`
- `failedDeliveryRequestedAt`
- `failedDeliveryVerifiedAt`

Estimate snapshots are saved on each order:

- `estimatedPreparationMinutes`
- `estimatedDeliveryMinutes`
- `estimatedTotalMinutes`

This lets the order timeline compare expected timing against actual progress.
Active customer order detail pages use `libs/orderDelay.ts` to warn when elapsed time exceeds the saved estimated total plus the grace window. Development-only simulated timeline offsets can feed that warning without changing MongoDB timestamps.

Operational monitoring builds on the same timestamps:

- `/api/orders/queue` returns active paid orders grouped by lifecycle phase.
- `/api/restaurant/operations` returns the restaurant operations overview used by `/admin-dashboard/operations`.
- `/admin-dashboard/operations` summarizes active order stages, kitchen capacity, restaurant open/paused/closing status, courier availability, today revenue, unpaid/canceled counts, quick actions, and orders needing attention.
- `/admin-dashboard/orders` surfaces late-order alerts and links admins to `/admin-dashboard/order-queue`.
- Ready orders without a courier show an admin warning after 15 minutes.
- Pending courier assignments expire after 10 minutes if the courier does not accept or decline; the courier is released and restaurant admins are notified to reassign.
- Accepted, declined, and expired courier assignment attempts are appended to order assignment history so courier reliability metrics remain accurate after reassignments.
- Stale unpaid orders auto-cancel after 30 minutes and show a customer-facing payment countdown; ready orders without a courier auto-cancel after 60 minutes.
- Upstash QStash schedules delayed checks for stale unpaid orders, unanswered courier assignments, and ready orders without a courier so production order maintenance is not dependent only on a later page/API read.
- `/admin-dashboard/system-health` exposes a superadmin-only Order Maintenance Recovery panel that dry-runs stale maintenance candidates and can apply the same idempotent helpers when QStash, Stripe, inventory, or courier maintenance left an order stuck.
- System auto-cancellations mark the order unpaid, store `canceledBy: system`, add `cancellationReason`, notify customer/admins, and write an audit log.
- For stale unpaid orders, system auto-cancellation also tries to expire the open Stripe Checkout session; failures are recorded as audit metadata and do not stop the local cancellation.
- ETA-style notifications reuse estimate snapshots so status changes can include useful preparation or delivery timing.
- `OrderProgressStepper` gives customers and admins a compact visual stage tracker for placed, kitchen, transport, and delivered phases.

## Concurrent Menu Item Editing

Admin PUT/PATCH writes use a separate `MenuItem.editVersion` with an atomic expected-version
filter. Legacy records without it compare as version zero. Inventory reservation/capture writes
do not increment this version, allowing content-only edits while sales continue. The edit form
omits unchanged stock; intentional adjustments additionally compare physical stock and enforce
the current reserved-count ceiling in the same MongoDB write. Tracking changes require zero
reservations. Image selection is local-only. POST/PUT accepts the file with the complete save payload,
uploads after validation, and cleans replaced images only after a successful write. Conflicts clean
unused new uploads without touching the original image. Conflicts preserve the draft until a confirmed reload succeeds. The full contract and
focused test pointers live in `app/api/menu-items/README.md`.

## Delete Protection

Restaurant and menu data can be edited while orders are active, but destructive deletes are blocked when active order records still depend on that data.

- `libs/orderDeletionGuards.ts` centralizes active-order lookup for restaurant and menu item deletion.
- `DELETE /api/menu-items` returns `409` when an active order still references the item snapshot; admins should mark the item unavailable first.
- `DELETE /api/restaurant` returns `409` when the restaurant still has active orders.
- `DELETE /api/profile` also blocks restaurant-owner account deletion when the owned restaurant still has active orders.

## Delivery And Courier Flow

```mermaid
sequenceDiagram
  participant Admin
  participant Courier
  participant Customer
  participant API
  participant Order

  Admin->>API: Mark order ready
  Admin->>API: Assign available courier with optional courier-only note
  Courier->>API: Accept assignment
  Admin->>API: Mark handed to courier
  Courier->>API: Mark picked up
  API->>Order: Set status transportation and transportationAt
  Courier->>API: Share live location
  Customer->>API: View map tracking
  Courier->>Customer: Ask for delivery PIN at handoff
  Courier->>API: Enter PIN and mark delivered
  API->>Order: Set status delivered and courierDeliveredAt
  Customer->>API: Confirm received order
  API->>Order: Set status completed
```

If the customer does not confirm, the restaurant owner can finalize delivery from the admin order detail page.

If the customer is unavailable after at least 30 minutes in transport, the courier can request failed-delivery cancellation. The order remains in `transportation` until the restaurant owner or super admin verifies the cancellation; verification sets the order to `canceled` and releases the courier from `takenOrder`.

Courier delivery views show estimated travel time without tracking total route mileage. Completed delivery history can summarize completed deliveries, accepted assignments, declined assignments, missed assignments, response rate, average response time, average delivery minutes, late deliveries, ratings, and earnings.

### Tracking Privacy And Freshness

`/api/orders/courier-location` authorizes the order customer (ID, with legacy email fallback),
matching restaurant admin, or configured super admin before reading courier data. An accepted
ready/transportation assignment must still match the courier's `takenOrder`; legacy transportation
orders without assignment status remain supported. Handoff, completion and cancellation end tracking,
even though the order retains its courier reference for historical reports. Responses are private/no-store.

`OrderMap` uses `useCourierTracking` with viewer/order-scoped, cancellable TanStack Query requests,
60-second foreground polling and zero inactive cache retention. Location freshness expires after two
minutes. Network failures preserve a labeled last-known point; denied/ended responses clear it.
Geocoding and tracking refresh are independent, so fetching does not remount the map. The own-courier
location endpoint, assignment writes, development simulator and static restaurant map behavior remain separate.

## Support Ticket Flow

Customers and couriers can report a problem from the order or delivery UI. Admins manage tickets in `/admin-dashboard/support-tickets`.

```mermaid
flowchart TD
  Reporter[Customer or Courier] --> Dialog[Report Problem Dialog]
  Dialog --> TicketAPI[POST /api/support-tickets]
  TicketAPI --> Ticket[(SupportTicket)]
  TicketAPI --> Notify[Notification]
  Notify --> Target{Ticket Target}
  Target --> RestaurantOwner[Restaurant Admin]
  Target --> SuperAdmin[Super Admin]
  RestaurantOwner --> Dashboard[Support Ticket Dashboard]
  SuperAdmin --> Dashboard
  Dashboard --> Status[Open / In Review / Resolved / Rejected]
  Dashboard --> Notes[Public Response + Internal Note]
  Dashboard --> Audit[Audit Log]
```

Rules:

- Restaurant support tickets are visible to the restaurant owner for the related restaurant.
- App support tickets route to the super admin.
- Ticket updates are admin-only.
- Reporter-facing response notes are shown in `/my-reports`; internal handling notes stay admin-only.
- Ticket responses use an explicit field allowlist. Only the super admin or the authorized restaurant-support admin receives `internalNote` and `resolvedBy`; a restaurant admin acting as a customer elsewhere receives a reporter-safe creation response.
- Successful ticket responses use `Cache-Control: private, no-store`. Privacy filtering applies to GET, POST, and PATCH JSON, not just the visible UI, and does not change stored ticket history.
- `/my-reports` requests `scope=mine`, which constrains every role to its authenticated reporter ID and always uses the public response fields. Default admin management reads remain restaurant/platform-scoped; personal reads never grant update access.
- Rejected tickets require a reporter-facing response note so the user understands why no further action is being taken.
- Admin ticket updates write audit logs for operational history.

## Notifications And Messaging

Notifications are stored in MongoDB and loaded through `NotificationsContext`. Notification routing is role-aware through `libs/notificationClient.ts`.

The provider's 12-row summary and `useNotificationInbox`'s 15-row cursor pages share a viewer-scoped
query-key prefix. Filters are applied server-side before pagination; a separate recipient-scoped
aggregation supplies global Total/Unread/Read counts. Cursor sorting uses `createdAt` and `_id` to
handle ties. SSE, foreground polling, and read mutations revalidate active queries under the same
viewer without resetting loaded pages. Account changes cancel/remove the old queries.

Optimistic read state is a pending operation over current rows, not a snapshot that can overwrite
new arrivals on rollback. Counters remain authoritative server values. Bulk read uses the GET
request-start `readBefore` cutoff and updates only older recipient-owned rows; it includes unloaded
pages and other filters but leaves arrivals at/after the cutoff unread. JSON row/count reads are
not a database transaction snapshot. See `app/api/notifications/README.md` for the exact contract.

Important notification examples include order placement, payment, order status changes, ETA-style phase updates, courier assignment, support ticket creation, late active-order warnings, and delivery completion prompts.

Failed-delivery review notifications are admin-facing operational items and resolve to `/admin-dashboard/orders/[id]`; customer order notifications continue to resolve to customer order pages.

Restaurant availability notifications are customer-facing and resolve to `/restaurants/[id]`. Waiting requests are stored in `restaurant_availability_requests` and marked notified after the restaurant can accept orders again.

Messages are app-native conversations, not open public chat. The allowed role combinations are enforced in `libs/messages.ts`.

Important messaging rules:

- Customer-to-customer chat is blocked.
- Customer conversations are tied to allowed order contacts.
- Couriers can message admins.
- Admins can message approved contacts.
- Conversations and messages are persisted in MongoDB.
- Thread history uses authorized 50-message cursor windows ordered by `createdAt, _id`; older
  windows skip inbox/contact queries. TanStack infinite queries revalidate only loaded pages,
  with viewer/participant/order/context-scoped keys and cancellable reads.
- A sender-scoped optional client UUID plus a partial unique MongoDB index deduplicates retries,
  including concurrent first sends. Preview/SSE follow-ups happen after message persistence.
- Viewport-aware read batches do not mark unloaded history as seen. Thread-local drafts/outgoing
  bubbles and scroll anchors belong to one conversation identity, not the entire app.
  See `app/api/messages/README.md` for index deployment and legacy-client behavior.

## Realtime Updates

The app uses SSE for lightweight server-to-browser updates. It does not require new npm packages, extra environment variables, or a third-party realtime service.

SSE endpoints:

- `/api/messages/stream`: emits message-created, message-updated, hidden, and read events for the signed-in participant.
- `/api/notifications/stream`: emits notification-created and read-state events for the signed-in recipient.

```mermaid
sequenceDiagram
  participant Browser
  participant Stream as SSE Stream
  participant API
  participant Mongo

  Browser->>Stream: EventSource connection
  API->>Mongo: Create notification/message
  API->>Stream: Emit in-memory event
  Stream-->>Browser: Push event for matching user
  Browser->>API: Refresh existing JSON endpoint
  API->>Mongo: Read source of truth
```

SSE is used as an instant refresh signal, while MongoDB remains the source of truth. Shared profile data, favorite IDs/lists, public restaurant discovery/detail/menu views, notification/message sound settings, message inbox/thread views, and global message/notification unread state are cached through TanStack Query and refreshed by invalidating shared keys from `libs/queryKeys.ts`.

Existing polling stays as fallback on notifications, messages, order details, admin order list/queue, and courier active delivery screens. When an SSE stream drops, active TanStack Query observers continue to poll their existing JSON endpoints.

## Media, Email, AI, And Maps

- Cloudinary stores uploaded user, restaurant, and menu item media.
- Resend and React Email send transactional auth and purchase receipt emails.
- OpenAI generates menu item descriptions through a server-only API route.
- Upstash QStash calls verified server-only API routes later for delayed order maintenance.
- Leaflet renders restaurant, customer, and courier map views.

## Observability

Sentry is configured for browser, Node.js server, and edge runtimes.

- `instrumentation-client.ts`: browser errors, tracing, route transitions, and privacy-masked Session Replay.
- `sentry.server.config.ts`: server/API/App Router runtime errors and traces.
- `sentry.edge.config.ts`: edge runtime errors and traces.
- `instrumentation.ts`: loads the correct runtime config and exports `onRequestError`.
- `app/global-error.tsx`: captures root App Router render errors that Next.js catches before global handlers.

Production source maps are uploaded through `withSentryConfig` in `next.config.ts` when `SENTRY_AUTH_TOKEN` is available during build. Keep `SENTRY_AUTH_TOKEN` secret; `NEXT_PUBLIC_SENTRY_DSN` is intentionally public for browser events.

Vercel Web Analytics is mounted in `app/layout.tsx` through `@vercel/analytics/next`. Vercel Speed Insights is mounted through `@vercel/speed-insights/next` for real-user Web Vitals and route performance. Analytics tracks traffic, Speed Insights tracks performance, and Sentry remains responsible for errors, traces, and replay debugging.

## Restaurant Reports

Restaurant owners can open `/admin-dashboard/restaurant-reports` to generate daily, weekly, and monthly summaries from existing order data.

Reports include:

- order counts by paid, unpaid, completed, canceled, and active state
- gross paid revenue, net revenue, canceled value, average order value, tax, delivery fees, coupon discounts, and loyalty discounts
- payment, completion, and cancellation percentages
- top sold menu items for the selected period

Empty periods return zeros for counts, money, and percentages. The PDF download button is disabled in the UI for empty periods, and the PDF API also rejects empty exports.

## Date Formatting

MongoDB remains the source of truth for timestamp fields as `Date` values. API routes should serialize date fields as ISO strings or raw date values, and UI/email/PDF layers should format those values through `libs/dateFormat.ts`.

User-facing dates use `dd/MM/yyyy`. User-facing date-time values use `dd/MM/yyyy HH:mm`.

## Testing Strategy

The project uses Vitest.

- Unit and route tests live in `__tests__/`.
- Database-backed e2e tests live in `e2e/`.
- Shared test fixtures and mocks live in `mocks/`.

Recommended commands:

```bash
npm run lint
npm run test
npm run test:api
npm run test:libs
npm run test:file -- __tests__/api/checkout.route.test.ts
npm run test:e2e
```

For risky areas, prefer focused route tests first:

- auth and role guards
- checkout and Stripe webhook behavior
- stale order maintenance recovery
- restaurant availability, best coupon suggestion, and reorder validation
- order lifecycle and delivery confirmation
- support ticket authorization
- courier assignment, location updates, delivery metrics, and earnings summaries

## Documentation And AI Guidance

The repository keeps documentation close to code changes so future contributors and AI tools share the same mental model.

- Update this file when a change affects system architecture, data models, lifecycle diagrams, integration boundaries, background jobs, realtime behavior, or cross-module data flow.
- Update `DESCRIPTION.md` when role behavior or business rules change.
- Update `README.md` when setup, packages, environment variables, public routes, or high-level capabilities change.
- Update `TESTING.md`, `__tests__/README.md`, or `e2e/README.md` when test commands, fixtures, coverage areas, or test layers change.
- Keep `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.claude/project-instructions.md`, `.gemini/project-instructions.md`, `.cursor/rules/project-conventions.mdc`, and `.windsurf/rules/project-conventions.md` aligned when workflow-critical instructions change.
- Avoid adding new AI-tool folders unless the project actually uses that tool.
