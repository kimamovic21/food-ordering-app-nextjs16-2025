'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import Title from '@/components/shared/Title';
import ReviewList from '@/components/shared/ReviewList';
import ReviewRatingSummary from '@/components/shared/ReviewRatingSummary';
import { mergeReviewPages, useRestaurantReviews } from '@/hooks/useReviewQueries';
import RestaurantReviewsLoading from './loading';

const RestaurantReviews = ({ id }: { id: string }) => {
  const [rating, setRating] = useState('all');
  const query = useRestaurantReviews(id, rating);
  const firstPage = query.data?.pages[0];
  const reviews = mergeReviewPages(query.data?.pages);
  if (query.isPending) return <RestaurantReviewsLoading />;

  return (
    <section className='mt-8 space-y-6 w-full min-w-0'>
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link href='/restaurants'>Restaurants</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link href={`/restaurants/${id}`}>Restaurant details</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Restaurant reviews</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <Title>{firstPage?.restaurant.name || 'Restaurant reviews'}</Title>
      <div className='grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]'>
        <div className='min-w-0 space-y-6'>
          {firstPage?.summary && <ReviewRatingSummary summary={firstPage.summary} />}
          <ReviewList
            reviews={reviews}
            totalCount={firstPage?.meta.totalCount || 0}
            mode='restaurant'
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
        </div>
        <Card className='h-fit min-w-0 lg:sticky lg:top-24'>
          <CardHeader>
            <CardTitle>Filter reviews</CardTitle>
          </CardHeader>
          <CardContent className='space-y-3'>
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
            {rating !== 'all' && (
              <Button type='button' variant='ghost' onClick={() => setRating('all')}>
                Clear filter
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  );
};

export default function RestaurantReviewsPage() {
  const { id } = useParams<{ id: string }>();
  return <RestaurantReviews key={id} id={id} />;
}
