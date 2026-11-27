import { transaction } from './db.mjs';
import { AppError } from './errors.mjs';
import { text } from './validation.mjs';
import { hashPassword, HASH_PATTERN } from './passwords.mjs';

function username(value) {
  const name = text(value, 'Uživatelské jméno', 100);
  if (!/^[\p{L}\p{N}_.@-]{1,100}$/u.test(name))
    throw new AppError('Jméno smí obsahovat písmena, číslice a znaky _ . @ -.');
  return name;
}
function role(value) {
  if (!['admin', 'operator', 'auditor'].includes(value))
    throw new AppError('Neplatná role uživatele.');
  return value;
}
export function configuredAccounts() {
  let result;
  try {
    result = JSON.parse(process.env.APP_USERS_JSON ?? 'null');
  } catch {
    /* no secret data in errors */
  }
  if (!Array.isArray(result) || !result.length)
    throw new AppError('První přihlášení vyžaduje APP_USERS_JSON s účtem správce.', 503);
  const seen = new Set();
  try {
    for (const user of result) {
      if (
        !user ||
        seen.has(user.username) ||
        username(user.username) !== user.username ||
        !HASH_PATTERN.test(user.passwordHash ?? '')
      )
        throw new Error();
      role(user.role);
      if (user.name != null && (typeof user.name !== 'string' || user.name.length > 150))
        throw new Error();
      seen.add(user.username);
    }
    if (!result.some((user) => user.role === 'admin')) throw new Error();
  } catch {
    throw new AppError('Konfigurace počátečních účtů není platná nebo neobsahuje správce.', 503);
  }
  return result;
}
// Trvalý příznak v DB zabrání obnovení smazaných účtů ze staré konfigurace.
export async function ensureAccounts(pool) {
  if ((await pool.query('SELECT id FROM user_initialization WHERE id=1')).rowCount) return;
  await transaction(pool, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(74201928)');
    if ((await client.query('SELECT id FROM user_initialization WHERE id=1')).rowCount) return;
    for (const user of configuredAccounts()) {
      await client.query(
        'INSERT INTO app_users(username,name,role,password_hash) VALUES($1,$2,$3,$4)',
        [user.username, user.name?.trim() || user.username, user.role, user.passwordHash],
      );
      await client.query(
        'INSERT INTO user_events(username,actor,event_type,details) VALUES($1,$2,$3,$4)',
        [
          user.username,
          'system',
          'created',
          JSON.stringify({
            name: user.name || user.username,
            role: user.role,
            source: 'initial_configuration',
          }),
        ],
      );
    }
    await client.query('INSERT INTO user_initialization(id) VALUES(1)');
  });
}
export async function getAccount(pool, name) {
  await ensureAccounts(pool);
  return (
    (
      await pool.query(
        'SELECT username,name,role,password_hash AS "passwordHash" FROM app_users WHERE username=$1',
        [name],
      )
    ).rows[0] || null
  );
}
export function createAccounts(pool) {
  return {
    async list() {
      await ensureAccounts(pool);
      return (
        await pool.query('SELECT username,name,role,created_at FROM app_users ORDER BY username')
      ).rows;
    },
    async create(input, actor) {
      const name = username(input.username),
        display = text(input.name || name, 'Jméno', 150),
        userRole = role(input.role);
      const hash = await hashPassword(input.password);
      await ensureAccounts(pool);
      try {
        return await transaction(pool, async (client) => {
          await client.query('LOCK TABLE app_users IN SHARE ROW EXCLUSIVE MODE');
          const {
            rows: [user],
          } = await client.query(
            'INSERT INTO app_users(username,name,role,password_hash) VALUES($1,$2,$3,$4) RETURNING username,name,role,created_at',
            [name, display, userRole, hash],
          );
          await client.query(
            'INSERT INTO user_events(username,actor,event_type,details) VALUES($1,$2,$3,$4)',
            [name, actor, 'created', JSON.stringify({ name: display, role: userRole })],
          );
          return user;
        });
      } catch (error) {
        if (error.code === '23505') throw new AppError('Uživatelské jméno již existuje.', 409);
        throw error;
      }
    },
    async remove(name, actor) {
      username(name);
      if (name === actor) throw new AppError('Nemůžete smazat vlastní přihlášený účet.', 409);
      await ensureAccounts(pool);
      return transaction(pool, async (client) => {
        await client.query('LOCK TABLE app_users IN SHARE ROW EXCLUSIVE MODE');
        const {
          rows: [user],
        } = await client.query('SELECT username,name,role FROM app_users WHERE username=$1', [
          name,
        ]);
        if (!user) throw new AppError('Uživatel nebyl nalezen.', 404);
        if (
          user.role === 'admin' &&
          Number(
            (await client.query("SELECT COUNT(*) AS count FROM app_users WHERE role='admin'"))
              .rows[0].count,
          ) <= 1
        )
          throw new AppError('Posledního správce nelze smazat.', 409);
        await client.query('DELETE FROM app_users WHERE username=$1', [name]);
        await client.query(
          'INSERT INTO user_events(username,actor,event_type,details) VALUES($1,$2,$3,$4)',
          [name, actor, 'deleted', JSON.stringify({ name: user.name, role: user.role })],
        );
      });
    },
    async resetPassword(name, password) {
      username(name);
      const hash = await hashPassword(password);
      return transaction(pool, async (client) => {
        const result = await client.query(
          'UPDATE app_users SET password_hash=$1 WHERE username=$2',
          [hash, name],
        );
        if (!result.rowCount) throw new AppError('Uživatel nebyl nalezen.', 404);
        await client.query(
          'INSERT INTO user_events(username,actor,event_type,details) VALUES($1,$2,$3,$4)',
          [name, 'server-admin', 'password_reset', '{}'],
        );
      });
    },
  };
}
