import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EventCard } from './EventCard';
import type { EventItem } from '../types';

const base: EventItem = {
  id: '30a5a22f-3b57-4b37-8c40-281a638319a9', eventCode: 'EVC-TEST', name: 'The Midnight Sessions',
  venue: 'Grand Hall', category: 'concert', dateTime: '2028-01-05T18:00:00.000Z',
  ticketPrice: 499.99, currency: 'INR', totalSeats: 100, seatsAvailable: 20,
  status: 'scheduled', hasStarted: false, canBook: true,
  createdAt: '2027-01-01T00:00:00.000Z', updatedAt: '2027-01-01T00:00:00.000Z',
};

describe('EventCard', () => {
  it('disables booking when sold out', () => {
    render(<EventCard event={{ ...base, seatsAvailable: 0, canBook: false }} onBook={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Sold out' })).toBeDisabled();
  });

  it('disables booking when started', () => {
    render(<EventCard event={{ ...base, hasStarted: true, canBook: false }} onBook={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Started' })).toBeDisabled();
  });

  it('calls the booking action for an available event', async () => {
    const onBook = vi.fn();
    render(<EventCard event={base} onBook={onBook} />);
    screen.getByRole('button', { name: 'Book tickets' }).click();
    expect(onBook).toHaveBeenCalledWith(base);
  });
});
