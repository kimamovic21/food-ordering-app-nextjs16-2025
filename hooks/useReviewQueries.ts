'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import useAccountScope from '@/hooks/useAccountScope';
import { queryKeys } from '@/libs/queryKeys';
import type { ReviewCardData, ReviewsResponse, RestaurantReviewsResponse } from '@/types/review';

export const REVIEW_PAGE_SIZE = 20;

async function fetchReviews<T extends ReviewsResponse | RestaurantReviewsResponse>(
  endpoint: string,
  filters: { rating: string; search?: string },
  cursor: string | null,
  signal: AbortSignal
): Promise<T> {
  const params = new URLSearchParams({ limit: String(REVIEW_PAGE_SIZE) });
  if (filters.rating !== 'all') params.set('rating', filters.rating);
  if (filters.search) params.set('search', filters.search);
  if (cursor) params.set('cursor', cursor);
  const response = await fetch(`${endpoint}?${params}`, { signal, cache: 'no-store' });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'Failed to load reviews. Please try again.');
  if (!Array.isArray(data?.reviews) || !data?.meta)
    throw new Error('Invalid reviews response. Please try again.');
  return data as T;
}

export function usePersonalReviews(filters: { rating: string; search: string }) {
  const { viewer, status } = useAccountScope();
  return useInfiniteQuery({
    queryKey: queryKeys.reviews.personal(viewer, filters),
    queryFn: ({ pageParam, signal }) =>
      fetchReviews<ReviewsResponse>('/api/reviews', filters, pageParam, signal),
    enabled: status === 'authenticated' && Boolean(viewer),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => (page.meta.hasMore ? page.meta.nextCursor : undefined),
    placeholderData: (previous, query) => (query?.queryKey[2] === viewer ? previous : undefined),
    staleTime: 30_000,
    retry: false,
  });
}

export function useRestaurantReviews(restaurantId: string, rating: string) {
  return useInfiniteQuery({
    queryKey: queryKeys.reviews.restaurant(restaurantId, rating),
    queryFn: ({ pageParam, signal }) =>
      fetchReviews<RestaurantReviewsResponse>(
        `/api/restaurants/${encodeURIComponent(restaurantId)}/reviews`,
        { rating },
        pageParam,
        signal
      ),
    enabled: Boolean(restaurantId),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => (page.meta.hasMore ? page.meta.nextCursor : undefined),
    placeholderData: (previous, query) =>
      query?.queryKey[2] === restaurantId ? previous : undefined,
    staleTime: 30_000,
    retry: false,
  });
}

export function mergeReviewPages(pages?: { reviews: ReviewCardData[] }[]) {
  const unique = new Map<string, ReviewCardData>();
  for (const page of pages || [])
    for (const review of page.reviews) {
      if (!unique.has(review._id)) unique.set(review._id, review);
    }
  return [...unique.values()];
}
