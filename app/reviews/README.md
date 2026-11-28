# Personal Restaurant Review History

## Route And Audience

`/reviews` shows feedback written by the signed-in account. It does not let a visitor browse
another user's private history or edit/delete reviews. Guests see sign-in/register links; session
resolution uses `loading.tsx`. The server still validates identity on every request.

## What Happens In The UI

`page.tsx` keys its private content by `useAccountScope().viewer`, so switching accounts resets
search text, filters and visible rows. Restaurant search is debounced by 300 ms, capped at 100
characters, and combined with an exact 1-5-star filter. Clear filters resets both immediately.
The search input remains mounted during data fetching, preserving focus and the typed draft.

`usePersonalReviews` in `hooks/useReviewQueries.ts` uses TanStack Query `useInfiniteQuery`,
`queryKeys.reviews.personal(viewer, filters)`, 20-row cursor pages, a 30-second stale window and
explicit retries. Requests consume `AbortSignal` and bypass browser response caching. Changing
filters creates a fresh cursor window; same-account previous results can remain visibly updating
until the new results arrive, but another account's data is never placeholder content.

`ReviewList` renders the existing `ReviewCard` design, a loaded/filtered-total count, initial
skeletons, an empty state after a successful empty response, and Load more. A failed next page
retains the already loaded cards and offers Try again for the same cursor. Duplicate IDs across
pages are merged defensively without changing their order. AccountCacheBoundary cancels and
removes old private review queries on account change/logout, preserving public review caches.

## Packages And Connected Workflows

- React owns local draft/filter state; NextAuth plus `useAccountScope` scopes private UI.
- TanStack Query owns server state, cancellation, caching and incremental loading.
- Local Input/Button/Select primitives provide accessible controls; Lucide supplies icons.
- `/api/reviews` owns authorization, literal-name search, counts and pagination. Read its README
  before changing list filters; do not confuse its separate `?orderId=` contract with this list.
- `ReviewCard` formats timestamps via `libs/dateFormat.ts`. Shared `HeartRating` displays the
  real one-decimal score; only the star artwork rounds to half stars.
- A successful `LeaveReviewDialog` submission invalidates reviews and restaurant queries so this
  history and public scores can refresh. No checkout or Cloudinary behavior belongs in this view.

## Presentation And Verification

Explain this screen as a personal feedback history that stays usable with many reviews or a slow
network. Filtering does not replace the entire screen; failed page loads are recoverable, and
signing into a different account clears the old account's review history and search draft.

Run `npm run test:reviews`. Manually check typing/deleting while throttling requests, Load more,
an error followed by Try again, and an A-to-B account switch without a hard refresh. Update this
README and the API README together when the workflow changes.
