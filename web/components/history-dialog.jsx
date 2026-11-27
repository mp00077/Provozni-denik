'use client';
import { useEffect, useState } from 'react';
import Modal from './modal.jsx';
import { api, dateTime, fieldNames } from './api.mjs';
const labels = { arrival: 'Příchod', departure: 'Odchod', correction: 'Oprava' };
function Values({ title, values }) {
  return (
    <section className="values">
      <h3>{title}</h3>
      {values ? (
        <dl>
          {Object.entries(fieldNames).map(([key, label]) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd>{key.endsWith('_at') ? dateTime(values[key]) : values[key] || '—'}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p>Nový záznam — původní hodnoty nejsou k dispozici.</p>
      )}
    </section>
  );
}
export default function HistoryDialog({ visit, onClose }) {
  const [events, setEvents] = useState(null),
    [selected, setSelected] = useState(null),
    [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api(`visits/${visit.id}/history`, { signal: controller.signal })
      .then(({ events }) => {
        setEvents(events);
        setSelected(events[0] || null);
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setError(error.message);
      });
    return () => controller.abort();
  }, [visit.id]);
  return (
    <Modal
      title="Auditní historie"
      description={`Návštěva č. ${visit.id} · ${visit.person}`}
      onClose={onClose}
      wide
    >
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!events && !error && <p role="status">Načítám historii…</p>}
      {events && (
        <div className="history-layout">
          <nav className="event-list" aria-label="Události návštěvy">
            {events.map((event) => (
              <button
                key={event.id}
                className={selected?.id === event.id ? 'active' : ''}
                onClick={() => setSelected(event)}
              >
                <span className="event-type">{labels[event.event_type]}</span>
                <time>{dateTime(event.occurred_at)}</time>
                <span>{event.actor}</span>
              </button>
            ))}
            {!events.length && <p>Historie není k dispozici.</p>}
          </nav>
          {selected && (
            <div className="event-detail">
              {selected.reason && (
                <div className="reason">
                  <strong>Důvod opravy</strong>
                  <p>{selected.reason}</p>
                </div>
              )}
              <Values title="Původní hodnoty" values={selected.before_json} />
              <Values title="Nové hodnoty" values={selected.after_json} />
            </div>
          )}
        </div>
      )}
      <footer className="modal-actions">
        <button onClick={onClose}>Zavřít</button>
      </footer>
    </Modal>
  );
}
