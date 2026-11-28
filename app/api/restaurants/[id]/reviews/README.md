# API Route: /api/restaurants/[id]/reviews

## Purpose And Audience

Read-only public restaurant feedback for guests and signed-in visitors. It returns a bounded
review page and a separate summary computed from **all** reviews for this restaurant. It does
not read payment information or expose reviewer emails, passwords, addresses, or account IDs.

## Request And Execution

1. Await App Router `params`, validate the restaurant ObjectId (400 if invalid), and load the
   restaurant name (404 if missing).
2. `parseReviewQuery` accepts `rating=1..5` or `all`, `limit` (default 10, maximum 50), and an opaque
   `cursor`. The UI explicitly requests 20. Invalid numbers/cursors return 400. Legacy `offset`
   callers still work; do not combine a cursor with a positive offset.
3. Independently aggregate all restaurant review counts grouped by rating. `buildReviewSummary`
   returns five buckets in 5-to-1 order, total count, and the weighted average. Empty buckets are
   zero; an unrated restaurant has average 0 and count 0. There is no division by zero.
4. Query restaurant + optional rating + cursor, sorting by `createdAt DESC, _id DESC`. Request
   one extra row to discover `hasMore`, and return at most `limit` rows.
5. Populate only reviewer name/image using an explicitly imported `User` model, so a cold route
   does not depend on another endpoint registering that model. Missing users display as
   `Anonymous user`. Image URLs are read only; no Cloudinary operations occur.

## Response Contract

```text
restaurant: { _id, name }
reviews: [{ _id, rating, reviewText, createdAt, user: { name, image } }]
summary: { totalCount, averageRating, distribution: [{ rating, count }] }
meta: { totalCount, limit, offset, nextOffset, hasMore, nextCursor }
```

`meta.totalCount` counts the active rating filter; `summary.totalCount` counts every rating.
Selecting only one-star reviews must never turn the restaurant's overall average into 1.0.
The server returns the unrounded average; the shared UI formats its numeric value to one decimal.

The cursor records the last returned date and ID; its strict range avoids duplicates when dates
are equal or a newer review arrives between pages. Reuse the same filters, and stop when
`hasMore` is false / `nextCursor` is null. Offset metadata is retained for legacy offset requests;
it is not a global position in cursor mode. Invalid cursor contents cannot replace the restaurant
match. Counts and rows are separate reads, not a transactional snapshot: concurrent writes/deletes
may change totals, and refreshing starts a fresh view. This is not a live subscription.

## Persistence And Packages

- Mongoose reads `Restaurant`, `RestaurantReview`, and public `User` fields; no review writes.
- Zod checks the date/ID cursor schema in `libs/reviewPagination.ts`.
- `RestaurantReview` has date/ID compound indexes for unfiltered and rating-filtered restaurant
  lists. Existing indexes and stored documents are retained; no backfill is required. Follow the
  deployment's normal MongoDB index provisioning policy for the new index declarations.
- Next.js route handlers return 200, 400, 404 or 500 JSON responses.

## Presentation And Maintenance

This endpoint separates "which comments are visible" from "how the restaurant is rated overall."
The client can load older feedback efficiently without downloading the entire history or confusing
a filtered page average with the real score. Read `route.ts`, `types/review.ts`, and the adjacent
UI README before changing either contract. Verify with `npm run test:reviews`, which uses an
isolated MongoDB instance and includes a 60-review equal-date/new-arrival regression.
