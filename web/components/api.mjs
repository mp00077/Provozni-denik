export async function api(path, { method = 'GET', data, signal } = {}) {
  const response = await fetch(`/api/${path}`, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
    headers: data ? { 'Content-Type': 'application/json' } : {},
    body: data ? JSON.stringify(data) : undefined,
  });
  const payload = await response.json();
  if (!response.ok) {
    const error = new Error(payload.error || 'Operace selhala.');
    error.status = response.status;
    error.authentik = payload.authentik === true;
    throw error;
  }
  return payload;
}
export const dateTime = (value) =>
  value
    ? new Intl.DateTimeFormat('cs-CZ', {
        timeZone: 'Europe/Prague',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(new Date(value))
    : '—';
export const fieldNames = {
  person: 'Osoba',
  room: 'Serverovna',
  purpose: 'Účel návštěvy',
  escort: 'Doprovod',
  arrived_at: 'Příchod',
  departed_at: 'Odchod',
  created_by: 'Zapsal',
};
