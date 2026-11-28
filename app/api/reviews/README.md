# API Route: /api/reviews

## Purpose And Audience

This authenticated route lists the current account's restaurant reviews, looks up a review for
one order, and accepts a new review from an eligible order owner. It does not list other customers'
private review history. Public feedback belongs to `/api/restaurants/[id]/reviews`.

## GET: Personal History

1. Connect to MongoDB, resolve the NextAuth session, and load its `User` by email. Missing session
   returns 401; a session without a matching database user returns 404.
2. `parseReviewQuery` in `libs/reviewPagination.ts` validates optional `rating` (1-5 or `all`),
   `search` (trimmed, at most 100 characters), `limit` (default 20, capped at 50), and `cursor`.
   Invalid input returns 400. A nonnegative integer `offset` is also supported, but cannot be
   combined with a cursor and a positive offset.
3. Match the authenticated `userId` and optional rating. Join `restaurants` and search the restaurant
   name case-insensitively. Regex metacharacters are escaped: `[One]` and `.*` are literal searches.
   The existing unwind behavior excludes reviews whose restaurant document no longer exists.
4. Use a MongoDB facet: one branch counts all matching rows, the other applies the cursor and sorts
   by `createdAt DESC, _id DESC`. Fetch `limit + 1` records to detect another page, returning only `limit`.
5. Return `{ reviews, meta: { totalCount, search, rating, limit, hasMore, nextCursor } }` with
   `Cache-Control: private, no-store`. Each row exposes the review ID, rating, text, timestamp and
   restaurant ID/name, not the customer profile.

`totalCount` is the complete filtered count, not the number in this page. Pass the opaque
`nextCursor` back with the same filters to continue. It is a validated base64url date/ID position,
not an authorization token: the user match is applied independently on every request. Changing
filters starts a new window. Newer arrivals do not shift the next page; a refresh discovers them.

## GET: Existing Order Review

`?orderId=<id>` takes precedence over list pagination. Validate the ID, load the order, and allow
its customer or an account with the existing `admin` role. Others receive 403; a missing order
receives 404. Return `{ review }`, including `null` when not yet reviewed. This response shape
and the existing admin access rule are unchanged; do not accidentally apply list pagination here.

## POST: Submit A Review

The JSON payload contains `orderId`, integer `rating` (1-5), and trimmed `reviewText` (at least
five characters). The model additionally caps text at 1,000 characters. The handler requires a
valid signed-in database user, an existing order owned by that user, and both completed status
and a paid flag. Legacy payment fields remain supported by the existing fallback.

An existing review is rejected with 409. The unique `orderId` index also rejects competing inserts,
with duplicate-key errors mapped to 409. Success returns `{ review }`; an unexpected failure
returns 500. The handler creates only a `RestaurantReview`: it does not change payment, order,
inventory, loyalty, or image records. Submission/eligibility rules were not relaxed by pagination.

## Packages, Contracts, And Tests

- Next.js route handlers use Web Request/Response; NextAuth authenticates the account.
- Mongoose performs queries, joins and inserts into `restaurant_reviews`; Zod validates cursor
  structure through the shared pagination helper. No external image/payment service is called.
- `types/review.ts` owns list DTOs. `hooks/useReviewQueries.ts` consumes the paginated list;
  customer/admin order details consume the separate `?orderId=` contract.
- `npm run test:reviews` covers real isolated MongoDB pagination, literal search, account isolation,
  malformed requests, completed/paid/owner guards, duplicate rejection and client recovery.

## Presentation And Maintenance

Explain this as a private feedback history plus a verified-order submission gate. The browser
offers filters and incremental loading, while the server decides whose records can be read and
whether an order qualifies for a review. Read `route.ts`, the public reviews README, and
`FEATURE_WORKFLOW_INDEX.md` -> Restaurant Reviews before changing these contracts.
