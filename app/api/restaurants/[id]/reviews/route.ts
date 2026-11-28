import { NextRequest, NextResponse } from 'next/server';
import { mongoConnect } from '@/libs/mongoConnect';
import { Restaurant } from '@/models/restaurant';
import { RestaurantReview } from '@/models/restaurantReview';
import { User } from '@/models/user';
import mongoose from 'mongoose';
import {
  buildReviewSummary,
  encodeReviewCursor,
  parseReviewQuery,
  reviewCursorFilter,
  ReviewQueryError,
} from '@/libs/reviewPagination';

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    await mongoConnect();

    const { id } = await context.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid restaurant ID' }, { status: 400 });
    }

    const restaurant = await Restaurant.findById(id).select('name').lean();

    if (!restaurant) {
      return NextResponse.json({ error: 'Restaurant not found' }, { status: 404 });
    }

    const { searchParams } = new URL(req.url);
    const { limit, offset, rating, cursor } = parseReviewQuery(searchParams, 10);

    const filter = {
      restaurantId: id,
      ...(rating ? { rating } : {}),
      ...reviewCursorFilter(cursor),
    };

    const [ratingGroups, rawReviews] = await Promise.all([
      RestaurantReview.aggregate<{ _id: number; count: number }>([
        { $match: { restaurantId: new mongoose.Types.ObjectId(id) } },
        { $group: { _id: '$rating', count: { $sum: 1 } } },
      ]),
      RestaurantReview.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(offset)
        .limit(limit + 1)
        .select('rating reviewText createdAt userId')
        .populate({ path: 'userId', model: User, select: 'name image' })
        .lean(),
    ]);

    const summary = buildReviewSummary(ratingGroups);
    const totalCount = rating
      ? summary.distribution.find((item) => item.rating === rating)?.count || 0
      : summary.totalCount;
    const hasMore = rawReviews.length > limit;
    const page = rawReviews.slice(0, limit);
    const reviews = page.map((review: any) => ({
      _id: String(review._id),
      rating: Number(review.rating) || 0,
      reviewText: review.reviewText || '',
      createdAt: review.createdAt,
      user: {
        name: review?.userId?.name || 'Anonymous user',
        image: review?.userId?.image || null,
      },
    }));

    const nextOffset = offset + reviews.length;

    return NextResponse.json(
      {
        restaurant: {
          _id: String(restaurant._id),
          name: restaurant.name,
        },
        reviews,
        summary,
        meta: {
          totalCount,
          offset,
          limit,
          nextOffset,
          hasMore,
          nextCursor: hasMore ? encodeReviewCursor(page[page.length - 1]) : null,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof ReviewQueryError)
      return NextResponse.json({ error: error.message }, { status: 400 });
    console.error('Error fetching restaurant reviews:', error);
    return NextResponse.json({ error: 'Failed to fetch restaurant reviews' }, { status: 500 });
  }
}
