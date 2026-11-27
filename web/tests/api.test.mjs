import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GET, POST, PATCH } from '../app/api/[[...path]]/route.js';
import { hashPassword } from '../lib/auth.mjs';
import { testDatabase } from './support.mjs';

test('HTTP API: autentizace, role, identita operátora a životní cyklus návštěvy', async (t) => {
  const pool = await testDatabase();
  globalThis.__denikPool = pool;
  process.env.DATABASE_URL = 'postgresql://test-only';
  process.env.SESSION_SECRET = 'test-only-session-secret-'.repeat(3);
  process.env.APP_ORIGIN = 'http://localhost:3000';
  const passwordHash = await hashPassword('test-password-very-long');
  process.env.APP_USERS_JSON = JSON.stringify(
    ['admin', 'operator', 'auditor'].map((role) => ({ username: role, role, passwordHash })),
  );
  let token = '',
    id;
  function request(path, method = 'GET', data, session = token) {
    return new Request(`http://localhost:3000/api/${path}`, {
      method,
      headers: {
        Cookie: session,
        Origin: 'http://localhost:3000',
        'Content-Type': 'application/json',
      },
      body: data ? JSON.stringify(data) : undefined,
    });
  }
  async function login(role) {
    const response = await POST(
      request('login', 'POST', { username: role, password: 'test-password-very-long' }, ''),
    );
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  }
  try {
    await t.test('nepřihlášený uživatel nemůže číst ani exportovat evidenci', async () => {
      for (const endpoint of ['visits', 'export', 'backup', 'about'])
        assert.equal((await GET(request(endpoint))).status, 401);
    });
    await t.test('operátor může evidovat příchod a nemůže podvrhnout autora', async () => {
      token = await login('operator');
      const response = await POST(
        request('visits', 'POST', {
          person: 'Jan',
          room: 'S1',
          purpose: 'Kontrola',
          created_by: 'someone-else',
        }),
      );
      assert.equal(response.status, 201);
      const { visit } = await response.json();
      id = visit.id;
      assert.equal(visit.created_by, 'operator');
      assert.match(response.headers.get('cache-control'), /no-store/);
    });
    await t.test('oprava a odchod ukládají audit přes API', async () => {
      const response = await PATCH(
        request(`visits/${id}/correction`, 'PATCH', {
          person: 'Jan',
          room: 'S1',
          purpose: 'Oprava',
          reason: 'Upřesnění',
        }),
      );
      assert.equal(response.status, 200);
      assert.equal((await POST(request(`visits/${id}/departure`, 'POST'))).status, 200);
      const { events } = await (await GET(request(`visits/${id}/history`))).json();
      assert.deepEqual(
        events.map((e) => e.event_type),
        ['departure', 'correction', 'arrival'],
      );
    });
    await t.test('auditor může číst, ale nesmí zapisovat ani zálohovat', async () => {
      const auditor = await login('auditor');
      assert.equal((await GET(request('visits', 'GET', null, auditor))).status, 200);
      assert.equal(
        (
          await POST(
            request('visits', 'POST', { person: 'A', room: 'S1', purpose: 'Test' }, auditor),
          )
        ).status,
        403,
      );
      assert.equal((await GET(request('backup', 'GET', null, auditor))).status, 403);
      const csv = await GET(request('export', 'GET', null, auditor));
      assert.equal(csv.status, 200);
      assert.match(await csv.text(), /Jan/);
    });
    await t.test('cizí origin nemůže zapsat změnu', async () => {
      const req = request('visits', 'POST', { person: 'A', room: 'S1', purpose: 'Test' });
      req.headers.set('Origin', 'https://evil.example');
      assert.equal((await POST(req)).status, 403);
    });
    await t.test('neplatný JSON a nadměrné tělo jsou odmítnuty', async () => {
      const invalid = new Request('http://localhost:3000/api/visits', {
        method: 'POST',
        headers: {
          Cookie: token,
          Origin: 'http://localhost:3000',
          'Content-Type': 'application/json',
        },
        body: '{',
      });
      assert.equal((await POST(invalid)).status, 400);
      const large = request('visits', 'POST', { person: 'x'.repeat(17000) });
      assert.equal((await POST(large)).status, 413);
    });
    await t.test('správce může stáhnout úplný snapshot', async () => {
      const admin = await login('admin');
      const response = await GET(request('backup', 'GET', null, admin));
      assert.equal(response.status, 200);
      const backup = await response.json();
      assert.equal(backup.visits.length, 1);
      assert.equal(backup.audit_events.length, 3);
    });
    await t.test('odhlášení ruší cookie a neznámý endpoint je odmítnut', async () => {
      assert.equal((await GET(request('nonexistent'))).status, 404);
      const response = await POST(request('logout', 'POST'));
      assert.equal(response.status, 200);
      assert.match(response.headers.get('set-cookie'), /Max-Age=0/);
    });
  } finally {
    delete globalThis.__denikPool;
    await pool.end();
  }
});
