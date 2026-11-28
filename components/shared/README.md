# Component Folder: shared

> Enhanced component-folder documentation. Keep this file aligned with reusable component responsibilities.

## Purpose

Cross-feature components used throughout public, customer, admin, courier, and messaging/order flows.

## What To Know Before Editing

- Components here are shared, so small visual/prop changes can affect many routes.
- Prefer preserving existing prop names and accessibility behavior unless a task explicitly changes the contract.
- If a component is used in checkout, auth, messaging, order, or admin flows, run focused tests for the affected workflow.

## Private Account State

`TanStackQueryProvider` mounts `AccountCacheBoundary` below the NextAuth session provider.
The boundary cancels/removes previous-viewer profile, favorite and personal review queries without
clearing public restaurant/review caches or remounting `CartProvider`. `FavoriteToggleButton` has a viewer-keyed inner
component, owner-scoped optimistic IDs and guarded async completion. It waits for server success
before removing a list card so that its own mutation can finish. Read `ARCHITECTURE.md` ->
Account Switch Privacy and run `npm run test:account-privacy` when changing these contracts.

## Review Lists And Ratings

`ReviewList` shares loading, empty, background-update, loaded/total count and retry/load-more states
between personal and public restaurant reviews. `ReviewRatingSummary` renders the API's global
average and five rating buckets; never derive this summary from visible/filtered cards. `HeartRating`
rounds star artwork to half stars, but its numeric label uses the real clamped one-decimal rating.
`ReviewCard` retains shared timestamps via `libs/dateFormat.ts`. Read the review API/UI READMEs and
run `npm run test:reviews` before changing these contracts.

## Order Map Tracking

`OrderMap.tsx` is shared by customer/admin order details and courier delivery screens. It uses
`hooks/useCourierTracking.ts` with TanStack Query, not a second manual polling loop. Supply
`orderId` for customer/admin tracking; omit it only for the courier's own location endpoint.
`shouldFetchCourier={false}` preserves static restaurant maps without tracking requests or controls.

- The status band shows recent/stale/unknown readings, last update time, waiting/ended/access states,
  and an accessible icon-only refresh button. The freshness threshold is two minutes.
- Transient network/server failures preserve the existing map with a labeled last-known pin;
  denied/ended/null-location responses remove the courier pin. An old point is never labeled live.
- Query keys include the viewer and order, requests consume an AbortSignal, and inactive location
  queries have zero retention. Order/account changes must not reuse previous coordinates.
- Geocoding has its own effect. Background refresh must not geocode again, replace the map with a
  skeleton, or recenter it when coordinates are unchanged. Status text is outside map overlays.
- `refetchCourierLocation()` remains available to the existing development simulator.
- See `app/api/orders/courier-location/README.md` for the server-authoritative privacy rules.
  Run `npm run test:courier-tracking` for this workflow, not the entire test suite.

## Message Center

`MessagesCenter.tsx` owns the shared inbox/thread UI. Its inner component is keyed by viewer,
participant, order, and context so drafts/dialogs cannot cross recipients. History uses TanStack
infinite queries with 50-message cursor windows; contact-search refreshes within the same identity
retain the composer and focus. `useMessageThreadScroll` owns reading anchors, new-message jumps,
and visible unread IDs. `mergeThreadMessages` merges pages and outgoing UUIDs without duplicates.

Failed bubbles retain their original retry UUID/text and do not overwrite the next draft.
Never clear the whole outgoing queue merely because polling returned; remove only confirmed
messages. Keep pagination fetches separate from contact pagination and honor AbortSignals.
See `app/messages/README.md` and `app/api/messages/README.md`; verify with `npm run test:messages`.

## Notification Inbox And Bell

`NotificationsCenter.tsx` renders global inbox counters, URL-backed status/category filters,
cursor pagination, read/unread actions, and retry states. `NotificationBell.tsx` uses the same
`NotificationsContext` for global unread counts and mutations. Do not derive totals from either
surface's limited loaded rows or maintain a second independent read-state store.

The provider owns a pending-operation overlay with rollback/reconciliation on failure, viewer-scoped
query invalidation, SSE, and arrival sounds. `useNotificationInbox` retains loaded cursor pages;
new account/filter queries do not reuse previous-account/filter placeholder rows. Bulk read must
send the server's `readBefore` boundary so new arrivals are protected. Details navigation must not
wait for a slow read request. See `app/notifications/README.md` and `app/api/notifications/README.md`;
verify with `npm run test:notifications`.

## Components And Responsibilities

- `components/shared/ActiveOrderQuickAccess.tsx`: exports `fetchActiveOrder`, `ActiveOrderQuickAccess`; client-side behavior; calls `/api/my-orders/active`; key imports `@/libs/orderDelay`, `@/libs/queryKeys`, `@/libs/utils`, `@/types/order`
- `components/shared/AppCommandPalette.tsx`: exports `AppCommandPalette`, `handleKeyDown`, `handleOpen`, `handleSelect`; client-side behavior; key imports `@/hooks/useProfile`, `@/libs/commandPalette`
- `components/shared/AppErrorBoundary.tsx`: exports `AppErrorFallback`, `AppErrorBoundary`; client-side behavior; key imports `@/components/ui/button`
- `components/shared/CommandPaletteTrigger.tsx`: exports `CommandPaletteTrigger`, `handleClick`; client-side behavior; key imports `@/libs/commandPalette`, `@/libs/utils`
- `components/shared/CourierEarningsPanel.tsx`: exports `getInitials`, `CourierEarningsPanel`, `fetchEarnings`, `json`; client-side behavior; key imports `@/components/ui/avatar`, `@/components/ui/badge`, `@/components/ui/card`, `@/components/ui/chart`, `@/components/ui/skeleton`, `@/libs/dateFormat`
- `components/shared/FavoriteToggleButton.tsx`: exports `getFavoriteBody`, `setFavoriteIds`, `updateFavoritesCache`, `removeFavoriteListItem`, `FavoriteToggleButton`, `handleToggle`; client-side behavior; key imports `@/components/shared/SonnerToastComponent`, `@/components/ui/button`, `@/hooks/useFavorites`, `@/libs/queryKeys`, `@/types/favorites`
- `components/shared/Footer.tsx`: exports `Footer`
- `components/shared/Header.tsx`: exports `Header`, `isCourier`, `isAdmin`, `handleLogout`; client-side behavior; key imports `@/components/shared/SonnerToastComponent`, `@/components/ui/avatar`, `@/components/ui/button`, `@/components/ui/dropdown-menu`, `@/contexts/CartContext`, `@/hooks/useProfile`
- `components/shared/HeaderSkeletons.tsx`: exports `MenuLinkSkeleton`, `AboutLinkSkeleton`, `ContactLinkSkeleton`, `MyOrdersLinkSkeleton`, `ReviewsLinkSkeleton`, `CategoriesLinkSkeleton`, `MenuItemsLinkSkeleton`, `UsersLinkSkeleton`, `CouriersLinkSkeleton`, `MyDeliveryLinkSkeleton`, `OrdersLinkSkeleton`, `StatisticsLinkSkeleton`, `ModeToggleSkeleton`, `CartIconSkeleton`, `UserNameSkeleton`, `LogoutButtonSkeleton`; key imports `@/components/ui/skeleton`
- `components/shared/HeartRating.tsx`: exports `clamp`, `toHalfStep`, `HeartRating`
- `components/shared/LayoutWrapper.tsx`: exports `LayoutWrapper`; client-side behavior
- `components/shared/MessageBell.tsx`: exports `MessageBell`; client-side behavior; key imports `@/contexts/MessagesContext`
- `components/shared/MessagesCenter.tsx`: exports `buildMessagesCenterUrl`, `fetchMessagesCenter`, `formatDate`, `formatShortDate`, `getInitials`, `getContactId`, `MessagesLoadingSkeleton`, `MessagesCenter`, `handleLoadMoreContacts`, `handleSendMessage`, `handleEditMessage`, `handleDeleteMessage`, `handleSaveEdit`, `handleHideConversation`; client-side behavior; calls `/api/messages`; key imports `@/components/shared/SonnerToastComponent`, `@/components/ui/alert-dialog`, `@/components/ui/avatar`, `@/components/ui/badge`, `@/components/ui/button`, `@/components/ui/card`
- `components/shared/NotificationBell.tsx`: exports `timeAgo`, `NotificationBell`, `handleNotificationClick`, `handleMarkAllAsRead`; client-side behavior; key imports `@/components/ui/dropdown-menu`, `@/contexts/NotificationsContext`, `@/hooks/useProfile`, `@/libs/notificationClient`
- `components/shared/NotificationsCenter.tsx`: default `NotificationsCenter`; account-specific filtered inbox, global counters, optimistic row state, cursor pagination, and role-aware details navigation through the shared provider/hook.
- `components/shared/OrderActivityLog.tsx`: exports `hasReachedStatus`, `hasCourierAssigned`, `getCompletionDescription`, `getCancellationDescription`, `buildOrderActivityEvents`, `OrderActivityLog`; key imports `@/components/ui/badge`, `@/components/ui/card`, `@/libs/dateFormat`, `@/libs/utils`, `@/types/common`, `@/types/order`
- `components/shared/OrderDelayNotice.tsx`: exports `OrderDelayNotice`; client-side behavior; key imports `@/components/ui/card`, `@/libs/orderDelay`, `@/types/order`
- `components/shared/OrderElapsedTime.tsx`: client-side behavior; key imports `@/libs/useOrderElapsedTime`
- `components/shared/OrderItemsDataTable.tsx`: exports `alignNumericColumns`, `OrderItemsDataTable`; client-side behavior; shows read-only order item rows and optional item notes under product names; key imports `@/components/shared/TanStackDataTable`, `@/types/cart`
- `components/shared/OrderMap.tsx`: default `OrderMap` component and `OrderMapHandle` ref type; private courier tracking, freshness/status UI, and static delivery/restaurant location maps.
- `components/shared/OrderPhaseTimeline.tsx`: exports `formatDuration`, `formatEstimate`, `getCurrentCheckpointIndex`, `OrderPhaseTimeline`; client-side behavior; key imports `@/components/ui/badge`, `@/components/ui/card`, `@/libs/devOrderTimeSimulator`, `@/libs/useOrderElapsedTime`, `@/libs/utils`, `@/types/order-timeline`
- `components/shared/OrderProgressStepper.tsx`: exports `getCurrentStepIndex`, `OrderProgressStepper`; key imports `@/libs/utils`
- `components/shared/PaymentExpiryCountdown.tsx`: exports `PaymentExpiryCountdown`; client-side behavior; key imports `@/components/ui/badge`, `@/libs/dateFormat`, `@/libs/paymentExpiry`, `@/libs/utils`, `@/types/order`
- `components/shared/PurchaseReceiptPdfDocument.tsx`: exports `PurchaseReceiptPdfDocument`, `formatMoney`, `lineTotal`; renders receipt totals plus optional item notes; key imports `@/libs/dateFormat`, `@/types/receipt`
- `components/shared/ReportProblemDialog.tsx`: exports `ReportProblemDialog`, `resetForm`, `handleSubmit`; client-side behavior; calls `/api/support-tickets`; key imports `@/components/shared/SonnerToastComponent`, `@/components/ui/button`, `@/components/ui/dialog`, `@/components/ui/input`, `@/components/ui/label`, `@/components/ui/select`
- `components/shared/RestaurantAvailabilityNotifyButton.tsx`: exports `RestaurantAvailabilityNotifyButton`, `handleRequest`; client-side behavior; calls `/api/restaurants/${restaurantId}/availability-alert`; key imports `@/components/shared/SonnerToastComponent`, `@/components/ui/button`, `@/libs/utils`
- `components/shared/RestaurantLocation.tsx`: exports `RestaurantLocation`; client-side behavior
- `components/shared/RestaurantQuickReorderButton.tsx`: uses `hooks/useReorderCart.ts` to call `/api/restaurants/${restaurantId}/quick-reorder`. The hook owns request cancellation, pending-click protection, and recovery feedback. `CartProvider` owns the shared replacement confirmation, so restaurant details and favorite restaurant cards cannot silently overwrite a nonempty cart. Cancel/Escape preserves items and notes; navigation happens only after successful replacement. See `app/my-orders/README.md` for the full flow.
- `components/shared/RestaurantReportPdfDocument.tsx`: exports `RestaurantReportPdfDocument`, `formatMoney`, `formatPercent`; key imports `@/libs/dateFormat`, `@/types/reports`
- `components/shared/ReviewCard.tsx`: exports `ReviewCard`; client-side behavior; key imports `@/components/ui/badge`, `@/components/ui/card`, `@/libs/dateFormat`, `@/types/review`
- `components/shared/ShareActions.tsx`: exports `ShareActions`, `handleCopyLink`; client-side behavior; key imports `@/components/shared/SonnerToastComponent`
- `components/shared/SonnerToastComponent.tsx`: exports `withToastStyle`, `SonnerToastComponent`; client-side behavior
- `components/shared/TanStackDataTable.tsx`: exports `SortIcon`, `getColumnLabel`, `TanStackDataTable`, `normalizeTableSearchValue`; key imports `@/components/ui/button`, `@/components/ui/dropdown-menu`, `@/components/ui/select`, `@/components/ui/table`, `@/libs/utils`
- `components/shared/TanStackQueryProvider.tsx`: exports `TanStackQueryProvider`; client-side behavior
- `components/shared/Title.tsx`: client-side behavior

## Edge Cases And UX Rules

- Keep keyboard/focus behavior for buttons, dialogs, inputs, selects, tables, and command/search UI.
- Keep loading, disabled, aria, and empty states because these components are reused across the app.
- Keep styling consistent with the existing dark UI and shadcn/Tailwind conventions.

## Packages And Services Used

- `react` and `react-dom`: provide client component state, effects, event handlers, and rendering for interactive UI.
- `next-auth`: checks whether the visitor is signed in and carries the user role/email used by protected screens and API routes.
- `@tanstack/react-table`: powers sortable/filterable admin tables while the UI stays styled with local components.
- `@tanstack/react-query`: caches server data, refreshes stale screens, and invalidates affected lists after mutations.
- `stripe`: creates Checkout sessions, verifies webhooks, reuses open payment links, and records payment session ids on orders.
- `@upstash/qstash`: schedules signed background checks for unpaid orders, courier assignment timeouts, and order maintenance.
- `leaflet` and `react-leaflet`: render maps, markers, and location-based delivery/courier UI.
- `recharts`: renders dashboard charts and statistics visualizations.
- `@react-pdf/renderer`: creates downloadable/report PDF output for admin reporting flows.
- `@sentry/nextjs`: captures runtime errors and production monitoring context.
- `sonner`: shows success/error/loading toast feedback for user-facing mutations.
- `lucide-react`: provides the icon set used in buttons, status indicators, and dashboard actions.
- `radix-ui` and local `components/ui`: provide accessible primitives and shadcn-style form/table/dialog controls.
- `currency.js` and money helpers: keep prices, discounts, delivery fees, and totals rounded consistently.
