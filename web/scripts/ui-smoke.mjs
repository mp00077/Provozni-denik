/** Vývojový server + browser test s API fixtures. Produkční build se nespouští. */
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const port = 3117,
  origin = `http://127.0.0.1:${port}`;
const server = spawn(
  process.execPath,
  [
    '--use-system-ca',
    'node_modules/next/dist/bin/next',
    'dev',
    '--hostname',
    '127.0.0.1',
    '--port',
    String(port),
  ],
  {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
  },
);
let logs = '';
server.stdout.on('data', (data) => {
  logs += data;
});
server.stderr.on('data', (data) => {
  logs += data;
});
let browser;
try {
  const deadline = Date.now() + 60000;
  while (!logs.includes('Ready')) {
    if (server.exitCode !== null || Date.now() > deadline)
      throw new Error('Dev server nenastartoval:\n' + logs);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  // Skutečný Next HTTP handler: nepřihlášený přístup je odmítnut před připojením DB.
  const html = await fetch(origin);
  assert.equal(html.status, 200);
  assert.equal((await fetch(origin + '/api/session')).status, 401);
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH }
      : {}),
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'cs-CZ' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let loggedIn = false,
    events = [],
    nextId = 4;
  let visits = [
    {
      id: 3,
      person: 'Tomáš Dvořák',
      room: 'Serverovna B',
      purpose: 'Kontrola záložního napájení',
      escort: '',
      arrived_at: '2026-11-27T08:00:00Z',
      departed_at: null,
      created_by: 'novak',
    },
    {
      id: 2,
      person: 'Petra Svobodová',
      room: 'Serverovna A',
      purpose: 'Výměna síťového prvku',
      escort: 'Jan Novák',
      arrived_at: '2026-11-27T07:20:00Z',
      departed_at: null,
      created_by: 'novak',
    },
    {
      id: 1,
      person: 'Jan Novák',
      room: 'Serverovna A',
      purpose: 'Pravidelná kontrola serverů',
      escort: '',
      arrived_at: '2026-11-27T06:00:00Z',
      departed_at: '2026-11-27T07:00:00Z',
      created_by: 'novak',
    },
  ];
  let users = [{ username: 'novak', name: 'Jan Novák', role: 'admin' }];
  await page.route('**/api/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname.replace('/api/', '');
    const user = { username: 'novak', name: 'Jan Novák', role: 'admin' };
    let data = {},
      status = 200;
    if (path === 'session') {
      if (!loggedIn) {
        status = 401;
        data = { error: 'Přihlaste se prosím.' };
      } else data = { user };
    } else if (path === 'login') {
      loggedIn = true;
      data = { user };
    } else if (path === 'logout') {
      loggedIn = false;
      data = { ok: true };
    } else if (path === 'users' && request.method() === 'GET') data = { users };
    else if (path === 'users' && request.method() === 'POST') {
      const input = request.postDataJSON();
      const account = {
        username: input.username,
        name: input.name || input.username,
        role: input.role,
        auth_provider: input.auth_provider || 'local',
        directory_upn: input.directory_upn || null,
      };
      users.push(account);
      data = { user: account };
      status = 201;
    } else if (path.startsWith('users/') && request.method() === 'DELETE') {
      users = users.filter((account) => account.username !== decodeURIComponent(path.slice(6)));
      data = { ok: true };
    } else if (path === 'visits' && request.method() === 'GET') data = { visits };
    else if (path === 'visits' && request.method() === 'POST') {
      const input = request.postDataJSON();
      const visit = {
        ...input,
        id: nextId++,
        arrived_at: input.arrived_at,
        departed_at: null,
        created_by: 'novak',
      };
      visits.unshift(visit);
      events = [
        {
          id: 1,
          event_type: 'arrival',
          actor: 'novak',
          occurred_at: visit.arrived_at,
          before_json: null,
          after_json: visit,
          reason: '',
        },
      ];
      data = { visit };
    } else if (path.endsWith('/correction')) {
      const id = Number(path.split('/')[1]),
        before = { ...visits.find((v) => v.id === id) };
      const input = request.postDataJSON();
      Object.assign(
        visits.find((v) => v.id === id),
        input,
      );
      events.unshift({
        id: 2,
        event_type: 'correction',
        actor: 'novak',
        occurred_at: new Date().toISOString(),
        before_json: before,
        after_json: visits.find((v) => v.id === id),
        reason: input.reason,
      });
      data = { visit: visits.find((v) => v.id === id) };
    } else if (path.endsWith('/departure')) {
      const visit = visits.find((v) => v.id === Number(path.split('/')[1]));
      visit.departed_at = request.postDataJSON().departed_at;
      data = { visit };
    } else if (path.endsWith('/history')) data = { events };
    else if (path === 'about')
      data = {
        author: 'Miroslav Pospíšil',
        builtAt: null,
        gitTag: 'web-preview',
        gitCommit: '1234567890abcdef',
        nodeVersion: process.version,
      };
    else {
      status = 404;
      data = { error: 'Not found' };
    }
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  });
  await mkdir('docs/images', { recursive: true });
  await page.goto(origin);
  await page.getByRole('heading', { name: 'Přihlášení do deníku' }).waitFor();
  await page.screenshot({ path: 'docs/images/login.png', fullPage: true });
  await page.getByLabel('Uživatelské jméno').fill('novak');
  await page.getByLabel('Heslo', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Přihlásit se', exact: true }).click();
  await page.getByText('Tomáš Dvořák', { exact: true }).waitFor();
  await page.screenshot({ path: 'docs/images/dashboard.png', fullPage: true });
  await page.getByRole('button', { name: 'Zapsat příchod', exact: true }).click();
  await page.getByRole('dialog').waitFor();
  assert.ok(await page.getByLabel('Datum a čas příchodu *').inputValue());
  await page.getByLabel('Datum a čas příchodu *').fill('2026-11-29T09:12:34');
  await page.getByLabel('Osoba *', { exact: true }).fill('Testovací osoba');
  await page.getByLabel('Serverovna *', { exact: true }).fill('Serverovna C');
  await page.getByLabel('Účel návštěvy *', { exact: true }).fill('Ověření formuláře');
  await page.screenshot({ path: 'docs/images/arrival.png', fullPage: true });
  await page.getByRole('button', { name: 'Uložit záznam', exact: true }).click();
  await page.getByText('Testovací osoba', { exact: true }).waitFor();
  assert.equal(
    visits.find((v) => v.person === 'Testovací osoba').arrived_at,
    await page.evaluate(() => new Date('2026-11-29T09:12:34').toISOString()),
  );
  await page.getByRole('radio', { name: /Testovací osoba/ }).check();
  await page.getByRole('button', { name: 'Opravit', exact: true }).click();
  await page.getByLabel('Důvod opravy *').fill('Upřesnění účelu');
  await page.getByLabel('Účel návštěvy *', { exact: true }).fill('Závěrečná kontrola');
  await page.getByRole('button', { name: 'Uložit záznam', exact: true }).click();
  await page.getByText('Závěrečná kontrola', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Historie', exact: true }).click();
  await page.getByText('Upřesnění účelu', { exact: true }).waitFor();
  await page.screenshot({ path: 'docs/images/history.png', fullPage: true });
  await page.getByRole('button', { name: 'Zavřít', exact: true }).click();
  await page.getByRole('button', { name: 'Zapsat odchod', exact: true }).click();
  assert.ok(await page.getByLabel('Datum a čas odchodu *').inputValue());
  await page.getByLabel('Datum a čas odchodu *').fill('2026-11-29T10:12:34');
  await page.getByRole('button', { name: 'Potvrdit odchod' }).click();
  await page.getByText('Odchod byl zapsán.', { exact: true }).waitFor();
  assert.equal(
    visits.find((v) => v.person === 'Testovací osoba').departed_at,
    await page.evaluate(() => new Date('2026-11-29T10:12:34').toISOString()),
  );
  await page.getByRole('button', { name: 'O aplikaci', exact: true }).click();
  await page.getByRole('link', { name: 'Miroslav Pospíšil' }).waitFor();
  assert.equal(
    await page.getByRole('link', { name: 'Miroslav Pospíšil' }).getAttribute('href'),
    'https://mp00077.github.io',
  );
  await page.getByRole('button', { name: 'Zavřít', exact: true }).click();
  await page.getByLabel('Hledat návštěvy').fill('neexistující');
  await page.getByText('Žádné odpovídající návštěvy').waitFor();
  await page.getByLabel('Hledat návštěvy').fill('');
  await page.getByRole('button', { name: 'Správa uživatelů', exact: true }).click();
  await page.getByRole('heading', { name: /Uživatelské účty/ }).waitFor();
  await page.getByLabel('Uživatelské jméno *', { exact: true }).fill('novy');
  await page.getByLabel('Zobrazované jméno', { exact: true }).fill('Nový operátor');
  await page.getByLabel('Heslo *', { exact: true }).fill('new-password-long');
  await page.getByLabel('Potvrzení hesla *', { exact: true }).fill('new-password-long');
  await page.getByRole('button', { name: 'Vytvořit uživatele', exact: true }).click();
  await page.getByText('Uživatel novy byl vytvořen.', { exact: true }).waitFor();
  await page.screenshot({ path: 'docs/images/users.png', fullPage: true });
  await page.getByRole('button', { name: 'Smazat účet novy', exact: true }).click();
  await page.getByRole('button', { name: 'Potvrdit smazání', exact: true }).click();
  await page.getByText('Uživatel novy byl smazán.', { exact: true }).waitFor();
  await page.getByLabel('Ověření', { exact: true }).selectOption('ad');
  await page.getByLabel('Uživatelské jméno *', { exact: true }).fill('novak-ad');
  await page.getByLabel('AD UPN *', { exact: true }).fill('novak@firma.cz');
  assert.equal(await page.getByLabel('Heslo *', { exact: true }).count(), 0);
  await page.getByRole('button', { name: 'Vytvořit uživatele', exact: true }).click();
  await page.getByText('Uživatel novak-ad byl vytvořen.', { exact: true }).waitFor();
  await page.getByText('Active Directory · novak@firma.cz', { exact: true }).waitFor();
  await page.screenshot({ path: 'docs/images/users-ad.png', fullPage: true });
  await page.getByRole('button', { name: 'Zavřít', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({ path: 'docs/images/mobile.png', fullPage: true });
  await page.getByRole('button', { name: 'Správa uživatelů', exact: true }).click();
  await page.getByRole('heading', { name: /Uživatelské účty/ }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  const modalBox = await page.getByRole('dialog').boundingBox();
  assert.ok(
    modalBox.x >= 0 && modalBox.x + modalBox.width <= 390,
    'Mobilní dialog musí být celý na šířku v okně.',
  );
  await page.screenshot({ path: 'docs/images/users-mobile.png', fullPage: true });
  await page.getByRole('button', { name: 'Zavřít', exact: true }).click();
  await page.getByRole('button', { name: 'Odhlásit se', exact: true }).click();
  await page.getByRole('heading', { name: 'Přihlášení do deníku' }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    'HTTP smoke + evidence, informace, správa uživatelů (založení/smazání), mobil a přihlášení: OK.',
  );
} catch (error) {
  console.error(logs.slice(-8000));
  throw error;
} finally {
  await browser?.close();
  server.kill('SIGTERM');
}
