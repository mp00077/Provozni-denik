import { AppError } from './errors.mjs';

export function text(value, label, max, optional = false) {
  if (typeof value !== 'string') throw new AppError(`Pole ${label} musí být text.`);
  const result = value.trim();
  if (!optional && !result) throw new AppError(`Vyplňte pole ${label}.`);
  if (result.length > max) throw new AppError(`Pole ${label} smí mít nejvýše ${max} znaků.`);
  if (result.includes('\0')) throw new AppError(`Pole ${label} obsahuje nepovolený znak.`);
  return result;
}
export function visitInput(input) {
  return {
    person: text(input.person, 'Osoba', 150),
    room: text(input.room, 'Serverovna', 150),
    purpose: text(input.purpose, 'Účel návštěvy', 1000),
    escort: text(input.escort ?? '', 'Doprovod', 150, true),
  };
}
export function visitId(value) {
  if (!/^[1-9][0-9]*$/.test(String(value))) throw new AppError('Neplatné ID návštěvy.');
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id > 2147483647) throw new AppError('Neplatné ID návštěvy.');
  return id;
}
