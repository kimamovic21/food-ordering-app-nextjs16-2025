import { Types } from 'mongoose';
import { z } from 'zod';
import type { ReviewRatingSummary } from '@/types/review';

const cursorSchema = z
  .object({
    id: z.string().regex(/^[a-f\d]{24}$/i),
    createdAt: z.iso.datetime(),
  })
  .strict();

export class ReviewQueryError extends Error {}

export function parseReviewQuery(params: URLSearchParams, defaultLimit = 20) {
  const integer = (key: string, fallback: number, minimum: number) => {
    const value = params.get(key);
    if (value === null) return fallback;
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < minimum) {
      throw new ReviewQueryError(`Invalid ${key}.`);
    }
    return Number(value);
  };
  const limit = Math.min(integer('limit', defaultLimit, 1), 50);
  const offset = integer('offset', 0, 0);
  const rawRating = params.get('rating');
  const rating = !rawRating || rawRating === 'all' ? null : Number(rawRating);
  if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) {
    throw new ReviewQueryError('Rating must be a whole number between 1 and 5');
  }
  const rawCursor = params.get('cursor');
  let cursor: z.infer<typeof cursorSchema> | null = null;
  if (rawCursor !== null) {
    if (offset > 0) throw new ReviewQueryError('Use cursor or offset, not both.');
    try {
      if (!rawCursor || rawCursor.length > 512 || !/^[A-Za-z0-9_-]+$/.test(rawCursor))
        throw new Error();
      cursor = cursorSchema.parse(JSON.parse(Buffer.from(rawCursor, 'base64url').toString('utf8')));
    } catch {
      throw new ReviewQueryError('Invalid review cursor.');
    }
  }
  const search = params.get('search')?.trim() || '';
  if (search.length > 100) throw new ReviewQueryError('Search must be 100 characters or fewer.');
  return { limit, offset, rating, cursor, search };
}

export function reviewCursorFilter(cursor: ReturnType<typeof parseReviewQuery>['cursor']) {
  if (!cursor) return {};
  const createdAt = new Date(cursor.createdAt);
  return {
    $or: [
      { createdAt: { $lt: createdAt } },
      { createdAt, _id: { $lt: new Types.ObjectId(cursor.id) } },
    ],
  };
}

export function encodeReviewCursor(review: { _id: unknown; createdAt: Date | string }) {
  return Buffer.from(
    JSON.stringify({
      id: String(review._id),
      createdAt: new Date(review.createdAt).toISOString(),
    })
  ).toString('base64url');
}

export function buildReviewSummary(groups: { _id: number; count: number }[]): ReviewRatingSummary {
  const distribution = [5, 4, 3, 2, 1].map((rating) => ({
    rating,
    count: groups.find((group) => group._id === rating)?.count || 0,
  }));
  const totalCount = distribution.reduce((total, item) => total + item.count, 0);
  const totalRating = distribution.reduce((total, item) => total + item.rating * item.count, 0);
  return { totalCount, averageRating: totalCount ? totalRating / totalCount : 0, distribution };
}
