import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, CircleAlert, MapPin, Pencil, Plus, Search, Shield, Ticket, Trash2, X } from 'lucide-react';
import { EventArtwork } from '../components/EventCard';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api, RequestError } from '../lib/api';
import { dateTime, localInputValue, money } from '../lib/format';
import type { Category, EventItem, Page } from '../types';

type View = 'upcoming' | 'past' | 'cancelled';
type Action = { kind: 'seats' | 'cancel' | 'delete'; event: EventItem } | null;
interface EventForm { eventCode: string; name: string; venue: string; category: Category; dateTime: string; ticketPrice: string; seatsAvailable: string }
const blank: EventForm = { eventCode: '', name: '', venue: '', category: 'concert', dateTime: '', ticketPrice: '', seatsAvailable: '' };

export function AdminPage() {
  const { token, logout } = useAuth();
  const toast = useToast();
  const [view, setView] = useState<View>('upcoming');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Page<EventItem> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [form, setForm] = useState<EventForm>(blank);
  const [editing, setEditing] = useState<EventItem | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [action, setAction] = useState<Action>(null);
  const [seatCount, setSeatCount] = useState('');
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ view, page: String(page), pageSize: '20' });
    if (query) params.set('name', query);
    try {
      setResult(await api<Page<EventItem>>(`/api/events/search?${params}`, token));
    } catch (caught) {
      if (caught instanceof RequestError && caught.status === 401) logout();
      else setError(caught instanceof Error ? caught.message : 'Events could not be loaded.');
    } finally { setLoading(false); }
  }, [token, view, page, query, logout]);

  useEffect(() => { void load(); }, [load]);

  function openCreate() { setEditing(null); setForm(blank); setFormOpen(true); }
  function openEdit(event: EventItem) {
    setEditing(event);
    setForm({ eventCode: event.eventCode, name: event.name, venue: event.venue, category: event.category, dateTime: localInputValue(event.dateTime), ticketPrice: event.ticketPrice.toFixed(2), seatsAvailable: String(event.seatsAvailable) });
    setFormOpen(true);
  }

  async function saveEvent(submission: FormEvent) {
    submission.preventDefault();
    if (!token) return;
    setPending(true);
    try {
      const body = {
        eventCode: form.eventCode,
        name: form.name,
        venue: form.venue,
        category: form.category,
        dateTime: new Date(form.dateTime).toISOString(),
        ticketPrice: form.ticketPrice,
        ...(!editing ? { seatsAvailable: Number(form.seatsAvailable) } : {}),
      };
      const response = await api<{ event: EventItem; warnings?: string[] }>(editing ? `/api/events/${editing.id}` : '/api/events', token, {
        method: editing ? 'PUT' : 'POST', body: JSON.stringify(body),
      });
      response.warnings?.forEach((warning) => toast(warning, 'error'));
      toast(editing ? 'Event updated.' : 'Event created. Let the good times begin!');
      setFormOpen(false);
      if (!editing) setPage(1);
      await load();
    } catch (caught) {
      if (caught instanceof RequestError && caught.status === 401) logout();
      else toast(caught instanceof Error ? caught.message : 'Event could not be saved.', 'error');
    } finally { setPending(false); }
  }

  async function performAction() {
    if (!action || !token) return;
    setPending(true);
    try {
      if (action.kind === 'seats') {
        await api(`/api/events/${action.event.id}/add-seats`, token, { method: 'POST', body: JSON.stringify({ seats: Number(seatCount) }) });
        toast('Seats added successfully.');
      } else if (action.kind === 'cancel') {
        const response = await api<{ cancelledBookings: number }>(`/api/events/${action.event.id}/cancel`, token, { method: 'POST' });
        toast(`Event cancelled. ${response.cancelledBookings} bookings were cancelled.`);
      } else {
        await api(`/api/events/${action.event.id}`, token, { method: 'DELETE' });
        toast('Event deleted.');
      }
      setAction(null);
      setSeatCount('');
      if (action.kind === 'delete' && page > 1 && result?.data.length === 1) setPage(page - 1);
      await load();
    } catch (caught) {
      if (caught instanceof RequestError && caught.status === 401) logout();
      else toast(caught instanceof Error ? caught.message : 'Action could not be completed.', 'error');
    } finally { setPending(false); }
  }

  const totalPages = Math.max(1, Math.ceil((result?.meta.total ?? 0) / 20));
  return <section className="standard-page admin-page">
    <div className="page-intro admin-intro"><div><span className="section-kicker"><Shield size={16} /> BEHIND THE SCENES</span><h1>Event studio<span className="accent-dot">.</span></h1><p>Create the moments, manage the details, keep the room ready.</p></div><button type="button" className="button primary" onClick={openCreate}><Plus size={19} /> Create event</button></div>
    <div className="admin-toolbar"><div className="view-tabs admin-tabs" role="group" aria-label="Event status"><button type="button" className={view === 'upcoming' ? 'active' : ''} onClick={() => { setView('upcoming'); setPage(1); }}>Upcoming</button><button type="button" className={view === 'past' ? 'active' : ''} onClick={() => { setView('past'); setPage(1); }}>Past</button><button type="button" className={view === 'cancelled' ? 'active' : ''} onClick={() => { setView('cancelled'); setPage(1); }}>Cancelled</button></div><form onSubmit={(event) => { event.preventDefault(); setQuery(search); setPage(1); }}><Search size={18} /><input aria-label="Search managed events" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find an event" /><button type="submit">Search</button></form></div>
    {error && <div className="alert-error event-alert" role="alert"><CircleAlert size={19} /> {error} <button type="button" onClick={() => void load()}>Try again</button></div>}
    {loading ? <div className="admin-list">{[1, 2, 3].map((number) => <div className="booking-skeleton" key={number} />)}</div>
      : result?.data.length ? <div className="admin-list">{result.data.map((event) => <article className="admin-event" key={event.id}>
        <div className="admin-event-art"><EventArtwork category={event.category} label={event.name} /></div>
        <div className="admin-event-info"><span className="event-code">{event.eventCode} · {event.category.toUpperCase()}</span><h2>{event.name}</h2><p><CalendarDays size={15} /> {dateTime(event.dateTime)}</p><p><MapPin size={15} /> {event.venue}</p></div>
        <div className="admin-event-stats"><span>{money(event.ticketPrice)} <small>per ticket</small></span><strong>{event.seatsAvailable} <small>/ {event.totalSeats} seats</small></strong><span className={`status-pill ${event.status === 'cancelled' ? 'cancelled' : 'confirmed'}`}>{event.status === 'cancelled' ? 'Cancelled' : event.hasStarted ? 'Started' : 'Scheduled'}</span></div>
        <div className="admin-event-actions">{event.status === 'scheduled' && !event.hasStarted && <><button type="button" onClick={() => openEdit(event)}><Pencil size={15} /> Edit</button><button type="button" onClick={() => { setSeatCount(''); setAction({ kind: 'seats', event }); }}><Plus size={15} /> Seats</button><button type="button" onClick={() => setAction({ kind: 'cancel', event })}><X size={15} /> Cancel event</button></>}<button type="button" className="delete-action" onClick={() => setAction({ kind: 'delete', event })}><Trash2 size={15} /> Delete</button></div>
      </article>)}</div> : !error && <div className="empty-state"><div className="empty-icon"><Ticket size={32} /></div><h3>No events here yet.</h3><p>{view === 'upcoming' ? 'Create your first event to get things moving.' : 'This section is clear for now.'}</p>{view === 'upcoming' && <button type="button" className="button primary" onClick={openCreate}><Plus size={17} /> Create event</button>}</div>}
    {!loading && !error && totalPages > 1 && <div className="pagination"><button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft size={17} /> Previous</button><span>Page {page} of {totalPages}</span><button type="button" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next <ChevronRight size={17} /></button></div>}

    {formOpen && <div className="modal-backdrop"><div className="dialog admin-form-dialog" role="dialog" aria-modal="true" aria-labelledby="event-form-title"><button type="button" className="dialog-close" onClick={() => setFormOpen(false)} disabled={pending} aria-label="Close"><X size={20} /></button><span className="dialog-kicker">EVENT STUDIO</span><h2 id="event-form-title">{editing ? 'Edit event' : 'Create an event'}</h2><p className="muted">Give people a reason to show up.</p><form onSubmit={saveEvent} className="admin-form">
      <label>Event code<input value={form.eventCode} onChange={(event) => setForm({ ...form, eventCode: event.target.value })} required minLength={3} maxLength={32} placeholder="EVC-2026-001" /></label>
      <label>Event name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required maxLength={200} placeholder="The Midnight Sessions" /></label>
      <label>Venue<input value={form.venue} onChange={(event) => setForm({ ...form, venue: event.target.value })} required maxLength={200} placeholder="Grand Hall" /></label>
      <div className="form-two"><label>Category<select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value as Category })}><option value="concert">Concert</option><option value="conference">Conference</option><option value="sports">Sports</option><option value="theatre">Theatre</option><option value="other">Other</option></select></label><label>Date & time<input type="datetime-local" value={form.dateTime} onChange={(event) => setForm({ ...form, dateTime: event.target.value })} required /></label></div>
      <div className="form-two"><label>Ticket price (₹)<input type="number" min="0" max="1000000" step="0.01" value={form.ticketPrice} onChange={(event) => setForm({ ...form, ticketPrice: event.target.value })} required placeholder="499.00" /></label>{!editing && <label>Available seats<input type="number" min="1" max="1000000" step="1" value={form.seatsAvailable} onChange={(event) => setForm({ ...form, seatsAvailable: event.target.value })} required placeholder="100" /></label>}</div>
      {editing && <p className="form-help">Available seats: {editing.seatsAvailable}. Use the Seats action to increase capacity.</p>}
      <div className="dialog-buttons"><button type="button" className="button subtle" onClick={() => setFormOpen(false)} disabled={pending}>Close</button><button type="submit" className="button primary" disabled={pending}>{pending ? 'Saving…' : editing ? 'Save changes' : 'Create event'}</button></div>
    </form></div></div>}

    {action && <div className="modal-backdrop"><div className="dialog confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-action-title"><button type="button" className="dialog-close" onClick={() => setAction(null)} disabled={pending} aria-label="Close"><X size={20} /></button><div className={`dialog-icon ${action.kind === 'seats' ? '' : 'warn'}`}>{action.kind === 'seats' ? <Plus size={24} /> : <CircleAlert size={24} />}</div><h2 id="admin-action-title">{action.kind === 'seats' ? 'Add more seats' : action.kind === 'cancel' ? 'Cancel this event?' : 'Delete this event?'}</h2><p><strong>{action.event.name}</strong></p>{action.kind === 'seats' ? <label className="seat-action-label">Seats to add<input type="number" min="1" max="1000000" step="1" value={seatCount} onChange={(event) => setSeatCount(event.target.value)} placeholder="50" /></label> : <p className="muted">{action.kind === 'cancel' ? 'All confirmed bookings will be cancelled and their seats returned.' : 'An event with confirmed bookings cannot be deleted. Cancel a future event first.'}</p>}<div className="dialog-buttons"><button type="button" className="button subtle" onClick={() => setAction(null)} disabled={pending}>Go back</button><button type="button" className={`button ${action.kind === 'seats' ? 'primary' : 'danger'}`} onClick={() => void performAction()} disabled={pending || (action.kind === 'seats' && (!seatCount || Number(seatCount) < 1))}>{pending ? 'Working…' : action.kind === 'seats' ? 'Add seats' : action.kind === 'cancel' ? 'Cancel event' : 'Delete event'}</button></div></div></div>}
  </section>;
}
