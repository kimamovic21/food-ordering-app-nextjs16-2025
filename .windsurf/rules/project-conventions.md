---
trigger: model_decision
description: Project rules for this Next.js food ordering app. Use when editing TypeScript, API routes, auth, payments, email, courier, and docs.
---

# Food Order App

## Project Conventions

- Stack: Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4, MongoDB (Mongoose), NextAuth, Stripe, Cloudinary, Leaflet, Resend, Upstash Redis, Upstash QStash, TanStack Query, TanStack Table, nuqs, cmdk, Sentry, and Vercel Analytics/Speed Insights.
- Keep changes small and incremental.
- Before implementing a new feature or non-trivial app logic, create or switch to a dedicated local feature branch from `main` unless the user explicitly asks to work on the current branch.
- Follow existing patterns in app/, libs/, models/, components/, contexts/, and types/.
- Before editing a non-trivial workflow, read `FEATURE_WORKFLOW_INDEX.md` to find the relevant docs, source files, models, and focused tests. Before editing a feature folder, read the nearest generated `README.md`, including its `Packages And Services Used` section when integrations are involved. Before editing an API route, read the adjacent API `README.md` and then `route.ts`. Before changing root tooling/config, read `ROOT_CONFIGURATION_GUIDE.md`. Before changing production-facing checkout, deployment, env, Stripe, QStash, Cloudinary, Resend, Sentry, or incident-response behavior, read `OPERATIONS_RUNBOOK.md`.
- Prefer TypeScript-safe code and avoid implicit any.
- Do not add new dependencies unless explicitly requested.
- Keep reusable domain, DTO, and API response types in `types/`.

## Backend And Security Rules

- Never expose server secrets in client code.
- Keep Stripe, Cloudinary, and Resend credentials in server-side code only.
- Validate API inputs and keep response shapes stable unless a change is requested.
- Preserve role checks for admin, courier, and user flows.
- Saved customer delivery addresses live on `User.deliveryAddresses`, are capped at five, require complete delivery fields plus confirmed latitude/longitude, dedupe duplicate saves by normalized address/phone/coordinates, and should be loaded/mutated through `/api/profile/delivery-addresses`.
- Preserve checkout checks before Stripe session creation: working hours, 60-minute closing-soon cutoff, pause state, blocked dates, delivery radius, active kitchen capacity, courier delivery readiness, item availability, coupons, loyalty, and duplicate unpaid checkout recovery.
- Restaurant schedules must use `APP_TIME_ZONE` (Europe/Sarajevo) through `restaurantAvailability` and shared `restaurantSchedule` validation. Blocked dates are UTC-midnight calendar keys, not local instants. Preserve the exact 60-minute cutoff, reject unsupported overnight windows, and test with `npm run test:restaurant-hours`. See `ARCHITECTURE.md` -> Restaurant Calendar Contract.
- Cart validation should keep unavailable/deleted/invalid items as hard checkout blockers, while price changes stay non-blocking and should be shown clearly before checkout.
- Reorder must rebuild current menu data, skip unrecoverable lines, reject mixed restaurants, and share stock/per-item limits across sizes. Use `useReorderCart` and await `CartProvider.replaceCart` confirmation before replacing a nonempty cart; rebuild usual-order previews on click. See `app/my-orders/README.md`.
- Public add-to-cart surfaces should prefetch visible restaurant ordering status where possible, check `/api/restaurants/[id]/ordering-status` before changing the cart, and still keep checkout as the server-authoritative source of truth.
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
- Preserve delivery double confirmation with courier PIN handoff followed by customer/admin completion.
- Order-based courier tracking must stay private to the order customer, matching restaurant admin, or super admin, and stop at handoff/cancellation. Preserve active-assignment checks, viewer/order-scoped queries, and stale-location labels; see `app/api/orders/courier-location/README.md`. Verify with `npm run test:courier-tracking`.
- For message history/sending changes, read `app/messages/README.md` and `app/api/messages/README.md`. Preserve authorized cursor windows, sender-scoped retry UUIDs, conversation/account-scoped state, and viewport-aware read receipts. Verify with `npm run test:messages`, not the full suite.
- For notification inbox/read-state changes, read `app/notifications/README.md` and `app/api/notifications/README.md`. Preserve server-authoritative global counts, viewer-scoped summary/inbox queries, date/ID cursor pages, optimistic rollback, and the server-time bulk-read cutoff protecting new arrivals. Verify with `npm run test:notifications`, not the full suite.
- For profile, saved-address or favorites client changes, read `ARCHITECTURE.md` -> Account Switch Privacy. Keep viewer-scoped keys, initiating-account mutation guards and private form resets; preserve device-local cart items and same-account drafts. Verify with `npm run test:account-privacy`, not the full suite.
- For restaurant reviews, read `FEATURE_WORKFLOW_INDEX.md` -> Restaurant Reviews and both review API/UI READMEs. Preserve global rating summaries independent of filters/pages, date/ID cursors, private viewer-scoped caches, and paid/completed-order eligibility. Verify with `npm run test:reviews`, not the full suite.
- Preserve courier assignment timeout and history logic for accepted, declined, and expired attempts.
- Preserve QStash delayed order-maintenance scheduling and signature verification.
- Preserve Upstash Redis rate limits on sensitive auth, checkout, support, and AI routes.
- Keep support tickets scoped between restaurant support and app support.
- Keep Stripe webhook handling idempotent.
- Preserve QStash delayed order-maintenance checks for unpaid orders, courier assignment timeouts, and ready orders without a courier.

## Code Areas To Treat Carefully

- Auth: libs/authOptions.ts and app/api/auth
- Payments: app/api/checkout, app/api/payment-link, app/api/webhook
- Email: libs/sendPurchaseReceiptEmail.tsx and components/resend
- Courier: app/my-delivery, app/my-deliveries, app/api/my-delivery, app/api/my-deliveries
- Order operations: app/api/orders, app/api/support-tickets, components/shared/OrderPhaseTimeline.tsx

## Validation And Documentation

- Run lint after meaningful edits: npm run lint
- If env usage changes, update example.env.
- For major feature additions, update README.md and AGENTS.md.
- Treat docs updates as part of feature completion. Update DESCRIPTION.md for role/business-rule changes, ARCHITECTURE.md for system/data-flow/model/integration changes, and TESTING.md, **tests**/README.md, or e2e/README.md for test workflow changes.
- Keep AGENTS.md, CLAUDE.md, GEMINI.md, .claude/project-instructions.md, .gemini/project-instructions.md, .cursor/rules/project-conventions.mdc, and .windsurf/rules/project-conventions.md aligned when workflow-critical guidance changes.
- For every meaningful code/docs change that will become a commit, add the commit title/name to documentation.txt so the project work log stays aligned with the git history.
- Use .github/pull_request_template.md as the final merge checklist for validation and docs ownership.
- Do not add new AI-tool config folders unless that tool is actively used in this repository.
- Final summaries for meaningful changes should mention whether docs were updated or why no docs update was needed.
