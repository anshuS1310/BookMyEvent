import { useEffect, useState } from 'react';
import { ArrowRight, Minus, Plus, Ticket, X } from 'lucide-react';
import { dateTime, money } from '../lib/format';
import type { EventItem } from '../types';

export function BookingDialog({ event, pending, onClose, onConfirm }: {
  event: EventItem;
  pending: boolean;
  onClose: () => void;
  onConfirm: (tickets: number) => Promise<void>;
}) {
  const [tickets, setTickets] = useState(1);
  useEffect(() => {
    const listener = (key: KeyboardEvent) => { if (key.key === 'Escape' && !pending) onClose(); };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [onClose, pending]);

  return <div className="modal-backdrop" onMouseDown={(click) => { if (click.target === click.currentTarget && !pending) onClose(); }}>
    <div className="dialog booking-dialog" role="dialog" aria-modal="true" aria-labelledby="booking-title">
      <button type="button" className="dialog-close" onClick={onClose} disabled={pending} aria-label="Close"><X size={20} /></button>
      <div className="dialog-icon"><Ticket size={25} /></div>
      <span className="dialog-kicker">MAKE IT OFFICIAL</span>
      <h2 id="booking-title">Save your spot.</h2>
      <p className="dialog-event-name">{event.name}</p>
      <p className="muted">{dateTime(event.dateTime)} · {event.venue}</p>
      <div className="ticket-control-row"><div><strong>Tickets</strong><small>{event.seatsAvailable} remaining</small></div>
        <div className="stepper">
          <button type="button" aria-label="Remove ticket" onClick={() => setTickets(Math.max(1, tickets - 1))} disabled={pending || tickets <= 1}><Minus size={17} /></button>
          <span aria-live="polite">{tickets}</span>
          <button type="button" aria-label="Add ticket" onClick={() => setTickets(Math.min(event.seatsAvailable, tickets + 1))} disabled={pending || tickets >= event.seatsAvailable}><Plus size={17} /></button>
        </div>
      </div>
      <div className="dialog-total"><span>Total</span><strong>{money(event.ticketPrice * tickets)}</strong></div>
      <button type="button" className="button primary dialog-action" onClick={() => void onConfirm(tickets)} disabled={pending || !event.canBook}>
        {pending ? 'Confirming…' : 'Confirm booking'} <ArrowRight size={18} />
      </button>
      <p className="dialog-footnote">Your booking will appear in My bookings.</p>
    </div>
  </div>;
}
