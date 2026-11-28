import { Star } from 'lucide-react';
import HeartRating from './HeartRating';
import type { ReviewRatingSummary as RatingSummary } from '@/types/review';

export default function ReviewRatingSummary({ summary }: { summary: RatingSummary }) {
  return (
    <section aria-label='Overall restaurant rating' className='space-y-4 border-b pb-5'>
      <h2 className='text-lg font-semibold'>Overall rating</h2>
      <div className='flex flex-wrap items-center gap-3'>
        <HeartRating rating={summary.averageRating} ratingCount={summary.totalCount} />
        <span className='text-sm text-muted-foreground'>{summary.totalCount} total reviews</span>
      </div>
      <div className='grid gap-2'>
        {summary.distribution.map(({ rating, count }) => (
          <div
            key={rating}
            className='grid grid-cols-[3rem_minmax(0,1fr)_3rem] items-center gap-3 text-sm'
            aria-label={`${rating} stars: ${count} reviews`}
          >
            <span className='flex items-center gap-1.5'>
              {rating}
              <Star className='size-3.5 fill-primary text-primary' aria-hidden='true' />
            </span>
            <div className='h-2 overflow-hidden rounded bg-muted' aria-hidden='true'>
              <div
                className='h-full bg-primary'
                style={{ width: `${summary.totalCount ? (count / summary.totalCount) * 100 : 0}%` }}
              />
            </div>
            <span className='text-right tabular-nums text-muted-foreground'>{count}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
