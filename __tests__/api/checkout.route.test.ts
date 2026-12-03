// TZDate builds its accessors from native Date before a test replaces the clock.
import '@date-fns/tz';
import { getServerSession } from 'next-auth/next';
import mongoose from 'mongoose';
import { User } from '@/models/user';
import { Restaurant } from '@/models/restaurant';
import { MenuItem } from '@/models/menuItem';
import { Order } from '@/models/order';
import { Coupon } from '@/models/coupon';
import { getCouponValidationError } from '@/libs/coupon';
import { createAuditLog } from '@/libs/auditLog';

const stripeCreateSession = vi.fn();
const stripeRetrieveSession = vi.fn();

vi.mock('stripe', () => ({
  default: class StripeMock {
    checkout = {
      sessions: {
        create: stripeCreateSession,
        retrieve: stripeRetrieveSession,
      },
    };
  },
}));

vi.mock('next-auth/next', () => ({
  getServerSession: vi.fn(),
}));

vi.mock('mongoose', () => ({
  ObjectIdMock: class {
    value: string;

    constructor(value: string) {
      this.value = value;
    }

    toString() {
      return this.value;
    }

    static isValid() {
      return true;
    }
  },
  default: {
    connect: vi.fn(),
    Types: {
      ObjectId: class {
        value: string;

        constructor(value: string) {
          this.value = value;
        }

        toString() {
          return this.value;
        }

        static isValid() {
          return true;
        }
      },
    },
  },
}));

vi.mock('@/models/user', () => ({
  User: {
    findOne: vi.fn(),
  },
}));

vi.mock('@/models/restaurant', () => ({
  Restaurant: {
    findById: vi.fn(),
  },
}));

vi.mock('@/models/menuItem', () => ({
  MenuItem: {
    find: vi.fn(),
    updateOne: vi.fn(),
  },
}));

vi.mock('@/models/order', () => ({
  Order: {
    findOne: vi.fn(),
    countDocuments: vi.fn(),
    create: vi.fn(),
  },
}));

vi.mock('@/models/coupon', () => ({
  Coupon: {
    findOne: vi.fn(),
  },
}));

vi.mock('@/libs/loyaltyCalculator', () => ({
  calculateLoyaltyStatus: vi.fn(() => ({
    discountPercentage: 0,
    currentTier: null,
  })),
}));

vi.mock('@/libs/coupon', () => ({
  normalizeCouponCode: vi.fn((code: string) => code.trim().toUpperCase()),
  getCouponValidationError: vi.fn(() => null),
  calculateCouponDiscountAmount: vi.fn(() => 0),
}));

vi.mock('@/libs/notifications', () => ({
  notifyOrderPlaced: vi.fn(),
  notifyRestaurantAdminsAboutPaidOrder: vi.fn(),
}));

vi.mock('@/libs/auditLog', () => ({
  createAuditLog: vi.fn(),
}));

vi.mock('@/libs/courierWorkSessions', () => ({
  isCourierAssignableNow: vi.fn(() => true),
}));

const openWorkingHours = [
  { day: 'monday', openTime: '00:00', closeTime: '23:59', isClosed: false },
  { day: 'tuesday', openTime: '00:00', closeTime: '23:59', isClosed: false },
  { day: 'wednesday', openTime: '00:00', closeTime: '23:59', isClosed: false },
  { day: 'thursday', openTime: '00:00', closeTime: '23:59', isClosed: false },
  { day: 'friday', openTime: '00:00', closeTime: '23:59', isClosed: false },
  { day: 'saturday', openTime: '00:00', closeTime: '23:59', isClosed: false },
  { day: 'sunday', openTime: '00:00', closeTime: '23:59', isClosed: false },
];

const openRestaurant = {
  _id: 'restaurant-1',
  tax: 10,
  courierFee: 5,
  freeDeliveryMinimumAmount: 50,
  latitude: 43.8563,
  longitude: 18.4131,
  workingHours: openWorkingHours,
  blockedDates: [],
  deliveryRadiusKm: 10,
  isPaused: false,
  activeOrderLimit: 10,
  maxItemsPerOrder: 20,
};

const loadCheckoutRoute = async () => {
  const mod = await import('@/app/api/checkout/route');
  return mod.POST;
};

const createCheckoutRequest = (overrides: Partial<Record<string, unknown>> = {}) => {
  const baseBody = {
    phone: '062128430',
    streetAddress: 'Street 1',
    postalCode: '71000',
    city: 'Sarajevo',
    country: 'BiH',
    deliveryLatitude: 43.8563,
    deliveryLongitude: 18.4131,
    specialInstructions: 'No onions, please call when outside.',
    loyaltyDiscountPercentage: 0,
    cartItems: [
      {
        _id: 'menu-item-1',
        name: 'Pizza',
        size: 'Large',
        price: 14.5,
        quantity: 1,
        restaurantId: 'restaurant-1',
        note: '  Cut into small slices, please.  ',
      },
    ],
  };

  return new Request('http://localhost/api/checkout', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      origin: 'http://localhost:3000',
    },
    body: JSON.stringify({ ...baseBody, ...overrides }),
  });
};

const createOrderFindOneQuery = (result: unknown) => {
  const query = {
    select: vi.fn(() => query),
    lean: vi.fn().mockResolvedValue(result),
    sort: vi.fn().mockResolvedValue(result),
  };

  return query;
};

describe('POST /api/checkout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stripeCreateSession.mockReset();
    stripeRetrieveSession.mockReset();
    process.env.STRIPE_SK = 'sk_test_checkout';

    vi.mocked(getServerSession).mockResolvedValue({
      user: { email: 'checkout-user@example.com' },
    } as never);

    vi.mocked(User.findOne).mockResolvedValue({
      _id: 'user-1',
      email: 'checkout-user@example.com',
      restaurantId: null,
    } as never);

    vi.mocked(Restaurant.findById).mockResolvedValue(openRestaurant as never);

    vi.mocked(MenuItem.find).mockImplementation((query?: any) => ({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue(
          query?.trackInventory === true
            ? []
            : [
                {
                  _id: { toString: () => 'menu-item-1' },
                  name: 'Pizza',
                  restaurantId: { toString: () => 'restaurant-1' },
                  adminId: { toString: () => 'someone-else' },
                  isAvailable: true,
                  priceType: 'triple',
                  priceSmall: 8,
                  priceMedium: 11,
                  priceLarge: 14.5,
                  maxQuantityPerOrder: 20,
                },
              ]
        ),
      }),
    }) as never);
    vi.mocked(MenuItem.updateOne).mockResolvedValue({ modifiedCount: 1 } as never);

    vi.mocked(Order.countDocuments).mockResolvedValue(0 as never);
    vi.mocked(Order.findOne).mockReturnValue(createOrderFindOneQuery(null) as never);

    vi.mocked(Order.create).mockResolvedValue({
      _id: { toString: () => 'order-1' },
      stripeSessionId: null,
      save: vi.fn().mockResolvedValue(undefined),
    } as never);

    vi.mocked(Coupon.findOne).mockResolvedValue(null as never);

    stripeCreateSession.mockResolvedValue({
      id: 'cs_test_checkout_1',
      url: 'https://checkout.stripe.com/session/test-1',
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns 401 when no authenticated session is present', async () => {
    vi.mocked(getServerSession).mockResolvedValueOnce(null as never);

    const POST = await loadCheckoutRoute();
    const response = await POST(createCheckoutRequest());
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body).toEqual({ error: 'Unauthorized' });
    expect(User.findOne).not.toHaveBeenCalled();
  });

  it('rejects checkout when cart contains multiple restaurants', async () => {
    const POST = await loadCheckoutRoute();

    const response = await POST(
      createCheckoutRequest({
        cartItems: [
          {
            _id: 'menu-item-1',
            name: 'Pizza',
            size: 'Large',
            price: 14.5,
            quantity: 1,
            restaurantId: 'restaurant-1',
          },
          {
            _id: 'menu-item-2',
            name: 'Pasta',
            size: 'Small',
            price: 10,
            quantity: 1,
            restaurantId: 'restaurant-2',
          },
        ],
      })
    );

    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({ error: 'Cart must contain items from one restaurant only' });
    expect(stripeCreateSession).not.toHaveBeenCalled();
  });

  it('rejects checkout when phone number is invalid', async () => {
    const POST = await loadCheckoutRoute();
    const response = await POST(createCheckoutRequest({ phone: '123' }));
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({ error: 'Please enter a valid phone number.' });
    expect(stripeCreateSession).not.toHaveBeenCalled();
  });

  it('rejects checkout when user is ordering from own restaurant', async () => {
    vi.mocked(User.findOne).mockResolvedValueOnce({
      _id: 'user-1',
      email: 'checkout-user@example.com',
      restaurantId: { toString: () => 'restaurant-1' },
    } as never);

    const POST = await loadCheckoutRoute();
    const response = await POST(createCheckoutRequest());
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body).toEqual({ error: 'You cannot order from your own restaurant' });
    expect(stripeCreateSession).not.toHaveBeenCalled();
  });

  it('rejects checkout when restaurant paused new orders', async () => {
    vi.mocked(Restaurant.findById).mockResolvedValueOnce({
      ...openRestaurant,
      isPaused: true,
      pauseReason: 'Kitchen is catching up on current orders.',
    } as never);

    const POST = await loadCheckoutRoute();
    const response = await POST(createCheckoutRequest());
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body).toEqual({ error: 'Kitchen is catching up on current orders.' });
    expect(stripeCreateSession).not.toHaveBeenCalled();
  });

  it('rejects checkout during the last hour before restaurant closing', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-24T21:15:00+02:00'));
    vi.mocked(Restaurant.findById).mockResolvedValueOnce({
      ...openRestaurant,
      workingHours: [{ day: 'wednesday', openTime: '09:00', closeTime: '22:00', isClosed: false }],
    } as never);

    const POST = await loadCheckoutRoute();
    const response = await POST(createCheckoutRequest());
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body).toEqual({
      error:
        'This restaurant closes soon. Orders must be placed at least 60 minutes before closing. Please try again during the next opening window.',
    });
    expect(stripeCreateSession).not.toHaveBeenCalled();
  });

  it('rejects checkout when delivery location is outside restaurant radius', async () => {
    const POST = await loadCheckoutRoute();
    const response = await POST(
      createCheckoutRequest({
        deliveryLatitude: 44.8563,
        deliveryLongitude: 19.4131,
      })
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toContain('This restaurant delivers within 10 km.');
    expect(stripeCreateSession).not.toHaveBeenCalled();
  });

  it('rejects checkout when restaurant active kitchen orders reached the limit', async () => {
    vi.mocked(Restaurant.findById).mockResolvedValueOnce({
      ...openRestaurant,
      activeOrderLimit: 10,
    } as never);
    vi.mocked(Order.countDocuments).mockResolvedValueOnce(10 as never);

    const POST = await loadCheckoutRoute();
    const response = await POST(createCheckoutRequest());
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body).toEqual({
      error:
        'This restaurant is very busy at the moment. Please wait a little bit and try again. Kitchen is at capacity with 10 active paid orders.',
    });
    expect(stripeCreateSession).not.toHaveBeenCalled();
    expect(createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'checkout.blocked',
        entityType: 'checkout',
        metadata: expect.objectContaining({
          activeKitchenOrders: 10,
          activeOrderLimit: 10,
          reason: 'active_order_limit_reached',
        }),
      })
    );
  });

  it('rejects checkout when cart quantity exceeds the restaurant item limit', async () => {
    vi.mocked(Restaurant.findById).mockResolvedValueOnce({
      ...openRestaurant,
      maxItemsPerOrder: 2,
    } as never);

    const POST = await loadCheckoutRoute();
    const response = await POST(
      createCheckoutRequest({
        cartItems: [
          {
            _id: 'menu-item-1',
            name: 'Pizza',
            size: 'Large',
            price: 14.5,
            quantity: 3,
            restaurantId: 'restaurant-1',
          },
        ],
      })
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: 'This restaurant accepts up to 2 items in one order. Your cart has 3 items.',
    });
    expect(stripeCreateSession).not.toHaveBeenCalled();
    expect(createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'checkout.blocked',
        entityType: 'checkout',
        metadata: expect.objectContaining({
          maxItemsPerOrder: 2,
          reason: 'restaurant_item_limit_exceeded',
          totalCartQuantity: 3,
        }),
      })
    );
  });

  it('rejects checkout when cart quantity exceeds a menu item limit', async () => {
    vi.mocked(MenuItem.find).mockReturnValueOnce({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue([
          {
            _id: { toString: () => 'menu-item-1' },
            name: 'Pizza',
            restaurantId: { toString: () => 'restaurant-1' },
            adminId: { toString: () => 'someone-else' },
            isAvailable: true,
            priceType: 'triple',
            priceSmall: 8,
            priceMedium: 11,
            priceLarge: 14.5,
            maxQuantityPerOrder: 2,
          },
        ]),
      }),
    } as never);

    const POST = await loadCheckoutRoute();
    const response = await POST(
      createCheckoutRequest({
        cartItems: [
          {
            _id: 'menu-item-1',
            name: 'Pizza',
            size: 'Small',
            price: 8,
            quantity: 1,
            restaurantId: 'restaurant-1',
          },
          {
            _id: 'menu-item-1',
            name: 'Pizza',
            size: 'Large',
            price: 14.5,
            quantity: 2,
            restaurantId: 'restaurant-1',
          },
        ],
      })
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: 'Pizza is limited to 2 per order. Your cart has 3.',
    });
    expect(stripeCreateSession).not.toHaveBeenCalled();
    expect(createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'checkout.blocked',
        entityType: 'checkout',
        metadata: expect.objectContaining({
          maxQuantityPerOrder: 2,
          reason: 'menu_item_quantity_limit_exceeded',
          requestedItemQuantity: 3,
        }),
      })
    );
  });

  it('rejects checkout when subtotal is below restaurant minimum order amount', async () => {
    vi.mocked(Restaurant.findById).mockResolvedValueOnce({
      ...openRestaurant,
      minimumOrderAmount: 20,
    } as never);

    const POST = await loadCheckoutRoute();
    const response = await POST(createCheckoutRequest());
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: 'Minimum order amount for this restaurant is $20.00.',
    });
    expect(stripeCreateSession).not.toHaveBeenCalled();
  });

  it('rejects checkout when coupon validation fails', async () => {
    vi.mocked(Coupon.findOne).mockResolvedValueOnce({
      _id: 'coupon-1',
      code: 'SAVE10',
      title: 'Save 10',
      discountValue: 10,
      minimumOrderAmount: 100,
    } as never);

    vi.mocked(getCouponValidationError).mockReturnValueOnce('Minimum order amount is not met');

    const POST = await loadCheckoutRoute();

    const response = await POST(
      createCheckoutRequest({
        couponCode: 'save10',
      })
    );

    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({ error: 'Minimum order amount is not met' });
    expect(stripeCreateSession).not.toHaveBeenCalled();
  });

  it('rejects checkout when a cart item is unavailable', async () => {
    vi.mocked(MenuItem.find).mockReturnValueOnce({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue([
          {
            _id: { toString: () => 'menu-item-1' },
            name: 'Pizza',
            restaurantId: { toString: () => 'restaurant-1' },
            adminId: { toString: () => 'someone-else' },
            isAvailable: false,
            priceType: 'triple',
            priceSmall: 8,
            priceMedium: 11,
            priceLarge: 14.5,
          },
        ]),
      }),
    } as never);

    const POST = await loadCheckoutRoute();
    const response = await POST(createCheckoutRequest());
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({ error: 'Pizza is currently unavailable' });
    expect(stripeCreateSession).not.toHaveBeenCalled();
  });

  it('uses current menu item prices from the database instead of stale cart prices', async () => {
    const POST = await loadCheckoutRoute();
    const response = await POST(
      createCheckoutRequest({
        cartItems: [
          {
            _id: 'menu-item-1',
            name: 'Old pizza name',
            size: 'Large',
            price: 1,
            quantity: 2,
            restaurantId: 'restaurant-1',
            note: 'Cut into small slices, please.',
          },
        ],
      })
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ url: 'https://checkout.stripe.com/session/test-1' });
    expect(Order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        cartProducts: [
          expect.objectContaining({
            name: 'Pizza',
            note: 'Cut into small slices, please.',
            size: 'large',
            price: 14.5,
            quantity: 2,
          }),
        ],
        phone: '+38762128430',
        total: 34,
      })
    );
    expect(stripeCreateSession).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: expect.arrayContaining([
          expect.objectContaining({
            quantity: 2,
            price_data: expect.objectContaining({
              unit_amount: 1450,
              product_data: { name: 'Pizza (large)' },
            }),
          }),
        ]),
      })
    );
  });

  it('reserves tracked inventory for the unpaid Stripe checkout window', async () => {
    const trackedMenuItem = {
      _id: { toString: () => 'menu-item-1' },
      name: 'Pizza',
      restaurantId: { toString: () => 'restaurant-1' },
      adminId: { toString: () => 'someone-else' },
      isAvailable: true,
      priceType: 'triple',
      priceSmall: 8,
      priceMedium: 11,
      priceLarge: 14.5,
      maxQuantityPerOrder: 20,
      reservedStockQuantity: 1,
      stockQuantity: 5,
      trackInventory: true,
    };

    vi.mocked(MenuItem.find)
      .mockReturnValueOnce({
        select: vi.fn().mockReturnValue({
          lean: vi.fn().mockResolvedValue([trackedMenuItem]),
        }),
      } as never)
      .mockReturnValueOnce({
        select: vi.fn().mockReturnValue({
          lean: vi.fn().mockResolvedValue([trackedMenuItem]),
        }),
      } as never);

    const POST = await loadCheckoutRoute();
    const response = await POST(createCheckoutRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ url: 'https://checkout.stripe.com/session/test-1' });
    expect(MenuItem.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: 'menu-item-1',
        trackInventory: true,
        $expr: expect.any(Object),
      }),
      expect.objectContaining({
        $inc: { reservedStockQuantity: 1 },
        $set: { stockReservationUpdatedAt: expect.any(Date) },
      })
    );
    expect(Order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        inventoryReservationStatus: 'reserved',
        inventoryReservationExpiresAt: expect.any(Date),
        inventoryReservedItems: [
          {
            menuItemId: 'menu-item-1',
            menuItemName: 'Pizza',
            quantity: 1,
          },
        ],
      })
    );
  });

  it('waives the customer delivery fee over the restaurant free delivery threshold while preserving courier payout', async () => {
    const POST = await loadCheckoutRoute();
    const response = await POST(
      createCheckoutRequest({
        cartItems: [
          {
            _id: 'menu-item-1',
            name: 'Pizza',
            size: 'Large',
            price: 14.5,
            quantity: 4,
            restaurantId: 'restaurant-1',
          },
        ],
      })
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ url: 'https://checkout.stripe.com/session/test-1' });
    expect(Order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        courierPayoutAmount: 5,
        deliveryFee: 0,
        freeDeliveryDiscount: 5,
        freeDeliveryMinimumAmount: 50,
        isFreeDelivery: true,
        total: 58,
      })
    );
    expect(stripeCreateSession).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: expect.not.arrayContaining([
          expect.objectContaining({
            price_data: expect.objectContaining({
              product_data: { name: 'Delivery Fee' },
            }),
          }),
        ]),
      })
    );
  });

  it('stores load-adjusted restaurant estimates on the checkout order', async () => {
    vi.mocked(Restaurant.findById).mockResolvedValueOnce({
      ...openRestaurant,
      activeOrderLimit: 10,
      averagePreparationMinutes: 25,
      averageDeliveryMinutes: 20,
    } as never);
    vi.mocked(Order.countDocuments).mockResolvedValueOnce(8 as never);

    const POST = await loadCheckoutRoute();
    const response = await POST(createCheckoutRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ url: 'https://checkout.stripe.com/session/test-1' });
    expect(Order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        estimatedPreparationMinutes: 40,
        estimatedDeliveryMinutes: 20,
        estimatedTotalMinutes: 60,
      })
    );
  });

  it('rejects checkout when cart asks for a size that the menu item no longer sells', async () => {
    vi.mocked(MenuItem.find).mockReturnValueOnce({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue([
          {
            _id: { toString: () => 'menu-item-1' },
            name: 'Pizza',
            restaurantId: { toString: () => 'restaurant-1' },
            adminId: { toString: () => 'someone-else' },
            isAvailable: true,
            priceType: 'single',
            priceSmall: 8,
            priceMedium: null,
            priceLarge: null,
          },
        ]),
      }),
    } as never);

    const POST = await loadCheckoutRoute();
    const response = await POST(createCheckoutRequest());
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({ error: 'Pizza is not available in that size' });
    expect(stripeCreateSession).not.toHaveBeenCalled();
  });

  it('allows the same menu item to be ordered in multiple valid sizes', async () => {
    const POST = await loadCheckoutRoute();
    const response = await POST(
      createCheckoutRequest({
        cartItems: [
          {
            _id: 'menu-item-1',
            name: 'Pizza',
            size: 'Small',
            price: 8,
            quantity: 1,
            restaurantId: 'restaurant-1',
          },
          {
            _id: 'menu-item-1',
            name: 'Pizza',
            size: 'Large',
            price: 14.5,
            quantity: 1,
            restaurantId: 'restaurant-1',
          },
        ],
      })
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ url: 'https://checkout.stripe.com/session/test-1' });
    expect(Order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        cartProducts: [
          expect.objectContaining({ size: 'small', price: 8 }),
          expect.objectContaining({ size: 'large', price: 14.5 }),
        ],
        total: 27.5,
      })
    );
  });

  it('reuses a recent matching unpaid checkout order instead of creating a duplicate order', async () => {
    const existingOrder = {
      _id: { toString: () => 'existing-order-1' },
      stripeSessionId: 'cs_test_existing_checkout_1',
      save: vi.fn(),
    };
    vi.mocked(Order.findOne)
      .mockReturnValueOnce(createOrderFindOneQuery(null) as never)
      .mockReturnValueOnce(createOrderFindOneQuery(existingOrder) as never);
    stripeRetrieveSession.mockResolvedValueOnce({
      id: 'cs_test_existing_checkout_1',
      status: 'open',
      payment_status: 'unpaid',
      url: 'https://checkout.stripe.com/session/existing',
    });

    const POST = await loadCheckoutRoute();
    const response = await POST(createCheckoutRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      url: 'https://checkout.stripe.com/session/existing',
      orderId: 'existing-order-1',
      reusedExistingOrder: true,
    });
    expect(Order.findOne).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        userId: 'user-1',
        restaurantId: 'restaurant-1',
        orderStatus: 'placed',
        checkoutFingerprint: expect.any(String),
        createdAt: expect.objectContaining({ $gte: expect.any(Date) }),
        $nor: [{ orderPaid: true }, { paid: true }, { paymentStatus: true }],
      })
    );
    expect(stripeRetrieveSession).toHaveBeenCalledWith('cs_test_existing_checkout_1');
    expect(Order.create).not.toHaveBeenCalled();
    expect(stripeCreateSession).not.toHaveBeenCalled();
  });

  it('rejects checkout when customer already has an active paid order', async () => {
    vi.mocked(Order.findOne).mockReturnValueOnce(
      createOrderFindOneQuery({ _id: 'previous-order', orderStatus: 'transportation' }) as never
    );

    const POST = await loadCheckoutRoute();
    const response = await POST(createCheckoutRequest());
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error:
        'You already have an active order. Please wait until it is completed or canceled before starting a new checkout.',
    });
    expect(stripeCreateSession).not.toHaveBeenCalled();
  });

  it('persists optional special instructions on created orders', async () => {
    const POST = await loadCheckoutRoute();
    const response = await POST(createCheckoutRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ url: 'https://checkout.stripe.com/session/test-1' });
    expect(Order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        specialInstructions: 'No onions, please call when outside.',
      })
    );
  });

  it('returns 500 when stripe session creation fails', async () => {
    stripeCreateSession.mockRejectedValueOnce(new Error('Stripe checkout is down'));

    const POST = await loadCheckoutRoute();

    await expect(POST(createCheckoutRequest())).rejects.toThrow('Stripe checkout is down');
    expect(mongoose.connect).toHaveBeenCalledWith(process.env.MONGODB_URL);
  });
});
