# Public Restaurant Reviews

## Route And Audience

`/restaurants/[id]/reviews` lets any visitor inspect customer feedback for one restaurant.
`layout.tsx` supplies route metadata; `page.tsx` is the interactive view; `loading.tsx` mirrors
the summary, rating filter and review-list layout. Breadcrumbs link back to restaurant details
and discovery. Changing the restaurant ID remounts the view and resets its filter.

## Rating Accuracy And Pagination

`useRestaurantReviews(id, rating)` in `hooks/useReviewQueries.ts` requests 20 reviews at a time
through TanStack Query `useInfiniteQuery`. Query keys include restaurant ID and rating. The old
`limit=1000` request is gone: the API caps pages at 50, so older reviews must be reached with its
cursor. Load more appends the next page; IDs are deduplicated defensively.

`ReviewRatingSummary` displays `summary.averageRating`, global review count and five rating
distribution bars from the API. It never averages the visible review cards. `HeartRating` keeps
half-star artwork but prints the real one-decimal number, so an average of 4.33 reads 4.3, not 4.5.
Selecting one-star feedback changes the list/count, not the overall score or distribution.
The first page is the displayed summary snapshot; background refetch obtains a fresh window.

## Loading, Errors, And Accessibility

- Initial pending state uses the route skeleton, not an empty-results message.
- Rating changes keep the same restaurant's previous results visibly updating while fetching.
- Loading another page keeps existing cards and disables the pending Load more control.
- Failed initial/background/next-page fetches show a message and Try again. Next-page failures
  retry the failed cursor without discarding loaded comments.
- Different restaurant IDs never reuse another restaurant's placeholder rows or summary.
- Filters have accessible names; progress/error states use status/alert semantics; the distribution
  includes text counts rather than requiring visitors to infer counts from color/width alone.
- The grid collapses on small screens; wide layouts place the rating filter beside the list.

## Packages, API, And Presentation

React maintains the rating filter; TanStack Query caches by restaurant/filter for 30 seconds and
consumes request cancellation signals. Local shadcn/Radix controls and Lucide icons provide the
interface. `ReviewList`, `ReviewCard`, `ReviewRatingSummary`, and `HeartRating` are shared UI;
`types/review.ts` defines response contracts. The API uses MongoDB/Mongoose and Zod cursor
validation; this page does not talk to Cloudinary or Stripe.

In a presentation, show that visitors can inspect low-rated comments without changing the overall
score, continue past the first page, and recover from a network error without losing their place.
Server-enforced completed/paid/owned-order eligibility for writing a review is unchanged and lives
in `/api/reviews`, not this read-only page. See both API READMEs and run `npm run test:reviews`.
