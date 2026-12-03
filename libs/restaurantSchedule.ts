import { z } from 'zod';
import type { RestaurantWorkingHour } from '@/types/restaurant';

export class RestaurantScheduleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RestaurantScheduleError';
  }
}

export const parseRestaurantClock = (value: unknown) => {
  if (typeof value !== 'string' || !/^\d{1,2}:\d{2}$/.test(value)) return null;
  const [hour, minute] = value.split(':').map(Number);
  return hour < 24 && minute < 60 ? { hour, minute } : null;
};

const clockSchema = z.string().refine((value) => value === '' || parseRestaurantClock(value), {
  message: 'Working hours must use a valid time between 00:00 and 23:59.',
});

const workingHoursSchema = z
  .array(
    z.object({
      day: z.enum(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']),
      openTime: clockSchema,
      closeTime: clockSchema,
      isClosed: z.boolean().default(false),
    })
  )
  .max(7)
  .superRefine((hours, ctx) => {
    const days = new Set<string>();
    hours.forEach((entry, index) => {
      if (days.has(entry.day)) {
        ctx.addIssue({
          code: 'custom',
          path: [index, 'day'],
          message: `Duplicate working hours for ${entry.day}.`,
        });
      }
      days.add(entry.day);
      if (entry.isClosed) return;
      const open = parseRestaurantClock(entry.openTime);
      const close = parseRestaurantClock(entry.closeTime);
      if (!open || !close) {
        ctx.addIssue({
          code: 'custom',
          path: [index, 'openTime'],
          message: `Opening and closing times are required for ${entry.day}.`,
        });
      } else if (open.hour * 60 + open.minute >= close.hour * 60 + close.minute) {
        ctx.addIssue({
          code: 'custom',
          path: [index, 'closeTime'],
          message: `Closing time must be after opening time on ${entry.day}. Overnight hours are not supported.`,
        });
      }
    });
  });

export const normalizeRestaurantWorkingHours = (value: unknown): RestaurantWorkingHour[] => {
  const result = workingHoursSchema.safeParse(value === undefined ? [] : value);
  if (!result.success) {
    throw new RestaurantScheduleError(`Invalid working hours: ${result.error.issues[0].message}`);
  }
  return result.data.map((entry) => ({
    ...entry,
    openTime: entry.openTime ? entry.openTime.padStart(5, '0') : '',
    closeTime: entry.closeTime ? entry.closeTime.padStart(5, '0') : '',
  }));
};

const calendarDateSchema = z.iso.date();
const timestampSchema = z.iso.datetime({ offset: true });

// Blocked days are calendar dates stored as UTC midnight, not local instants.
export const getRestaurantBlockedDateKey = (value: unknown): string | null => {
  if (typeof value === 'string' && calendarDateSchema.safeParse(value).success) return value;
  if (
    !(value instanceof Date) &&
    !(typeof value === 'string' && timestampSchema.safeParse(value).success)
  )
    return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
};

const blockedDatesSchema = z.array(
  z.object({
    date: z
      .union([z.string(), z.date()])
      .refine((value) => getRestaurantBlockedDateKey(value) !== null),
    reason: z.string().trim().min(1),
  })
);

export const normalizeRestaurantBlockedDates = (value: unknown) => {
  const result = blockedDatesSchema.safeParse(value === undefined ? [] : value);
  if (!result.success) throw new RestaurantScheduleError('Invalid blocked date entry');
  return result.data.map((entry) => ({
    date: new Date(`${getRestaurantBlockedDateKey(entry.date)}T00:00:00.000Z`),
    reason: entry.reason,
  }));
};
