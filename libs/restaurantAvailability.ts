import { TZDate, tzOffset } from '@date-fns/tz';
import { APP_TIME_ZONE, formatWeekdayKey, formatWeekdayName } from '@/libs/dateFormat';
import { getRestaurantBlockedDateKey, parseRestaurantClock } from '@/libs/restaurantSchedule';
import type { RestaurantBlockedDate, RestaurantWorkingHour } from '@/types/restaurant';

export type { RestaurantBlockedDate, RestaurantWorkingHour } from '@/types/restaurant';

export const DEFAULT_DELIVERY_RADIUS_KM = 10;
export const MAX_DELIVERY_RADIUS_KM = 15;
export const CHECKOUT_CUTOFF_BEFORE_CLOSE_MINUTES = 60;

export const normalizeDeliveryRadiusKm = (value: unknown) => {
  const radius = Number(value);

  if (!Number.isFinite(radius) || radius <= 0) {
    return DEFAULT_DELIVERY_RADIUS_KM;
  }

  return Math.min(MAX_DELIVERY_RADIUS_KM, Math.max(1, radius));
};

const getDayName = (date: Date) => formatWeekdayKey(date);

const dayLabel = (date: Date, baseDate: Date) => {
  if (isSameLocalDate(date, baseDate)) return 'today';

  const tomorrow = new TZDate(baseDate, APP_TIME_ZONE);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (isSameLocalDate(date, tomorrow)) return 'tomorrow';

  return formatWeekdayName(date);
};

const localDateKey = (date: Date) => {
  const zoned = new TZDate(date, APP_TIME_ZONE);
  return `${zoned.getFullYear()}-${String(zoned.getMonth() + 1).padStart(2, '0')}-${String(zoned.getDate()).padStart(2, '0')}`;
};

const isSameLocalDate = (left: Date, right: Date) => localDateKey(left) === localDateKey(right);

const isBlockedOnDate = (blockedDates: RestaurantBlockedDate[] = [], targetDate: Date) => {
  const targetKey = localDateKey(targetDate);
  return blockedDates.some(
    (blockedDate) => getRestaurantBlockedDateKey(blockedDate?.date) === targetKey
  );
};

const parseTimeForDate = (
  clock: { hour: number; minute: number },
  targetDate: Date,
  boundary: 'open' | 'close'
) => {
  const local = new TZDate(targetDate, APP_TIME_ZONE);
  const wallTime = Date.UTC(
    local.getFullYear(),
    local.getMonth(),
    local.getDate(),
    clock.hour,
    clock.minute
  );
  // Resolve both offsets around a DST change explicitly; native setters can pick
  // different occurrences of an ambiguous clock time depending on the host zone.
  const offsets = new Set(
    [-1, 0, 1].map((day) => tzOffset(APP_TIME_ZONE, new Date(wallTime + day * 86_400_000)))
  );
  const candidates = [...offsets]
    .map((offset) => new TZDate(wallTime - offset * 60_000, APP_TIME_ZONE))
    .filter(
      (date) =>
        date.getFullYear() === local.getFullYear() &&
        date.getMonth() === local.getMonth() &&
        date.getDate() === local.getDate() &&
        date.getHours() === clock.hour &&
        date.getMinutes() === clock.minute
    );
  if (!candidates.length) return null; // Nonexistent spring-forward clock time.
  const timestamps = candidates.map((date) => date.getTime());
  return new Date(boundary === 'open' ? Math.min(...timestamps) : Math.max(...timestamps));
};

const getTodayWorkingHoursWindow = (
  workingHours: RestaurantWorkingHour[] = [],
  blockedDates: RestaurantBlockedDate[] = [],
  targetDate = new Date()
) => {
  if (Number.isNaN(targetDate.getTime()) || isBlockedOnDate(blockedDates, targetDate)) {
    return null;
  }

  const day = getDayName(targetDate);
  const matches = workingHours.filter((hours) => hours?.day === day);
  const todayHours = matches.length === 1 ? matches[0] : null;
  if (!todayHours || todayHours.isClosed) {
    return null;
  }

  const openClock = parseRestaurantClock(todayHours.openTime);
  const closeClock = parseRestaurantClock(todayHours.closeTime);
  if (
    !openClock ||
    !closeClock ||
    openClock.hour * 60 + openClock.minute >= closeClock.hour * 60 + closeClock.minute
  )
    return null;
  const openTime = parseTimeForDate(openClock, targetDate, 'open');
  const closeTime = parseTimeForDate(closeClock, targetDate, 'close');

  if (!openTime || !closeTime || openTime >= closeTime) {
    return null;
  }

  return { hours: todayHours, openTime, closeTime };
};

export const getNextOpeningSummary = (
  workingHours: RestaurantWorkingHour[] = [],
  blockedDates: RestaurantBlockedDate[] = [],
  targetDate = new Date()
) => {
  for (let dayOffset = 0; dayOffset < 8 && !Number.isNaN(targetDate.getTime()); dayOffset += 1) {
    const candidateDate = new TZDate(targetDate, APP_TIME_ZONE);
    candidateDate.setHours(12, 0, 0, 0);
    candidateDate.setDate(candidateDate.getDate() + dayOffset);
    const window = getTodayWorkingHoursWindow(workingHours, blockedDates, candidateDate);
    if (!window) continue;
    const { hours, openTime, closeTime } = window;

    if (dayOffset === 0 && targetDate > closeTime) {
      continue;
    }

    if (dayOffset === 0 && targetDate >= openTime && targetDate <= closeTime) {
      return null;
    }

    return `This restaurant opens ${dayLabel(candidateDate, targetDate)} at ${hours.openTime}.`;
  }

  return 'This restaurant is not accepting orders during the listed working hours.';
};

export const isRestaurantOpen = (
  workingHours: RestaurantWorkingHour[] = [],
  blockedDates: RestaurantBlockedDate[] = [],
  targetDate = new Date()
) => {
  const workingHoursWindow = getTodayWorkingHoursWindow(workingHours, blockedDates, targetDate);

  return Boolean(
    workingHoursWindow &&
    targetDate >= workingHoursWindow.openTime &&
    targetDate <= workingHoursWindow.closeTime
  );
};

export const getClosingSoonCheckoutMessage = (
  workingHours: RestaurantWorkingHour[] = [],
  blockedDates: RestaurantBlockedDate[] = [],
  targetDate = new Date()
) => {
  const workingHoursWindow = getTodayWorkingHoursWindow(workingHours, blockedDates, targetDate);

  if (
    !workingHoursWindow ||
    targetDate < workingHoursWindow.openTime ||
    targetDate > workingHoursWindow.closeTime
  ) {
    return null;
  }

  const checkoutCutoffTime =
    workingHoursWindow.closeTime.getTime() - CHECKOUT_CUTOFF_BEFORE_CLOSE_MINUTES * 60_000;

  if (targetDate.getTime() <= checkoutCutoffTime) {
    return null;
  }

  return `This restaurant closes soon. Orders must be placed at least ${CHECKOUT_CUTOFF_BEFORE_CLOSE_MINUTES} minutes before closing. Please try again during the next opening window.`;
};

export const isValidCoordinate = (value: unknown) => {
  if (value === null || value === undefined || value === '') {
    return false;
  }

  const coordinate = Number(value);
  return Number.isFinite(coordinate);
};

export const hasCoordinatePair = (latitude: unknown, longitude: unknown) =>
  isValidCoordinate(latitude) && isValidCoordinate(longitude);

export const calculateDistanceKm = (
  fromLatitude: number,
  fromLongitude: number,
  toLatitude: number,
  toLongitude: number
) => {
  const earthRadiusKm = 6371;
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const latDelta = toRadians(toLatitude - fromLatitude);
  const lonDelta = toRadians(toLongitude - fromLongitude);
  const originLat = toRadians(fromLatitude);
  const destinationLat = toRadians(toLatitude);

  const haversine =
    Math.sin(latDelta / 2) * Math.sin(latDelta / 2) +
    Math.sin(lonDelta / 2) *
      Math.sin(lonDelta / 2) *
      Math.cos(originLat) *
      Math.cos(destinationLat);

  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
};

export const getRestaurantOrderingStatus = ({
  restaurant,
  deliveryLatitude,
  deliveryLongitude,
  now = new Date(),
}: {
  restaurant: any;
  deliveryLatitude?: number | null;
  deliveryLongitude?: number | null;
  now?: Date;
}) => {
  const deliveryRadiusKm = normalizeDeliveryRadiusKm(restaurant?.deliveryRadiusKm);
  const isOpen = isRestaurantOpen(
    Array.isArray(restaurant?.workingHours) ? restaurant.workingHours : [],
    Array.isArray(restaurant?.blockedDates) ? restaurant.blockedDates : [],
    now
  );
  const isPaused = Boolean(restaurant?.isPaused);
  const closingSoonMessage = getClosingSoonCheckoutMessage(
    Array.isArray(restaurant?.workingHours) ? restaurant.workingHours : [],
    Array.isArray(restaurant?.blockedDates) ? restaurant.blockedDates : [],
    now
  );
  const pauseReason =
    typeof restaurant?.pauseReason === 'string' ? restaurant.pauseReason.trim() : '';
  const hasRestaurantLocation = hasCoordinatePair(restaurant?.latitude, restaurant?.longitude);
  const hasDeliveryLocation = hasCoordinatePair(deliveryLatitude, deliveryLongitude);
  const distanceKm =
    hasRestaurantLocation && hasDeliveryLocation
      ? calculateDistanceKm(
          Number(restaurant.latitude),
          Number(restaurant.longitude),
          Number(deliveryLatitude),
          Number(deliveryLongitude)
        )
      : null;
  const isWithinDeliveryRadius = distanceKm === null ? null : distanceKm <= deliveryRadiusKm;

  let reason: string | null = null;

  if (isPaused) {
    reason =
      pauseReason || 'This restaurant paused new orders for a little while. Please try again soon.';
  } else if (!isOpen) {
    reason =
      getNextOpeningSummary(
        Array.isArray(restaurant?.workingHours) ? restaurant.workingHours : [],
        Array.isArray(restaurant?.blockedDates) ? restaurant.blockedDates : [],
        now
      ) || 'This restaurant is not working at the moment. Please try again during open hours.';
  } else if (closingSoonMessage) {
    reason = closingSoonMessage;
  } else if (isWithinDeliveryRadius === false) {
    reason = `This restaurant delivers within ${deliveryRadiusKm} km. Your location is ${distanceKm?.toFixed(
      1
    )} km away.`;
  }

  return {
    isOpen,
    isPaused,
    isClosingSoonForCheckout: Boolean(closingSoonMessage),
    isAcceptingOrders: !reason,
    pauseReason,
    reason,
    deliveryRadiusKm,
    distanceKm,
    isWithinDeliveryRadius,
    requiresDeliveryLocation: isOpen && !isPaused && hasRestaurantLocation && !hasDeliveryLocation,
  };
};
