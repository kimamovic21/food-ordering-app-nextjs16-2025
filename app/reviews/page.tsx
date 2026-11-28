'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import Title from '@/components/shared/Title';
import ReviewList from '@/components/shared/ReviewList';
import useAccountScope from '@/hooks/useAccountScope';
import { mergeReviewPages, usePersonalReviews } from '@/hooks/useReviewQueries';
import ReviewsLoading from './loading';

const PersonalReviews = () => {
  const { status } = useAccountScope();
  const [draftSearch, setDraftSearch] = useState('');
  const [search, setSearch] = useState('');
  const [rating, setRating] = useState('all');
  useEffect(() => {
    const timeout = setTimeout(() => setSearch(draftSearch.trim()), 300);
    return () => clearTimeout(timeout);
  }, [draftSearch]);
  const query = usePersonalReviews({ search, rating });

  if (status === 'loading') return <ReviewsLoading />;
  if (status === 'unauthenticated')
    return (
      <section className='space-y-5'>
        <Title>My Reviews</Title>
        <p className='text-sm text-muted-foreground'>
          Sign in to view the reviews you have submitted.
        </p>
        <div className='flex flex-wrap gap-3'>
          <Button asChild>
            <Link href='/login'>Login</Link>
          </Button>
          <Button asChild variant='outline'>
            <Link href='/register'>Create account</Link>
          </Button>
        </div>
      </section>
    );

  const firstPage = query.data?.pages[0];
  const reviews = mergeReviewPages(query.data?.pages);
  return (
    <section className='min-w-0 space-y-6'>
      <Title>My Reviews</Title>
      <div className='grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_200px_auto]'>
        <div className='relative min-w-0'>
          <Search
            aria-hidden='true'
            className='pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground'
          />
          <Input
            aria-label='Search reviews by restaurant'
            value={draftSearch}
            maxLength={100}
            onChange={(event) => setDraftSearch(event.target.value)}
            placeholder='Search by restaurant name'
            className='w-full pl-9'
          />
        </div>
        <Select value={rating} onValueChange={setRating}>
          <SelectTrigger aria-label='Filter reviews by rating' className='w-full'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value='all'>All ratings</SelectItem>
            {[5, 4, 3, 2, 1].map((value) => (
              <SelectItem key={value} value={String(value)}>
                {value} star{value === 1 ? '' : 's'}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type='button'
          variant='outline'
          disabled={!draftSearch && rating === 'all'}
          onClick={() => {
            setDraftSearch('');
            setSearch('');
            setRating('all');
          }}
        >
          Clear filters
        </Button>
      </div>
      <ReviewList
        reviews={reviews}
        totalCount={firstPage?.meta.totalCount || 0}
        mode='personal'
        loading={query.isPending}
        refreshing={query.isFetching || query.isPlaceholderData}
        loadingMore={query.isFetchingNextPage}
        hasMore={query.hasNextPage}
        error={query.error}
        onLoadMore={() => {
          void query.fetchNextPage();
        }}
        onRetry={() => {
          void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch());
        }}
      />
    </section>
  );
};

export default function ReviewsPage() {
  const { viewer } = useAccountScope();
  return <PersonalReviews key={viewer} />;
}
