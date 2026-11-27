const fields = [
  'id',
  'person',
  'room',
  'purpose',
  'escort',
  'arrived_at',
  'departed_at',
  'created_by',
];
function cell(value) {
  let text = value instanceof Date ? value.toISOString() : String(value ?? '');
  if (/^[\s\u0000-\u001f]*[=+\-@]/u.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
export function exportCsv(visits) {
  return (
    '\uFEFF' +
    [
      fields.join(';'),
      ...visits.map((visit) => fields.map((field) => cell(visit[field])).join(';')),
    ].join('\r\n') +
    '\r\n'
  );
}
