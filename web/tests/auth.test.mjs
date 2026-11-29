import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword,
  verifyPassword,
  createSession,
  readSession,
  requireUser,
  checkOrigin,
  login,
} from '../lib/auth.mjs';
import { ensureAccounts, getAccount } from '../lib/accounts.mjs';
import { testDatabase } from './support.mjs';

test('účty, podpis relace, databázová identita, expirace a CSRF', async (t) => {
  const pool = await testDatabase();
  process.env.SESSION_SECRET = 'test-secret-for-tests-only-'.repeat(3);
  process.env.APP_ORIGIN = 'https://denik.example.cz';
  const passwordHash = await hashPassword('silne-testovaci-heslo');
  const user = { username: 'operator', name: 'Operátor', role: 'operator', passwordHash };
  process.env.APP_USERS_JSON = JSON.stringify([
    user,
    { ...user, username: 'admin', role: 'admin' },
  ]);
  try {
    await ensureAccounts(pool);
    const account = await getAccount(pool, 'operator');
    await t.test('scrypt hesla', async () => {
      assert.ok(await verifyPassword('silne-testovaci-heslo', passwordHash));
      assert.equal(await verifyPassword('spatne', passwordHash), false);
      await assert.rejects(hashPassword('kratke'));
    });
    const token = createSession(account, 1000);
    await t.test('podvržená, expirovaná nebo upravená relace je odmítnuta', async () => {
      assert.equal((await readSession(token, 2000, pool)).username, 'operator');
      assert.equal(await readSession(token + 'x', 2000, pool), null);
      assert.equal(await readSession(token, 1000 + 8 * 3600000, pool), null);
      await pool.query("UPDATE app_users SET role='admin' WHERE username='operator'");
      assert.equal(await readSession(token, 2000, pool), null);
      await pool.query("UPDATE app_users SET role='operator' WHERE username='operator'");
    });
    await t.test('server ověřuje roli a původ požadavku', async () => {
      const current = createSession(account);
      const request = new Request('https://denik.example.cz/api/visits', {
        headers: { Cookie: `denik_session=${current}`, Origin: 'https://denik.example.cz' },
      });
      assert.equal((await requireUser(request, undefined, pool)).username, 'operator');
      await assert.rejects(requireUser(request, ['admin'], pool), { status: 403 });
      await assert.rejects(requireUser(new Request('https://denik.example.cz'), undefined, pool), {
        status: 401,
      });
      checkOrigin(request);
      assert.throws(
        () =>
          checkOrigin(
            new Request('https://denik.example.cz', {
              headers: { Origin: 'https://evil.example' },
            }),
          ),
        { status: 403 },
      );
    });
    await t.test('login má databázový limit a nevrací hash', async () => {
      const result = await login(pool, 'operator', 'silne-testovaci-heslo', '127.0.0.1');
      assert.equal(result.user.passwordHash, undefined);
      assert.equal((await readSession(result.token, Date.now(), pool)).username, 'operator');
      await assert.rejects(login(pool, 'operator', 'nesprávně', '127.0.0.1'), { status: 401 });
      await pool.query('UPDATE auth_attempts SET attempts=20');
      await assert.rejects(login(pool, 'operator', 'silne-testovaci-heslo', '127.0.0.1'), {
        status: 429,
      });
    });
  } finally {
    await pool.end();
  }
});
