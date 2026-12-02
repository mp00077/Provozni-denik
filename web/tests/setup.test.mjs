import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEnv } from 'node:util';
import { configuration, databaseUrl, provisionDatabase } from '../scripts/setup.mjs';
import { verifyPassword } from '../lib/passwords.mjs';

function input() {
  return {
    mode: 'existing',
    db: {
      host: '127.0.0.1',
      port: 5432,
      user: 'denik',
      database: 'denik',
      password: "p@ss' #$word",
    },
    origin: 'https://denik.example.cz',
    hostname: '127.0.0.1',
    port: 3001,
    username: 'správce',
    name: "Miroslav O'Novák",
    adminPassword: 'new-admin-password',
    adUrl: 'ldaps://dc01.firma.cz:636',
    caFile: 'C:\\Certs\\ad-ca.pem',
  };
}
test('Setup serializes dotenv safely, generates session secret and hashes admin password', async () => {
  const settings = input();
  const content = await configuration(settings);
  const env = parseEnv(content);
  assert.equal(env.PORT, '3001');
  assert.equal(env.APP_ORIGIN, settings.origin);
  assert.equal(env.HOSTNAME, settings.hostname);
  assert.equal(env.WEB_DATABASE_MODE, 'existing');
  assert.equal(env.AD_CA_FILE, 'C:/Certs/ad-ca.pem');
  assert.ok(env.SESSION_SECRET.length >= 32);
  assert.equal(decodeURIComponent(new URL(env.DATABASE_URL).password), settings.db.password);
  const [admin] = JSON.parse(env.APP_USERS_JSON);
  assert.equal(admin.username, settings.username);
  assert.equal(admin.name, settings.name);
  assert.equal(admin.role, 'admin');
  assert.equal(await verifyPassword(settings.adminPassword, admin.passwordHash), true);
  assert.ok(!content.includes(settings.adminPassword));
  assert.ok(!content.includes(settings.db.password));
  const docker = parseEnv(
    await configuration({
      ...settings,
      mode: 'docker',
      db: { ...settings.db, password: 'docker-password' },
    }),
  );
  assert.equal(docker.POSTGRES_PASSWORD, 'docker-password');
  assert.equal(docker.WEB_DATABASE_MODE, 'docker');
  assert.equal(new URL(databaseUrl({ ...settings.db, host: '::1' })).hostname, '[::1]');
});
test('Setup rejects malformed origin, port, account and directory URL', async () => {
  for (const fields of [
    { origin: 'https://denik.example.cz/path' },
    { port: 70000 },
    { username: 'bad user' },
    { adminPassword: 'short' },
    { adUrl: 'http://dc01' },
  ]) {
    await assert.rejects(configuration({ ...input(), ...fields }));
  }
});
test('Native provisioning refuses existing roles/databases and never changes their passwords', async () => {
  const queries = [];
  const client = {
    async query(sql) {
      queries.push(sql);
      return { rowCount: 1 };
    },
  };
  await assert.rejects(provisionDatabase(input(), client), /již existuje/);
  assert.equal(queries.length, 1);
  assert.ok(!queries.some((sql) => /ALTER|CREATE|DROP/.test(sql)));
});
test('Native provisioning creates only a new role and database without a transaction', async () => {
  const queries = [];
  const client = {
    async query(sql, values) {
      queries.push({ sql, values });
      return sql.startsWith('SELECT format')
        ? { rows: [{ role_sql: 'CREATE ROLE fixture', database_sql: 'CREATE DATABASE fixture' }] }
        : { rowCount: 0 };
    },
  };
  await provisionDatabase(input(), client);
  assert.equal(queries.at(-2).sql, 'CREATE ROLE fixture');
  assert.equal(queries.at(-1).sql, 'CREATE DATABASE fixture');
  assert.ok(!queries.some(({ sql }) => /BEGIN|ALTER|DROP/.test(sql)));
  assert.match(queries[2].sql, /NOSUPERUSER NOCREATEDB NOCREATEROLE/);
});
