import { ArrowUpRight, Drama, MapPin, Mic2, Music2, Sparkles, Ticket, Trophy } from 'lucide-react';
import { dateParts, dateTime, money } from '../lib/format';
import type { Category, EventItem } from '../types';

const categoryIcon = { concert: Music2, conference: Mic2, sports: Trophy, theatre: Drama, other: Sparkles };

export function EventArtwork({ category, label }: { category: Category; label: string }) {
  const Icon = categoryIcon[category];
  return <div className={`event-art art-${category}`} aria-label={`${label} illustration`} role="img">
    <span className="art-circle circle-a" /><span className="art-circle circle-b" />
    <span className="art-line line-a" /><span className="art-line line-b" />
    <span className="art-glyph"><Icon size={74} strokeWidth={1.25} /></span>
    <span className="art-word">{category.toUpperCase()}</span>
    <span className="art-tiny">✳ EVC</span>
  </div>;
}

export function EventCard({ event, onBook }: { event: EventItem; onBook: (event: EventItem) => void }) {
  const date = dateParts(event.dateTime);
  const soldOut = event.seatsAvailable === 0;
  const buttonText = event.status === 'cancelled' ? 'Cancelled' : event.hasStarted ? 'Started' : soldOut ? 'Sold out' : 'Book tickets';

  return <article className="event-card">
    <div className="event-art-wrap">
      <EventArtwork category={event.category} label={event.name} />
      <span className="date-badge"><strong>{date.day}</strong><small>{date.month}</small></span>
      <span className="category-badge">{event.category}</span>
    </div>
    <div className="event-card-body">
      <div className="event-card-top"><span className="event-code">{event.eventCode}</span><ArrowUpRight size={18} aria-hidden="true" /></div>
      <h3>{event.name}</h3>
      <p className="event-date">{dateTime(event.dateTime)}</p>
      <p className="event-venue"><MapPin size={16} /> {event.venue}</p>
      <div className="event-card-footer">
        <div className="event-price"><small>FROM</small><strong>{money(event.ticketPrice)}</strong></div>
        <button type="button" className="button book-button" disabled={!event.canBook} onClick={() => onBook(event)}>
          {event.canBook && <Ticket size={17} />}{buttonText}
        </button>
      </div>
      <div className="seat-note">{soldOut ? 'All seats are taken' : `${event.seatsAvailable.toLocaleString()} seats available`}</div>
    </div>
  </article>;
}
