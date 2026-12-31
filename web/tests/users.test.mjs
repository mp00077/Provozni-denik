import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GET, POST, PATCH, DELETE } from '../app/api/[[...path]]/route.js';
import { hashPassword, login, readSession } from '../lib/auth.mjs';
import { createAccounts, ensureAccounts } from '../lib/accounts.mjs';
import { testDatabase } from './support.mjs';

test('správa uživatelů: jednorázový převod, oprávnění, založení a smazání', async (t) => {
  const pool = await testDatabase();
  globalThis.__denikPool = pool;
  process.env.DATABASE_URL = 'postgresql://test-only';
  process.env.APP_ORIGIN = 'http://localhost:3000';
  process.env.SESSION_SECRET = 'test-secret-'.repeat(8);
  const passwordHash = await hashPassword('initial-password-long');
  process.env.APP_USERS_JSON = JSON.stringify(
    ['admin', 'operator', 'auditor'].map((role) => ({ username: role, role, passwordHash })),
  );
  const accounts = createAccounts(pool);
  let admin, operator, auditor, created;
  function request(path, method = 'GET', data, token = admin?.token) {
    return new Request(`http://localhost:3000/api/${path}`, {
      method,
      headers: {
        Cookie: token ? `denik_session=${token}` : '',
        Origin: 'http://localhost:3000',
        'Content-Type': 'application/json',
      },
      body: data ? JSON.stringify(data) : undefined,
    });
  }
  try {
    await t.test('stávající konfigurace se převezme jednou', async () => {
      await ensureAccounts(pool);
      await ensureAccounts(pool);
      assert.equal((await accounts.list()).length, 3);
      admin = await login(pool, 'admin', 'initial-password-long', 'admin');
      operator = await login(pool, 'operator', 'initial-password-long', 'operator');
      auditor = await login(pool, 'auditor', 'initial-password-long', 'auditor');
      const listed = await GET(request('users'));
      assert.equal(listed.status, 200);
      const payload = await listed.text();
      assert.doesNotMatch(payload, /password|scrypt/);
    });
    await t.test('operátor ani auditor nesmějí účty číst, vytvořit či smazat', async () => {
      for (const token of [operator.token, auditor.token]) {
        assert.equal((await GET(request('users', 'GET', null, token))).status, 403);
        assert.equal(
          (await POST(request('users', 'POST', { username: 'hack' }, token))).status,
          403,
        );
        assert.equal((await DELETE(request('users/admin', 'DELETE', null, token))).status, 403);
        assert.equal(
          (await PATCH(request('users/admin', 'PATCH', { authentik_sub: 'abc' }, token))).status,
          403,
        );
      }
      assert.equal((await GET(request('users', 'GET', null, ''))).status, 401);
    });
    await t.test('správce přiřadí a odebere sub, duplicitní vazba se odmítne', async () => {
      const update = (name, sub) =>
        PATCH(request('users/' + name, 'PATCH', { authentik_sub: sub }));
      assert.equal((await (await update('operator', 'abc')).json()).user.authentik_sub, 'abc');
      assert.equal((await update('auditor', 'abc')).status, 409);
      assert.equal((await (await update('operator', '')).json()).user.authentik_sub, null);
      assert.equal(await readSession(operator.token, Date.now(), pool), null);
      operator = await login(pool, 'operator', 'initial-password-long', 'operator');
    });
    await t.test('správce vytvoří účet, heslo se nevrací a nový účet se přihlásí', async () => {
      const input = {
        username: 'novy',
        name: 'Nový uživatel',
        role: 'operator',
        password: 'new-password-at-least-12',
      };
      const response = await POST(request('users', 'POST', input));
      assert.equal(response.status, 201);
      const payload = await response.json();
      assert.equal(payload.user.username, 'novy');
      assert.equal(payload.user.passwordHash, undefined);
      created = await login(pool, 'novy', input.password, 'new');
      assert.equal((await POST(request('users', 'POST', input))).status, 409);
      assert.equal(
        (await POST(request('users', 'POST', { ...input, username: 'short', password: 'short' })))
          .status,
        400,
      );
      assert.equal(
        (await POST(request('users', 'POST', { ...input, username: 'bad', role: 'root' }))).status,
        400,
      );
    });
    await t.test('smazání zruší relaci a restart neobnoví účet z konfigurace', async () => {
      const arrival = await POST(
        request(
          'visits',
          'POST',
          { person: 'Návštěvník', room: 'S1', purpose: 'Test zachování historie' },
          operator.token,
        ),
      );
      assert.equal(arrival.status, 201);
      const { visit } = await arrival.json();
      assert.equal((await DELETE(request('users/novy', 'DELETE'))).status, 200);
      assert.equal(await readSession(created.token, Date.now(), pool), null);
      await assert.rejects(login(pool, 'novy', 'new-password-at-least-12', 'new'), { status: 401 });
      assert.equal((await DELETE(request('users/operator', 'DELETE'))).status, 200);
      await ensureAccounts(pool);
      assert.equal(
        (await accounts.list()).some((user) => user.username === 'operator'),
        false,
      );
      assert.equal(await readSession(operator.token, Date.now(), pool), null);
      const history = await (await GET(request(`visits/${visit.id}/history`))).json();
      assert.equal(history.events[0].actor, 'operator');
    });
    await t.test('vlastní účet a poslední správce jsou chráněni', async () => {
      assert.equal((await DELETE(request('users/admin', 'DELETE'))).status, 409);
      await assert.rejects(accounts.remove('admin', 'other-admin'), { status: 409 });
      await accounts.create(
        { username: 'second', role: 'admin', password: 'another-admin-password' },
        'admin',
      );
      await accounts.remove('second', 'admin');
      assert.equal((await accounts.list()).filter((user) => user.role === 'admin').length, 1);
    });
    await t.test('audit účtů neobsahuje hashe a SQL brání přepsání', async () => {
      const events = (await pool.query('SELECT * FROM user_events')).rows;
      assert.ok(
        events.some(
          (event) =>
            event.username === 'novy' && event.event_type === 'deleted' && event.actor === 'admin',
        ),
      );
      assert.doesNotMatch(JSON.stringify(events), /scrypt:|passwordHash|password_hash/);
      await assert.rejects(pool.query('DELETE FROM user_events'), /cannot be modified/);
    });
    await t.test('změna hesla přes serverový nástroj ruší starou relaci', async () => {
      await accounts.resetPassword('auditor', 'new-auditor-password');
      assert.equal(await readSession(auditor.token, Date.now(), pool), null);
      assert.equal(
        (await login(pool, 'auditor', 'new-auditor-password', 'auditor-new')).user.username,
        'auditor',
      );
    });
  } finally {
    delete globalThis.__denikPool;
    await pool.end();
  }
});
