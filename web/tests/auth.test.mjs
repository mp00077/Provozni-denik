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
import { testDatabase } from './support.mjs';

test('účty, podpis relace, role, změna hesla, expirace a CSRF', async (t) => {
  process.env.SESSION_SECRET = 'test-secret-for-tests-only-'.repeat(3);
  process.env.APP_ORIGIN = 'https://denik.example.cz';
  const passwordHash = await hashPassword('silne-testovaci-heslo');
  const user = { username: 'operator', name: 'Operátor', role: 'operator', passwordHash };
  process.env.APP_USERS_JSON = JSON.stringify([user]);
  await t.test('scrypt hesla', async () => {
    assert.ok(await verifyPassword('silne-testovaci-heslo', passwordHash));
    assert.equal(await verifyPassword('spatne', passwordHash), false);
    await assert.rejects(hashPassword('kratke'));
  });
  const token = createSession(user, 1000);
  await t.test('podvržená, expirovaná nebo upravená relace je odmítnuta', () => {
    assert.equal(readSession(token, 2000).username, 'operator');
    assert.equal(readSession(token + 'x', 2000), null);
    assert.equal(readSession(token, 1000 + 8 * 3600000), null);
    process.env.APP_USERS_JSON = JSON.stringify([{ ...user, role: 'admin' }]);
    assert.equal(readSession(token, 2000), null);
    process.env.APP_USERS_JSON = JSON.stringify([user]);
  });
  await t.test('server ověřuje roli a původ požadavku', () => {
    const current = createSession(user);
    const request = new Request('https://denik.example.cz/api/visits', {
      headers: { Cookie: `denik_session=${current}`, Origin: 'https://denik.example.cz' },
    });
    assert.equal(requireUser(request).username, 'operator');
    assert.throws(() => requireUser(request, ['admin']), { status: 403 });
    assert.throws(() => requireUser(new Request('https://denik.example.cz')), { status: 401 });
    checkOrigin(request);
    assert.throws(
      () =>
        checkOrigin(
          new Request('https://denik.example.cz', { headers: { Origin: 'https://evil.example' } }),
        ),
      { status: 403 },
    );
  });
  await t.test('login má distribuovaný limit pokusů a nevrací hash', async () => {
    const pool = await testDatabase();
    try {
      const result = await login(pool, 'operator', 'silne-testovaci-heslo', '127.0.0.1');
      assert.equal(result.user.passwordHash, undefined);
      assert.equal(readSession(result.token).username, 'operator');
      await assert.rejects(login(pool, 'operator', 'nesprávně', '127.0.0.1'), { status: 401 });
      await pool.query('UPDATE auth_attempts SET attempts=20');
      await assert.rejects(login(pool, 'operator', 'silne-testovaci-heslo', '127.0.0.1'), {
        status: 429,
      });
    } finally {
      await pool.end();
    }
  });
});
