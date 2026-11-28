export const queryKeys = {
  reviews: {
    all: ['reviews'] as const,
    personal: (viewer: string, filters: { search: string; rating: string }) =>
      ['reviews', 'personal', viewer, filters] as const,
    restaurant: (restaurantId: string, rating: string) =>
      ['reviews', 'restaurant', restaurantId, rating] as const,
  },
  courierTracking: (viewer: string, orderId?: string) =>
    ['courier-tracking', viewer, orderId || 'self'] as const,
  messages: {
    all: ['messages'] as const,
    center: (params: {
      context: string;
      orderId: string;
      participantId: string;
      search: string;
      viewerId?: string;
    }) => [...queryKeys.messages.all, 'center', params] as const,
    centerPage: (params: {
      context: string;
      orderId: string;
      page: number;
      participantId: string;
      search: string;
      viewerId?: string;
    }) => [...queryKeys.messages.all, 'center-page', params] as const,
    summary: () => [...queryKeys.messages.all, 'summary'] as const,
  },
  notifications: {
    all: ['notifications'] as const,
    list: () => [...queryKeys.notifications.all, 'list'] as const,
    viewer: (viewer: string) => [...queryKeys.notifications.all, viewer] as const,
    summary: (viewer: string) => [...queryKeys.notifications.viewer(viewer), 'summary'] as const,
    inboxes: (viewer: string) => [...queryKeys.notifications.viewer(viewer), 'inbox'] as const,
    inbox: (viewer: string, filters: { status: string; category: string }) =>
      [...queryKeys.notifications.inboxes(viewer), filters] as const,
  },
  profile: {
    all: ['profile'] as const,
    viewer: (viewer: string) => [...queryKeys.profile.all, viewer] as const,
    detail: (viewer: string) => [...queryKeys.profile.viewer(viewer), 'detail'] as const,
    deliveryAddresses: (viewer: string) =>
      [...queryKeys.profile.viewer(viewer), 'delivery-addresses'] as const,
  },
  users: {
    all: ['users'] as const,
    list: (page: number) => [...queryKeys.users.all, 'list', page] as const,
  },
  favorites: {
    all: ['favorites'] as const,
    viewer: (viewer: string) => [...queryKeys.favorites.all, viewer] as const,
    ids: (viewer: string) => [...queryKeys.favorites.viewer(viewer), 'ids'] as const,
    menuItems: (viewer: string) => [...queryKeys.favorites.viewer(viewer), 'menu-items'] as const,
    restaurants: (viewer: string) =>
      [...queryKeys.favorites.viewer(viewer), 'restaurants'] as const,
  },
  restaurants: {
    all: ['restaurants'] as const,
    publicList: (params: Record<string, unknown>) =>
      [...queryKeys.restaurants.all, 'public-list', params] as const,
    publicDetail: (restaurantId: string) =>
      [...queryKeys.restaurants.all, 'public-detail', restaurantId] as const,
    publicMenuCategories: (restaurantId: string) =>
      [...queryKeys.restaurants.all, 'public-menu-categories', restaurantId] as const,
    publicMenuSummary: (restaurantId: string, perCategory: number) =>
      [...queryKeys.restaurants.all, 'public-menu-summary', restaurantId, perCategory] as const,
    publicMenuResults: (restaurantId: string, params: Record<string, unknown>) =>
      [...queryKeys.restaurants.all, 'public-menu-results', restaurantId, params] as const,
    adminList: (params: Record<string, unknown>) =>
      [...queryKeys.restaurants.all, 'admin-list', params] as const,
    adminDetail: (restaurantId: string) =>
      [...queryKeys.restaurants.all, 'admin-detail', restaurantId] as const,
    orderingStatus: (restaurantId: string) =>
      [...queryKeys.restaurants.all, 'ordering-status', restaurantId] as const,
  },
  restaurantOperations: {
    all: ['restaurant-operations'] as const,
    overview: () => [...queryKeys.restaurantOperations.all, 'overview'] as const,
  },
  orders: {
    all: ['orders'] as const,
    active: () => [...queryKeys.orders.all, 'active'] as const,
    adminLists: () => [...queryKeys.orders.all, 'admin-list'] as const,
    adminList: (page: number) => [...queryKeys.orders.adminLists(), page] as const,
    customerLists: () => [...queryKeys.orders.all, 'customer-list'] as const,
    customerList: (page: number) => [...queryKeys.orders.customerLists(), page] as const,
    queue: () => [...queryKeys.orders.all, 'queue'] as const,
    usual: () => [...queryKeys.orders.all, 'usual'] as const,
  },
  soundSettings: {
    all: ['sound-settings'] as const,
    messages: () => [...queryKeys.soundSettings.all, 'messages'] as const,
    notifications: () => [...queryKeys.soundSettings.all, 'notifications'] as const,
  },
} as const;
