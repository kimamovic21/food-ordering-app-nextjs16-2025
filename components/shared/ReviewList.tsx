import { ArrowDown, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import ReviewCard from './ReviewCard';
import type { ReviewCardData } from '@/types/review';

type ReviewListProps = {
  reviews: ReviewCardData[];
  totalCount: number;
  mode: 'personal' | 'restaurant';
  loading: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: Error | null;
  onRetry: () => void;
  onLoadMore: () => void;
};

export default function ReviewList({
  reviews,
  totalCount,
  mode,
  loading,
  refreshing,
  loadingMore,
  hasMore,
  error,
  onRetry,
  onLoadMore,
}: ReviewListProps) {
  if (loading)
    return (
      <div role='status' aria-label='Loading reviews' className='grid gap-4'>
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className='h-40 w-full rounded-lg' />
        ))}
      </div>
    );

  return (
    <div className='space-y-4' aria-busy={refreshing || loadingMore}>
      {error && (
        <div
          role='alert'
          className='flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm'
        >
          <p>{error.message}</p>
          <Button
            type='button'
            variant='outline'
            onClick={onRetry}
            disabled={refreshing || loadingMore}
          >
            <RefreshCw className='size-4' /> Try again
          </Button>
        </div>
      )}
      {reviews.length > 0 && (
        <p role='status' className='text-sm text-muted-foreground'>
          {refreshing && !loadingMore
            ? 'Updating results...'
            : `Showing ${reviews.length} of ${totalCount} matching reviews`}
        </p>
      )}
      {!error && reviews.length === 0 && (
        <div className='space-y-2 py-12 text-center'>
          <p className='font-medium'>No reviews found</p>
          <p className='text-sm text-muted-foreground'>
            Try a different filter or check back later.
          </p>
        </div>
      )}
      <div className={`grid gap-4 ${refreshing && !loadingMore ? 'opacity-60' : ''}`}>
        {reviews.map((review) => (
          <ReviewCard key={review._id} review={review} mode={mode} />
        ))}
      </div>
      {hasMore && !error && (
        <div className='flex justify-center'>
          <Button
            type='button'
            variant='outline'
            onClick={onLoadMore}
            disabled={refreshing || loadingMore}
          >
            {loadingMore ? (
              <Loader2 className='size-4 animate-spin' />
            ) : (
              <ArrowDown className='size-4' />
            )}
            {loadingMore ? 'Loading reviews...' : 'Load more reviews'}
          </Button>
        </div>
      )}
    </div>
  );
}
