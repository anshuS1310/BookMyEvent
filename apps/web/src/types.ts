export type Role = 'user' | 'admin';
export type Category = 'concert' | 'conference' | 'sports' | 'theatre' | 'other';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface EventItem {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: Category;
  dateTime: string;
  ticketPrice: number;
  currency: 'INR';
  totalSeats: number;
  seatsAvailable: number;
  status: 'scheduled' | 'cancelled';
  hasStarted: boolean;
  canBook: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Booking {
  id: string;
  eventId: string | null;
  originalEventId: string;
  event: { eventCode: string; name: string; venue: string; category: Category; dateTime: string };
  currentEvent: { name: string; venue: string; dateTime: string; status: string } | null;
  eventRemoved: boolean;
  detailsChanged: boolean;
  tickets: number;
  ticketPrice: number;
  totalPrice: number;
  currency: 'INR';
  status: 'confirmed' | 'cancelled';
  bookedAt: string;
  cancelledAt: string | null;
  cancellationReason: 'user' | 'event_cancelled' | null;
  canCancel: boolean;
}

export interface Page<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number };
}
