# API Route: /api/restaurant

> Enhanced route documentation. Keep this file aligned with the adjacent `route.ts` when behavior changes.

## Source And Ownership

- Source file: `app/api/restaurant/route.ts`
- Route: `/api/restaurant`
- HTTP methods: `GET`, `POST`, `PUT`, `DELETE`
- Feature area: restaurant-owner operations
- Main audience/roles: `restaurant admin`

## Plain-English Summary

Handles get/post/put/delete work for the restaurant-owner operations area. The route keeps the local workflow server-authoritative and delegates shared business rules to models and libs.

## What Happens In This File

- The route receives GET/POST/PUT/DELETE requests and converts request/session data into server-side business checks.
- It uses `menuItem`, `restaurant`, `user` for persistence.
- It delegates shared logic to `auditLog`, `authOptions`, `cloudinary`, `freeDelivery`, `mongoConnect`, `orderDeletionGuards`, `orderQuantityLimits`, `restaurantAvailabilityRequests`, `restaurantOrderingStatus`, and `restaurantSchedule`.
- `sanitizeRestaurantPayload` delegates schedule parsing to the shared normalizers in
  `libs/restaurantSchedule.ts`. The GET path still handles legacy tax/image fields.

## Request Inputs

- JSON body parsed with `req.json()`
- URL search params for filters, pagination, ids, or options

## Packages And Services Used

- `next` / Next.js App Router: owns the route, layout, loading, and route-handler conventions for this area.
- `react` and `react-dom`: provide client component state, effects, event handlers, and rendering for interactive UI.
- `next-auth`: checks whether the visitor is signed in and carries the user role/email used by protected screens and API routes.
- `mongoose` + MongoDB models: keep users, restaurants, menu items, orders, coupons, reviews, and audit data server-authoritative.
- `cloudinary`: stores uploaded user, restaurant, category, and menu-item images; cleanup logic removes replaced or deleted assets by public id.
- `libs/freeDelivery.ts`: normalizes the restaurant free delivery threshold before persistence so cart and checkout can calculate the same customer discount later.
- `@react-pdf/renderer`: creates downloadable/report PDF output for admin reporting flows.

## Auth, Role, And Safety Checks

- Requires a NextAuth session for at least one handler branch.
- Uses shared `authOptions`, so role/session behavior follows the global auth setup.
- Checks the `admin` role before allowing restaurant/admin operations.

## Edge Cases Covered

- Missing session or a non-admin role cannot read/write owner restaurant data. Updates/deletes
  must match the owner; creation rejects a second restaurant for the same owner.
- Create/update validate description length, minimum order bounds and the image count.
  Existing image persistence and delete cleanup behavior is unchanged.
- `normalizeRestaurantWorkingHours` uses Zod to reject non-arrays, invalid/duplicate weekdays,
  invalid clocks, and open-day ranges where closing is not later than opening. Overnight and
  24-hour ranges are unsupported. Closed days may have empty clocks; absent/empty schedules
  preserve the existing closed behavior. Legacy `9:00` normalizes to `09:00` on save.
- `normalizeRestaurantBlockedDates` accepts valid date-only strings, explicit-offset ISO
  timestamps or Date values, and requires a nonblank reason. It stores the UTC calendar day at
  UTC midnight. Impossible dates such as February 30 do not silently roll into March.
- Invalid schedules return HTTP 400 through `RestaurantScheduleError` before create/update;
  unexpected failures still return 500. The owner form uses the same validation before requests.
- Runtime checks interpret working hours in `Europe/Sarajevo` and compare blocked-day keys with
  the Sarajevo calendar. No migration or new timezone env variable is needed. See
  `ARCHITECTURE.md` -> Restaurant Calendar Contract for DST and read-side legacy handling.
- Active orders still block restaurant deletion with 409; successful deletion retains the
  existing guarded menu-item/media cleanup. No deletion policy changed in the schedule work.

Focused verification: `npm run test:restaurant-hours`.

## Data Dependencies

- Models: `menuItem`, `restaurant`, `user`
- Shared libs: `auditLog`, `authOptions`, `cloudinary`, `freeDelivery`, `mongoConnect`, `orderDeletionGuards`, `orderQuantityLimits`, `restaurantAvailabilityRequests`, `restaurantOrderingStatus`
- Shared types: None detected

## Side Effects

- Creates MongoDB documents.
- Updates existing MongoDB documents.
- Deletes or cleans up MongoDB data.
- Touches Cloudinary media upload/delete behavior.
- Writes or reads audit-log records.

## Response Behavior

- Status codes detected: `200`, `201`, `400`, `401`, `403`, `404`, `409`, `500`
- Common response fields detected: `blockedDates`, `date`, `reason`, `normalized`, `valid`, `body`, `includeId`, `tax`, `courierFee`, `freeDeliveryMinimumAmount`, `minimumOrderAmount`, `averagePreparationMinutes`, `averageDeliveryMinutes`, `activeOrderLimit`, `maxItemsPerOrder`, `deliveryRadiusKm`, `totalEmployees`, `images`, `compatibility`, `payload`, `name`, `street`, `city`, `postalCode`, `country`, `latitude`, `longitude`, `contact`, `email`, `webAddress`, `description`, `isPaused`, `pauseReason`, `workingHours`, `error`, `ownerId`, `restaurant`, `percentage`, `set`, `unset`, `taxRules`, `image`, `includeCourierReadiness`, `orderingLoad`, `activeKitchenOrders`, `availableCouriers`

## How To Explain This In A Presentation

Open this file when someone asks what `/api/restaurant` does. Explain that it belongs to the restaurant-owner operations workflow, serves `restaurant admin`, validates the inputs and access rules above, then returns a stable JSON response or a clear error status.

## Maintenance Notes For Future Work

- Read the source `route.ts` before editing; this README is a map, not the source of truth.
- If you change request/response fields, update shared types in `types/`, UI consumers, and focused tests.
- Preserve auth, role, ownership, rate-limit, payment, and data-integrity guards unless a task explicitly changes them.
- For checkout, payment, order, courier, notification, QStash, or audit routes, run the related focused tests before finishing.
