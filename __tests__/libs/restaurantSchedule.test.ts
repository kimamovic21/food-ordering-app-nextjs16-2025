import {
  getRestaurantBlockedDateKey,
  normalizeRestaurantBlockedDates,
  normalizeRestaurantWorkingHours,
  RestaurantScheduleError,
} from '@/libs/restaurantSchedule';

const monday = { day: 'monday', openTime: '09:00', closeTime: '21:00' };

describe('restaurant schedule validation', () => {
  it('preserves valid partial schedules and normalizes legacy one-digit hours', () => {
    expect(normalizeRestaurantWorkingHours([{ ...monday, openTime: '9:00' }])).toEqual([
      { ...monday, isClosed: false },
    ]);
    expect(normalizeRestaurantWorkingHours(undefined)).toEqual([]);
    expect(normalizeRestaurantWorkingHours([])).toEqual([]);
    expect(
      normalizeRestaurantWorkingHours([{ ...monday, isClosed: true, openTime: '', closeTime: '' }])
    ).toHaveLength(1);
  });

  it.each([
    null,
    {},
    [null],
    [{ ...monday, day: 'not-a-day' }],
    [monday, monday],
    [{ ...monday, openTime: '09:60' }],
    [{ ...monday, closeTime: '24:00' }],
    [{ ...monday, openTime: '23:00', closeTime: '08:00' }],
    [{ ...monday, closeTime: '09:00' }],
    [{ ...monday, openTime: '' }],
    [{ ...monday, isClosed: 'false' }],
  ])('rejects malformed schedule %j', (value) => {
    expect(() => normalizeRestaurantWorkingHours(value)).toThrow(RestaurantScheduleError);
  });

  it('normalizes valid blocked calendar days without shifting the selected day', () => {
    for (const date of [
      '2026-12-01',
      '2026-12-01T00:00:00.000Z',
      new Date('2026-12-01T00:00:00Z'),
    ]) {
      expect(getRestaurantBlockedDateKey(date)).toBe('2026-12-01');
      expect(normalizeRestaurantBlockedDates([{ date, reason: ' Holiday ' }])).toEqual([
        { date: new Date('2026-12-01T00:00:00Z'), reason: 'Holiday' },
      ]);
    }
    expect(normalizeRestaurantBlockedDates(undefined)).toEqual([]);
    expect(getRestaurantBlockedDateKey('2028-02-29')).toBe('2028-02-29');
  });

  it.each([
    '2026-02-30',
    '2026-02-29',
    '2026-02-30T00:00:00Z',
    '2026-13-01',
    '2026-12-01T00:00:00',
    '',
    null,
    new Date('invalid'),
  ])('rejects invalid blocked dates instead of rolling them forward: %s', (date) => {
    expect(getRestaurantBlockedDateKey(date)).toBeNull();
    expect(() => normalizeRestaurantBlockedDates([{ date, reason: 'Holiday' }])).toThrow(
      'Invalid blocked date entry'
    );
  });

  it('rejects blank reasons and malformed blocked-date collections', () => {
    expect(() => normalizeRestaurantBlockedDates([{ date: '2026-12-01', reason: ' ' }])).toThrow(
      RestaurantScheduleError
    );
    expect(() => normalizeRestaurantBlockedDates([null])).toThrow(RestaurantScheduleError);
    expect(() => normalizeRestaurantBlockedDates({})).toThrow(RestaurantScheduleError);
  });
});
