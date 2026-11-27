import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { AppError } from './errors.mjs';
export const HASH_PATTERN = /^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/;
const scrypt = promisify(scryptCallback);
export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 1024)
    throw new AppError('Heslo musí mít 12–1024 znaků.');
  const salt = randomBytes(16).toString('hex');
  const derived = await scrypt(password, salt, 64);
  return `scrypt:${salt}:${derived.toString('hex')}`;
}
export async function verifyPassword(password, hash) {
  if (typeof password !== 'string' || password.length > 1024 || !HASH_PATTERN.test(hash))
    return false;
  const [, salt, encoded] = hash.split(':');
  const derived = await scrypt(password, salt, 64);
  return timingSafeEqual(Buffer.from(encoded, 'hex'), derived);
}
