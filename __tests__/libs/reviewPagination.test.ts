import { Types } from 'mongoose';
import {
  buildReviewSummary,
  encodeReviewCursor,
  parseReviewQuery,
  reviewCursorFilter,
} from '@/libs/reviewPagination';

describe('review pagination and global rating summary', () => {
  it('weights every review, not just the visible page, and returns all five buckets', () => {
    const summary = buildReviewSummary([
      { _id: 5, count: 50 },
      { _id: 1, count: 10 },
    ]);
    expect(summary.totalCount).toBe(60);
    expect(summary.averageRating).toBeCloseTo(260 / 60);
    expect(summary.distribution).toEqual([
      { rating: 5, count: 50 },
      { rating: 4, count: 0 },
      { rating: 3, count: 0 },
      { rating: 2, count: 0 },
      { rating: 1, count: 10 },
    ]);
    expect(buildReviewSummary([])).toEqual({
      totalCount: 0,
      averageRating: 0,
      distribution: [5, 4, 3, 2, 1].map((rating) => ({ rating, count: 0 })),
    });
  });

  it('round-trips the date/id cursor and uses id as a tie-breaker', () => {
    const row = { _id: new Types.ObjectId(), createdAt: new Date('2026-01-01T00:00:00Z') };
    const { cursor } = parseReviewQuery(new URLSearchParams({ cursor: encodeReviewCursor(row) }));
    expect(cursor).toEqual({ id: String(row._id), createdAt: row.createdAt.toISOString() });
    expect(reviewCursorFilter(cursor)).toEqual({
      $or: [
        { createdAt: { $lt: row.createdAt } },
        { createdAt: row.createdAt, _id: { $lt: row._id } },
      ],
    });
    expect(reviewCursorFilter(null)).toEqual({});
  });

  it('bounds page size, preserves offset callers and trims search', () => {
    expect(
      parseReviewQuery(new URLSearchParams('limit=1000&offset=20&search=%20pizza%20'))
    ).toMatchObject({ limit: 50, offset: 20, search: 'pizza', rating: null });
    expect(parseReviewQuery(new URLSearchParams(), 10).limit).toBe(10);
    expect(parseReviewQuery(new URLSearchParams()).limit).toBe(20);
  });

  it.each([
    'limit=0',
    'limit=-2',
    'limit=abc',
    'offset=1.2',
    'rating=6',
    'rating=2.5',
    'cursor=bad',
    'cursor=',
    `search=${'x'.repeat(101)}`,
  ])('rejects malformed input: %s', (query) => {
    expect(() => parseReviewQuery(new URLSearchParams(query))).toThrow();
  });

  it('rejects mixed cursor/offset pagination and invalid cursor contents', () => {
    const cursor = encodeReviewCursor({ _id: new Types.ObjectId(), createdAt: new Date() });
    expect(() => parseReviewQuery(new URLSearchParams({ cursor, offset: '1' }))).toThrow(
      'not both'
    );
    const invalid = Buffer.from(JSON.stringify({ id: 'bad', createdAt: 'yesterday' })).toString(
      'base64url'
    );
    expect(() => parseReviewQuery(new URLSearchParams({ cursor: invalid }))).toThrow(
      'Invalid review cursor'
    );
  });
});
