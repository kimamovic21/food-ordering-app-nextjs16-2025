/** @vitest-environment jsdom */

import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RestaurantReviewsPage from '@/app/restaurants/[id]/reviews/page';
import ReviewsPage from '@/app/reviews/page';
import LeaveReviewDialog from '@/app/my-orders/[id]/LeaveReviewDialog';
import AccountCacheBoundary from '@/components/shared/AccountCacheBoundary';
import HeartRating from '@/components/shared/HeartRating';
import { sonnerToast } from '@/components/shared/SonnerToastComponent';
import {
  mergeReviewPages,
  usePersonalReviews,
  useRestaurantReviews,
} from '@/hooks/useReviewQueries';
import { queryKeys } from '@/libs/queryKeys';
import type { RestaurantReviewsResponse, ReviewCardData } from '@/types/review';

const session = vi.hoisted(() => ({
  status: 'authenticated' as 'authenticated' | 'unauthenticated' | 'loading',
  data: { user: { email: 'a@example.com' } },
}));
vi.mock('next-auth/react', () => ({ useSession: () => session }));
vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'restaurant-1' }) }));
vi.mock('@/components/shared/SonnerToastComponent', () => ({
  sonnerToast: { success: vi.fn(), error: vi.fn() },
}));

const row = (id: string): ReviewCardData => ({
  _id: id,
  rating: 5,
  reviewText: `Review text ${id}`,
  createdAt: '2026-01-01T00:00:00.000Z',
  user: { name: `Customer ${id}` },
  restaurant: { _id: 'restaurant-1', name: 'Example restaurant' },
});
const page = (ids: string[], nextCursor: string | null = null): RestaurantReviewsResponse => ({
  restaurant: { _id: 'restaurant-1', name: 'Example restaurant' },
  reviews: ids.map(row),
  summary: {
    totalCount: 60,
    averageRating: 260 / 60,
    distribution: [5, 4, 3, 2, 1].map((rating) => ({
      rating,
      count: rating === 5 ? 50 : rating === 1 ? 10 : 0,
    })),
  },
  meta: {
    totalCount: 60,
    offset: 0,
    nextOffset: ids.length,
    limit: 20,
    hasMore: Boolean(nextCursor),
    nextCursor,
  },
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const clients: QueryClient[] = [];
function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  clients.push(client);
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <AccountCacheBoundary />
        {children}
      </QueryClientProvider>
    );
  }
  return { client, wrapper: Wrapper };
}
beforeEach(() => {
  session.status = 'authenticated';
  session.data = { user: { email: 'a@example.com' } };
});
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((client) => client.clear());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('review listing UX', () => {
  it('shows the global decimal average and loads another page without losing existing cards', async () => {
    const user = userEvent.setup();
    const next = deferred<Response>();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(page(['one'], 'cursor-1')))
      .mockImplementationOnce(() => next.promise);
    vi.stubGlobal('fetch', fetchMock);
    render(<RestaurantReviewsPage />, setup());
    expect(await screen.findByText('Review text one')).toBeInTheDocument();
    const summary = screen.getByRole('region', { name: 'Overall restaurant rating' });
    expect(within(summary).getByText('4.3/5 (60)')).toBeInTheDocument();
    expect(within(summary).getByLabelText('5 stars: 50 reviews')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Load more reviews' }));
    expect(screen.getByText('Review text one')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Loading reviews...' })).toBeDisabled();
    await act(async () => {
      next.resolve(Response.json(page(['two'])));
    });
    expect(await screen.findByText('Review text two')).toBeInTheDocument();
    expect(screen.getByText('Review text one')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more reviews' })).not.toBeInTheDocument();
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      '/api/restaurants/restaurant-1/reviews?limit=20'
    );
    expect(String(fetchMock.mock.calls[1][0])).toContain('cursor=cursor-1');
  });

  it('keeps cards when the next page fails and retries that cursor', async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(page(['one'], 'cursor-1')))
      .mockResolvedValueOnce(Response.json({ error: 'Temporary failure' }, { status: 503 }))
      .mockResolvedValueOnce(Response.json(page(['two'])));
    vi.stubGlobal('fetch', fetchMock);
    render(<RestaurantReviewsPage />, setup());
    await user.click(await screen.findByRole('button', { name: 'Load more reviews' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Temporary failure');
    expect(screen.getByText('Review text one')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Review text two')).toBeInTheDocument();
    expect(fetchMock.mock.calls[2][0]).toBe(fetchMock.mock.calls[1][0]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('does not flash an empty state during initial loading and offers a first-page retry', async () => {
    const user = userEvent.setup();
    const pending = deferred<Response>();
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => pending.promise)
      .mockResolvedValueOnce(Response.json(page(['retry'])));
    vi.stubGlobal('fetch', fetchMock);
    render(<RestaurantReviewsPage />, setup());
    expect(screen.getByRole('status', { name: 'Loading restaurant reviews' })).toBeInTheDocument();
    expect(screen.queryByText('No reviews found')).not.toBeInTheDocument();
    await act(async () => {
      pending.resolve(Response.json({ error: 'Cannot load reviews' }, { status: 500 }));
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot load reviews');
    expect(screen.queryByText('No reviews found')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Review text retry')).toBeInTheDocument();
  });

  it('starts a fresh cursor window on rating changes and retains the global summary', async () => {
    const filtered = deferred<Response>();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(page(['all'], 'older')))
      .mockImplementationOnce(() => filtered.promise);
    vi.stubGlobal('fetch', fetchMock);
    const { result, rerender } = renderHook(
      ({ rating }) => useRestaurantReviews('restaurant-1', rating),
      {
        ...setup(),
        initialProps: { rating: 'all' },
      }
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    rerender({ rating: '1' });
    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.data?.pages[0].summary.totalCount).toBe(60);
    const response = page(['one-star']);
    response.meta.totalCount = 10;
    await act(async () => {
      filtered.resolve(Response.json(response));
    });
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(false));
    expect(result.current.data?.pageParams).toEqual([null]);
    expect(result.current.data?.pages[0].meta.totalCount).toBe(10);
    expect(result.current.data?.pages[0].summary.totalCount).toBe(60);
    expect(fetchMock.mock.calls[1][0]).toBe(
      '/api/restaurants/restaurant-1/reviews?limit=20&rating=1'
    );
  });

  it('keeps personal search mounted and focused while debouncing/filtering results', async () => {
    const user = userEvent.setup();
    const pending = deferred<Response>();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(page(['old'])))
      .mockImplementation(() => pending.promise);
    vi.stubGlobal('fetch', fetchMock);
    render(<ReviewsPage />, setup());
    await screen.findByText('Review text old');
    const input = screen.getByRole('textbox', { name: 'Search reviews by restaurant' });
    await user.type(input, 'Pizza');
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(input).toHaveFocus();
    expect(input).toHaveValue('Pizza');
    expect(screen.getByText('Review text old')).toBeInTheDocument();
    expect(fetchMock.mock.calls[1][0]).toBe('/api/reviews?limit=20&search=Pizza');
    await act(async () => {
      pending.resolve(Response.json(page(['new'])));
    });
    await screen.findByText('Review text new');
    expect(screen.getByRole('textbox', { name: 'Search reviews by restaurant' })).toBe(input);
    expect(input).toHaveFocus();
  });

  it('does not show another account reviews or drafts after account switch/logout', async () => {
    const user = userEvent.setup();
    const waiting = deferred<Response>();
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(page(['account-a'])))
        .mockImplementation(() => waiting.promise)
    );
    const { client, wrapper } = setup();
    const { rerender } = render(<ReviewsPage />, { wrapper });
    await screen.findByText('Review text account-a');
    await user.type(
      screen.getByRole('textbox', { name: 'Search reviews by restaurant' }),
      'Private draft'
    );
    session.data = { user: { email: 'b@example.com' } };
    rerender(<ReviewsPage />);
    expect(screen.queryByText('Review text account-a')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Search reviews by restaurant' })).toHaveValue('');
    expect(
      client.getQueryData(
        queryKeys.reviews.personal('a@example.com', { search: '', rating: 'all' })
      )
    ).toBeUndefined();
    await act(async () => {
      waiting.resolve(Response.json(page(['account-b'])));
    });
    await screen.findByText('Review text account-b');
    session.status = 'unauthenticated';
    rerender(<ReviewsPage />);
    expect(screen.queryByText('Review text account-b')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Login' })).toBeInTheDocument();
  });

  it('aborts the old account request and never adopts its late result', async () => {
    const pending = deferred<Response>();
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => pending.promise)
      .mockResolvedValue(Response.json(page(['b'])));
    vi.stubGlobal('fetch', fetchMock);
    const { result, rerender } = renderHook(
      () => usePersonalReviews({ search: '', rating: 'all' }),
      setup()
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const signal = fetchMock.mock.calls[0][1].signal as AbortSignal;
    session.data = { user: { email: 'b@example.com' } };
    rerender();
    expect(signal.aborted).toBe(true);
    await act(async () => {
      pending.resolve(Response.json(page(['a'])));
    });
    await waitFor(() => expect(result.current.data?.pages[0].reviews[0]._id).toBe('b'));
  });

  it('deduplicates overlapping page rows without reordering the list', () => {
    expect(
      mergeReviewPages([page(['one', 'two']), page(['two', 'three'])]).map((item) => item._id)
    ).toEqual(['one', 'two', 'three']);
    expect(mergeReviewPages()).toEqual([]);
  });

  it.each([
    [4.33, '4.3/5'],
    [4.1, '4.1/5'],
    [NaN, '0.0/5'],
    [7, '5.0/5'],
    [-1, '0.0/5'],
  ])('displays rating %s without rounding the numeric label to half stars', (rating, label) => {
    render(<HeartRating rating={Number(rating)} />);
    expect(screen.getByText(String(label))).toBeInTheDocument();
  });
});

describe('accepted review cache updates', () => {
  it('invalidates public ratings and personal lists only after a successful review write', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ error: 'Please try again' }, { status: 503 }))
        .mockResolvedValueOnce(Response.json({ review: { rating: 5 } }))
    );
    const { client, wrapper } = setup();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const submitted = vi.fn();
    render(
      <LeaveReviewDialog
        orderId='order-1'
        orderStatus='completed'
        paymentStatus
        onSubmitted={submitted}
      />,
      { wrapper }
    );
    await user.click(
      screen.getByRole('button', { name: 'Leave review and rating for restaurant' })
    );
    await user.type(screen.getByLabelText('Review', { exact: true }), 'Excellent food');
    await user.click(screen.getByRole('button', { name: 'Submit review' }));
    await waitFor(() => expect(sonnerToast.error).toHaveBeenCalledWith('Please try again'));
    expect(invalidate).not.toHaveBeenCalled();
    expect(submitted).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Submit review' }));
    await waitFor(() =>
      expect(submitted).toHaveBeenCalledWith({ rating: 5, reviewText: 'Excellent food' })
    );
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.reviews.all });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.restaurants.all });
  });

  it('keeps the trigger disabled for an unpaid or unfinished order', () => {
    const { wrapper } = setup();
    const { rerender } = render(
      <LeaveReviewDialog orderId='order-1' orderStatus='completed' paymentStatus={false} />,
      { wrapper }
    );
    expect(
      screen.getByRole('button', { name: 'Leave review and rating for restaurant' })
    ).toBeDisabled();
    rerender(<LeaveReviewDialog orderId='order-1' orderStatus='processing' paymentStatus />);
    expect(
      screen.getByRole('button', { name: 'Leave review and rating for restaurant' })
    ).toBeDisabled();
  });
});
