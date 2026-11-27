import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { AppError } from './errors.mjs';

const scrypt = promisify(scryptCallback);
export const SESSION_COOKIE = 'denik_session';
const SESSION_SECONDS = 8 * 60 * 60;
// Dvojtečky zabrání expanzi znaku $ při načítání .env souborů v Next.js/Compose.
const HASH_PATTERN = /^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/;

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
export function users() {
  let result;
  try {
    result = JSON.parse(process.env.APP_USERS_JSON ?? 'null');
  } catch {
    /* report config, never its contents */
  }
  if (!Array.isArray(result) || result.length === 0)
    throw new AppError('Přihlášení není nakonfigurované. Kontaktujte správce.', 503);
  const seen = new Set();
  for (const user of result) {
    if (
      !user ||
      typeof user.username !== 'string' ||
      !/^[\p{L}\p{N}_.@-]{1,100}$/u.test(user.username) ||
      seen.has(user.username) ||
      !HASH_PATTERN.test(user.passwordHash ?? '') ||
      !['admin', 'operator', 'auditor'].includes(user.role) ||
      (user.name != null && (typeof user.name !== 'string' || user.name.length > 150))
    ) {
      throw new AppError('Konfigurace účtů není platná. Kontaktujte správce.', 503);
    }
    seen.add(user.username);
  }
  return result;
}
function secret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32)
    throw new AppError('Chybí bezpečný SESSION_SECRET. Kontaktujte správce.', 503);
  return value;
}
function sign(value) {
  return createHmac('sha256', secret()).update(value).digest('base64url');
}
function fingerprint(user) {
  return sign(`${user.username}\0${user.passwordHash}\0${user.role}`);
}
export function publicUser(user) {
  return { username: user.username, name: user.name || user.username, role: user.role };
}
export function createSession(user, now = Date.now()) {
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.username,
      exp: now + SESSION_SECONDS * 1000,
      key: fingerprint(user),
    }),
  ).toString('base64url');
  return `${payload}.${sign(payload)}`;
}
export function readSession(token, now = Date.now()) {
  if (!token || token.length > 4096) return null;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload)),
    actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  let data;
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!Number.isFinite(data.exp) || data.exp <= now) return null;
  const user = users().find((user) => user.username === data.sub);
  return user && data.key === fingerprint(user) ? publicUser(user) : null;
}
export function cookie(value, clear = false) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${clear ? 0 : SESSION_SECONDS}${secure}`;
}
export function requireUser(request, roles = ['admin', 'operator', 'auditor']) {
  const match = (request.headers.get('cookie') || '')
    .split(';')
    .map((x) => x.trim())
    .find((x) => x.startsWith(SESSION_COOKIE + '='));
  const user = readSession(match?.slice(SESSION_COOKIE.length + 1));
  if (!user) throw new AppError('Přihlaste se prosím.', 401);
  if (!roles.includes(user.role)) throw new AppError('K této operaci nemáte oprávnění.', 403);
  return user;
}
export function checkOrigin(request) {
  const origin = request.headers.get('origin');
  const expected = process.env.APP_ORIGIN;
  if (!expected) throw new AppError('Chybí APP_ORIGIN. Kontaktujte správce.', 503);
  if (origin !== new URL(expected).origin)
    throw new AppError('Požadavek pochází z nepovoleného webu.', 403);
}
export async function login(pool, username, password, address = 'unknown') {
  const configured = users();
  secret();
  if (
    typeof username !== 'string' ||
    username.length > 100 ||
    typeof password !== 'string' ||
    password.length > 1024
  )
    throw new AppError('Nesprávné jméno nebo heslo.', 401);
  // PostgreSQL zajišťuje společný limit i mezi serverless instancemi.
  for (const identity of [`user:${username}`, `ip:${address}`]) {
    const key = sign(identity);
    const {
      rows: [limit],
    } = await pool.query(
      `INSERT INTO auth_attempts(key,attempts,resets_at)
      VALUES($1,1,clock_timestamp()+interval '15 minutes') ON CONFLICT(key) DO UPDATE SET
      attempts=CASE WHEN auth_attempts.resets_at < clock_timestamp() THEN 1 ELSE auth_attempts.attempts+1 END,
      resets_at=CASE WHEN auth_attempts.resets_at < clock_timestamp() THEN clock_timestamp()+interval '15 minutes' ELSE auth_attempts.resets_at END
      RETURNING attempts`,
      [key],
    );
    if (limit.attempts > 20)
      throw new AppError('Příliš mnoho pokusů. Zkuste přihlášení za 15 minut.', 429);
  }
  const user = configured.find((item) => item.username === username);
  // Stejná náročná operace i pro neznámé uživatelské jméno.
  const dummyHash = 'scrypt:' + '0'.repeat(32) + ':' + '0'.repeat(128);
  const valid = await verifyPassword(password, user?.passwordHash || dummyHash);
  if (!user || !valid) throw new AppError('Nesprávné jméno nebo heslo.', 401);
  return { user: publicUser(user), token: createSession(user) };
}
