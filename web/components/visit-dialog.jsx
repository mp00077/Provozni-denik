'use client';
import { useState } from 'react';
import Modal from './modal.jsx';
import { api } from './api.mjs';
export default function VisitDialog({ visit, defaultRoom, onClose, onSaved }) {
  const [fields, setFields] = useState({
    person: visit?.person || '',
    room: visit?.room || defaultRoom || '',
    purpose: visit?.purpose || '',
    escort: visit?.escort || '',
    reason: '',
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api(visit ? `visits/${visit.id}/correction` : 'visits', {
        method: visit ? 'PATCH' : 'POST',
        data: fields,
      });
      onSaved(visit ? 'Oprava byla uložena do auditní historie.' : 'Příchod byl zapsán.');
    } catch (error) {
      setError(error.message);
      setBusy(false);
    }
  }
  const controls = [
    ['person', 'Osoba', 'Jméno a příjmení', 150],
    ['room', 'Serverovna', 'Např. Serverovna A', 150],
    ['purpose', 'Účel návštěvy', 'Důvod vstupu do serverovny', 1000],
    ['escort', 'Doprovod', 'Jméno doprovázející osoby', 150],
  ];
  if (visit) controls.push(['reason', 'Důvod opravy', 'Proč je nutné záznam opravit?', 1000]);
  return (
    <Modal
      title={visit ? 'Opravit záznam' : 'Zapsat příchod'}
      description={
        visit
          ? `Návštěva č. ${visit.id} · Původní hodnoty zůstanou v historii.`
          : 'Vyplňte údaje návštěvy. Pole označená * jsou povinná.'
      }
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={submit}>
        <fieldset disabled={busy} className="form-fields">
          {controls.map(([name, label, placeholder, max]) => (
            <label key={name}>
              {label}
              {name !== 'escort' && ' *'}
              <input
                name={name}
                autoFocus={name === 'person'}
                value={fields[name]}
                onChange={(event) => setFields({ ...fields, [name]: event.target.value })}
                required={name !== 'escort'}
                maxLength={max}
                placeholder={placeholder}
              />
            </label>
          ))}
        </fieldset>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <footer className="modal-actions">
          <button type="button" onClick={onClose} disabled={busy}>
            Zrušit
          </button>
          <button className="primary" disabled={busy}>
            {busy ? 'Ukládám…' : 'Uložit záznam'}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
