import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent, CardHeader } from '@/components/ui/card';

export default function RestaurantReviewsLoading() {
  return (
    <section
      className='mt-8 w-full min-w-0 space-y-6'
      role='status'
      aria-label='Loading restaurant reviews'
    >
      <Skeleton className='h-4 w-full max-w-sm' />
      <Skeleton className='h-10 w-full max-w-xs' />
      <div className='grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]'>
        <div className='min-w-0 space-y-6'>
          <div className='space-y-4 border-b pb-5'>
            <Skeleton className='h-7 w-40' />
            <Skeleton className='h-5 w-full max-w-xs' />
            <div className='grid gap-2'>
              {[5, 4, 3, 2, 1].map((rating) => (
                <div
                  key={rating}
                  className='grid h-5 grid-cols-[3rem_minmax(0,1fr)_3rem] items-center gap-3'
                >
                  <Skeleton className='h-4 w-8' />
                  <Skeleton className='h-2 w-full' />
                  <Skeleton className='h-4 w-8 justify-self-end' />
                </div>
              ))}
            </div>
          </div>
          <Skeleton className='h-5 w-56 max-w-full' />
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className='h-40 w-full rounded-lg' />
          ))}
        </div>
        <Card className='h-fit min-w-0'>
          <CardHeader>
            <Skeleton className='h-6 w-32' />
          </CardHeader>
          <CardContent>
            <Skeleton className='h-10 w-full' />
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
