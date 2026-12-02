import { randomBytes } from 'node:crypto';
import { readFile, writeFile, copyFile, access } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root } from './launch-state.mjs';
import { hashPassword } from '../lib/passwords.mjs';

export function databaseUrl(config) {
  const encode = (value) =>
    encodeURIComponent(value).replace(
      /[!'()*]/g,
      (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
    );
  const host = config.host.includes(':') ? `[${config.host}]` : config.host;
  if (!/^[a-zA-Z0-9._:-]+$/.test(config.host)) throw new Error('Neplatný hostitel PostgreSQL.');
  return `postgresql://${encode(config.user)}:${encode(config.password)}@${host}:${config.port}/${encode(config.database)}`;
}
function quoted(value) {
  if (/[\r\n\0']/.test(String(value)))
    throw new Error('Konfigurace nesmí obsahovat nový řádek, nulový znak ani apostrof.');
  return `'${value}'`;
}
export async function configuration(input) {
  const origin = new URL(input.origin);
  if (
    !['http:', 'https:'].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash
  )
    throw new Error('APP_ORIGIN musí být samotná HTTP/HTTPS adresa bez cesty.');
  if (!Number.isInteger(input.port) || input.port < 1 || input.port > 65535)
    throw new Error('Port musí být 1–65535.');
  if (!input.hostname || /[\s'"\r\n]/.test(input.hostname))
    throw new Error('Neplatná naslouchací adresa.');
  if (!/^[\p{L}\p{N}_.@-]{1,100}$/u.test(input.username))
    throw new Error('Neplatné jméno správce (písmena, číslice, _ . @ -).');
  if (!input.name || input.name.length > 150)
    throw new Error('Jméno správce musí mít 1–150 znaků.');
  const db = input.db;
  if (
    !db.host ||
    !db.user ||
    !db.database ||
    !Number.isInteger(db.port) ||
    db.port < 1 ||
    db.port > 65535
  )
    throw new Error('Neplatné údaje PostgreSQL.');
  if (!db.password) throw new Error('Vyplňte heslo PostgreSQL.');
  if (input.adUrl) {
    const url = new URL(input.adUrl);
    if (
      !['ldap:', 'ldaps:'].includes(url.protocol) ||
      !url.hostname ||
      url.username ||
      url.password ||
      !['', '/'].includes(url.pathname) ||
      url.search ||
      url.hash
    )
      throw new Error('Neplatná URL AD řadiče.');
  }
  const users = JSON.stringify([
    {
      username: input.username,
      name: input.name,
      role: 'admin',
      passwordHash: await hashPassword(input.adminPassword),
    },
  ]).replaceAll("'", '\\u0027');
  const values = {
    DATABASE_URL: databaseUrl(db),
    APP_ORIGIN: origin.origin,
    SESSION_SECRET: randomBytes(48).toString('base64url'),
    APP_USERS_JSON: users,
    HOSTNAME: input.hostname,
    PORT: String(input.port),
    WEB_DATABASE_MODE: input.mode === 'docker' ? 'docker' : 'existing',
  };
  if (input.mode === 'docker') values.POSTGRES_PASSWORD = db.password;
  if (input.adUrl) values.AD_LDAP_URL = input.adUrl;
  if (input.caFile) values.AD_CA_FILE = input.caFile.replaceAll('\\', '/');
  return (
    '# Vytvořeno průvodcem initialize.ps1. Obsahuje tajné údaje.\n' +
    Object.entries(values)
      .map(([key, value]) => `${key}=${quoted(value)}`)
      .join('\n') +
    '\n'
  );
}

export async function provisionDatabase(input, client) {
  // Existující role/databáze se nikdy nepřepisují ani nemažou.
  const db = input.db;
  if (
    (await client.query('SELECT 1 FROM pg_roles WHERE rolname=$1', [db.user])).rowCount ||
    (await client.query('SELECT 1 FROM pg_database WHERE datname=$1', [db.database])).rowCount
  ) {
    throw new Error(
      'Role nebo databáze již existuje. Použijte režim existující databáze; průvodce jejich hesla ani vlastnictví nemění.',
    );
  }
  const {
    rows: [sql],
  } = await client.query(
    "SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', $1::text, $2::text) AS role_sql, format('CREATE DATABASE %I OWNER %I', $3::text, $1::text) AS database_sql",
    [db.user, db.password, db.database],
  );
  await client.query(sql.role_sql);
  // CREATE DATABASE nesmí běžet uvnitř transakce.
  await client.query(sql.database_sql);
}

async function environment() {
  return parseEnv(await readFile(resolve(root, '.env.local'), 'utf8'));
}
async function execute(action, input) {
  if (action === 'configure') {
    const content = await configuration(input);
    const target = resolve(root, '.env.local');
    let exists = false;
    try {
      await access(target);
      exists = true;
    } catch {
      /* first setup */
    }
    if (exists && !input.overwrite)
      throw new Error('.env.local již existuje; přepsání nebylo potvrzeno.');
    if (exists) await copyFile(target, `${target}.backup-${Date.now()}`);
    await writeFile(target, content, { encoding: 'utf8', mode: 0o600 });
    console.log('.env.local byl uložen; heslo správce je uloženo pouze jako hash.');
  } else if (action === 'provision') {
    const { default: pg } = await import('pg');
    const client = new pg.Client({
      ...input.admin,
      host: input.db.host,
      port: input.db.port,
      connectionTimeoutMillis: 10000,
    });
    try {
      await client.connect();
      await provisionDatabase(input, client);
    } finally {
      await client.end();
    }
    console.log('Vytvořena aplikační role a databáze PostgreSQL.');
  } else if (action === 'database-mode') {
    console.log((await environment()).WEB_DATABASE_MODE || 'existing');
  } else if (action === 'finish') {
    const env = await environment();
    const { default: pg } = await import('pg');
    const { migrate } = await import('./migrate.mjs');
    const { ensureAccounts } = await import('../lib/accounts.mjs');
    const pool = new pg.Pool({
      connectionString: env.DATABASE_URL,
      connectionTimeoutMillis: 10000,
    });
    try {
      await migrate(pool);
      process.env.APP_USERS_JSON = env.APP_USERS_JSON;
      const alreadyInitialized = (await pool.query('SELECT id FROM user_initialization WHERE id=1'))
        .rowCount;
      await ensureAccounts(pool);
      console.log(
        alreadyInitialized
          ? 'Databáze již byla inicializována; původní účty a hesla zůstávají zachované.'
          : 'Databáze připravena a počáteční správce založen.',
      );
    } finally {
      await pool.end();
    }
  } else throw new Error('Neznámý příkaz inicializace.');
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  let input = {};
  try {
    let raw = '';
    process.stdin.setEncoding('utf8');
    for await (const chunk of process.stdin) raw += chunk;
    try {
      input = JSON.parse(raw.replace(/^\uFEFF/, '') || '{}');
    } catch {
      throw new Error('Neplatný JSON vstup inicializace.');
    }
    await execute(process.argv[2], input);
  } catch (error) {
    // Chyby PostgreSQL mohou obsahovat SQL/heslo. Nevypisujeme objekt ani SQL.
    const secrets = [input.adminPassword, input.db?.password, input.admin?.password].filter(
      Boolean,
    );
    let message = error.message || 'Inicializace selhala.';
    for (const secret of secrets.sort((a, b) => b.length - a.length))
      message = message.split(secret).join('[skryto]');
    console.error(`Inicializace selhala${error.code ? ` (${error.code})` : ''}: ${message}`);
    process.exitCode = 1;
  }
}
