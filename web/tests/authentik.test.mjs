import test from 'node:test';
import assert from 'node:assert/strict';
import { authentik } from '../lib/authentik.mjs';
import { readSession } from '../lib/auth.mjs';

test('authentik: tiché SSO, kontrola stavu a výslovné propojení účtu', async () => {
  Object.assign(process.env, {
    APP_ORIGIN: 'https://denik.example',
    AUTHENTIK_ISSUER: 'https://auth.example/application/o/denik/',
    AUTHENTIK_CLIENT_ID: 'test',
    AUTHENTIK_CLIENT_SECRET: 'fixture',
    AUTHENTIK_USERS_JSON: '{"known":"novak"}',
    SESSION_SECRET: 'x'.repeat(48),
  });
  let subject = 'known',
    checks,
    params;
  const provider = {
    randomPKCECodeVerifier: () => 'a'.repeat(43),
    discovery: async () => ({}),
    enableNonRepudiationChecks() {},
    calculatePKCECodeChallenge: async () => 'challenge',
    buildAuthorizationUrl(_, p) {
      params = p;
      return new URL('https://auth.example/login');
    },
    async authorizationCodeGrant(_, url, c) {
      checks = c;
      return { claims: () => ({ sub: subject, role: 'admin' }) };
    },
  };
  const pool = {
    async query(sql, args) {
      return sql.includes('user_initialization')
        ? { rowCount: 1 }
        : {
            rows: (sql.includes('WHERE authentik_sub=') ? args[0] === 'known' : args[0] === 'novak')
              ? [{ username: 'novak', role: 'auditor', session_revision: '1' }]
              : [],
          };
    },
  };
  const begin = await authentik(
    new Request('https://denik.example/api/authentik/start?silent=1'),
    pool,
    provider,
  );
  assert.equal(params.prompt, 'none');
  assert.equal(params.redirect_uri, 'https://denik.example/api/authentik/callback');
  const cookie = begin.headers.get('set-cookie').split(';')[0];
  const finish = (state = params.state) =>
    authentik(
      new Request(params.redirect_uri + '?code=test&state=' + state, { headers: { cookie } }),
      pool,
      provider,
    );
  assert.equal((await finish('wrong')).headers.get('location'), '/?sso=failed');
  assert.equal(checks, undefined);
  const success = await finish();
  assert.equal(checks.expectedNonce, params.nonce);
  assert.equal(checks.pkceCodeVerifier, 'a'.repeat(43));
  const token = success.headers.getSetCookie()[1].split(';')[0].split('=')[1];
  assert.equal((await readSession(token, Date.now(), pool)).role, 'auditor');
  for (subject of ['novak', '__proto__', 'unknown'])
    assert.equal((await finish()).headers.get('location'), '/?sso=denied');
});
