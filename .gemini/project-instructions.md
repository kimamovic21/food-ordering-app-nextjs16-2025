# Project Instructions For Gemini Workflows

## Stack Profile

- Next.js 16 App Router, React 19, TypeScript
- Tailwind CSS 4 and shadcn/ui components
- MongoDB via Mongoose (`models/`)
- NextAuth auth flows (`libs/authOptions.ts`, `app/api/auth/**`)
- TanStack Query client data cache for cache/refetch/invalidation flows
- TanStack Table data-table UX through `components/shared/TanStackDataTable.tsx`
- nuqs URL state for shareable filters/search/sort/pagination
- cmdk for command palette and searchable action-menu patterns
- react-error-boundary for localized client component fallbacks
- Vercel Web Analytics for production traffic insights and Vercel Speed Insights for real-user performance metrics
- Stripe payments (`app/api/checkout/**`, `app/api/payment-link/**`, `app/api/webhook/**`)
- Resend email integration (`libs/sendPurchaseReceiptEmail.tsx`)
- Upstash Redis rate limiting (`libs/rateLimit.ts`)
- Upstash QStash delayed order-maintenance jobs (`libs/qstash.ts`, `app/api/qstash/**`), including unanswered courier assignment timeouts
- Courier assignment history tracks accepted, declined, and expired attempts for reliability stats.
- date-fns and @date-fns/tz date formatting (`libs/dateFormat.ts`)
- currency.js money helpers (`libs/money.ts`) and libphonenumber-js phone helpers (`libs/phone.ts`)
- Order operations: saved delivery addresses, pre-cart restaurant ordering checks, active order quick access, best coupon suggestion, reorder validation, restaurant accepting-order checks, operations overview, preparation/delivery estimates, order delay warnings, delivery PIN handoff, ETA-style notifications, customer/admin completion, support tickets, and late-order alerts

## Coding Expectations

- Use incremental commits and low-risk changes.
- Before implementing a new feature or non-trivial app logic, create or switch to a dedicated local feature branch from `main` unless the user explicitly asks to work on the current branch.
- Respect existing code organization and naming patterns.
- Reuse business logic from `libs/` and existing contexts.
- Before editing a non-trivial workflow, read `FEATURE_WORKFLOW_INDEX.md` to find the relevant docs, source files, models, and focused tests. Before editing a feature folder, read the nearest generated `README.md`, including its `Packages And Services Used` section when integrations are involved. Before editing an API route, read the adjacent API `README.md` and then `route.ts`. Before changing root tooling/config, read `ROOT_CONFIGURATION_GUIDE.md`. Before changing production-facing checkout, deployment, env, Stripe, QStash, Cloudinary, Resend, Sentry, or incident-response behavior, read `OPERATIONS_RUNBOOK.md`.
- Keep reusable domain, DTO, and API response types in `types/`; use lowercase feature filenames and PascalCase exported names. Keep one-off component props colocated with the component.
- Use TanStack Query for client-side server state that benefits from cache, refetch, invalidation, optimistic updates, or polling. Keep message inbox/thread views, favorite ID/list views, and shared keys in `libs/queryKeys.ts`.
- Use TanStack Table for larger list UIs that need search, sorting, pagination, or column visibility. Use simple mode without toolbar/pagination for small read-only detail tables such as order items. Keep mutations and row actions in the owning screen component.
- `NuqsAdapter` is mounted in `app/layout.tsx`; use `nuqs` for URL-backed filters, sorting, search, selected ticket links, report periods, and pagination when the state should survive refresh/share.
- `components/shared/AppCommandPalette.tsx` uses `cmdk`; add important new routes/actions there when adding major navigation surfaces.
- `components/shared/AppErrorBoundary.tsx` uses `react-error-boundary` and reports caught client render errors to Sentry; keep it for client recovery, not API validation.
- Store timestamps as MongoDB `Date` values, return ISO/raw date fields from APIs, and format user-facing dates through `libs/dateFormat.ts`.
- Use `libs/money.ts` for business money calculations and `libs/phone.ts` before saving phone numbers.
- Saved customer delivery addresses live on `User.deliveryAddresses`, are capped at five, require complete delivery fields plus confirmed latitude/longitude, dedupe duplicate saves by normalized address/phone/coordinates, and should be loaded/mutated through `/api/profile/delivery-addresses`.
- Keep strong typing and avoid implicit any.

## Risk Controls

- Never leak server secrets into client bundles.
- Keep role checks intact for admin, courier, and user routes.
- Keep checkout accepting-order checks in place before Stripe sessions are created: working hours, the 60-minute-before-closing cutoff, pause state, blocked dates, delivery radius, active kitchen capacity, courier delivery readiness, item availability, coupons, and loyalty.
- Restaurant schedules must use `APP_TIME_ZONE` (Europe/Sarajevo) through `restaurantAvailability` and shared `restaurantSchedule` validation. Blocked dates are UTC-midnight calendar keys, not local instants. Preserve the exact 60-minute cutoff, reject unsupported overnight windows, and test with `npm run test:restaurant-hours`. See `ARCHITECTURE.md` -> Restaurant Calendar Contract.
- Public add-to-cart surfaces should prefetch visible restaurant ordering status where possible, check `/api/restaurants/[id]/ordering-status` before changing the cart, and still keep checkout as the server-authoritative source of truth.
- Preserve checkout duplicate protection: recent identical unpaid `placed` attempts use `checkoutFingerprint` and should reuse or recover the existing Stripe Checkout session.
- Cart validation should keep unavailable/deleted/invalid items as hard checkout blockers, while price changes stay non-blocking and should be shown clearly before checkout.
- Active customer order quick access should use `/api/my-orders/active`, apply stale-order maintenance before returning data, and stay customer-only.
- Restaurant operations overview should use `/api/restaurant/operations` and `/admin-dashboard/operations` for active stage counts, kitchen capacity, restaurant status, courier availability, today revenue, unpaid/canceled counts, quick actions, and urgent order attention items.
- Order delay warnings should use `libs/orderDelay.ts` and compare elapsed active time against the saved estimated total plus the grace window; development time offsets can affect the warning without changing MongoDB timestamps.
- Do not delete restaurants, restaurant-owner accounts, or menu items while active orders still depend on them; use `libs/orderDeletionGuards.ts` and return `409` with clear guidance.
- Menu item admin writes must use the `editVersion` precondition in `libs/menuItemEdit.ts`; never send unchanged stock or lower it below reservations. Image selection is local-only; upload the file with the complete Save/Update request and clean the old image only after a successful guarded save. See `app/api/menu-items/README.md`.
- Do not change Cloudinary image upload, replacement, deletion, cleanup, or other image-manipulation behavior without the user's explicit approval for that change. A general request to improve the app is not approval. Use mocked service calls for tests; do not upload or delete real Cloudinary assets without explicit permission.
- Run only the smallest relevant feature/test-file set for the changed behavior (for menu item editing, `npm run test:menu-items`). Do not automatically run the full unit or e2e suite, including before merge; obtain the user's explicit request or approval first. If shared contracts need wider coverage, explain which additional tests are relevant. Keep test output concise and report exactly what ran; see `TESTING.md`.
- Super-admin user deletion must use the guarded cascade helper, keep historical orders, block active customer/courier/restaurant orders, clean related Cloudinary media and restaurant/menu/coupon/review/availability/favorite data, and anonymize support-ticket reporter identity rather than deleting ticket history.
- Preserve stale unpaid auto-cancel protection: system cancellation should try to expire the open Stripe Checkout session and audit the result without blocking local order cancellation; customer order screens should show the same 30-minute payment-expiry window.
- Preserve customer manual cancel protection: unpaid `placed` order cancellation should use the same Stripe Checkout expiration helper and audit metadata.
- Treat best coupon suggestions as UI help only; checkout must revalidate coupons server-side.
- Reorder must rebuild current menu data, skip unrecoverable lines, reject mixed restaurants, and share stock/per-item limits across sizes. Use `useReorderCart` and await `CartProvider.replaceCart` confirmation before replacing a nonempty cart; rebuild usual-order previews on click. See `app/my-orders/README.md`.
- Keep delivery completion double-confirmed with courier PIN handoff followed by customer/admin finalization.
- Order-based courier tracking must stay private to the order customer, matching restaurant admin, or super admin, and stop at handoff/cancellation. Preserve active-assignment checks, viewer/order-scoped queries, and stale-location labels; see `app/api/orders/courier-location/README.md`. Verify with `npm run test:courier-tracking`.
- For message history/sending changes, read `app/messages/README.md` and `app/api/messages/README.md`. Preserve authorized cursor windows, sender-scoped retry UUIDs, conversation/account-scoped state, and viewport-aware read receipts. Verify with `npm run test:messages`, not the full suite.
- For notification inbox/read-state changes, read `app/notifications/README.md` and `app/api/notifications/README.md`. Preserve server-authoritative global counts, viewer-scoped summary/inbox queries, date/ID cursor pages, optimistic rollback, and the server-time bulk-read cutoff protecting new arrivals. Verify with `npm run test:notifications`, not the full suite.
- For profile, saved-address or favorites client changes, read `ARCHITECTURE.md` -> Account Switch Privacy. Keep viewer-scoped keys, initiating-account mutation guards and private form resets; preserve device-local cart items and same-account drafts. Verify with `npm run test:account-privacy`, not the full suite.
- For restaurant reviews, read `FEATURE_WORKFLOW_INDEX.md` -> Restaurant Reviews and both review API/UI READMEs. Preserve global rating summaries independent of filters/pages, date/ID cursors, private viewer-scoped caches, and paid/completed-order eligibility. Verify with `npm run test:reviews`, not the full suite.
- Keep support tickets scoped between restaurant support and app support.
- Keep ETA-style notifications and late active-order alerts aligned with order timeline state; failed-delivery review notifications should route restaurant admins to `/admin-dashboard/orders/[id]`.
- Keep QStash delayed job handlers server-only, signature-verified, idempotent, and fail-open around user-facing checkout/order status flows.
- Keep SSE realtime updates role-scoped and fallback-friendly; streams should signal clients to refresh existing source-of-truth JSON endpoints.
- Prefer invalidating TanStack Query keys from SSE handlers instead of manually duplicating cached server state.
- Keep Sentry instrumentation files and env vars aligned; `SENTRY_AUTH_TOKEN` is secret and only for source map uploads during builds. Session Replay should stay disabled in development and only run in production for sampled error sessions.
- Preserve Upstash Redis rate limits on credentials login, register, forgot password, resend verification, checkout, support ticket creation, and AI menu description generation.
- Keep webhook logic idempotent and safe on retries.
- Ask before schema-level changes or backfills that may impact production data.

## Validation Workflow

- Execute `npm run lint` for meaningful code edits.
- Execute the relevant auth/API test files or focused feature command for behavior changes; full-suite runs require explicit user approval.
- Execute `npm run test:qstash` when changing delayed order-maintenance scheduling, courier assignment timeout logic, or the QStash receiver route.
- Update `example.env` if any env contract changes.
- Update top-level docs when adding major features or integrations.

## Documentation Done Criteria

- For non-trivial changes, decide whether docs need an update before finalizing the task.
- Update `README.md` for setup, package, env var, route, or high-level feature changes.
- Update `DESCRIPTION.md` for user/admin/courier behavior, business rules, support, messaging, checkout, order, restaurant, review, loyalty, or reporting changes.
- Update `ARCHITECTURE.md` for system design, model, integration, background job, realtime, data-flow, or lifecycle changes.
- Update `FEATURE_WORKFLOW_INDEX.md` when feature ownership, source routing, focused test commands, or high-risk workflow entry points change.
- Update `OPERATIONS_RUNBOOK.md` for production/deployment troubleshooting, env ownership, incident response, or Stripe/QStash/Cloudinary/Resend/Sentry operational changes.
- Update `TESTING.md`, `__tests__/README.md`, or `e2e/README.md` when commands, coverage strategy, fixtures, or test layers change.
- Keep `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.claude/project-instructions.md`, `.gemini/project-instructions.md`, `.cursor/rules/project-conventions.mdc`, and `.windsurf/rules/project-conventions.md` aligned when workflow-critical guidance changes.
- For every meaningful code/docs change that will become a commit, add the commit title/name to `documentation.txt` so the project work log stays aligned with the git history.
- Use `.github/pull_request_template.md` as the final merge checklist for validation and docs ownership.
- Do not create config folders for AI tools that are not actively used in this repository.
- Mention docs updates, or explain why none were needed, in the final response.

## Test Workflow

- Test runner: Vitest.
- Test folders: `__tests__/` for unit tests, `mocks/` for fixtures, `e2e/` for real-flow tests.
- Single-file execution: `npm run test:file -- <path>`.
- Use `__tests__/utils/testFactories.ts` for generated fixtures and `__tests__/utils/mongoMemoryServer.ts` for isolated Mongo integration tests when needed.
- Prefer behavior-focused tests that cover success and failure paths.
- For order-flow work, cover checkout validation, coupon suggestion, restaurant availability, notification copy, courier summaries, and lifecycle transitions.
- Use `npm run test:e2e` for register/login and other real DB flow validation.
