import { test } from 'node:test';
import assert from 'node:assert/strict';
import { visitInput, visitId } from '../lib/validation.mjs';
test('pravidla původní aplikace se kontrolují na serveru', () => {
  const valid = { person: ' Osoba ', room: 'S1', purpose: 'Kontrola' };
  assert.equal(visitInput(valid).person, 'Osoba');
  assert.equal(visitInput(valid).escort, '');
  for (const input of [
    { ...valid, person: '' },
    { ...valid, purpose: 42 },
    { ...valid, escort: 'x'.repeat(151) },
    { ...valid, room: 'S\0' },
  ])
    assert.throws(() => visitInput(input), { status: 400 });
  for (const value of ['-1', '1 OR 1=1', 0, 2147483648, '1.2']) assert.throws(() => visitId(value));
  assert.equal(visitId('12'), 12);
});
