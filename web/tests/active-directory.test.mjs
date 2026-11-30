import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authenticateAD } from '../lib/active-directory.mjs';
import { testDatabase } from './support.mjs';
import { createAccounts, ensureAccounts, getAccount } from '../lib/accounts.mjs';
import { hashPassword, createSession, readSession, login } from '../lib/auth.mjs';

test('LDAP a LDAPS: transport, zákaz anonymního bindu, TLS a bezpečné chyby', async () => {
  process.env.AD_LDAP_URL = 'ldaps://dc.firma.cz:636';
  let unbound = 0;
  const factory = (options) => {
    assert.equal(options.tlsOptions.rejectUnauthorized, true);
    assert.equal(options.tlsOptions.minVersion, 'TLSv1.2');
    assert.equal(options.tlsOptions.servername, 'dc.firma.cz');
    assert.equal(options.strictDN, false);
    assert.equal(options.autoRebind, false);
    return {
      async bind(upn, password) {
        assert.equal(upn, 'novak@firma.cz');
        assert.equal(password, 'domain-password');
      },
      async unbind() {
        unbound++;
      },
    };
  };
  assert.equal(await authenticateAD('novak@firma.cz', 'domain-password', factory), true);
  assert.equal(unbound, 1);
  assert.equal(
    await authenticateAD('novak@firma.cz', '', () => {
      throw Error('anonymous bind');
    }),
    false,
  );
  assert.equal(
    await authenticateAD('novak@firma.cz', 'wrong', () => ({
      async bind() {
        throw Object.assign(new Error('secret'), { code: 49 });
      },
      async unbind() {},
    })),
    false,
  );
  await assert.rejects(
    authenticateAD('novak@firma.cz', 'domain-password', () => ({
      async bind() {
        throw new Error('connection failed: domain-password');
      },
      async unbind() {},
    })),
    (error) =>
      error.status === 503 &&
      error.message.includes('connection failed') &&
      !error.message.includes('domain-password'),
  );
  process.env.AD_LDAP_URL = 'ldap://dc.firma.cz';
  const previousCa = process.env.AD_CA_FILE;
  process.env.AD_CA_FILE = 'missing-ca-file.pem';
  try {
    for (const url of ['ldap://dc.firma.cz', 'ldap://dc.firma.cz:1389']) {
      process.env.AD_LDAP_URL = url;
      assert.equal(
        await authenticateAD('novak@firma.cz', 'domain-password', (options) => {
          assert.equal(options.url, new URL(url).href);
          assert.equal(Object.hasOwn(options, 'tlsOptions'), false);
          assert.equal(options.autoRebind, false);
          return {
            async bind(upn, password) {
              assert.equal(upn, 'novak@firma.cz');
              assert.equal(password, 'domain-password');
            },
            async unbind() {
              unbound++;
            },
          };
        }),
        true,
      );
    }
    assert.equal(unbound, 3);
  } finally {
    if (previousCa === undefined) delete process.env.AD_CA_FILE;
    else process.env.AD_CA_FILE = previousCa;
  }
  process.env.AD_LDAP_URL = 'https://dc.firma.cz';
  await assert.rejects(authenticateAD('novak@firma.cz', 'domain-password', factory), {
    status: 503,
  });
});

test('AD diagnostics include transport and LDAP errors without password disclosure', async () => {
  process.env.AD_LDAP_URL = 'ldap://dc.firma.cz';
  for (const [code, message] of [
    ['ECONNREFUSED', 'connect refused'],
    [8, 'strongerAuthRequired: signing required'],
    ['CERT_HAS_EXPIRED', 'certificate has expired'],
    ['ENOTFOUND', 'getaddrinfo failed'],
  ]) {
    await assert.rejects(
      authenticateAD('novak@firma.cz', 'top-secret', () => ({
        async bind() {
          throw Object.assign(new Error(`${message}: top-secret`), { code });
        },
        async unbind() {
          throw new Error('cleanup failed');
        },
      })),
      (error) => {
        assert.equal(error.status, 503);
        assert.ok(error.message.includes(String(code)));
        assert.ok(error.message.includes(message));
        assert.ok(error.message.includes('dc.firma.cz'));
        assert.ok(!error.message.includes('top-secret'));
        assert.ok(!error.message.includes('cleanup failed'));
        return true;
      },
    );
  }
});

test('AD účet nemá hash, odmítá reset a nová registrace zneplatní starou relaci', async () => {
  const pool = await testDatabase();
  process.env.SESSION_SECRET = 'test-secret-for-directory-'.repeat(3);
  process.env.APP_USERS_JSON = JSON.stringify([
    { username: 'admin', role: 'admin', passwordHash: await hashPassword('initial-password-long') },
  ]);
  try {
    await ensureAccounts(pool);
    const accounts = createAccounts(pool);
    const input = {
      username: 'novak',
      name: 'Novák',
      role: 'operator',
      auth_provider: 'ad',
      directory_upn: 'Novak@Firma.cz',
    };
    await accounts.create(input, 'admin');
    const account = await getAccount(pool, 'novak');
    assert.equal(account.passwordHash, null);
    assert.equal(account.directory_upn, 'novak@firma.cz');
    const verified = await login(
      pool,
      'novak',
      'domain-password',
      '127.0.0.1',
      async (upn, password) => {
        assert.equal(upn, 'novak@firma.cz');
        assert.equal(password, 'domain-password');
        return true;
      },
    );
    assert.equal(verified.user.auth_provider, 'ad');
    await assert.rejects(
      login(pool, 'novak', 'wrong', '127.0.0.1', async () => false),
      { status: 401 },
    );
    await assert.rejects(
      login(pool, 'novak', 'domain-password', '127.0.0.1', async () => {
        throw Object.assign(new Error('AD nedostupné'), { status: 503 });
      }),
      { status: 503 },
    );
    const token = createSession(account);
    assert.equal((await readSession(token, Date.now(), pool)).username, 'novak');
    await assert.rejects(accounts.resetPassword('novak', 'new-domain-password'), { status: 404 });
    await assert.rejects(accounts.create({ ...input, username: 'duplicate' }, 'admin'), {
      status: 409,
    });
    await assert.rejects(
      accounts.create({ ...input, username: 'bad', directory_upn: 'invalid' }, 'admin'),
      { status: 400 },
    );
    await accounts.remove('novak', 'admin');
    await accounts.create(input, 'admin');
    assert.equal(await readSession(token, Date.now(), pool), null);
  } finally {
    await pool.end();
  }
});
