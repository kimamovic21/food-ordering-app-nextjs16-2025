import mongoose from 'mongoose';
import { NextRequest } from 'next/server';
import { Restaurant } from '@/models/restaurant';
import { RestaurantReview } from '@/models/restaurantReview';
import { User } from '@/models/user';
import { Order } from '@/models/order';
import { createMongoMemoryTestServer } from '../utils/mongoMemoryServer';

const auth = vi.hoisted(() => ({ email: 'a@example.com' as string | null }));
vi.mock('@/libs/authOptions', () => ({ authOptions: {} }));
vi.mock('@/libs/mongoConnect', () => ({ mongoConnect: vi.fn() }));
vi.mock('next-auth/next', () => ({
  getServerSession: async () => (auth.email ? { user: { email: auth.email } } : null),
}));

describe('restaurant and personal review persistence', () => {
  let database: Awaited<ReturnType<typeof createMongoMemoryTestServer>>;
  const a = new mongoose.Types.ObjectId();
  const b = new mongoose.Types.ObjectId();
  const restaurant = new mongoose.Types.ObjectId();
  const other = new mongoose.Types.ObjectId();
  const createdAt = new Date('2026-01-01T00:00:00Z');
  const seed = (changes: Record<string, unknown> = {}) => ({
    userId: a,
    restaurantId: restaurant,
    orderId: new mongoose.Types.ObjectId(),
    rating: 5,
    reviewText: 'Great food and service',
    createdAt,
    updatedAt: createdAt,
    ...changes,
  });
  const publicGet = async (query = '', id = String(restaurant)) => {
    const { GET } = await import('@/app/api/restaurants/[id]/reviews/route');
    return GET(new NextRequest(`http://localhost/api/restaurants/${id}/reviews?${query}`), {
      params: Promise.resolve({ id }),
    });
  };
  const personalGet = async (query = '') => {
    const { GET } = await import('@/app/api/reviews/route');
    return GET(new Request(`http://localhost/api/reviews?${query}`));
  };
  beforeAll(async () => {
    database = await createMongoMemoryTestServer();
    await RestaurantReview.init();
    await User.collection.insertMany([
      {
        _id: a,
        name: 'Customer A',
        email: 'a@example.com',
        role: 'user',
        image: 'avatar-a',
        password: 'private',
      },
      { _id: b, name: 'Customer B', email: 'b@example.com', role: 'user' },
    ]);
    await Restaurant.collection.insertMany([
      { _id: restaurant, ownerId: a, name: 'Pizza [One]' },
      { _id: other, ownerId: b, name: 'Other restaurant' },
    ]);
  }, 60000);
  beforeEach(async () => {
    auth.email = 'a@example.com';
    await RestaurantReview.deleteMany({});
    await Order.deleteMany({});
  });
  afterAll(async () => {
    await database?.stop();
  });

  it('reaches reviews beyond 50 with equal dates despite a new arrival between pages', async () => {
    await RestaurantReview.insertMany(
      Array.from({ length: 60 }, (_, index) => seed({ rating: index < 50 ? 5 : 1 }))
    );
    const first = await (await publicGet('limit=20')).json();
    expect(first.reviews).toHaveLength(20);
    expect(first.summary.totalCount).toBe(60);
    expect(first.summary.averageRating).toBeCloseTo(260 / 60);
    expect(first.reviews[0].user).toEqual({ name: 'Customer A', image: 'avatar-a' });
    expect(first.reviews[0]).not.toHaveProperty('userId');
    await RestaurantReview.create(seed({ createdAt: new Date('2026-01-02T00:00:00Z') }));
    const second = await (await publicGet(`limit=20&cursor=${first.meta.nextCursor}`)).json();
    const third = await (await publicGet(`limit=20&cursor=${second.meta.nextCursor}`)).json();
    const ids = [...first.reviews, ...second.reviews, ...third.reviews].map(
      (row: { _id: string }) => row._id
    );
    expect(ids).toHaveLength(60);
    expect(new Set(ids).size).toBe(60);
    expect(third.meta).toMatchObject({ hasMore: false, nextCursor: null });
    expect(third.summary.totalCount).toBe(61);
  });

  it('filters the list without filtering the overall rating or including another restaurant', async () => {
    await RestaurantReview.insertMany([seed(), seed({ rating: 1 }), seed({ restaurantId: other })]);
    const body = await (await publicGet('rating=5')).json();
    expect(body.reviews).toHaveLength(1);
    expect(body.meta.totalCount).toBe(1);
    expect(body.summary).toMatchObject({ totalCount: 2, averageRating: 3 });
    expect(body.summary.distribution).toContainEqual({ rating: 1, count: 1 });
  });

  it('handles empty results, legacy offsets and a missing reviewer', async () => {
    const empty = await (await publicGet()).json();
    expect(empty.summary).toMatchObject({ totalCount: 0, averageRating: 0 });
    expect(empty.meta).toMatchObject({ hasMore: false, nextCursor: null });
    await RestaurantReview.insertMany([seed({ userId: new mongoose.Types.ObjectId() }), seed()]);
    const body = await (await publicGet('limit=1&offset=1')).json();
    expect(body.reviews).toHaveLength(1);
    expect(body.reviews[0].user.name).toBe('Anonymous user');
    expect(body.meta).toMatchObject({ offset: 1, nextOffset: 2, hasMore: false });
  });

  it('keeps personal results private and filters literal restaurant names before pagination', async () => {
    await RestaurantReview.insertMany([
      seed(),
      seed(),
      seed({ restaurantId: other }),
      seed({ userId: b }),
    ]);
    const response = await personalGet('limit=1&search=%5BOne%5D');
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    const first = await response.json();
    expect(first.meta.totalCount).toBe(2);
    expect(first.reviews).toHaveLength(1);
    const second = await (
      await personalGet(`limit=1&search=%5BOne%5D&cursor=${first.meta.nextCursor}`)
    ).json();
    expect(second.reviews[0]._id).not.toBe(first.reviews[0]._id);
    expect(second.meta.hasMore).toBe(false);
    expect((await (await personalGet('search=.*')).json()).meta.totalCount).toBe(0);
    auth.email = 'b@example.com';
    expect((await (await personalGet()).json()).meta.totalCount).toBe(1);
    auth.email = null;
    expect((await personalGet()).status).toBe(401);
  });

  it('rejects malformed pagination and invalid or missing restaurants', async () => {
    for (const query of ['cursor=invalid', 'rating=6', 'limit=-1']) {
      expect((await publicGet(query)).status).toBe(400);
      expect((await personalGet(query)).status).toBe(400);
    }
    expect((await publicGet('', 'invalid')).status).toBe(400);
    expect((await publicGet('', String(new mongoose.Types.ObjectId()))).status).toBe(404);
  });

  it('preserves paid/completed/owner/duplicate guards and the orderId lookup contract', async () => {
    const orderId = new mongoose.Types.ObjectId();
    await Order.collection.insertOne({
      _id: orderId,
      userId: a,
      restaurantId: restaurant,
      orderStatus: 'placed',
      orderPaid: false,
    });
    const { POST } = await import('@/app/api/reviews/route');
    const post = () =>
      POST(
        new Request('http://localhost/api/reviews', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId, rating: 5, reviewText: 'Excellent food' }),
        })
      );
    expect((await post()).status).toBe(400);
    await Order.collection.updateOne(
      { _id: orderId },
      { $set: { orderStatus: 'completed', orderPaid: true } }
    );
    auth.email = 'b@example.com';
    expect((await post()).status).toBe(403);
    expect((await personalGet(`orderId=${orderId}`)).status).toBe(403);
    auth.email = 'a@example.com';
    expect((await post()).status).toBe(200);
    expect((await post()).status).toBe(409);
    const body = await (await personalGet(`orderId=${orderId}`)).json();
    expect(body.review).toMatchObject({
      orderId: String(orderId),
      rating: 5,
      reviewText: 'Excellent food',
    });
    expect(body).not.toHaveProperty('reviews');
  });
});
