import { createHmac, timingSafeEqual } from 'node:crypto';
import { AppError } from './errors.mjs';
import { getPool } from './db.mjs';
import { ensureAccounts, getAccount } from './accounts.mjs';
import { verifyPassword } from './passwords.mjs';
export { hashPassword, verifyPassword } from './passwords.mjs';
export const SESSION_COOKIE = 'denik_session';
const SESSION_SECONDS = 8 * 60 * 60;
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
  return sign(
    `${user.username}\0${user.passwordHash}\0${user.role}\0${user.auth_provider}\0${user.directory_upn}\0${user.session_revision}`,
  );
}
export function publicUser(user) {
  return {
    username: user.username,
    name: user.name || user.username,
    role: user.role,
    auth_provider: user.auth_provider,
  };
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
export async function readSession(token, now = Date.now(), pool) {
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
  const user = await getAccount(pool || getPool(), data.sub);
  return user && data.key === fingerprint(user) ? publicUser(user) : null;
}
export function cookie(value, clear = false) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${clear ? 0 : SESSION_SECONDS}${secure}`;
}
export async function requireUser(request, roles = ['admin', 'operator', 'auditor'], pool) {
  const match = (request.headers.get('cookie') || '')
    .split(';')
    .map((x) => x.trim())
    .find((x) => x.startsWith(SESSION_COOKIE + '='));
  const user = await readSession(match?.slice(SESSION_COOKIE.length + 1), Date.now(), pool);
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
export async function login(pool, username, password, address = 'unknown', directoryVerifier) {
  await ensureAccounts(pool);
  secret();
  if (
    typeof username !== 'string' ||
    username.length > 100 ||
    typeof password !== 'string' ||
    password.length > 1024
  )
    throw new AppError('Nesprávné jméno nebo heslo.', 401);
  // PostgreSQL zajišťuje společný limit mezi procesy serveru.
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
  const user = await getAccount(pool, username);
  // Stejná náročná operace i pro neznámé uživatelské jméno.
  const dummyHash = 'scrypt:' + '0'.repeat(32) + ':' + '0'.repeat(128);
  let valid;
  if (user?.auth_provider === 'ad') {
    const { authenticateAD } = await import('./active-directory.mjs');
    valid = await (directoryVerifier || authenticateAD)(user.directory_upn, password);
  } else valid = await verifyPassword(password, user?.passwordHash || dummyHash);
  if (!user || !valid) throw new AppError('Nesprávné jméno nebo heslo.', 401);
  return { user: publicUser(user), token: createSession(user) };
}
