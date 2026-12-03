/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import RestaurantForm from '@/app/admin-dashboard/restaurant/RestaurantForm';
import type { RestaurantFormData } from '@/types/restaurant';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
  loading: vi.fn(),
  dismiss: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('next/dynamic', () => ({ default: () => () => null }));
vi.mock('@/components/shared/SonnerToastComponent', () => ({ sonnerToast: mocks }));
vi.mock('@/app/admin-dashboard/restaurant/RestaurantImagesUpload', () => ({ default: () => null }));
vi.mock('@/app/admin-dashboard/restaurant/DevRestaurantLocationDialog', () => ({
  default: () => null,
}));

const restaurant: RestaurantFormData = {
  _id: 'restaurant-1',
  name: 'Test restaurant',
  street: 'Test street 1',
  city: 'Sarajevo',
  postalCode: '71000',
  country: 'BA',
  latitude: 43.85,
  longitude: 18.41,
  contact: '+38761111222',
  email: 'restaurant@example.com',
  webAddress: '',
  description: 'A test restaurant description with enough characters.',
  tax: 17,
  courierFee: 5,
  freeDeliveryMinimumAmount: 50,
  minimumOrderAmount: 10,
  averagePreparationMinutes: 25,
  averageDeliveryMinutes: 20,
  activeOrderLimit: 10,
  maxItemsPerOrder: 20,
  deliveryRadiusKm: 10,
  isPaused: false,
  pauseReason: '',
  workingHours: [{ day: 'monday', openTime: '09:00', closeTime: '17:00', isClosed: false }],
  blockedDates: [],
  totalEmployees: 1,
  images: ['https://example.com/restaurant.jpg'],
};

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  fetchMock = vi.fn().mockResolvedValue(Response.json({ restaurant }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('shows the operating timezone and prevents saving invalid hours before any request', () => {
  render(<RestaurantForm restaurant={restaurant} isEdit />);
  expect(screen.getByText('Time zone: Europe/Sarajevo')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Monday closing time'), { target: { value: '08:00' } });
  fireEvent.click(screen.getByRole('button', { name: 'Update Restaurant' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Closing time must be after opening time');
  expect(mocks.error).toHaveBeenCalledWith(
    expect.stringContaining('Overnight hours are not supported')
  );
  expect(fetchMock).not.toHaveBeenCalled();
});

it('clears the hours error after editing and saves a corrected schedule', async () => {
  render(<RestaurantForm restaurant={restaurant} isEdit />);
  const close = screen.getByLabelText('Monday closing time');
  fireEvent.change(close, { target: { value: '08:00' } });
  fireEvent.click(screen.getByRole('button', { name: 'Update Restaurant' }));
  fireEvent.change(close, { target: { value: '18:00' } });
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Update Restaurant' }));
  await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/admin-dashboard/restaurant'));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toBe('/api/restaurant');
  expect(options.method).toBe('PUT');
  expect(JSON.parse(options.body).workingHours[0].closeTime).toBe('18:00');
});

it('allows a closed day to have empty time fields', async () => {
  render(
    <RestaurantForm
      restaurant={{
        ...restaurant,
        workingHours: [{ day: 'monday', openTime: '', closeTime: '', isClosed: true }],
      }}
      isEdit
    />
  );
  expect(screen.getByLabelText('Monday opening time')).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Update Restaurant' }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  expect(mocks.error).not.toHaveBeenCalled();
});
