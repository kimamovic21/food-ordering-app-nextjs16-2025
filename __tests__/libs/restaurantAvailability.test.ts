import { describe, expect, it } from 'vitest';
import {
  getClosingSoonCheckoutMessage,
  getRestaurantOrderingStatus,
  getNextOpeningSummary,
  hasCoordinatePair,
  isRestaurantOpen,
  isValidCoordinate,
  normalizeDeliveryRadiusKm,
} from '@/libs/restaurantAvailability';

const openWorkingHours = [
  { day: 'wednesday', openTime: '09:00', closeTime: '21:00', isClosed: false },
];

describe('restaurant availability helpers', () => {
  it('detects working hours and blocked dates', () => {
    const date = new Date('2026-06-24T12:00:00+02:00');

    expect(isRestaurantOpen(openWorkingHours, [], date)).toBe(true);
    expect(
      isRestaurantOpen(openWorkingHours, [{ date: '2026-06-24', reason: 'Holiday' }], date)
    ).toBe(false);
  });

  it('explains when a closed restaurant opens next', () => {
    expect(getNextOpeningSummary(openWorkingHours, [], new Date('2026-06-24T08:00:00+02:00'))).toBe(
      'This restaurant opens today at 09:00.'
    );

    expect(getNextOpeningSummary(openWorkingHours, [], new Date('2026-06-24T22:00:00+02:00'))).toBe(
      'This restaurant opens Wednesday at 09:00.'
    );
  });

  it('blocks checkout during the last hour before closing while keeping the restaurant open', () => {
    const cutoffTime = new Date('2026-06-24T20:00:00+02:00');
    const tooLateTime = new Date('2026-06-24T20:15:00+02:00');

    expect(isRestaurantOpen(openWorkingHours, [], tooLateTime)).toBe(true);
    expect(getClosingSoonCheckoutMessage(openWorkingHours, [], cutoffTime)).toBeNull();
    expect(getClosingSoonCheckoutMessage(openWorkingHours, [], tooLateTime)).toContain(
      'Orders must be placed at least 60 minutes before closing'
    );

    const status = getRestaurantOrderingStatus({
      restaurant: {
        workingHours: openWorkingHours,
        blockedDates: [],
      },
      now: tooLateTime,
    });

    expect(status.isOpen).toBe(true);
    expect(status.isClosingSoonForCheckout).toBe(true);
    expect(status.isAcceptingOrders).toBe(false);
  });

  it('normalizes delivery radius to recommended app bounds', () => {
    expect(normalizeDeliveryRadiusKm(undefined)).toBe(10);
    expect(normalizeDeliveryRadiusKm(0)).toBe(10);
    expect(normalizeDeliveryRadiusKm(18)).toBe(15);
    expect(normalizeDeliveryRadiusKm(7)).toBe(7);
  });

  it('does not treat missing coordinate values as zero', () => {
    expect(isValidCoordinate(null)).toBe(false);
    expect(isValidCoordinate(undefined)).toBe(false);
    expect(isValidCoordinate('')).toBe(false);
    expect(hasCoordinatePair(null, null)).toBe(false);
    expect(hasCoordinatePair('', '')).toBe(false);
  });

  it('blocks paused restaurants before radius checks', () => {
    const status = getRestaurantOrderingStatus({
      restaurant: {
        isPaused: true,
        pauseReason: 'Kitchen is full',
        workingHours: openWorkingHours,
        blockedDates: [],
        latitude: 43.8563,
        longitude: 18.4131,
      },
      deliveryLatitude: 43.8563,
      deliveryLongitude: 18.4131,
      now: new Date('2026-06-24T12:00:00+02:00'),
    });

    expect(status.isAcceptingOrders).toBe(false);
    expect(status.reason).toBe('Kitchen is full');
  });

  it('returns distance status for delivery radius', () => {
    const status = getRestaurantOrderingStatus({
      restaurant: {
        workingHours: openWorkingHours,
        blockedDates: [],
        latitude: 43.8563,
        longitude: 18.4131,
        deliveryRadiusKm: 1,
      },
      deliveryLatitude: 43.8663,
      deliveryLongitude: 18.4231,
      now: new Date('2026-06-24T12:00:00+02:00'),
    });

    expect(status.isWithinDeliveryRadius).toBe(false);
    expect(status.isAcceptingOrders).toBe(false);
    expect(status.reason).toContain('This restaurant delivers within 1 km');
  });
});

describe('Sarajevo restaurant calendar', () => {
  const tuesday = [{ day: 'tuesday', openTime: '09:00', closeTime: '17:00' }];

  it('uses Sarajevo time even when UTC server clocks are before opening', () => {
    expect(isRestaurantOpen(tuesday, [], new Date('2026-12-01T07:59:59Z'))).toBe(false);
    expect(isRestaurantOpen(tuesday, [], new Date('2026-12-01T08:00:00Z'))).toBe(true);
    expect(isRestaurantOpen(tuesday, [], new Date('2026-12-01T08:30:00Z'))).toBe(true);
    expect(
      getClosingSoonCheckoutMessage(tuesday, [], new Date('2026-12-01T15:30:00Z'))
    ).not.toBeNull();
    expect(isRestaurantOpen(tuesday, [], new Date('2026-12-01T16:00:00Z'))).toBe(true);
    expect(isRestaurantOpen(tuesday, [], new Date('2026-12-01T16:00:00.001Z'))).toBe(false);
  });

  it('preserves the exact sixty-minute cutoff boundary', () => {
    expect(getClosingSoonCheckoutMessage(tuesday, [], new Date('2026-12-01T15:00:00Z'))).toBeNull();
    expect(
      getClosingSoonCheckoutMessage(tuesday, [], new Date('2026-12-01T15:00:00.001Z'))
    ).not.toBeNull();
  });

  it.each(['2026-03-29T01:30:00Z', '2026-10-25T00:30:00Z', '2026-10-25T01:30:00Z'])(
    'keeps a valid window open through the DST transition at %s',
    (instant) => {
      const hours = [{ day: 'sunday', openTime: '00:00', closeTime: '05:00' }];
      expect(isRestaurantOpen(hours, [], new Date(instant))).toBe(true);
      expect(getClosingSoonCheckoutMessage(hours, [], new Date(instant))).toBeNull();
    }
  );

  it('does not silently normalize a nonexistent spring DST opening time', () => {
    const hours = [{ day: 'sunday', openTime: '02:30', closeTime: '06:00' }];
    expect(isRestaurantOpen(hours, [], new Date('2026-03-29T02:00:00Z'))).toBe(false);
    expect(getNextOpeningSummary(hours, [], new Date('2026-03-29T02:00:00Z'))).toBe(
      'This restaurant opens Sunday at 02:30.'
    );
  });

  it('uses the first opening and last closing occurrence of autumn repeated clock times', () => {
    const hours = [{ day: 'sunday', openTime: '02:15', closeTime: '02:45' }];
    expect(isRestaurantOpen(hours, [], new Date('2026-10-25T00:14:59Z'))).toBe(false);
    expect(isRestaurantOpen(hours, [], new Date('2026-10-25T00:15:00Z'))).toBe(true);
    expect(isRestaurantOpen(hours, [], new Date('2026-10-25T00:30:00Z'))).toBe(true);
    expect(isRestaurantOpen(hours, [], new Date('2026-10-25T01:30:00Z'))).toBe(true);
    expect(isRestaurantOpen(hours, [], new Date('2026-10-25T01:45:00.001Z'))).toBe(false);
    expect(getClosingSoonCheckoutMessage(hours, [], new Date('2026-10-25T00:45:00Z'))).toBeNull();
    expect(
      getClosingSoonCheckoutMessage(hours, [], new Date('2026-10-25T00:45:00.001Z'))
    ).not.toBeNull();
    expect(getNextOpeningSummary(hours, [], new Date('2026-10-25T00:30:00Z'))).toBeNull();
  });

  it('does not turn reversed or equal clock ranges into valid windows during the autumn repeat', () => {
    for (const closeTime of ['02:00', '02:15']) {
      const hours = [{ day: 'sunday', openTime: '02:15', closeTime }];
      expect(isRestaurantOpen(hours, [], new Date('2026-10-25T00:30:00Z'))).toBe(false);
    }
  });

  it('blocks the whole Sarajevo calendar day, including the previous UTC date', () => {
    const hours = ['monday', 'tuesday', 'wednesday'].map((day) => ({
      day,
      openTime: '00:00',
      closeTime: '23:59',
    }));
    const blocked = [{ date: new Date('2026-12-01T00:00:00.000Z'), reason: 'Holiday' }];
    expect(isRestaurantOpen(hours, blocked, new Date('2026-11-30T22:58:00Z'))).toBe(true);
    expect(isRestaurantOpen(hours, blocked, new Date('2026-11-30T23:00:00Z'))).toBe(false);
    expect(isRestaurantOpen(hours, blocked, new Date('2026-12-01T22:58:00Z'))).toBe(false);
    expect(isRestaurantOpen(hours, blocked, new Date('2026-12-01T23:00:00Z'))).toBe(true);
  });

  it('labels today/tomorrow by Sarajevo midnight rather than UTC midnight', () => {
    expect(getNextOpeningSummary(tuesday, [], new Date('2026-11-30T22:30:00Z'))).toBe(
      'This restaurant opens tomorrow at 09:00.'
    );
    expect(getNextOpeningSummary(tuesday, [], new Date('2026-11-30T23:30:00Z'))).toBe(
      'This restaurant opens today at 09:00.'
    );
  });

  it('skips blocked days and advances calendar days across DST', () => {
    const hours = ['sunday', 'monday'].map((day) => ({
      day,
      openTime: '09:00',
      closeTime: '17:00',
    }));
    expect(getNextOpeningSummary(hours, [], new Date('2026-03-28T22:30:00Z'))).toBe(
      'This restaurant opens tomorrow at 09:00.'
    );
    expect(
      getNextOpeningSummary(hours, [{ date: '2026-03-29' }], new Date('2026-03-28T22:30:00Z'))
    ).toBe('This restaurant opens Monday at 09:00.');
  });

  it.each([
    { openTime: '25:00', closeTime: '26:00' },
    { openTime: '09:60', closeTime: '17:00' },
    { openTime: '23:00', closeTime: '08:00' },
    { openTime: '09:00', closeTime: '09:00' },
    { openTime: '', closeTime: '17:00' },
    { openTime: undefined, closeTime: '17:00' },
  ])('treats malformed legacy hours as closed: %j', (clock) => {
    const hours = [{ day: 'tuesday', ...clock }] as typeof tuesday;
    expect(isRestaurantOpen(hours, [], new Date('2026-12-01T12:00:00Z'))).toBe(false);
    expect(getNextOpeningSummary(hours, [], new Date('2026-12-01T12:00:00Z'))).toContain(
      'not accepting orders'
    );
  });

  it('fails closed for duplicate days, closed days and invalid instants', () => {
    const now = new Date('2026-12-01T12:00:00Z');
    expect(isRestaurantOpen([...tuesday, ...tuesday], [], now)).toBe(false);
    expect(isRestaurantOpen([{ ...tuesday[0], isClosed: true }], [], now)).toBe(false);
    expect(isRestaurantOpen(tuesday, [], new Date('invalid'))).toBe(false);
    expect(getNextOpeningSummary([], [], now)).toContain('not accepting orders');
  });
});
