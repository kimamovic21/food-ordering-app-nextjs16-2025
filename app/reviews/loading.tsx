import { Skeleton } from '@/components/ui/skeleton';

export default function ReviewsLoading() {
  return (
    <section className='min-w-0 space-y-6' role='status' aria-label='Loading personal reviews'>
      <Skeleton className='h-10 w-56 max-w-full' />
      <div className='grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px_auto]'>
        <Skeleton className='h-10 w-full' />
        <Skeleton className='h-10 w-full' />
        <Skeleton className='h-10 w-28' />
      </div>
      {[0, 1, 2].map((index) => (
        <Skeleton key={index} className='h-40 w-full rounded-lg' />
      ))}
    </section>
  );
}
