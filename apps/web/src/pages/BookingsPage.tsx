import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, CircleAlert, MapPin, Ticket, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EventArtwork } from '../components/EventCard';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api, RequestError } from '../lib/api';
import { dateTime, money } from '../lib/format';
import type { Booking, Page } from '../types';

export function BookingsPage() {
  const { token, logout } = useAuth();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Page<Booking> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toCancel, setToCancel] = useState<Booking | null>(null);
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      setResult(await api<Page<Booking>>(`/api/bookings/me?page=${page}&pageSize=10`, token));
    } catch (caught) {
      if (caught instanceof RequestError && caught.status === 401) logout();
      else setError(caught instanceof Error ? caught.message : 'Bookings could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [token, page, logout]);

  useEffect(() => { void load(); }, [load]);

  async function cancelBooking() {
    if (!toCancel || !token) return;
    setPending(true);
    try {
      await api(`/api/bookings/${toCancel.id}/cancel`, token, { method: 'POST' });
      toast('Booking cancelled. Your seats are available again.');
      setToCancel(null);
      await load();
    } catch (caught) {
      if (caught instanceof RequestError && caught.status === 401) logout();
      else { toast(caught instanceof Error ? caught.message : 'Could not cancel booking.', 'error'); await load(); setToCancel(null); }
    } finally {
      setPending(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil((result?.meta.total ?? 0) / 10));
  return <section className="standard-page bookings-page">
    <div className="page-intro"><div><span className="section-kicker"><Ticket size={16} /> YOUR PLANS, ALL IN ONE PLACE</span><h1>My bookings<span className="accent-dot">.</span></h1><p>Everything you’re looking forward to, and every memory you made.</p></div><span className="page-intro-art" aria-hidden="true">✳</span></div>
    {error && <div className="alert-error event-alert" role="alert"><CircleAlert size={20} /> {error} <button type="button" onClick={() => void load()}>Try again</button></div>}
    {loading ? <div className="booking-list">{[1, 2, 3].map((item) => <div className="booking-skeleton" key={item} />)}</div>
      : result?.data.length ? <div className="booking-list">{result.data.map((booking) => {
        const live = booking.currentEvent;
        const eventName = live?.name ?? booking.event.name;
        const eventVenue = live?.venue ?? booking.event.venue;
        const eventDate = live?.dateTime ?? booking.event.dateTime;
        return <article className="booking-card" key={booking.id}>
          <div className="booking-art"><EventArtwork category={booking.event.category} label={eventName} /></div>
          <div className="booking-info">
            <div className="booking-top"><span className={`status-pill ${booking.status}`}>{booking.status === 'confirmed' ? '✳ Confirmed' : '× Cancelled'}</span><span className="booking-code">#{booking.id.slice(0, 8).toUpperCase()}</span></div>
            <h2>{eventName}</h2>
            <p><CalendarDays size={16} /> {dateTime(eventDate)}</p>
            <p><MapPin size={16} /> {eventVenue}</p>
            {booking.eventRemoved && <p className="booking-note">Event removed · Original booking details shown</p>}
            {booking.detailsChanged && <p className="booking-note">Event details changed · Originally {dateTime(booking.event.dateTime)} at {booking.event.venue}</p>}
            {booking.cancellationReason === 'event_cancelled' && <p className="booking-note">Cancelled by the organiser</p>}
          </div>
          <div className="booking-side"><span className="mini-label">{booking.tickets} {booking.tickets === 1 ? 'TICKET' : 'TICKETS'}</span><strong>{money(booking.totalPrice)}</strong><small>Booked {dateTime(booking.bookedAt)}</small>{booking.canCancel && !booking.eventRemoved && <button type="button" className="button cancel-button" onClick={() => setToCancel(booking)}>Cancel booking</button>}</div>
        </article>;
      })}</div> : !error && <div className="empty-state"><div className="empty-icon"><Ticket size={32} /></div><h3>No bookings yet.</h3><p>Your next great story is one click away.</p><Link to="/events" className="button primary">Explore events <ArrowRight size={17} /></Link></div>}
    {!loading && !error && totalPages > 1 && <div className="pagination"><button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft size={17} /> Previous</button><span>Page {page} of {totalPages}</span><button type="button" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next <ChevronRight size={17} /></button></div>}
    {toCancel && <div className="modal-backdrop" onMouseDown={(click) => { if (click.target === click.currentTarget && !pending) setToCancel(null); }}><div className="dialog confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="cancel-title"><button type="button" className="dialog-close" onClick={() => setToCancel(null)} disabled={pending} aria-label="Close"><X size={20} /></button><div className="dialog-icon warn"><Ticket size={24} /></div><h2 id="cancel-title">Cancel this booking?</h2><p>Your {toCancel.tickets} {toCancel.tickets === 1 ? 'ticket' : 'tickets'} for <strong>{toCancel.event.name}</strong> will be released. This cannot be undone.</p><div className="dialog-buttons"><button type="button" className="button subtle" onClick={() => setToCancel(null)} disabled={pending}>Keep booking</button><button type="button" className="button danger" onClick={() => void cancelBooking()} disabled={pending}>{pending ? 'Cancelling…' : 'Yes, cancel'}</button></div></div></div>}
  </section>;
}
