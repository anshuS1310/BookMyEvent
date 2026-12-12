import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, CircleAlert, Search, SlidersHorizontal, Sparkles } from 'lucide-react';
import { api, RequestError } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { BookingDialog } from '../components/BookingDialog';
import { EventCard } from '../components/EventCard';
import type { EventItem, Page } from '../types';

interface Filters { name: string; venue: string; category: string; from: string; to: string; minPrice: string; maxPrice: string }
const emptyFilters: Filters = { name: '', venue: '', category: '', from: '', to: '', minPrice: '', maxPrice: '' };

function localDay(value: string, end: boolean): string {
  return new Date(`${value}T${end ? '23:59:59.999' : '00:00:00.000'}`).toISOString();
}

export function EventsPage() {
  const { token, logout } = useAuth();
  const toast = useToast();
  const [draft, setDraft] = useState<Filters>(emptyFilters);
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [view, setView] = useState<'upcoming' | 'past'>('upcoming');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Page<EventItem> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<EventItem | null>(null);
  const [booking, setBooking] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!token) return;
    setLoading(true);
    setError('');
    const query = new URLSearchParams({ page: String(page), pageSize: '9' });
    if (view === 'past' || (!filters.from && !filters.to)) query.set('view', view);
    if (filters.name) query.set('name', filters.name);
    if (filters.venue) query.set('venue', filters.venue);
    if (filters.category) query.set('category', filters.category);
    if (filters.from) query.set('from', localDay(filters.from, false));
    if (filters.to) query.set('to', localDay(filters.to, true));
    if (filters.minPrice) query.set('minPrice', filters.minPrice);
    if (filters.maxPrice) query.set('maxPrice', filters.maxPrice);
    try {
      const data = await api<Page<EventItem>>(`/api/events/search?${query}`, token, { signal });
      if (!signal?.aborted) setResult(data);
    } catch (caught) {
      if (signal?.aborted) return;
      if (caught instanceof RequestError && caught.status === 401) logout();
      else setError(caught instanceof Error ? caught.message : 'Events could not be loaded.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [token, page, filters, view, logout]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    const onFocus = () => { void load(); };
    window.addEventListener('focus', onFocus);
    return () => { controller.abort(); window.removeEventListener('focus', onFocus); };
  }, [load]);

  function submitFilters(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setFilters({ ...draft });
  }

  async function confirmBooking(tickets: number) {
    if (!selected || !token) return;
    setBooking(true);
    try {
      await api(`/api/events/${selected.id}/book`, token, { method: 'POST', body: JSON.stringify({ tickets }) });
      toast('Booking confirmed! Your tickets are in My bookings.');
      setSelected(null);
      await load();
    } catch (caught) {
      if (caught instanceof RequestError && caught.status === 401) logout();
      else {
        toast(caught instanceof Error ? caught.message : 'Booking could not be completed.', 'error');
        if (caught instanceof RequestError && caught.status === 409) { setSelected(null); await load(); }
      }
    } finally {
      setBooking(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil((result?.meta.total ?? 0) / 9));
  return <>
    <section className="hero">
      <div className="hero-copy"><div className="eyebrow"><span className="eyebrow-dot" /> THE GOOD STUFF IS AHEAD</div>
        <h1>Go where the<br /><em>feeling</em> is.</h1>
        <p>Concerts, conversations, curtain calls, and everything in between. Your next unforgettable moment is waiting.</p>
        <a href="#events" className="button hero-cta">Explore events <ArrowRight size={18} /></a>
      </div>
      <div className="hero-visual" aria-hidden="true"><div className="hero-disc disc-one" /><div className="hero-disc disc-two" /><div className="hero-ticket"><span>ADMIT ONE</span><strong>GOOD<br />TIMES</strong><small>✳ EVC  ·  YOUR MOMENT STARTS HERE</small></div><div className="hero-spark">✳</div><div className="hero-star">✦</div></div>
    </section>

    <section className="discovery" id="events">
      <div className="section-heading"><div><span className="section-kicker"><Sparkles size={16} /> FIND YOUR THING</span><h2>Events worth showing up for.</h2><p>A little something for every kind of curious.</p></div><span className="result-pill">{result?.meta.total ?? 0} EVENTS</span></div>
      <div className="view-tabs" role="group" aria-label="Event period">
        <button type="button" className={view === 'upcoming' ? 'active' : ''} onClick={() => { setView('upcoming'); setPage(1); }}>Upcoming</button>
        <button type="button" className={view === 'past' ? 'active' : ''} onClick={() => { setView('past'); setPage(1); }}>Past events</button>
      </div>
      <form className="filter-panel" onSubmit={submitFilters}>
        <div className="filter-main"><Search size={19} /><input aria-label="Search event name" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Search for something wonderful..." /><button className="button primary" type="submit">Search <ArrowRight size={17} /></button></div>
        <div className="filter-grid">
          <label><span>VENUE</span><input value={draft.venue} onChange={(event) => setDraft({ ...draft, venue: event.target.value })} placeholder="Any venue" /></label>
          <label><span>CATEGORY</span><select value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })}><option value="">All kinds</option><option value="concert">Concert</option><option value="conference">Conference</option><option value="sports">Sports</option><option value="theatre">Theatre</option><option value="other">Other</option></select></label>
          <label><span>FROM DATE</span><input type="date" value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} /></label>
          <label><span>TO DATE</span><input type="date" value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} /></label>
          <label><span>MIN PRICE</span><input type="number" min="0" step="0.01" value={draft.minPrice} onChange={(event) => setDraft({ ...draft, minPrice: event.target.value })} placeholder="₹ 0" /></label>
          <label><span>MAX PRICE</span><input type="number" min="0" step="0.01" value={draft.maxPrice} onChange={(event) => setDraft({ ...draft, maxPrice: event.target.value })} placeholder="Any price" /></label>
        </div>
        <div className="filter-foot"><span><SlidersHorizontal size={15} /> Mix and match filters to find your fit</span><button type="button" onClick={() => { setDraft(emptyFilters); setFilters(emptyFilters); setPage(1); }}>Clear filters</button></div>
      </form>

      {error && <div className="alert-error event-alert" role="alert"><CircleAlert size={20} /> {error} <button type="button" onClick={() => void load()}>Try again</button></div>}
      {loading ? <div className="event-grid">{[1, 2, 3, 4, 5, 6].map((item) => <div key={item} className="card-skeleton" />)}</div>
        : result?.data.length ? <div className="event-grid">{result.data.map((event) => <EventCard key={event.id} event={event} onBook={setSelected} />)}</div>
          : !error && <div className="empty-state"><div className="empty-icon"><CalendarDays size={32} /></div><h3>No events found just yet.</h3><p>Try another search or loosen a filter. Good times are still out there.</p></div>}
      {!loading && !error && totalPages > 1 && <div className="pagination"><button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft size={17} /> Previous</button><span>Page {page} of {totalPages}</span><button type="button" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next <ChevronRight size={17} /></button></div>}
    </section>
    {selected && <BookingDialog event={selected} pending={booking} onClose={() => setSelected(null)} onConfirm={confirmBooking} />}
  </>;
}
